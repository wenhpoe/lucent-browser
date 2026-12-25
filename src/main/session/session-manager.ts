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
const proxyUpdates = new WeakMap<Session, Promise<void>>()
const failedProxies = new WeakSet<Session>()

function trackProxyUpdate(sess: Session, update: Promise<void>): Promise<void> {
  proxyUpdates.set(sess, update)
  const done = (success: boolean): void => {
    if (proxyUpdates.get(sess) !== update) return
    proxyUpdates.delete(sess)
    if (success) failedProxies.delete(sess)
    else failedProxies.add(sess)
  }
  void update.then(() => done(true), () => done(false))
  return update
}

export function readySession(partition: string, config?: SpaceProxyConfig): Session | undefined {
  const sess = configuredSessions.get(partition)
  if (!sess || proxyUpdates.has(sess) || failedProxies.has(sess)) return
  const applied = spaceProxyOverrides.get(partition)
  if (config && config.mode !== 'inherit') {
    if (!applied || applied.mode !== config.mode || applied.proxyRules !== config.proxyRules ||
        applied.proxyBypassRules !== config.proxyBypassRules) return
  } else if (applied) return
  return sess
}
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

// Sites with an Electron client can mistake a browser tab for their native app.
// Keep Lucent and the actual Chromium version, including the platform details.
export function sanitizeUserAgent(rawUa: string): string {
  return rawUa.replace(/(?:^|\s)Electron\/\S+/g, '').trim()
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
  } catch (error) {
    console.warn('[Lucent] Proxy setup failed', (error as Error).name)
    throw error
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
  if (cfg.mode !== 'inherit' && readySession(partition, cfg)) return
  const sess = initBrowserSession(partition)
  const update = configureSpaceProxy(sess, partition, { ...cfg })
  await trackProxyUpdate(sess, update)
}

async function configureSpaceProxy(sess: Session, partition: string, cfg: SpaceProxyConfig): Promise<void> {
  if (cfg.mode === 'inherit') {
    spaceProxyOverrides.delete(partition)
    if (currentProxySettings) {
      await applyProxyToSession(sess, currentProxySettings)
    } else {
      await sess.setProxy({ mode: 'system' })
    }
    return
  }
  spaceProxyOverrides.set(partition, cfg)
  if (cfg.mode === 'direct') {
    await sess.setProxy({ mode: 'direct' })
    return
  }
  const proxyRules = cfg.proxyRules?.trim()
  if (!proxyRules) throw Error('Missing proxy rules')
  await sess.setProxy({
    mode: 'fixed_servers',
    proxyRules,
    proxyBypassRules: cfg.proxyBypassRules?.trim() || 'localhost,127.0.0.1,<local>'
  })
}

export async function applyProxyConfigToAllSessions(proxy: ProxySettings): Promise<void> {
  currentProxySettings = proxy
  await Promise.allSettled(
    Array.from(configuredSessions.entries())
      .filter(([part]) => !spaceProxyOverrides.has(part))
      .map(([, s]) => trackProxyUpdate(s, applyProxyToSession(s, proxy)))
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
  // Electron only applies a session UA to WebContents created after this call.
  const nativeUa = browserSession.getUserAgent()
  const browserUa = sanitizeUserAgent(nativeUa)
  if (browserUa && browserUa !== nativeUa) browserSession.setUserAgent(browserUa)
  if (!cleanUserAgent) cleanUserAgent = browserSession.getUserAgent()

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
    void trackProxyUpdate(browserSession, applyProxyToSession(browserSession, currentProxySettings))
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
