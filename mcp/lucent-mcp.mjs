#!/usr/bin/env node
/**
 * Lucent Browser — Zero-Dependency Standard MCP stdio Bridge
 *
 * Connects any MCP client (Claude Code, Cursor, Codex, Antigravity, Cline, Windsurf)
 * over stdin/stdout JSON-RPC 2.0 to the live Lucent Browser local MCP server.
 *
 * Automatically discovers live port & Bearer Token from mcp-connection.json,
 * or accepts overrides via LUCENT_MCP_URL and LUCENT_MCP_TOKEN env variables.
 */

import { existsSync, readFileSync } from 'fs'
import { homedir } from 'os'
import { join } from 'path'

function getConnectionFileCandidates() {
  const candidates = []
  if (process.env.LUCENT_MCP_CONN_FILE) {
    candidates.push(process.env.LUCENT_MCP_CONN_FILE)
  }
  if (process.platform === 'win32') {
    const appData = process.env.APPDATA || join(homedir(), 'AppData', 'Roaming')
    candidates.push(join(appData, 'lucent-browser', 'mcp-connection.json'))
  } else if (process.platform === 'darwin') {
    candidates.push(
      join(homedir(), 'Library', 'Application Support', 'lucent-browser', 'mcp-connection.json')
    )
  } else {
    const xdg = process.env.XDG_CONFIG_HOME || join(homedir(), '.config')
    candidates.push(join(xdg, 'lucent-browser', 'mcp-connection.json'))
  }
  return candidates
}

function loadConnection() {
  const envUrl = (process.env.LUCENT_MCP_URL || '').trim()
  const envToken = (process.env.LUCENT_MCP_TOKEN || '').trim()
  if (envUrl && envToken) {
    const mcpEndpoint = envUrl.endsWith('/mcp') ? envUrl : `${envUrl.replace(/\/+$/, '')}/mcp`
    return { mcpEndpoint, token: envToken }
  }
  for (const file of getConnectionFileCandidates()) {
    if (!existsSync(file)) continue
    try {
      const parsed = JSON.parse(readFileSync(file, 'utf-8'))
      if (parsed && parsed.mcpEndpoint && parsed.token) {
        return { mcpEndpoint: parsed.mcpEndpoint, token: parsed.token, tools: parsed.tools, pid: parsed.pid }
      }
    } catch {
      // Ignore malformed file
    }
  }
  return null
}

const catalog = JSON.parse(readFileSync(new URL('./tool-catalog.json', import.meta.url), 'utf8'))
let cachedSessionId = null
let useContentLengthFraming = false
let signature = JSON.stringify(loadConnection())
let initialized = false
const watcher = setInterval(() => {
  const current = JSON.stringify(loadConnection())
  if (current === signature) return
  const previous = JSON.parse(signature)
  const next = JSON.parse(current)
  signature = current
  if (previous?.pid !== next?.pid || previous?.mcpEndpoint !== next?.mcpEndpoint || previous?.token !== next?.token) {
    cachedSessionId = null
  }
  if (initialized) writeMessage({ jsonrpc: '2.0', method: 'notifications/tools/list_changed' })
}, 400)
watcher.unref()

function writeMessage(obj) {
  const json = JSON.stringify(obj)
  if (useContentLengthFraming) {
    const bytes = Buffer.byteLength(json, 'utf8')
    process.stdout.write(`Content-Length: ${bytes}\r\n\r\n${json}`)
  } else {
    process.stdout.write(`${json}\n`)
  }
}

