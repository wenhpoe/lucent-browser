import { session, type Session, type WebContents } from 'electron'
import type { ProxySettings, SitePermissionType, SpaceProxyConfig } from '@shared/types'
import {
  mapElectronPermission,
  normalizeOriginSafe,
  type SitePermissionsStore
} from '@main/session/site-permissions'

export const LUCENT_PARTITION = 'persist:lucent'

export type PermissionPromptDelegate = (
  webContents: WebContents,
  origin: string,
  permission: SitePermissionType,
  callback: (granted: boolean) => void
) => void

const configuredSessions = new Map<string, Session>()
const spaceProxyOverrides = new Map<string, SpaceProxyConfig>()
let cleanUserAgent = ''
let currentProxySettings: ProxySettings | null = null
let currentSpellcheck: { enabled: boolean; languages: string[] } = {
  enabled: true,
  languages: ['en-US']
}
let sharedPermissionsStore: SitePermissionsStore | null = null
let permissionPromptDelegate: PermissionPromptDelegate | null = null

export function configureSessionServices(opts: {
  permissionsStore: SitePermissionsStore
  onPermissionPrompt: PermissionPromptDelegate
  proxy?: ProxySettings
  spellcheck?: { enabled: boolean; languages: string[] }
}): void {
  sharedPermissionsStore = opts.permissionsStore
  permissionPromptDelegate = opts.onPermissionPrompt
  if (opts.proxy) currentProxySettings = opts.proxy
  if (opts.spellcheck) currentSpellcheck = opts.spellcheck
}

/**
 * Keep the authentic Chromium/Electron User-Agent untouched so HTTP User-Agent
 * and Sec-CH-UA Client Hints remain 100% consistent per standard Web specs.
 */
export function sanitizeUserAgent(rawUa: string): string {
  return rawUa.trim()
}

export function getSpacePartition(spaceId: string, isolated: boolean): string {
  if (!isolated) return LUCENT_PARTITION
  const safeId = spaceId.replace(/[^a-zA-Z0-9_-]/g, '')
  return `persist:lucent-space-${safeId || 'isolated'}`
}

/**
 * In-memory (non-persistent) partition for Incognito windows — zero disk cookies/cache/storage.
 */
export function getIncognitoPartition(windowTag: string): string {
  return `lucent-incognito-${windowTag}`
}

async function applyProxyToSession(sess: Session, proxy: ProxySettings): Promise<void> {
  try {
    if (proxy.mode === 'direct') {
      await sess.setProxy({ mode: 'direct' })
      return
    }
    if (proxy.mode === 'pac' && proxy.pacUrl.trim()) {
      await sess.setProxy({ mode: 'pac_script', pacScript: proxy.pacUrl.trim() })
      return
    }
    if (proxy.mode === 'fixed' && proxy.host.trim() && proxy.port > 0) {
      const scheme = proxy.scheme === 'socks5' ? 'socks5' : proxy.scheme === 'https' ? 'https' : 'http'
      const proxyRules = `${scheme}://${proxy.host.trim()}:${Math.round(proxy.port)}`
      await sess.setProxy({
        mode: 'fixed_servers',
        proxyRules,
        proxyBypassRules: proxy.bypassRules?.trim() || 'localhost,127.0.0.1,<local>'
      })
      return
    }
    await sess.setProxy({ mode: 'system' })
  } catch {
    // Ignore proxy format errors
  }
}

function applySpellcheckToSession(
  sess: Session,
  cfg: { enabled: boolean; languages: string[] }
): void {
  try {
    sess.setSpellCheckerEnabled(cfg.enabled)
    if (cfg.enabled) {
      const available = new Set(sess.availableSpellCheckerLanguages)
      const valid = cfg.languages.filter((l) => available.has(l))
      if (valid.length > 0) {
        sess.setSpellCheckerLanguages(valid)
      }
    }
  } catch {
    // Ignore unsupported platform spellcheck APIs
  }
}

