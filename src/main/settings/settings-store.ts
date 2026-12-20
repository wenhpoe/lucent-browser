import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'crypto'
import { app, safeStorage } from 'electron'
import { readJson, persistOrThrow } from '@main/storage/atomic-json-store'
import { hostname, userInfo } from 'os'
import { dirname, join } from 'path'
import {
  DEFAULT_SETTINGS,
  THEMES,
  DEFAULT_TOOLBAR_ITEMS,
  DEFAULT_UI_CUSTOMIZATION,
  type LucentSettings,
  type OmniboxControlId,
  type ToolbarItemConfig,
  type ToolbarItemId,
  type UiCustomizationSettings
} from '@shared/types'

import { normalizeGlass, switchThemeFinish } from '@shared/glass'

interface PersistedSettingsFile {
  version: 1
  encryptedKeys?: {
    deepseek?: string
    openai?: string
    mcpToken?: string
  }
  data: LucentSettings
}

function generateMcpToken(): string {
  return `luc_${randomBytes(24).toString('hex')}`
}

export class SettingsStore {
  private filePath: string
  private cached: LucentSettings
  private fallbackKey: Buffer
  private levelTimer?: ReturnType<typeof setTimeout>

  constructor() {
    const userData = app.getPath('userData')
    this.filePath = join(userData, 'lucent-settings.json')
    let userName = 'lucent-user'
    try {
      userName = userInfo().username || userName
    } catch {
      // Ignore restricted env
    }
    this.fallbackKey = scryptSync(
      `${userData}|${hostname()}|${userName}|lucent-settings-v1`,
      'lucent-settings-salt',
      32
    )
    this.cached = this.loadFromDisk()
  }

  private encryptSecret(plain: string): string | undefined {
    if (!plain) return undefined
    // Avoid blocking macOS Keychain authorization dialogs on ad-hoc signed bundles
    if (process.platform !== 'darwin') {
      try {
        if (safeStorage.isEncryptionAvailable()) {
          return safeStorage.encryptString(plain).toString('base64')
        }
      } catch {
        // Fall through to local AES-256-GCM encryption
      }
    }
    try {
      const iv = randomBytes(12)
      const cipher = createCipheriv('aes-256-gcm', this.fallbackKey, iv)
      const enc = Buffer.concat([cipher.update(Buffer.from(plain, 'utf8')), cipher.final()])
      const tag = cipher.getAuthTag()
      return `aes:${iv.toString('base64')}:${tag.toString('base64')}:${enc.toString('base64')}`
    } catch {
      return undefined
    }
  }

  private decryptSecret(encoded?: string): string {
    if (!encoded) return ''
    if (encoded.startsWith('aes:')) {
      try {
        const parts = encoded.slice(4).split(':')
        if (parts.length !== 3) return ''
        const decipher = createDecipheriv(
          'aes-256-gcm',
          this.fallbackKey,
          Buffer.from(parts[0], 'base64')
        )
        decipher.setAuthTag(Buffer.from(parts[1], 'base64'))
        const out = Buffer.concat([
          decipher.update(Buffer.from(parts[2], 'base64')),
          decipher.final()
        ])
        return out.toString('utf8')
      } catch {
        return ''
      }
    }
    if (process.platform === 'darwin') return ''
    try {
      if (safeStorage.isEncryptionAvailable()) {
        return safeStorage.decryptString(Buffer.from(encoded, 'base64'))
      }
    } catch {
      return ''
    }
    return ''
  }

