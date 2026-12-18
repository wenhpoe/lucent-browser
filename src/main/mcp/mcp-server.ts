import { randomUUID, timingSafeEqual } from 'crypto'
import { app } from 'electron'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'fs'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'http'
import { homedir } from 'os'
import { dirname, join, resolve } from 'path'
import type { McpActivityItem, McpServerStatus } from '@shared/types'
import type { WindowRegistry } from '@main/window/window-registry'
import { LucentAgentRuntime, MCP_TOOL_DEFINITIONS } from './agent-runtime'
import { runDiagnostics } from './diagnostics'
import type { McpDiagnostics } from '@shared/types'

const MAX_BODY_BYTES = 2 * 1024 * 1024
const MAX_ACTIVITY_ITEMS = 30
const SUPPORTED_PROTOCOL_VERSIONS = ['2025-03-26', '2024-11-05']

interface JsonRpcRequest {
  jsonrpc?: string
  id?: string | number | null
  method?: string
  params?: Record<string, unknown>
}

function timingSafeStrEqual(a: string, b: string): boolean {
  const ba = Buffer.from(a, 'utf8')
  const bb = Buffer.from(b, 'utf8')
  if (ba.length !== bb.length) return false
  return timingSafeEqual(ba, bb)
}

function isAllowedOrigin(origin: string | undefined): boolean {
  if (!origin) return true
  try {
    const u = new URL(origin)
    return u.hostname === '127.0.0.1' || u.hostname === 'localhost' || u.hostname === '[::1]'
  } catch {
    return false
  }
}

function resolveMcpAssetsDir(): string {
  // Supports Windows release (<exeDir>/mcp), macOS .app (<Resources>/mcp & <Resources>/app/mcp), and dev
  const appPath = app.getAppPath()
  const candidates = [
    join(dirname(process.execPath), 'mcp'),
    join(dirname(appPath), 'mcp'),
    join(appPath, 'mcp'),
    resolve(appPath, '..', '..', 'mcp'),
    resolve(__dirname, '..', '..', 'mcp')
  ]
  for (const dir of candidates) {
    if (existsSync(join(dir, 'lucent-mcp.mjs'))) {
      return dir
    }
  }
  return join(appPath, 'mcp')
}

export class LucentMcpServer {
  private claims = new Map<string, LucentAgentRuntime>()
  private server: Server | null = null
  private runtime: LucentAgentRuntime
  private sessions = new Map<string, LucentAgentRuntime>()
  private sockets = new Set<import('node:net').Socket>()
  private lastDiagnostics?: McpDiagnostics
  private pendingDiagnostics?: Promise<McpDiagnostics>

  diagnose(): Promise<McpDiagnostics> {
    this.pendingDiagnostics ??= runDiagnostics(this.registry, this.getStatus(), this.connectionFilePath)
      .then(result => {
        this.lastDiagnostics = result
        this.emitStatus()
        return result
      }).finally(() => { this.pendingDiagnostics = undefined })
    return this.pendingDiagnostics
  }

  getAvailableTools() {
    const cfg = this.registry.services.settings.get().mcp
    return MCP_TOOL_DEFINITIONS.filter(({ name }) => {
      if (!this.registry.services.files && ['lucent_download', 'lucent_storage_plan', 'lucent_software'].includes(name)) return false
      if (!cfg.exposeXRayAndConsole && ['lucent_console_logs', 'lucent_network_logs'].includes(name)) return false
      if (cfg.exposeMemoryAndBookmarks === false && ['lucent_search_memory', 'lucent_bookmarks'].includes(name)) return false
      return true
    })
  }
  private running = false
  private boundPort = 0
  private lastError: string | undefined
  private totalCalls = 0
  private lastCallAt: number | null = null
  private recentActivity: McpActivityItem[] = []
  private connectionFilePath: string
  private onStatusChange?: (status: McpServerStatus) => void