export async function applySpaceProxyOverride(
  partition: string,
  cfg: SpaceProxyConfig
): Promise<void> {
  const sess = initBrowserSession(partition)
  if (cfg.mode === 'inherit') {
    spaceProxyOverrides.delete(partition)
    if (currentProxySettings) {
      await applyProxyToSession(sess, currentProxySettings)
    } else {
      await sess.setProxy({ mode: 'system' })
    }
    return
  }
  spaceProxyOverrides.set(partition, { ...cfg })
  if (cfg.mode === 'direct') {
    await sess.setProxy({ mode: 'direct' })
    return
  }
  if (cfg.mode === 'custom' && cfg.proxyRules?.trim()) {
    await sess.setProxy({
      mode: 'fixed_servers',
      proxyRules: cfg.proxyRules.trim(),
      proxyBypassRules: cfg.proxyBypassRules?.trim() || 'localhost,127.0.0.1,<local>'
    })
  }
}

export async function applyProxyConfigToAllSessions(proxy: ProxySettings): Promise<void> {
  currentProxySettings = proxy
  await Promise.all(
    Array.from(configuredSessions.entries())
      .filter(([part]) => !spaceProxyOverrides.has(part))
      .map(([, s]) => applyProxyToSession(s, proxy))
  )
}

export function applySpellcheckToAllSessions(enabled: boolean, languages: string[]): void {
  currentSpellcheck = { enabled, languages }
  for (const s of configuredSessions.values()) {
    applySpellcheckToSession(s, currentSpellcheck)
  }
}

export function initBrowserSession(partition = LUCENT_PARTITION): Session {
  const existing = configuredSessions.get(partition)
  if (existing) return existing

  const browserSession = session.fromPartition(partition)
  if (!cleanUserAgent) {
    cleanUserAgent = browserSession.getUserAgent()
  }

  browserSession.setPermissionCheckHandler((_wc, permission, requestingOrigin, details) => {
    const mapped = mapElectronPermission(
      permission,
      details as { mediaTypes?: Array<'video' | 'audio'> } | undefined
    )
    if (mapped === 'auto-allow') return true
    if (!mapped) return false
    const origin = normalizeOriginSafe(requestingOrigin)
    if (!origin || !sharedPermissionsStore) return false
    return sharedPermissionsStore.getDecision(origin, mapped) === 'allow'
  })

  browserSession.setPermissionRequestHandler((webContents, permission, callback, details) => {
    const mapped = mapElectronPermission(
      permission,
      details as { mediaTypes?: Array<'video' | 'audio'> } | undefined
    )
    if (mapped === 'auto-allow') {
      callback(true)
      return
    }
    if (!mapped) {
      callback(false)
      return
    }
    const rawOrigin = details?.requestingUrl || webContents.getURL()
    const origin = normalizeOriginSafe(rawOrigin)
    if (!origin || !sharedPermissionsStore) {
      callback(false)
      return
    }
    const existingRule = sharedPermissionsStore.getDecision(origin, mapped)
    if (existingRule === 'allow') {
      callback(true)
      return
    }
    if (existingRule === 'block') {
      callback(false)
      return
    }
    if (permissionPromptDelegate) {
      permissionPromptDelegate(webContents, origin, mapped, callback)
    } else {
      callback(false)
    }
  })

  if (currentProxySettings) {
    void applyProxyToSession(browserSession, currentProxySettings)
  }
  applySpellcheckToSession(browserSession, currentSpellcheck)

  configuredSessions.set(partition, browserSession)
  return browserSession
}

export async function destroyIncognitoSession(partition: string): Promise<void> {
  const sess = configuredSessions.get(partition)
  if (!sess) return
  configuredSessions.delete(partition)
  try {
    await sess.clearStorageData()
    await sess.clearCache()
  } catch {
    // Ignore cleanup errors
  }
}

export function getAllInitializedSessions(): Session[] {
  return [...configuredSessions.values()]
}

export function getCleanUserAgent(): string {
  if (!cleanUserAgent) {
    initBrowserSession(LUCENT_PARTITION)
  }
  return cleanUserAgent
}
