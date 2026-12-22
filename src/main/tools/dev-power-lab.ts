import { app, type WebContents } from 'electron'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs'
import { dirname, join } from 'path'
import type {
  ApiLabReplayRequest,
  ApiLabReplayResponse,
  ApiMockRule,
  DeviceEmulationConfig
} from '@shared/types'
import { lucentFetch } from '@main/ai/llm-client'

/**
 * Combines:
 * - #13 X-Ray API Lab (live HTTP replay, cURL export, CDP Fetch.enable local JSON Mock rules)
 * - #14 Multi-Device Responsive Emulation Lab (CDP Emulation.setDeviceMetricsOverride + network throttling + UA)
 * - #16 Live FX rates cache for Raycast-grade Super Command Palette
 */
export class DevPowerLab {
  private mockFilePath: string
  private mocks: ApiMockRule[]
  private hookedDebuggerWcIds = new Set<number>()
  private fxCache: { fetchedAt: number; rates: Record<string, number> } = {
    fetchedAt: 0,
    rates: {
      USD: 1,
      CNY: 7.24,
      RMB: 7.24,
      EUR: 0.92,
      GBP: 0.79,
      JPY: 151.5,
      HKD: 7.78,
      TWD: 32.3,
      KRW: 1385,
      SGD: 1.34,
      AUD: 1.53,
      CAD: 1.39
    }
  }

  constructor() {
    this.mockFilePath = join(app.getPath('userData'), 'lucent-api-mocks.json')
    this.mocks = this.loadMocks()
  }

  private loadMocks(): ApiMockRule[] {
    try {
      if (!existsSync(this.mockFilePath)) return []
      const parsed = JSON.parse(readFileSync(this.mockFilePath, 'utf-8'))
      return Array.isArray(parsed) ? (parsed as ApiMockRule[]) : []
    } catch {
      return []
    }
  }

  private saveMocks(): void {
    try {
      mkdirSync(dirname(this.mockFilePath), { recursive: true })
      writeFileSync(this.mockFilePath, JSON.stringify(this.mocks, null, 2), 'utf-8')
    } catch {
      // Ignore
    }
  }

  // ==================== #13 X-Ray API Lab ====================
  async replayRequest(req: ApiLabReplayRequest): Promise<ApiLabReplayResponse> {
    const start = Date.now()
    try {
      const method = (req.method || 'GET').toUpperCase()
      const headers: Record<string, string> = {}
      for (const [k, v] of Object.entries(req.headers || {})) {
        if (k.trim() && v !== undefined) headers[k.trim()] = String(v)
      }
      const res = await lucentFetch(req.url.trim(), {
        method,
        headers,
        body: method !== 'GET' && method !== 'HEAD' && req.body ? req.body : undefined,
        timeoutMs: 30_000
      })
      const rawBody = await res.text()
      let prettyBody = rawBody
      try {
        prettyBody = JSON.stringify(JSON.parse(rawBody), null, 2)
      } catch {
        // Keep plain text
      }
      const resHeaders: Record<string, string> = {}
      res.headers.forEach((v, k) => {
        resHeaders[k] = v
      })
      return {
        ok: res.ok,
        status: res.status,
        statusText: res.statusText,
        durationMs: Date.now() - start,
        headers: resHeaders,
        body: prettyBody.slice(0, 120_000)
      }
    } catch (err) {
      return {
        ok: false,
        status: 0,
        statusText: 'Network Error',
        durationMs: Date.now() - start,
        headers: {},
        body: '',
        error: err instanceof Error ? err.message : String(err)
      }
    }
  }

  listMocks(): ApiMockRule[] {
    return this.mocks.map((m) => ({ ...m }))
  }

