#!/usr/bin/env node
/**
 * Lucent Browser — Ego-Lite Style Code-Driven CLI & Multi-Step JS Workflow Runner
 *
 * Usage:
 *   node lucent-cli.mjs status
 *   node lucent-cli.mjs spaces
 *   node lucent-cli.mjs tabs [spaceId]
 *   node lucent-cli.mjs open <url> [spaceName]
 *   node lucent-cli.mjs snapshot [tabId]
 *   node lucent-cli.mjs read [tabId]
 *   node lucent-cli.mjs console [tabId]
 *   node lucent-cli.mjs network [tabId]
 *   node lucent-cli.mjs close-space <spaceId>
 *
 *   # Code-Driven Single-Shot Multi-Step Workflow (reads JS from stdin or --file):
 *   node lucent-cli.mjs run <<'JS'
 *     const { spaceId, tabId } = await lucent.useOrCreateTaskSpace('AI · 检查页面', { url: 'https://example.com' });
 *     const snap = await lucent.snapshot(tabId);
 *     console.log(snap);
 *     await lucent.completeTaskSpace(spaceId);
 *   JS
 */

import { existsSync, readFileSync } from 'fs'
import { homedir } from 'os'
import { join, resolve } from 'path'

function getConnectionFileCandidates() {
  const list = []
  if (process.env.LUCENT_MCP_CONN_FILE) list.push(process.env.LUCENT_MCP_CONN_FILE)
  if (process.platform === 'win32') {
    const appData = process.env.APPDATA || join(homedir(), 'AppData', 'Roaming')
    list.push(join(appData, 'lucent-browser', 'mcp-connection.json'))
  } else if (process.platform === 'darwin') {
    list.push(join(homedir(), 'Library', 'Application Support', 'lucent-browser', 'mcp-connection.json'))
  } else {
    const xdg = process.env.XDG_CONFIG_HOME || join(homedir(), '.config')
    list.push(join(xdg, 'lucent-browser', 'mcp-connection.json'))
  }
  return list
}

function resolveConnection() {
  const envUrl = (process.env.LUCENT_MCP_URL || '').trim()
  const envToken = (process.env.LUCENT_MCP_TOKEN || '').trim()
  if (envUrl && envToken) {
    const base = envUrl.replace(/\/mcp\/?$/, '').replace(/\/+$/, '')
    return { baseUrl: base, token: envToken }
  }
  for (const file of getConnectionFileCandidates()) {
    if (!existsSync(file)) continue
    try {
      const parsed = JSON.parse(readFileSync(file, 'utf-8'))
      if (parsed && parsed.url && parsed.token) {
        return { baseUrl: String(parsed.url).replace(/\/+$/, ''), token: String(parsed.token) }
      }
    } catch {
      // Ignore
    }
  }
  throw new Error(
    '找不到活跃的 Lucent Browser MCP 连接信息。请先启动 Lucent.exe 并在「设置 → MCP 与 AI 接管」中开启服务。'
  )
}