  constructor(
    private registry: WindowRegistry,
    onStatusChange?: (status: McpServerStatus) => void
  ) {
    this.runtime = new LucentAgentRuntime(registry, false, this.claims)
    this.onStatusChange = onStatusChange
    this.connectionFilePath = join(app.getPath('userData'), 'mcp-connection.json')
  }

  private emitStatus(): void {
    this.onStatusChange?.(this.getStatus())
  }

  private getAssetsPaths(): {
    stdioBridgePath: string
    cliPath: string
    skillSourcePath: string
    skillInstalledPath: string
    skillInstalled: boolean
  } {
    const mcpDir = resolveMcpAssetsDir()
    const stdioBridgePath = join(mcpDir, 'lucent-mcp.mjs')
    const cliPath = join(mcpDir, 'lucent-cli.mjs')
    const skillSourcePath = join(mcpDir, 'skill', 'SKILL.md')
    const skillInstalledPath = join(homedir(), '.agents', 'skills', 'lucent-browser', 'SKILL.md')
    return {
      stdioBridgePath,
      cliPath,
      skillSourcePath,
      skillInstalledPath,
      skillInstalled: existsSync(skillInstalledPath)
    }
  }

  getStatus(): McpServerStatus {
    const cfg = this.registry.services.settings.get().mcp
    const port = this.running ? this.boundPort : cfg.port
    const assets = this.getAssetsPaths()
    const activeAiSpaces = this.registry
      .getAll()
      .reduce((sum, m) => sum + m.listAiTaskSpaceIds().length, 0)
    return {
      running: this.running,
      definedToolCount: MCP_TOOL_DEFINITIONS.length,
      availableToolCount: this.getAvailableTools().length,
      clientState: this.lastCallAt && Date.now() - this.lastCallAt < 60_000 ? 'recent' : this.sessions.size ? 'connected' : 'idle',
      lastDiagnostics: this.lastDiagnostics,
      lastError: this.lastError ?? this.recentActivity.find(item => item.status === 'error')?.summary,
      enabled: cfg.enabled,
      host: '127.0.0.1',
      port,
      endpointUrl: `http://127.0.0.1:${port}/mcp`,
      token: cfg.token,
      activeAiSpaces,
      totalCalls: this.totalCalls,
      lastCallAt: this.lastCallAt,
      error: this.lastError,
      ...assets,
      recentActivity: [...this.recentActivity]
    }
  }

  clearActivity(): McpServerStatus {
    this.recentActivity = []
    this.emitStatus()
    return this.getStatus()
  }