  upsertMock(input: Omit<ApiMockRule, 'id' | 'hitCount'> & { id?: string }): ApiMockRule {
    const existing = input.id ? this.mocks.find((m) => m.id === input.id) : undefined
    if (existing) {
      existing.name = input.name.trim() || existing.name
      existing.urlPattern = input.urlPattern.trim()
      existing.status = Number(input.status) || 200
      existing.contentType = input.contentType.trim() || 'application/json'
      existing.body = input.body
      existing.enabled = input.enabled
      this.saveMocks()
      return { ...existing }
    }
    const created: ApiMockRule = {
      id: `mock-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
      name: input.name.trim() || input.urlPattern.slice(0, 28),
      urlPattern: input.urlPattern.trim(),
      status: Number(input.status) || 200,
      contentType: input.contentType.trim() || 'application/json',
      body: input.body || '{"mocked": true}',
      enabled: input.enabled !== false,
      hitCount: 0
    }
    this.mocks.unshift(created)
    this.saveMocks()
    return { ...created }
  }

  toggleMock(id: string): ApiMockRule[] {
    const m = this.mocks.find((x) => x.id === id)
    if (m) {
      m.enabled = !m.enabled
      this.saveMocks()
    }
    return this.listMocks()
  }

  deleteMock(id: string): ApiMockRule[] {
    this.mocks = this.mocks.filter((x) => x.id !== id)
    this.saveMocks()
    return this.listMocks()
  }

  /**
   * Attaches CDP Fetch.enable on target WebContents whenever at least 1 Mock rule is enabled.
   */
  async syncMocksToWebContents(wc: WebContents): Promise<void> {
    if (wc.isDestroyed()) return
    const activeMocks = this.mocks.filter((m) => m.enabled && m.urlPattern.trim())
    if (activeMocks.length === 0) {
      if (this.hookedDebuggerWcIds.has(wc.id) && wc.debugger.isAttached()) {
        await wc.debugger.sendCommand('Fetch.disable').catch(() => {})
      }
      return
    }

    try {
      if (!wc.debugger.isAttached()) {
        wc.debugger.attach('1.3')
      }
      if (!this.hookedDebuggerWcIds.has(wc.id)) {
        this.hookedDebuggerWcIds.add(wc.id)
        wc.once('destroyed', () => this.hookedDebuggerWcIds.delete(wc.id))
        wc.debugger.on('message', (_ev, method, params) => {
          if (method !== 'Fetch.requestPaused' || wc.isDestroyed()) return
          const reqId = String(params?.requestId || '')
          const reqUrl = String(params?.request?.url || '')
          const matched = this.mocks.find(
            (m) => m.enabled && m.urlPattern && reqUrl.toLowerCase().includes(m.urlPattern.toLowerCase())
          )
          if (matched) {
            matched.hitCount += 1
            void wc.debugger
              .sendCommand('Fetch.fulfillRequest', {
                requestId: reqId,
                responseCode: matched.status || 200,
                responseHeaders: [
                  { name: 'Content-Type', value: matched.contentType || 'application/json; charset=utf-8' },
                  { name: 'Access-Control-Allow-Origin', value: '*' },
                  { name: 'X-Lucent-Mocked', value: matched.name }
                ],
                body: Buffer.from(matched.body || '', 'utf-8').toString('base64')
              })
              .catch(() => {})
          } else {
            void wc.debugger
              .sendCommand('Fetch.continueRequest', { requestId: reqId })
              .catch(() => {})
          }
        })
      }

      await wc.debugger.sendCommand('Fetch.enable', {
        patterns: activeMocks.map((m) => ({
          urlPattern: m.urlPattern.includes('*') ? m.urlPattern : `*${m.urlPattern}*`
        }))
      })
    } catch {
      // Ignore CDP conflicts
    }
  }

  // ==================== #14 Multi-Device Responsive Emulation Lab ====================
  private readonly deviceUpdates = new WeakMap<WebContents, Promise<boolean>>()

  private async queueDeviceUpdate(wc: WebContents, update: () => Promise<boolean>): Promise<boolean> {
    // A reset must not be overtaken by the remaining commands of a previous preset.
    const previous = this.deviceUpdates.get(wc) ?? Promise.resolve()
    const pending = previous.then(() => wc.isDestroyed() ? false : update()).catch(() => false)
    this.deviceUpdates.set(wc, pending)
    try {
      return await pending
    } finally {
      if (this.deviceUpdates.get(wc) === pending) this.deviceUpdates.delete(wc)
    }
  }

  applyDeviceEmulation(wc: WebContents, cfg: DeviceEmulationConfig): Promise<boolean> {
    return this.queueDeviceUpdate(wc, async () => {
      if (!wc.debugger.isAttached()) wc.debugger.attach('1.3')
      await wc.debugger.sendCommand('Emulation.setDeviceMetricsOverride', {
        width: Math.max(280, Math.round(cfg.width)),
        height: Math.max(320, Math.round(cfg.height)),
        deviceScaleFactor: cfg.deviceScaleFactor || 2,
        mobile: Boolean(cfg.mobile)
      })
      await wc.debugger.sendCommand('Network.enable')
      if (cfg.networkProfile === 'offline') {
        await wc.debugger.sendCommand('Network.emulateNetworkConditions', {
          offline: true,
          latency: 0,
          downloadThroughput: 0,
          uploadThroughput: 0
        })
      } else if (cfg.networkProfile === 'slow-3g') {
        await wc.debugger.sendCommand('Network.emulateNetworkConditions', {
          offline: false,
          latency: 400,
          downloadThroughput: (400 * 1024) / 8,
          uploadThroughput: (400 * 1024) / 8
        })
      } else if (cfg.networkProfile === 'fast-3g') {
        await wc.debugger.sendCommand('Network.emulateNetworkConditions', {
          offline: false,
          latency: 150,
          downloadThroughput: (1.6 * 1024 * 1024) / 8,
          uploadThroughput: (750 * 1024) / 8
        })
      } else {
        await wc.debugger.sendCommand('Network.emulateNetworkConditions', {
          offline: false,
          latency: 0,
          downloadThroughput: -1,
          uploadThroughput: -1
        })
      }
      // An empty override restores Chromium's native UA when leaving a mobile preset.
      await wc.debugger.sendCommand('Emulation.setUserAgentOverride', {
        userAgent: cfg.userAgent?.trim() ?? ''
      })
      return true
    })
  }

  resetDeviceEmulation(wc: WebContents): Promise<boolean> {
    return this.queueDeviceUpdate(wc, async () => {
      if (!wc.debugger.isAttached()) return true
      const results = await Promise.allSettled([
        wc.debugger.sendCommand('Emulation.setUserAgentOverride', { userAgent: '' }),
        wc.debugger.sendCommand('Emulation.clearDeviceMetricsOverride'),
        wc.debugger.sendCommand('Network.emulateNetworkConditions', {
          offline: false,
          latency: 0,
          downloadThroughput: -1,
          uploadThroughput: -1
        })
      ])
      return results.every(result => result.status === 'fulfilled')
    })
  }

  // ==================== #16 Live FX Rates for Super Command Palette ====================
  async getFxRates(): Promise<Record<string, number>> {
    const now = Date.now()
    if (now - this.fxCache.fetchedAt < 6 * 3600_000) {
      return { ...this.fxCache.rates }
    }
    try {
      const res = await lucentFetch('https://open.er-api.com/v6/latest/USD', { timeoutMs: 6000 })
      if (res.ok) {
        const json = (await res.json()) as { rates?: Record<string, number> }
        if (json.rates && typeof json.rates.CNY === 'number') {
          this.fxCache = {
            fetchedAt: now,
            rates: { ...json.rates, RMB: json.rates.CNY }
          }
        }
      }
    } catch {
      // Keep crisp cached fallback rates
    }
    return { ...this.fxCache.rates }
  }
}