  private normalizeUiSettings(
    rawUi: Partial<UiCustomizationSettings> | undefined,
    fallbackLayout: 'top' | 'vertical'
  ): UiCustomizationSettings {
    const validHeader = new Set(['single', 'dual', 'vertical'])
    const rawHeader = rawUi?.headerMode
    const headerMode =
      rawHeader && validHeader.has(rawHeader)
        ? rawHeader
        : fallbackLayout === 'vertical'
          ? 'vertical'
          : DEFAULT_UI_CUSTOMIZATION.headerMode

    const validIds = new Set<ToolbarItemId>(DEFAULT_TOOLBAR_ITEMS.map((i) => i.id))
    const seen = new Set<ToolbarItemId>()
    const normalizedItems: ToolbarItemConfig[] = []
    if (Array.isArray(rawUi?.toolbarItems)) {
      for (const item of rawUi.toolbarItems) {
        if (!item || !validIds.has(item.id) || seen.has(item.id)) continue
        const mode =
          item.mode === 'pinned' || item.mode === 'auto' || item.mode === 'menu'
            ? item.mode
            : 'menu'
        seen.add(item.id)
        normalizedItems.push({ id: item.id, mode })
      }
    }
    for (const def of DEFAULT_TOOLBAR_ITEMS) {
      if (!seen.has(def.id)) {
        normalizedItems.push({ ...def })
      }
    }

    const validOmnibox = new Set<OmniboxControlId>(['adblock', 'passwords', 'bookmark', 'zoom'])
    const omniboxControls = Array.isArray(rawUi?.omniboxControls)
      ? rawUi.omniboxControls.filter((c): c is OmniboxControlId => validOmnibox.has(c))
      : [...DEFAULT_UI_CUSTOMIZATION.omniboxControls]

    return {
      headerMode,
      ...normalizeGlass(rawUi ?? {}),
      cornerStyle: rawUi?.cornerStyle === 'soft' ? 'soft' : 'pill',
      omniboxStyle: rawUi?.omniboxStyle === 'always-wide' ? 'always-wide' : 'elastic',
      groupStyle:
        rawUi?.groupStyle === 'enamel-badge' || rawUi?.groupStyle === 'soft-pill'
          ? rawUi.groupStyle
          : 'minimal-rail',
      tabDensity:
        rawUi?.tabDensity === 'compact' || rawUi?.tabDensity === 'spacious'
          ? rawUi.tabDensity
          : 'balanced',
      tintPages: rawUi?.tintPages !== false,
      glassGlow: rawUi?.glassGlow !== false,
      timeLight: rawUi?.timeLight !== false,
      continueBrowsing: rawUi?.continueBrowsing !== false,
      weather: rawUi?.weather === true,
      agenda: rawUi?.agenda === true,
      tasks: rawUi?.tasks === true,
      showBrandMark: rawUi?.showBrandMark !== false,
      showSpacesButton: rawUi?.showSpacesButton !== false,
      showReloadButton: rawUi?.showReloadButton !== false,
      showTabCountBadge: rawUi?.showTabCountBadge !== false,
      omniboxControls,
      toolbarItems: normalizedItems,
      customPresets: Array.isArray(rawUi?.customPresets)
        ? rawUi.customPresets.filter(p => p?.config && typeof p.config === 'object').slice(0, 12)
          .map(p => ({ ...p, config: { ...p.config, ...normalizeGlass(p.config) } }))
        : []
    }
  }