async function rpcCall(tool, args = {}) {
  const conn = resolveConnection()
  const resp = await fetch(`${conn.baseUrl}/api/call`, {
    method: 'POST',
    signal: AbortSignal.timeout(60000),
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${conn.token}`
    },
    body: JSON.stringify({ tool, args })
  })
  const json = await resp.json()
  if (!resp.ok || !json.ok) {
    const firstText = json.content?.[0]?.text || json.error || `HTTP ${resp.status}`
    throw new Error(firstText)
  }
  return json
}

function createSdk() {
  const textOf = (res) => (res.content || []).find((c) => c.type === 'text')?.text || ''
  return {
    call: (tool, args = {}) => rpcCall(tool, args),

    async listSpaces() {
      const r = await rpcCall('lucent_list_spaces', {})
      return r.data ?? JSON.parse(textOf(r) || '{}')
    },

    async useOrCreateTaskSpace(name = 'AI 任务空间', opts = {}) {
      const r = await rpcCall('lucent_use_or_create_task_space', {
        name,
        url: opts.url,
        isolatedSession: Boolean(opts.isolatedSession)
      })
      return r.data ?? JSON.parse(textOf(r) || '{}')
    },

    async completeTaskSpace(spaceId, opts = {}) {
      const r = await rpcCall('lucent_complete_task_space', {
        spaceId,
        keepHibernated: Boolean(opts.keepHibernated)
      })
      return JSON.parse(textOf(r) || '{"ok":true}')
    },

    async listTabs(spaceId) {
      const r = await rpcCall('lucent_list_tabs', spaceId ? { spaceId } : {})
      return r.data ?? JSON.parse(textOf(r) || '{}')
    },

    async openTab(url, opts = {}) {
      const r = await rpcCall('lucent_open_tab', {
        url,
        spaceId: opts.spaceId,
        waitUntilLoaded: opts.waitUntilLoaded !== false,
        enableObservability: Boolean(opts.enableObservability)
      })
      return r.data ?? JSON.parse(textOf(r) || '{}')
    },

    async closeTab(tabId) {
      const r = await rpcCall('lucent_close_tab', { tabId })
      return JSON.parse(textOf(r) || '{"ok":true}')
    },

    async navigate(tabId, urlOrOpts) {
      const opts = typeof urlOrOpts === 'string' ? { url: urlOrOpts, action: 'goto' } : urlOrOpts || {}
      const r = await rpcCall('lucent_navigate', { tabId, ...opts })
      return r.data ?? JSON.parse(textOf(r) || '{}')
    },

    async snapshot(tabId, opts = {}) {
      const r = await rpcCall('lucent_snapshot', { tabId, ...opts })
      return textOf(r)
    },

    async readPage(tabId) {
      const r = await rpcCall('lucent_read_page', { tabId })
      return textOf(r)
    },

    async screenshot(tabId, savePath, opts = {}) {
      const r = await rpcCall('lucent_screenshot', {
        tabId, save: Boolean(opts.save || savePath), savePath: savePath ? resolve(savePath) : undefined,
        fullPage: Boolean(opts.fullPage),
        annotateRefs: Boolean(opts.annotateRefs)
      })
      const img = (r.content || []).find((c) => c.type === 'image')
      if (!img?.data) throw new Error('截屏数据为空')
      const buf = Buffer.from(img.data, 'base64')
      if ((opts.save || savePath) && !r.data?.savePath) throw new Error('浏览器未确认保存截图')
      return { bytes: r.data?.savedBytes ?? buf.length, mimeType: /\.png$/i.test(r.data?.savePath) ? 'image/png' : 'image/jpeg',
        savePath: r.data?.savePath || null }
    },

    async click(tabId, target, opts = {}) {
      const r = await rpcCall('lucent_click', { tabId, target, ...opts })
      return r.data ?? JSON.parse(textOf(r) || '{}')
    },

    async fill(tabId, target, value, opts = {}) {
      const r = await rpcCall('lucent_fill', { tabId, target, value, ...opts })
      return r.data ?? JSON.parse(textOf(r) || '{}')
    },

    async batchActions(tabId, steps, opts = {}) {
      const r = await rpcCall('lucent_batch_actions', { tabId, steps, ...opts })
      return r.data ?? JSON.parse(textOf(r) || '{}')
    },

    async hover(tabId, target, opts = {}) {
      const r = await rpcCall('lucent_hover', { tabId, target, ...opts })
      return r.data ?? JSON.parse(textOf(r) || '{}')
    },

    async dragAndDrop(tabId, source, destination, opts = {}) {
      const r = await rpcCall('lucent_drag_and_drop', { tabId, source, destination, ...opts })
      return r.data ?? JSON.parse(textOf(r) || '{}')
    },

    async handleDialog(tabId, opts = {}) {
      const r = await rpcCall('lucent_handle_dialog', { tabId, ...opts })
      return r.data ?? JSON.parse(textOf(r) || '{}')
    },

    async uploadFile(tabId, files, target) {
      const r = await rpcCall('lucent_upload_file', { tabId, files: Array.isArray(files) ? files : [files], target })
      return r.data ?? JSON.parse(textOf(r) || '{}')
    },

    async downloads(opts = {}) {
      const r = await rpcCall('lucent_downloads', opts)
      return r.data ?? JSON.parse(textOf(r) || '{}')
    },

    async extractTable(tabId, opts = {}) {
      const r = await rpcCall('lucent_extract_table', { tabId, ...opts })
      return r.data ?? JSON.parse(textOf(r) || '{}')
    },

    async pageFetch(tabId, url, opts = {}) {
      const r = await rpcCall('lucent_page_fetch', { tabId, url, ...opts })
      return r.data ?? JSON.parse(textOf(r) || '{}')
    },

    async mockRoute(opts = {}) {
      const r = await rpcCall('lucent_mock_route', opts)
      return r.data ?? JSON.parse(textOf(r) || '{}')
    },

    async emulateDevice(tabId, opts = {}) {
      const r = await rpcCall('lucent_emulate_device', { tabId, ...opts })
      return r.data ?? JSON.parse(textOf(r) || '{}')
    },

    async savePage(tabId, opts = {}) {
      const r = await rpcCall('lucent_save_page', { tabId, ...opts })
      return r.data ?? JSON.parse(textOf(r) || '{}')
    },

    async searchMemory(query, opts = {}) {
      const r = await rpcCall('lucent_search_memory', { query, ...opts })
      return r.data ?? JSON.parse(textOf(r) || '{}')
    },

    async bookmarks(opts = {}) {
      const r = await rpcCall('lucent_bookmarks', opts)
      return r.data ?? JSON.parse(textOf(r) || '{}')
    },

    async pressKey(tabId, key) {
      const r = await rpcCall('lucent_press_key', { tabId, key })
      return JSON.parse(textOf(r) || '{"ok":true}')
    },

    async scroll(tabId, opts = {}) {
      const r = await rpcCall('lucent_scroll', { tabId, ...opts })
      return r.data ?? JSON.parse(textOf(r) || '{}')
    },

    async waitFor(tabId, opts = {}) {
      const r = await rpcCall('lucent_wait_for', { tabId, ...opts })
      return r.data ?? JSON.parse(textOf(r) || '{}')
    },

    async runScript(tabId, code) {
      const r = await rpcCall('lucent_run_script', { tabId, code })
      return r.data !== undefined ? r.data : textOf(r)
    },

    async consoleLogs(tabId, opts = {}) {
      const r = await rpcCall('lucent_console_logs', { tabId, ...opts })
      return r.data ?? JSON.parse(textOf(r) || '[]')
    },

    async networkLogs(tabId, opts = {}) {
      const r = await rpcCall('lucent_network_logs', { tabId, ...opts })
      return r.data ?? JSON.parse(textOf(r) || '{}')
    },

    async networkBody(tabId, requestId) {
      const r = await rpcCall('lucent_network_logs', { tabId, requestId })
      return textOf(r)
    },

    async requestAttention(spaceIdOrTabId, label = '需要你处理', message = '') {
      const isTab = String(spaceIdOrTabId || '').startsWith('tab-')
      const r = await rpcCall('lucent_request_human_attention', {
        ...(isTab ? { tabId: spaceIdOrTabId } : { spaceId: spaceIdOrTabId }),
        label,
        message
      })
      return JSON.parse(textOf(r) || '{"ok":true}')
    },

    sleep(ms) {
      return new Promise((r) => setTimeout(r, Math.max(0, Number(ms) || 0)))
    }
  }
}

async function readStdin() {
  const chunks = []
  for await (const chunk of process.stdin) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk))
  }
  return Buffer.concat(chunks).toString('utf8')
}

async function main() {
  const [cmd, ...rest] = process.argv.slice(2)
  const sdk = createSdk()

  if (!cmd || cmd === 'help' || cmd === '--help' || cmd === '-h') {
    console.log(`Lucent Browser CLI (Ego-Lite Style Code-Driven Runner)

Commands:
  status                    Check local Lucent MCP health
  spaces                    List all browser Spaces & AI Task Spaces
  tabs [spaceId]            List browser tabs
  open <url> [spaceName]    Open URL in background AI Task Space
  snapshot [tabId]          Capture compact @1/@2 semantic snapshot
  screenshot [tabId] [--out <file.jpg>] [--full-page] [--chrome]
  click <tabId> <target> [--native]
  fill <tabId> <target> <text>
  diagnose                  Run connection and interaction checks
  read [tabId]              Extract clean Markdown text from tab
  console [tabId]           Read tab console logs & JS errors
  network [tabId]           Read tab HTTP/HTTPS & X-Ray JSON logs
  close-space <spaceId>     Close an AI Task Space
  run [--file <path>]       Run a multi-step async JS script (reads stdin if no --file)
`)
    return
  }

  if (cmd === 'diagnose') {
    const conn = resolveConnection()
    const res = await fetch(conn.baseUrl + '/api/diagnose', {
      method: 'POST', headers: { Authorization: 'Bearer ' + conn.token }, signal: AbortSignal.timeout(45000)
    })
    const report = await res.json()
    console.log(JSON.stringify(report))
    if (!res.ok || !report.ok) process.exitCode = 1
    return
  }
  if (cmd === 'screenshot') {
    const index = rest.findIndex(arg => ['--out', '--output', '-o'].includes(arg))
    const tabId = rest[0]?.startsWith('-') ? undefined : rest[0]
    const output = index >= 0 ? rest[index + 1] : tabId && rest[1] && !rest[1].startsWith('-') ? rest[1] : undefined
    if (index >= 0 && (!output || output.startsWith('-'))) throw new Error('缺少截图保存路径')
    const result = await rpcCall('lucent_screenshot', {
      tabId, save: true, savePath: output ? resolve(output) : undefined,
      fullPage: rest.includes('--full-page'), chrome: rest.includes('--chrome')
    })
    const block = result.content.find(c => c.type === 'image')
    const bytes = Buffer.from(block.data, 'base64')
    if (bytes.readUInt16BE() !== 0xffd8 || !result.data.width || !result.data.height) throw Error('Invalid JPEG')
    const path = result.data?.savePath
    if (!path) throw new Error('浏览器未确认保存截图')
    console.log(JSON.stringify({ ...result.data, path, bytes: result.data.savedBytes ?? bytes.length,
      mimeType: /\.png$/i.test(path) ? 'image/png' : 'image/jpeg' }))
    return
  }
  if (cmd === 'click' || cmd === 'fill') {
    const [tabId, target, value] = rest
    if (!target || (cmd === 'fill' && value === undefined)) throw Error('Missing tabId, target or value')
    const result = await rpcCall('lucent_' + cmd, { tabId, target, value, nativeMouse: rest.includes('--native') })
    console.log(JSON.stringify(result.data ?? result.summary))
    return
  }
  if (cmd === 'status') {
    const conn = resolveConnection()
    const resp = await fetch(`${conn.baseUrl}/api/health`, {
      headers: { Authorization: `Bearer ${conn.token}` }
    })
    console.log(JSON.stringify(await resp.json(), null, 2))
    return
  }

  if (cmd === 'spaces') {
    console.log(JSON.stringify(await sdk.listSpaces(), null, 2))
    return
  }

  if (cmd === 'tabs') {
    console.log(JSON.stringify(await sdk.listTabs(rest[0]), null, 2))
    return
  }

  if (cmd === 'open') {
    const url = rest[0]
    if (!url) throw new Error('Usage: lucent-cli.mjs open <url> [spaceName]')
    const spaceName = rest[1]
    if (spaceName) {
      console.log(JSON.stringify(await sdk.useOrCreateTaskSpace(spaceName, { url }), null, 2))
    } else {
      console.log(JSON.stringify(await sdk.openTab(url), null, 2))
    }
    return
  }

  if (cmd === 'snapshot') {
    console.log(await sdk.snapshot(rest[0]))
    return
  }

  if (cmd === 'read') {
    console.log(await sdk.readPage(rest[0]))
    return
  }

  if (cmd === 'console') {
    console.log(JSON.stringify(await sdk.consoleLogs(rest[0]), null, 2))
    return
  }

  if (cmd === 'network') {
    console.log(JSON.stringify(await sdk.networkLogs(rest[0]), null, 2))
    return
  }

  if (cmd === 'close-space') {
    if (!rest[0]) throw new Error('Usage: lucent-cli.mjs close-space <spaceId>')
    console.log(JSON.stringify(await sdk.completeTaskSpace(rest[0]), null, 2))
    return
  }

  if (cmd === 'run') {
    let code = ''
    const fileIdx = rest.indexOf('--file')
    if (fileIdx !== -1 && rest[fileIdx + 1]) {
      code = readFileSync(rest[fileIdx + 1], 'utf-8')
    } else if (rest[0] && rest[0] !== '-' && existsSync(rest[0])) {
      code = readFileSync(rest[0], 'utf-8')
    } else {
      code = await readStdin()
    }
    if (!code.trim()) {
      throw new Error('No JavaScript workflow provided on stdin or --file.')
    }
    const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor
    const runner = new AsyncFunction('lucent', 'ego', code)
    const result = await runner(sdk, sdk)
    if (result !== undefined) {
      console.log(typeof result === 'string' ? result : JSON.stringify(result, null, 2))
    }
    return
  }

  throw new Error(`Unknown command: ${cmd}. Run "node lucent-cli.mjs help".`)
}

main().catch((err) => {
  process.stderr.write(`[lucent-cli] ${err instanceof Error ? err.message : String(err)}\n`)
  process.exit(1)
})