  installAgentSkill(): { ok: boolean; path: string; message: string } {
    const assets = this.getAssetsPaths()
    try {
      let template = ''
      if (existsSync(assets.skillSourcePath)) {
        template = readFileSync(assets.skillSourcePath, 'utf-8')
      } else {
        template = `---\nname: lucent-browser\ndescription: Control Lucent Browser via MCP or Code-Driven CLI in isolated background AI Task Spaces.\n---\n\n# Lucent Browser Skill\n\nUse \`node "${assets.cliPath}" run\` or connect MCP \`node "${assets.stdioBridgePath}"\`.\n`
      }
      const rendered = template
        .replace(/\{\{LUCENT_CLI_PATH\}\}/g, assets.cliPath.replace(/\\/g, '/'))
        .replace(/\{\{LUCENT_MCP_PATH\}\}/g, assets.stdioBridgePath.replace(/\\/g, '/'))
        .replace(/\{\{LUCENT_CONN_PATH\}\}/g, this.connectionFilePath.replace(/\\/g, '/'))

      mkdirSync(dirname(assets.skillInstalledPath), { recursive: true })
      writeFileSync(assets.skillInstalledPath, rendered, 'utf-8')
      this.emitStatus()
      return {
        ok: true,
        path: assets.skillInstalledPath,
        message: `已安装 Agent Skill 至 ${assets.skillInstalledPath}`
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      return { ok: false, path: assets.skillInstalledPath, message: `安装 Skill 失败: ${msg}` }
    }
  }

  private settingsQueue: Promise<unknown> = Promise.resolve()

  syncWithSettings(): Promise<McpServerStatus> {
    const apply = () => this.applySettings()
    const next = this.settingsQueue.then(apply, apply)
    this.settingsQueue = next
    return next
  }

  private async applySettings(): Promise<McpServerStatus> {
    const cfg = this.registry.services.settings.get().mcp
    if (!cfg.enabled) {
      await this.stop()
      return this.getStatus()
    }
    if (this.running && this.boundPort === cfg.port) {
      this.writeConnectionFile()
      this.emitStatus()
      return this.getStatus()
    }
    await this.stop()
    await this.start(cfg.port)
    return this.getStatus()
  }

  async start(preferredPort?: number): Promise<void> {
    const cfg = this.registry.services.settings.get().mcp
    if (!cfg.enabled) return
    if (this.server) await this.stop()

    const port = preferredPort ?? cfg.port ?? 19388
    this.lastError = undefined

    const srv = createServer((req, res) => {
      void this.handleHttpRequest(req, res)
    })
    srv.on('connection', socket => {
      this.sockets.add(socket)
      socket.once('close', () => this.sockets.delete(socket))
    })
    srv.keepAliveTimeout = 65_000
    srv.headersTimeout = 66_000

    try {
      await new Promise<void>((resolveStart, rejectStart) => {
        const onError = (err: NodeJS.ErrnoException): void => {
          srv.removeListener('listening', onListening)
          rejectStart(err)
        }
        const onListening = (): void => {
          srv.removeListener('error', onError)
          resolveStart()
        }
        srv.once('error', onError)
        srv.once('listening', onListening)
        srv.listen(port, '127.0.0.1')
      })

      const addr = srv.address()
      this.server = srv
      this.running = true
      this.boundPort = typeof addr === 'object' && addr ? addr.port : port
      this.writeConnectionFile()
      this.emitStatus()
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      this.lastError = `端口 127.0.0.1:${port} 启动失败: ${msg}`
      this.server = null
      this.boundPort = 0
      this.running = false
      try {
        srv.close()
      } catch {
        // Ignore
      }
      this.emitStatus()
    }
  }

  async stop(): Promise<void> {
    const srv = this.server
    this.server = null
    this.running = false
    this.boundPort = 0
    for (const instance of this.sessions.values()) instance.disconnect()
    this.sessions.clear()
    this.runtime.disconnect()
    this.claims.clear()
    this.runtime = new LucentAgentRuntime(this.registry, false, this.claims)
    if (srv) {
      const closed = new Promise<void>((resolve, reject) => {
        srv.close(error => error ? reject(error) : resolve())
      })
      srv.closeAllConnections()
      for (const socket of this.sockets) socket.destroy()
      await closed
    }
    this.removeConnectionFile()
    this.emitStatus()
  }

  private writeConnectionFile(): void {
    try {
      const cfg = this.registry.services.settings.get().mcp
      const payload = {
        host: '127.0.0.1',
        port: this.boundPort,
        url: `http://127.0.0.1:${this.boundPort}`,
        mcpEndpoint: `http://127.0.0.1:${this.boundPort}/mcp`,
        rpcEndpoint: `http://127.0.0.1:${this.boundPort}/api/call`,
        token: cfg.token,
        pid: process.pid,
        tools: this.getAvailableTools().map(tool => tool.name),
        startedAt: Date.now()
      }
      mkdirSync(dirname(this.connectionFilePath), { recursive: true })
      writeFileSync(this.connectionFilePath, JSON.stringify(payload, null, 2), {
        encoding: 'utf-8',
        mode: 0o600
      })
    } catch (error) {
      this.lastError = '无法保存 MCP 自动发现文件'
      throw error
    }
  }

  private removeConnectionFile(): void {
    try {
      if (existsSync(this.connectionFilePath)) {
        const cur = JSON.parse(readFileSync(this.connectionFilePath, 'utf-8')) as { pid?: number }
        // Only remove if owned by our process
        if (!cur.pid || cur.pid === process.pid) {
          rmSync(this.connectionFilePath, { force: true })
        }
      }
    } catch (error) {
      this.lastError = '无法清理 MCP 自动发现文件'
      throw error
    }
  }

  private isAuthorized(req: IncomingMessage): boolean {
    const cfg = this.registry.services.settings.get().mcp
    const expected = cfg.token
    if (!expected) return false
    const auth = req.headers.authorization || ''
    if (auth.startsWith('Bearer ')) {
      const provided = auth.slice(7).trim()
      if (timingSafeStrEqual(provided, expected)) return true
    }
    const headerToken = req.headers['x-lucent-token']
    if (typeof headerToken === 'string' && timingSafeStrEqual(headerToken.trim(), expected)) {
      return true
    }
    return false
  }

  private readJsonBody(req: IncomingMessage): Promise<unknown> {
    return new Promise((resolveBody, rejectBody) => {
      const chunks: Buffer[] = []
      let total = 0
      req.on('data', (chunk: Buffer) => {
        total += chunk.length
        if (total > MAX_BODY_BYTES) {
          rejectBody(new Error('Request payload too large'))
          req.destroy()
          return
        }
        chunks.push(chunk)
      })
      req.on('end', () => {
        const raw = Buffer.concat(chunks).toString('utf8').trim()
        if (!raw) {
          resolveBody({})
          return
        }
        try {
          resolveBody(JSON.parse(raw))
        } catch {
          rejectBody(new Error('Invalid JSON body'))
        }
      })
      req.on('error', rejectBody)
    })
  }

  private sendJson(
    res: ServerResponse,
    statusCode: number,
    body: unknown,
    extraHeaders?: Record<string, string>
  ): void {
    const text = JSON.stringify(body)
    res.writeHead(statusCode, {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      ...(extraHeaders ?? {})
    })
    res.end(text)
  }

  private recordActivity(item: Omit<McpActivityItem, 'id' | 'timestamp'>): void {
    this.totalCalls++
    this.lastCallAt = Date.now()
    this.recentActivity.unshift({
      id: `act-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: this.lastCallAt,
      ...item
    })
    if (this.recentActivity.length > MAX_ACTIVITY_ITEMS) {
      this.recentActivity.length = MAX_ACTIVITY_ITEMS
    }
    this.emitStatus()
  }

  private async invokeToolTracked(
    toolName: string,
    args: Record<string, unknown>,
    runtime = this.runtime
  ) {
    const start = Date.now()
    const res = await runtime.executeTool(toolName, args)
    const durationMs = Date.now() - start
    this.recordActivity({
      tool: toolName,
      summary: res.summary,
      status: res.status ?? (res.isError ? 'error' : 'ok'),
      durationMs,
      spaceId: res.spaceId,
      tabId: res.tabId
    })
    return res
  }

  private async handleMcpRpcMessage(
    msg: JsonRpcRequest, sid?: string
  ): Promise<{ response: Record<string, unknown> | null; sessionId?: string }> {
    const method = msg.method || ''
    const hasId = msg.id !== undefined && msg.id !== null

    if (method === 'notifications/initialized' || method.startsWith('notifications/')) {
      return { response: null }
    }

    if (method === 'ping') {
      return {
        response: hasId ? { jsonrpc: '2.0', id: msg.id, result: {} } : null
      }
    }

    if (method === 'initialize') {
      const requested = typeof msg.params?.protocolVersion === 'string' ? msg.params.protocolVersion : ''
      const protocolVersion = SUPPORTED_PROTOCOL_VERSIONS.includes(requested)
        ? requested
        : SUPPORTED_PROTOCOL_VERSIONS[0]
      const sessionId = randomUUID()
      this.sessions.set(sessionId, new LucentAgentRuntime(this.registry, false, this.claims))
      return {
        sessionId,
        response: {
          jsonrpc: '2.0',
          id: msg.id ?? null,
          result: {
            protocolVersion,
            capabilities: {
              tools: { listChanged: true },
              resources: { listChanged: false }
            },
            serverInfo: {
              name: 'lucent-browser-mcp',
              version: app.getVersion()
            },
            instructions:
              'Lucent Browser MCP Server (Ego-Lite style background Task Spaces + Real Sessions + @N Semantic Snapshots + X-Ray Network & Console inspection). Prefer lucent_use_or_create_task_space and lucent_snapshot / lucent_run_script to operate in the background without stealing user focus.'
          }
        }
      }
    }

    if (method === 'tools/list') {
      const tools = this.getAvailableTools()
      return {
        response: {
          jsonrpc: '2.0',
          id: msg.id ?? null,
          result: { tools }
        }
      }
    }

    if (method === 'tools/call') {
      const toolName = String(msg.params?.name || '')
      const toolArgs =
        msg.params?.arguments && typeof msg.params.arguments === 'object'
          ? (msg.params.arguments as Record<string, unknown>)
          : {}
      const res = await this.invokeToolTracked(toolName, toolArgs, sid ? this.sessions.get(sid) : this.runtime)
      return {
        response: {
          jsonrpc: '2.0',
          id: msg.id ?? null,
          result: {
            content: res.content,
            isError: Boolean(res.isError),
            ...(res.data && typeof res.data === 'object' && !Array.isArray(res.data) ? { structuredContent: res.data } : {})
          }
        }
      }
    }

    if (method === 'resources/list') {
      return {
        response: {
          jsonrpc: '2.0',
          id: msg.id ?? null,
          result: {
            resources: [
              {
                uri: 'lucent://spaces',
                name: 'Lucent Browser Spaces',
                description: 'Live snapshot of all browser Spaces and AI Task Spaces.',
                mimeType: 'application/json'
              },
              {
                uri: 'lucent://tabs',
                name: 'Lucent Browser Tabs',
                description: 'Live list of accessible browser tabs.',
                mimeType: 'application/json'
              }
            ]
          }
        }
      }
    }

    if (method === 'resources/read') {
      const uri = String(msg.params?.uri || '')
      const tool = uri === 'lucent://spaces' ? 'lucent_list_spaces' : uri === 'lucent://tabs' ? 'lucent_list_tabs' : ''
      if (!tool) {
        return {
          response: {
            jsonrpc: '2.0',
            id: msg.id ?? null,
            error: { code: -32602, message: `Unknown resource URI: ${uri}` }
          }
        }
      }
      const res = await this.invokeToolTracked(tool, {}, sid ? this.sessions.get(sid) : this.runtime)
      const txt = res.content[0]?.type === 'text' ? res.content[0].text : '{}'
      return {
        response: {
          jsonrpc: '2.0',
          id: msg.id ?? null,
          result: {
            contents: [{ uri, mimeType: 'application/json', text: txt }]
          }
        }
      }
    }

    if (!hasId) return { response: null }
    return {
      response: {
        jsonrpc: '2.0',
        id: msg.id ?? null,
        error: { code: -32601, message: `Method not found: ${method}` }
      }
    }
  }

  private async handleHttpRequest(req: IncomingMessage, res: ServerResponse): Promise<void> {
    if (!isAllowedOrigin(req.headers.origin)) {
      this.sendJson(res, 403, { error: 'Forbidden origin' })
      return
    }

    const url = new URL(req.url || '/', `http://127.0.0.1:${this.boundPort || 19388}`)

    // Public unauthenticated health probe returns minimal boolean only (no secrets/data)
    if (req.method === 'GET' && url.pathname === '/health') {
      this.sendJson(res, 200, { ok: true, server: 'lucent-browser-mcp' })
      return
    }

    if (!this.isAuthorized(req)) {
      this.sendJson(res, 401, {
        error: 'Unauthorized. Provide Authorization: Bearer <token> from Lucent Settings -> MCP.'
      })
      return
    }

    if (req.method === 'GET' && url.pathname === '/api/health') {
      const st = this.getStatus()
      this.sendJson(res, 200, {
        ok: true,
        running: st.running,
        port: st.port,
        activeAiSpaces: st.activeAiSpaces,
        totalCalls: st.totalCalls
      })
      return
    }

    if (req.method === 'POST' && url.pathname === '/api/diagnose') {
      this.sendJson(res, 200, await this.diagnose())
      return
    }
    if (req.method === 'GET' && url.pathname === '/api/tools') {
      this.sendJson(res, 200, { tools: this.getAvailableTools() })
      return
    }

    // Fast JSON RPC for Ego-style CLI (`lucent-cli.mjs`)
    if (req.method === 'POST' && url.pathname === '/api/call') {
      try {
        const body = (await this.readJsonBody(req)) as {
          tool?: string
          args?: Record<string, unknown>
        }
        const toolName = String(body.tool || '')
        if (!toolName) {
          this.sendJson(res, 400, { ok: false, error: 'Missing tool name' })
          return
        }
        const out = await this.invokeToolTracked(toolName, body.args ?? {})
        this.sendJson(res, 200, {
          ok: !out.isError,
          summary: out.summary,
          content: out.content,
          data: out.data
        })
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err)
        this.sendJson(res, 400, { ok: false, error: msg })
      }
      return
    }

    // Standard MCP Streamable HTTP endpoint (/mcp)
    if (url.pathname === '/mcp') {
      if (req.method === 'DELETE') {
        const sid = req.headers['mcp-session-id']
        if (typeof sid === 'string') {
          this.sessions.get(sid)?.disconnect()
          this.sessions.delete(sid)
        }
        res.writeHead(204)
        res.end()
        return
      }
      if (req.method === 'GET') {
        // Optional SSE stream per MCP Streamable HTTP spec (keep lightweight idle stream)
        res.writeHead(200, {
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-cache',
          Connection: 'keep-alive'
        })
        res.write(': lucent-mcp-ready\n\n')
        const keepAlive = setInterval(() => {
          if (!res.writableEnded) res.write(': ping\n\n')
        }, 25_000)
        req.on('close', () => clearInterval(keepAlive))
        return
      }
      if (req.method === 'POST') {
        try {
          const sid = req.headers['mcp-session-id']?.toString()
          if (sid && !this.sessions.has(sid)) {
            this.sendJson(res, 404, { error: 'Session closed' })
            return
          }
          const payload = await this.readJsonBody(req)
          if (Array.isArray(payload)) {
            const replies: Record<string, unknown>[] = []
            let sessionId: string | undefined
            for (const item of payload as JsonRpcRequest[]) {
              const r = await this.handleMcpRpcMessage(item, sessionId ?? sid)
              if (r.sessionId) sessionId = r.sessionId
              if (r.response) replies.push(r.response)
            }
            if (replies.length === 0) {
              res.writeHead(202)
              res.end()
              return
            }
            this.sendJson(
              res,
              200,
              replies,
              sessionId ? { 'Mcp-Session-Id': sessionId } : undefined
            )
            return
          }

          const single = await this.handleMcpRpcMessage(payload as JsonRpcRequest, sid)
          if (!single.response) {
            res.writeHead(202)
            res.end()
            return
          }
          this.sendJson(
            res,
            200,
            single.response,
            single.sessionId ? { 'Mcp-Session-Id': single.sessionId } : undefined
          )
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err)
          this.sendJson(res, 400, {
            jsonrpc: '2.0',
            id: null,
            error: { code: -32700, message: msg }
          })
        }
        return
      }
    }

    this.sendJson(res, 404, { error: 'Not found' })
  }
}