  private mergeSettings(raw?: Partial<LucentSettings>): LucentSettings {
    const theme = raw?.theme && THEMES.includes(raw.theme) ? raw.theme : DEFAULT_SETTINGS.theme
    const rawLayout = raw?.layout === 'vertical' ? 'vertical' : 'top'
    const ui = this.normalizeUiSettings(raw?.ui, rawLayout)
    const layout = ui.headerMode === 'vertical' ? 'vertical' : 'top'
    return {
      theme,
      layout,
      readingSites: Array.isArray(raw?.readingSites) ? [...new Set(raw.readingSites.filter(host =>
        typeof host === 'string' && host.length <= 253 && /^[a-z0-9.:[\]-]+$/i.test(host)))].slice(-256) : [],
      searchEngine: raw?.searchEngine ?? DEFAULT_SETTINGS.searchEngine,
      defaultModel: raw?.defaultModel ?? DEFAULT_SETTINGS.defaultModel,
      browser: {
        ...DEFAULT_SETTINGS.browser,
        ...(raw?.browser ?? {})
      },
      proxy: {
        ...DEFAULT_SETTINGS.proxy,
        ...(raw?.proxy ?? {})
      },
      mcp: {
        enabled: raw?.mcp?.enabled !== false,
        port:
          typeof raw?.mcp?.port === 'number' &&
          Number.isFinite(raw.mcp.port) &&
          raw.mcp.port >= 1024 &&
          raw.mcp.port <= 65535
            ? Math.round(raw.mcp.port)
            : DEFAULT_SETTINGS.mcp.port,
        token: typeof raw?.mcp?.token === 'string' ? raw.mcp.token.trim() : '',
        allowPersonalTabs: raw?.mcp?.allowPersonalTabs !== false,
        exposeXRayAndConsole: raw?.mcp?.exposeXRayAndConsole !== false,
        notifyOnAttention: raw?.mcp?.notifyOnAttention !== false,
        sensitiveActionGuard: raw?.mcp?.sensitiveActionGuard !== false,
        exposeMemoryAndBookmarks: raw?.mcp?.exposeMemoryAndBookmarks !== false,
        fastBackgroundMode: raw?.mcp?.fastBackgroundMode !== false,
        sensitiveDomains: Array.isArray(raw?.mcp?.sensitiveDomains)
          ? raw.mcp.sensitiveDomains.filter((d): d is string => typeof d === 'string' && d.trim().length > 0).slice(0, 50)
          : []
      },
      updates: {
        autoCheck: raw?.updates?.autoCheck !== false,
        githubRepo:
          typeof raw?.updates?.githubRepo === 'string' && raw.updates.githubRepo.trim()
            ? raw.updates.githubRepo.trim()
            : DEFAULT_SETTINGS.updates.githubRepo,
        includePrerelease: Boolean(raw?.updates?.includePrerelease)
      },
      ui,
      performance: {
        ...DEFAULT_SETTINGS.performance,
        ...(raw?.performance ?? {}),
        graphicsMode:
          raw?.performance?.graphicsMode === 'gpu' ||
          raw?.performance?.graphicsMode === 'software' ||
          raw?.performance?.graphicsMode === 'auto'
            ? raw.performance.graphicsMode
            : DEFAULT_SETTINGS.performance.graphicsMode
      },
      deepseek: {
        ...DEFAULT_SETTINGS.deepseek,
        ...(raw?.deepseek ?? {})
      },
      openai: {
        ...DEFAULT_SETTINGS.openai,
        ...(raw?.openai ?? {})
      },
      embedding: {
        ...DEFAULT_SETTINGS.embedding,
        ...(raw?.embedding ?? {})
      }
    }
  }

  private loadFromDisk(): LucentSettings {
    try {
      const parsed = readJson<PersistedSettingsFile | null>(this.filePath, null)
      if (!parsed) {
        const fresh = this.mergeSettings()
        fresh.mcp.token = generateMcpToken()
        return fresh
      }

      const merged = this.mergeSettings(parsed.data)

      if (parsed.encryptedKeys?.deepseek) {
        merged.deepseek.apiKey = this.decryptSecret(parsed.encryptedKeys.deepseek)
      }
      if (parsed.encryptedKeys?.openai) {
        merged.openai.apiKey = this.decryptSecret(parsed.encryptedKeys.openai)
      }
      if (parsed.encryptedKeys?.mcpToken) {
        merged.mcp.token = this.decryptSecret(parsed.encryptedKeys.mcpToken)
      }
      if (!merged.mcp.token) {
        merged.mcp.token = generateMcpToken()
        // Persist newly generated token cleanly on next save or right away
        this.cached = merged
        try {
          this.save(merged)
        } catch {
          // Ignore write failures during read-only sandbox runs
        }
      }
      return merged
    } catch {
      const fresh = this.mergeSettings()
      fresh.mcp.token = generateMcpToken()
      return fresh
    }
  }

  // Resource interception runs once per request. Read only the current policy.
  getAdBlockPolicy(): { enabled: boolean; allowlist: readonly string[] } {
    const { adBlockEnabled, adBlockAllowlist } = this.cached.browser
    return { enabled: adBlockEnabled !== false, allowlist: adBlockAllowlist ?? [] }
  }

  readsImmersively(host: string): boolean {
    return this.cached.readingSites?.includes(host) ?? false
  }

  getWindowPreferences() {
    return {
      showBookmarksBar: Boolean(this.cached.browser.showBookmarksBar),
      graphicsMode: this.cached.performance?.graphicsMode
    }
  }

  get(): LucentSettings {
    return structuredClone(this.cached)
  }