async function forwardToLucent(rpcMessage, allowRetry = true) {
  const conn = loadConnection()
  if (!conn) {
    return { offline: true }
  }
  const headers = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${conn.token}`
  }
  if (cachedSessionId) {
    headers['Mcp-Session-Id'] = cachedSessionId
  }

  let resp
  try {
    resp = await fetch(conn.mcpEndpoint, {
      method: 'POST',
      signal: AbortSignal.timeout(60000),
      headers,
      body: JSON.stringify(rpcMessage)
    })
  } catch (err) {
    if (allowRetry && rpcMessage.method !== 'tools/call') {
      await new Promise((r) => setTimeout(r, 150))
      return forwardToLucent(rpcMessage, false)
    }
    return { offline: true, error: err instanceof Error ? err.message : String(err) }
  }

  if (resp.status === 404 && cachedSessionId && allowRetry) {
    cachedSessionId = null
    await forwardToLucent({ jsonrpc: '2.0', id: 0, method: 'initialize' }, false)
    return forwardToLucent(rpcMessage, false)
  }
  if (resp.status === 401 && allowRetry) {
    // Token may have been rotated; re-read connection file once
    cachedSessionId = null
    return forwardToLucent(rpcMessage, false)
  }

  const nextSid = resp.headers.get('mcp-session-id')
  if (nextSid) cachedSessionId = nextSid

  if (resp.status === 202 || resp.status === 204) {
    return { noContent: true }
  }

  const text = await resp.text()
  if (!text.trim()) return { noContent: true }
  try {
    return { body: JSON.parse(text) }
  } catch {
    return {
      body: {
        jsonrpc: '2.0',
        id: rpcMessage.id ?? null,
        error: { code: -32603, message: `Invalid response from Lucent MCP (HTTP ${resp.status})` }
      }
    }
  }
}

async function handleMessage(msg) {
  if (!msg || typeof msg !== 'object') return
  const method = msg.method || ''
  const hasId = msg.id !== undefined && msg.id !== null

  if (method === 'initialize') initialized = true
  else if (!cachedSessionId && loadConnection()) {
    await forwardToLucent({ jsonrpc: '2.0', id: 0, method: 'initialize', params: { protocolVersion: '2025-03-26' } })
  }
  const res = await forwardToLucent(msg)
  if (res.noContent) return
  if (res.body) {
    if (hasId) writeMessage(res.body)
    return
  }

  // Graceful offline fallback so MCP host clients don't crash when Lucent.exe isn't open yet
  if (!hasId) return
  if (method === 'initialize') {
    const requested = msg.params?.protocolVersion || '2025-03-26'
    writeMessage({
      jsonrpc: '2.0',
      id: msg.id,
      result: {
        protocolVersion: requested,
        capabilities: { tools: { listChanged: true }, resources: { listChanged: false } },
        serverInfo: { name: 'lucent-browser-mcp', version: '1.10.3' },
        instructions:
          'Lucent Browser is currently not running. Launch Lucent.exe and ensure Settings -> MCP is enabled.'
      }
    })
    return
  }
  if (method === 'ping') {
    writeMessage({ jsonrpc: '2.0', id: msg.id, result: {} })
    return
  }
  if (method === 'tools/list') {
    writeMessage({ jsonrpc: '2.0', id: msg.id, result: { tools: catalog } })
    return
  }
  if (method === 'tools/call') {
    writeMessage({
      jsonrpc: '2.0',
      id: msg.id,
      result: {
        isError: true,
        content: [
          {
            type: 'text',
            text: '无法连接到 Lucent Browser 本地 MCP 服务。请先启动 Lucent.exe，并在「设置 → MCP 与 AI 接管」中确认服务已开启。'
          }
        ]
      }
    })
    return
  }
  writeMessage({
    jsonrpc: '2.0',
    id: msg.id,
    error: {
      code: -32001,
      message: 'Lucent Browser is not running or MCP server is disabled.'
    }
  })
}

let rawBuffer = Buffer.alloc(0)
let processing = Promise.resolve()

function enqueueMessage(obj) {
  processing = processing
    .then(() => handleMessage(obj))
    .catch((err) => {
      process.stderr.write(`[lucent-mcp] error: ${err instanceof Error ? err.message : String(err)}\n`)
    })
}

function drainBuffer(flushRemainder = false) {
  while (rawBuffer.length > 0) {
    // Support Content-Length framing if client uses it
    const headPreview = rawBuffer.subarray(0, 64).toString('utf8')
    if (/^content-length:/i.test(headPreview)) {
      useContentLengthFraming = true
      const sepIdx = rawBuffer.indexOf('\r\n\r\n')
      if (sepIdx === -1) return
      const headerText = rawBuffer.subarray(0, sepIdx).toString('utf8')
      const match = /content-length:\s*(\d+)/i.exec(headerText)
      if (!match) {
        rawBuffer = rawBuffer.subarray(sepIdx + 4)
        continue
      }
      const len = Number(match[1])
      const totalNeeded = sepIdx + 4 + len
      if (rawBuffer.length < totalNeeded) return
      const payload = rawBuffer.subarray(sepIdx + 4, totalNeeded).toString('utf8').trim()
      rawBuffer = rawBuffer.subarray(totalNeeded)
      if (payload) {
        try {
          enqueueMessage(JSON.parse(payload))
        } catch {
          // Ignore malformed frame
        }
      }
      continue
    }

    // Standard MCP stdio newline-delimited JSON-RPC
    const nlIdx = rawBuffer.indexOf(0x0a)
    if (nlIdx === -1) {
      if (flushRemainder) {
        const tail = rawBuffer.toString('utf8').trim()
        rawBuffer = Buffer.alloc(0)
        if (tail) {
          try {
            enqueueMessage(JSON.parse(tail))
          } catch {
            // Ignore non-JSON tail
          }
        }
      }
      return
    }
    const line = rawBuffer.subarray(0, nlIdx).toString('utf8').trim()
    rawBuffer = rawBuffer.subarray(nlIdx + 1)
    if (!line) continue
    try {
      enqueueMessage(JSON.parse(line))
    } catch {
      // Ignore non-JSON lines
    }
  }
}

process.stdin.on('data', (chunk) => {
  rawBuffer = Buffer.concat([rawBuffer, Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)])
  drainBuffer(false)
})

process.stdin.on('end', () => {
  drainBuffer(true)
  clearInterval(watcher)
  void processing.finally(async () => {
    const conn = loadConnection()
    if (cachedSessionId && conn) {
      try {
        await fetch(conn.mcpEndpoint, { method: 'DELETE', signal: AbortSignal.timeout(2000),
          headers: { Authorization: 'Bearer ' + conn.token, 'Mcp-Session-Id': cachedSessionId } })
      } catch { process.exitCode = 1 }
    }
    process.stdout.end()
  })
})