  // Keep previews coherent across windows. Collapse a drag into one encrypted settings write.
  stageGlassLevel(field: 'glassOpacity' | 'glassBlur', value: number): boolean {
    if ((field !== 'glassOpacity' && field !== 'glassBlur') || !Number.isFinite(value)) return false
    const next = Math.round(Math.min(100, Math.max(0, value)))
    if (this.cached.ui[field] === next) return false
    this.cached.ui[field] = next
    clearTimeout(this.levelTimer)
    this.levelTimer = setTimeout(() => this.flushGlassLevels(), 220)
    return true
  }

  flushGlassLevels(): void {
    if (!this.levelTimer) return
    try {
      this.save(this.cached)
    } catch (error) {
      console.error('Failed to save glass settings', error)
    }
  }

  save(next: LucentSettings): LucentSettings {
    const merged = this.mergeSettings(next)
    if (this.cached && next.theme === merged.theme) {
      merged.ui = switchThemeFinish(merged.ui, this.cached.theme, merged.theme)
    }
    if (!merged.mcp.token) {
      merged.mcp.token = generateMcpToken()
    }
    const dataToWrite = structuredClone(merged)
    const encryptedKeys: PersistedSettingsFile['encryptedKeys'] = {}

    const encDeepSeek = this.encryptSecret(merged.deepseek.apiKey)
    if (encDeepSeek) {
      encryptedKeys.deepseek = encDeepSeek
      dataToWrite.deepseek.apiKey = ''
    }

    const encOpenAI = this.encryptSecret(merged.openai.apiKey)
    if (encOpenAI) {
      encryptedKeys.openai = encOpenAI
      dataToWrite.openai.apiKey = ''
    }

    const encMcpToken = this.encryptSecret(merged.mcp.token)
    if (encMcpToken) {
      encryptedKeys.mcpToken = encMcpToken
      dataToWrite.mcp.token = ''
    }

    const payload: PersistedSettingsFile = {
      version: 1,
      encryptedKeys,
      data: dataToWrite
    }

    persistOrThrow(this.filePath, payload)
    clearTimeout(this.levelTimer)
    this.levelTimer = undefined
    this.cached = merged
    return this.get()
  }

  rotateMcpToken(): LucentSettings {
    const cur = this.get()
    cur.mcp.token = generateMcpToken()
    return this.save(cur)
  }

  async testProvider(
    provider: 'deepseek' | 'openai' | 'ollama',
    settings: LucentSettings
  ): Promise<{ ok: boolean; message: string; latencyMs?: number }> {
    const start = Date.now()
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 10000)

    try {
      if (provider === 'ollama') {
        const base = settings.embedding.ollamaBaseUrl.replace(/\/+$/, '')
        const res = await fetch(`${base}/api/tags`, { signal: controller.signal })
        const latencyMs = Date.now() - start
        if (!res.ok) {
          return { ok: false, message: `HTTP ${res.status}: 无法连接本地 Ollama`, latencyMs }
        }
        const json = (await res.json()) as { models?: Array<{ name: string }> }
        const count = json.models?.length ?? 0
        return { ok: true, message: `连接成功（检测到 ${count} 个本地模型）`, latencyMs }
      }

      const cfg = provider === 'deepseek' ? settings.deepseek : settings.openai
      if (!cfg.apiKey.trim()) {
        return { ok: false, message: '请先填写 API Key' }
      }
      const base = cfg.baseUrl.replace(/\/+$/, '')
      const endpoint = base.endsWith('/v1') ? `${base}/models` : `${base}/models`

      const res = await fetch(endpoint, {
        headers: {
          Authorization: `Bearer ${cfg.apiKey.trim()}`
        },
        signal: controller.signal
      })
      const latencyMs = Date.now() - start
      if (res.ok) {
        return { ok: true, message: '连接成功，鉴权有效', latencyMs }
      }
      const errText = (await res.text()).slice(0, 160)
      return {
        ok: false,
        message: `HTTP ${res.status}: ${errText || res.statusText}`,
        latencyMs
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      return { ok: false, message: `连接失败: ${msg}` }
    } finally {
      clearTimeout(timer)
    }
  }
}
