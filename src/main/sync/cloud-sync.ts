import { app, clipboard, safeStorage } from 'electron'
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
  scryptSync
} from 'crypto'
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  unlinkSync,
  writeFileSync
} from 'fs'
import { hostname, userInfo } from 'os'
import { dirname, join } from 'path'
import type {
  AccountContainer, AiWatchRule, AutofillProfileItem, PageVibeMod, RssFeedSource, WorkflowSkill,
  CloudSyncConfig,
  CloudSyncResult,
  GithubAccountProfile,
  GithubAuthHealth,
  GithubAuthMode,
  GithubDeviceAuthSession,
  HandoffActivityItem,
  LucentSettings,
  PullDeviceTabsRequest,
  SendTabsToDeviceRequest,
  SyncedDeviceSnapshot,
  SyncedSessionSnapshot,
  SyncStatusEvent,
  TabHandoffPayload
} from '@shared/types'
import { LUCENT_APP_VERSION } from '@shared/version'
import { GithubAuthCheck } from './github-auth-health'
import { mergeDeletions, type Deletions } from '@main/storage/collection-file'
import { lucentFetch } from '@main/ai/llm-client'
import type { BrowserManager } from '@main/window/browser-manager'

const DEFAULT_SYNC_REPO_NAME = 'lucent-browser-sync'

function getDefaultDeviceName(): string {
  const host = hostname() || 'Lucent-PC'
  const plat =
    process.platform === 'darwin' ? 'macOS' : process.platform === 'win32' ? 'Windows' : 'Linux'
  return `${host} (${plat})`
}

function getPlatformKind(): 'win32' | 'darwin' | 'linux' {
  if (process.platform === 'darwin') return 'darwin'
  if (process.platform === 'win32') return 'win32'
  return 'linux'
}

function createDefaultSyncConfig(): CloudSyncConfig {
  return {
    backend: 'none',
    passphrase: '',
    autoSync: true,
    deviceId: `dev-${randomBytes(6).toString('hex')}`,
    deviceName: getDefaultDeviceName(),
    githubOAuthClientId: process.env['LUCENT_GITHUB_OAUTH_CLIENT_ID'] || '',
    githubToken: '',
    githubRepo: '',
    githubPath: 'profile/data.enc.json',
    githubUser: null,
    syncSettings: true,
    syncTabsAndDevices: true,
    autoReceiveHandoff: true,
    handoffPollSeconds: 15,
    webdavUrl: '',
    webdavUsername: '',
    webdavPassword: '',
    folderPath: '',
    recentHandoffs: []
  }
}

interface PersistedSyncConfigFile {
  version: 2
  encryptedSecrets?: {
    passphrase?: string
    githubToken?: string
    webdavPassword?: string
  }
  consumedHandoffIds?: string[]
  localSettingsUpdatedAt?: number
  data: CloudSyncConfig
}

import { readJson, persistOrThrow } from '@main/storage/atomic-json-store'
import { encryptEnvelope, decryptEnvelope, type EncryptedEnvelope } from '@main/sync/crypto-worker'

interface SyncBundlePayload {
  version: 1
  exportedAt: number
  bookmarks: unknown[]
  autofillProfiles: AutofillProfileItem[]
  workflows: WorkflowSkill[]
  pageMods: PageVibeMod[]
  watches: AiWatchRule[]
  containers: AccountContainer[]
  rssFeeds: RssFeedSource[]
  tombstones?: { bookmarks?: Record<string, number>; [collection: string]: unknown }
  vaultPortableJson?: string
}

interface SyncedSettingsPayload {
  version: 1
  updatedAt: number
  sourceDeviceId: string
  settings: Partial<LucentSettings>
}

interface InboxResult {
  ok: boolean
  receivedCount: number
  tabCount: number
  groupCount: number
  message: string
}

interface GithubContentEntry {
  name: string
  path: string
  sha: string
  type: 'file' | 'dir'
  content?: string
}



export class SyncConflict extends Error {}

export async function retryConflict<T>(operation: () => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await operation()
    } catch (error) {
      if (!(error instanceof SyncConflict) || attempt >= 3) throw error
    }
  }
}

export function mergeBookmarks(local: SyncBundlePayload, remote: SyncBundlePayload) {
  type Bookmark = import('@shared/types').BookmarkItem
  const deleted = mergeDeletions(local.tombstones?.bookmarks, remote.tombstones?.bookmarks)
  const bookmarks = mergeById(local.bookmarks as Bookmark[], (remote.bookmarks ?? []) as Bookmark[], deleted)
  return { bookmarks, tombstones: { ...remote.tombstones, bookmarks: deleted } }
}

function mergeById<T extends { id?: string; updatedAt?: number; createdAt?: number }>(
  localList: T[],
  remoteList: T[],
  deleted: Deletions
): T[] {
  const map = new Map<string, T>()
  for (const item of remoteList) {
    if (item && item.id) map.set(item.id, item)
  }
  for (const item of localList) {
    if (!item || !item.id) continue
    const prev = map.get(item.id)
    if (!prev) {
      map.set(item.id, item)
    } else {
      const localTs = item.updatedAt ?? item.createdAt ?? 0
      const remoteTs = prev.updatedAt ?? prev.createdAt ?? 0
      map.set(item.id, localTs >= remoteTs ? { ...prev, ...item } : { ...item, ...prev })
    }
  }
  return Array.from(map.values()).filter(item => {
    const at = deleted[item.id!]
    return typeof at !== 'number' || at < (item.updatedAt ?? item.createdAt ?? 0)
  })
}

function hashSessionFingerprint(session: SyncedSessionSnapshot): string {
  const normalized = {
    s: session.spaces.map((x) => [x.id, x.name, x.customName, x.isolated, x.activeTabId, x.splitTabId]),
    g: session.tabGroups.map((x) => [x.id, x.name, x.color, x.collapsed]),
    t: session.tabs.map((x) => [x.id, x.spaceId, x.url, x.title, x.groupId || '', x.isPinned ? 1 : 0])
  }
  return createHash('sha1').update(JSON.stringify(normalized)).digest('hex')
}

const AUTH_PAUSED = 'GitHub 同步已暂停，请查看本机授权状态。'

export class CloudSyncEngine {
  private windows(): BrowserManager[] {
    return typeof this.browser === 'function' ? this.browser() : [this.browser]
  }

  private get currentWindow(): BrowserManager {
    if (typeof this.browser !== 'function') return this.browser
    const owner = this.browser()[0]
    if (!owner) throw new Error('没有可同步的普通窗口')
    return owner
  }
  private authAttempt = 0
  private authCheck?: GithubAuthCheck
  private configPath: string
  private fallbackKey: Buffer
  private config: CloudSyncConfig
  private consumedHandoffIds: string[] = []
  private localSettingsUpdatedAt = 0
  private devicesCache: SyncedDeviceSnapshot[] = []
  private authSession: GithubDeviceAuthSession = { status: 'idle' }

  private autoSyncTimer: ReturnType<typeof setInterval> | null = null
  private handoffPollTimer: ReturnType<typeof setInterval> | null = null
  private startupSyncTimer: ReturnType<typeof setTimeout> | null = null
  private sessionPushTimer: ReturnType<typeof setTimeout> | null = null
  private deviceAuthPollTimer: ReturnType<typeof setTimeout> | null = null
  private deviceAuthCancelled = false

  private handoffDirEtag: string | null = null
  private lastPushedSessionHash = ''
  private inbox?: { source: CloudSyncConfig; result: Promise<InboxResult> }
  private disposed = false

  constructor(private browser: BrowserManager | (() => BrowserManager[])) {
    const userData = app.getPath('userData')
    this.configPath = join(userData, 'lucent-cloud-sync-config.json')
    let userName = 'lucent-user'
    try {
      userName = userInfo().username || userName
    } catch {
      // Ignore restricted env
    }
    this.fallbackKey = scryptSync(
      `${userData}|${hostname()}|${userName}|lucent-cloud-sync-v2`,
      'lucent-cloud-sync-salt',
      32
    )
    this.config = this.loadConfig()
    // Older versions persisted a boolean but may already have discarded the credential.
    Reflect.deleteProperty(this.config, 'githubAuthExpired')
    this.initializeGithubHealth()
    this.rescheduleTimers()
    // Fast initial startup check (4s after boot) so queued handoffs & device presence sync right away
    if (this.hasValidCryptoAndBackend() || this.config.backend === 'github') {
      this.startupSyncTimer = setTimeout(async () => {
        this.startupSyncTimer = null
        if (this.disposed) return
        if (this.config.backend === 'github') await this.checkGithubAuth()
        if (this.disposed || !this.hasValidCryptoAndBackend()) return
        if (this.config.autoReceiveHandoff && this.supportsMultiDeviceFiles()) {
          void this.checkHandoffInboxNow({ silent: true })
        }
        if (this.config.syncTabsAndDevices && this.supportsMultiDeviceFiles()) {
          void this.pushMyDeviceSnapshot(false).catch(() => {})
        }
      }, 4000)
    }
  }

  private get githubApiBase(): string {
    return (process.env['LUCENT_GITHUB_API_BASE'] || 'https://api.github.com').replace(/\/+$/, '')
  }

  private get githubOAuthBase(): string {
    return (process.env['LUCENT_GITHUB_OAUTH_BASE'] || 'https://github.com').replace(/\/+$/, '')
  }

  private encryptLocalSecret(plain: string): string | undefined {
    if (!plain) return undefined
    if (process.platform !== 'darwin') {
      try {
        if (safeStorage.isEncryptionAvailable()) {
          return safeStorage.encryptString(plain).toString('base64')
        }
      } catch {
        // Fallback to local AES-256-GCM
      }
    }
    try {
      const iv = randomBytes(12)
      const cipher = createCipheriv('aes-256-gcm', this.fallbackKey, iv)
      const enc = Buffer.concat([cipher.update(Buffer.from(plain, 'utf-8')), cipher.final()])
      const tag = cipher.getAuthTag()
      return `aes:${iv.toString('base64')}:${tag.toString('base64')}:${enc.toString('base64')}`
    } catch {
      return undefined
    }
  }

  private decryptLocalSecret(encoded?: string): string {
    if (!encoded) return ''
    if (encoded.startsWith('aes:')) {
      try {
        const parts = encoded.slice(4).split(':')
        if (parts.length !== 3) return ''
        const decipher = createDecipheriv('aes-256-gcm', this.fallbackKey, Buffer.from(parts[0], 'base64'))
        decipher.setAuthTag(Buffer.from(parts[1], 'base64'))
        const out = Buffer.concat([
          decipher.update(Buffer.from(parts[2], 'base64')),
          decipher.final()
        ])
        return out.toString('utf-8')
      } catch {
        return ''
      }
    }
    try {
      if (safeStorage.isEncryptionAvailable()) {
        return safeStorage.decryptString(Buffer.from(encoded, 'base64'))
      }
    } catch {
      // Ignore
    }
    return ''
  }

  private loadConfig(): CloudSyncConfig {
    const defaults = createDefaultSyncConfig()
    try {
      const raw = readJson<PersistedSyncConfigFile | Partial<CloudSyncConfig>>(this.configPath, {})

      if (raw && typeof raw === 'object' && 'version' in raw && raw.version === 2 && raw.data) {
        const d = raw.data
        this.consumedHandoffIds = Array.isArray(raw.consumedHandoffIds)
          ? raw.consumedHandoffIds.slice(-120)
          : []
        this.localSettingsUpdatedAt = Number(raw.localSettingsUpdatedAt) || 0
        return {
          ...defaults,
          ...d,
          deviceId: d.deviceId || defaults.deviceId,
          deviceName: d.deviceName || defaults.deviceName,
          passphrase: this.decryptLocalSecret(raw.encryptedSecrets?.passphrase) || d.passphrase || '',
          githubToken: this.decryptLocalSecret(raw.encryptedSecrets?.githubToken) || d.githubToken || '',
          webdavPassword:
            this.decryptLocalSecret(raw.encryptedSecrets?.webdavPassword) || d.webdavPassword || '',
          githubOAuthClientId:
            d.githubOAuthClientId || process.env['LUCENT_GITHUB_OAUTH_CLIENT_ID'] || '',
          recentHandoffs: Array.isArray(d.recentHandoffs) ? d.recentHandoffs.slice(0, 30) : []
        }
      }

      // Migrate v1 flat plaintext config seamlessly
      const legacy = raw as Partial<CloudSyncConfig>
      return {
        ...defaults,
        ...legacy,
        deviceId: legacy.deviceId || defaults.deviceId,
        deviceName: legacy.deviceName || defaults.deviceName
      }
    } catch {
      return defaults
    }
  }

  private saveConfigFile(): void {
    const sanitized: CloudSyncConfig = {
      ...this.config,
      passphrase: '',
      githubToken: '',
      webdavPassword: '',
      recentHandoffs: (this.config.recentHandoffs ?? []).slice(0, 30)
    }
    const payload: PersistedSyncConfigFile = {
      version: 2,
      encryptedSecrets: {
        passphrase: this.encryptLocalSecret(this.config.passphrase),
        githubToken: this.encryptLocalSecret(this.config.githubToken),
        webdavPassword: this.encryptLocalSecret(this.config.webdavPassword)
      },
      consumedHandoffIds: this.consumedHandoffIds.slice(-120),
      localSettingsUpdatedAt: this.localSettingsUpdatedAt,
      data: sanitized
    }
    persistOrThrow(this.configPath, payload)
  }

  private hasValidCryptoAndBackend(): boolean {
    if (!this.config.passphrase || this.config.passphrase.trim().length < 4) return false
    if (this.config.backend === 'github') return this.supportsMultiDeviceFiles()
    if (this.config.backend === 'folder') {
      return Boolean(this.config.folderPath.trim())
    }
    if (this.config.backend === 'webdav') {
      return Boolean(this.config.webdavUrl.trim())
    }
    return false
  }

  private supportsMultiDeviceFiles(): boolean {
    if (this.config.backend === 'webdav') {
      const base = this.config.webdavUrl.trim()
      return Boolean(base && !base.endsWith('.json'))
    }
    if (this.config.backend === 'github') {
      return !this.githubPaused && Boolean(this.config.githubToken.trim() && this.config.githubRepo.trim())
    }
    if (this.config.backend === 'folder') {
      return Boolean(this.config.folderPath.trim())
    }
    return false
  }

  private rescheduleTimers(): void {
    if (this.autoSyncTimer) {
      clearInterval(this.autoSyncTimer)
      this.autoSyncTimer = null
    }
    if (this.handoffPollTimer) {
      clearInterval(this.handoffPollTimer)
      this.handoffPollTimer = null
    }
    if (this.disposed) return

    if (this.config.autoSync && this.hasValidCryptoAndBackend()) {
      this.autoSyncTimer = setInterval(() => {
        void this.syncNow({ silent: true })
      }, 10 * 60_000)
    }

    if (
      this.config.autoReceiveHandoff &&
      this.supportsMultiDeviceFiles() &&
      this.config.passphrase.trim().length >= 4
    ) {
      const pollMs = Math.max(5, Math.min(120, Number(this.config.handoffPollSeconds) || 15)) * 1000
      this.handoffPollTimer = setInterval(() => {
        void this.checkHandoffInboxNow({ silent: true })
      }, pollMs)
    }
  }

  private emitStatus(): void {
    if (this.disposed) return
    const event: SyncStatusEvent = {
      config: this.getConfig(),
      auth: { ...this.authSession },
      devices: this.devicesCache.map((d) => ({ ...d }))
    }
    for (const window of this.windows()) window.emitSyncStatus(event)
  }

  private appendHandoffActivity(item: HandoffActivityItem): void {
    const prev = Array.isArray(this.config.recentHandoffs) ? this.config.recentHandoffs : []
    this.config.recentHandoffs = [item, ...prev].slice(0, 30)
    this.config.lastHandoffAt = item.timestamp
    this.saveConfigFile()
  }

  dispose(): void {
    this.disposed = true
    this.resetGithubCheck()
    this.cancelGithubDeviceAuth()
    if (this.autoSyncTimer) clearInterval(this.autoSyncTimer)
    if (this.handoffPollTimer) clearInterval(this.handoffPollTimer)
    if (this.startupSyncTimer) clearTimeout(this.startupSyncTimer)
    if (this.sessionPushTimer) clearTimeout(this.sessionPushTimer)
    this.autoSyncTimer = null
    this.handoffPollTimer = null
    this.startupSyncTimer = null
    this.sessionPushTimer = null
  }

  getConfig(): CloudSyncConfig {
    return {
      ...this.config,
      githubUser: this.config.githubUser ? { ...this.config.githubUser } : null,
      recentHandoffs: (this.config.recentHandoffs ?? []).map((x) => ({ ...x }))
    }
  }

  getGithubAuthStatus(): GithubDeviceAuthSession {
    return { ...this.authSession }
  }

  saveConfig(patch: Partial<CloudSyncConfig>): CloudSyncConfig {
    const previous = this.config
    const prevBackend = this.config.backend
    this.config = {
      ...this.config,
      ...patch,
      githubAuthHealth: this.config.githubAuthHealth,
      githubToken: this.config.githubToken,
      githubUser: this.config.githubUser,
      deviceId: patch.deviceId?.trim() || this.config.deviceId,
      deviceName: patch.deviceName?.trim() || this.config.deviceName
    }
    if (this.config.backend !== prevBackend) {
      this.resetGithubCheck()
      this.initializeGithubHealth()
      if (this.config.backend === 'github') void this.checkGithubAuth()
    }
    if (this.config.githubRepo !== previous.githubRepo || this.config.backend !== prevBackend ||
      this.config.folderPath !== previous.folderPath || this.config.webdavUrl !== previous.webdavUrl ||
      this.config.deviceId !== previous.deviceId || !this.config.autoReceiveHandoff) {
      this.handoffDirEtag = null
      if (this.config.lastInboxError && this.config.lastInboxError === this.config.lastError) {
        this.config.lastError = undefined
        this.config.lastStatus = undefined
      }
      this.config.lastInboxError = undefined
    }
    this.saveConfigFile()
    this.rescheduleTimers()
    this.emitStatus()
    return this.getConfig()
  }

  /**
   * Called by BrowserManager whenever tabs/groups/spaces mutate.
   * Schedules a lightweight debounced device snapshot upload so other devices always see up-to-date tabs.
   */
  markSessionDirty(): void {
    if (this.disposed) return
    if (
      !this.config.syncTabsAndDevices ||
      !this.supportsMultiDeviceFiles() ||
      this.config.passphrase.trim().length < 4
    ) {
      return
    }
    if (this.sessionPushTimer) clearTimeout(this.sessionPushTimer)
    this.sessionPushTimer = setTimeout(() => {
      this.sessionPushTimer = null
      void this.pushMyDeviceSnapshot(false).catch(() => {})
    }, 20_000)
  }

  // ==================== GitHub OAuth Device Flow & Token Sign-In ====================

  private get githubPaused(): boolean {
    const health = this.config.githubAuthHealth
    return this.config.backend === 'github' && !!health && health.status !== 'valid'
  }

  private initializeGithubHealth(): void {
    const cfg = this.config
    if (cfg.backend !== 'github') return
    if (cfg.githubToken.trim()) {
      cfg.githubAuthHealth = { ...cfg.githubAuthHealth, status: 'checking' }
    } else if (cfg.githubUser) {
      cfg.githubAuthHealth = { ...cfg.githubAuthHealth, status: 'missing' }
    }
    if (/^GitHub (读取|写入|读取目录) .+ 失败 HTTP 401(?:$|:)/.test(cfg.lastError ?? '')) {
      cfg.lastError = undefined
    }
  }

  private resetGithubCheck(): void {
    this.authCheck?.cancel()
    this.authCheck = undefined
  }

  checkGithubAuth(operation?: string): Promise<void> {
    const cfg = this.config
    if (this.disposed || cfg.backend !== 'github' || !cfg.githubToken.trim()) return Promise.resolve()
    if (this.startupSyncTimer) clearTimeout(this.startupSyncTimer)
    this.startupSyncTimer = null
    this.authCheck ??= new GithubAuthCheck(
      () => lucentFetch(`${this.githubApiBase}/user`, {
        method: 'GET', headers: this.githubHeaders(), timeoutMs: 15_000, cache: 'no-store'
      }),
      cfg.githubUser?.id,
      health => this.updateGithubHealth(health)
    )
    return this.authCheck.run(cfg.githubAuthHealth, operation)
  }

  private updateGithubHealth(health: GithubAuthHealth): void {
    if (this.disposed || this.config.backend !== 'github') return
    this.config.githubAuthHealth = health
    this.config.githubAuthEvents = [
      ...(this.config.githubAuthEvents ?? []).slice(-39), { at: Date.now(), status: health.status }
    ]
    if (this.githubPaused && this.sessionPushTimer) clearTimeout(this.sessionPushTimer)
    if (health.status !== 'checking') {
      if (this.githubPaused) this.config.lastStatus = AUTH_PAUSED
      else if (this.config.lastInboxError && this.config.lastInboxError === this.config.lastError) {
        this.config.lastStatus = '部分成功'
      } else if (!this.config.lastError) this.config.lastStatus = 'GitHub 授权有效'
      this.saveConfigFile()
    }
    this.rescheduleTimers()
    this.emitStatus()
  }

  private async githubFileRequest(
    url: string,
    init: RequestInit & { timeoutMs: number }
  ): Promise<Response> {
    if (this.githubPaused) throw new Error(AUTH_PAUSED)
    const token = this.config.githubToken
    if (!token || this.config.backend !== 'github') throw new Error('请先登录 GitHub。')
    const request = async (): Promise<Response> => {
      const result = await lucentFetch(url, init)
      if (this.disposed || token !== this.config.githubToken || this.config.backend !== 'github') {
        throw new Error('GitHub 登录状态已变更。')
      }
      return result
    }
    const response = await request()
    if (response.status !== 401) return response
    if (this.githubPaused && this.config.githubAuthHealth?.status !== 'checking') throw new Error(AUTH_PAUSED)
    const operation = init.method === 'PUT' ? '写入同步文件' : init.method === 'DELETE' ? '删除同步文件' : '读取同步文件'
    await this.checkGithubAuth(operation + '返回 HTTP 401')
    if (this.githubPaused || this.disposed || token !== this.config.githubToken || this.config.backend !== 'github') {
      throw new Error(AUTH_PAUSED)
    }
    // Only the rejected request is retried, once. A repository error must not start a verification loop.
    return request()
  }

  private githubHeaders(token?: string): Record<string, string> {
    const tk = (token ?? this.config.githubToken).trim()
    return {
      Authorization: `Bearer ${tk}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': `Lucent-Browser-Sync/${LUCENT_APP_VERSION}`
    }
  }

  async startGithubDeviceAuth(
    explicitClientId?: string,
    mode: GithubAuthMode = 'local'
  ): Promise<GithubDeviceAuthSession> {
    this.cancelGithubDeviceAuth()
    const attempt = this.authAttempt
    const clientId = (
      explicitClientId ??
      this.config.githubOAuthClientId ??
      process.env['LUCENT_GITHUB_OAUTH_CLIENT_ID'] ??
      ''
    ).trim()
    if (!clientId) {
      this.authSession = {
        status: 'error',
        error: '请先填入 GitHub OAuth App 的 Client ID（免费 30 秒创建，勾选 Enable Device Flow），或改用下方 Token 快速登录。'
      }
      this.emitStatus()
      return this.getGithubAuthStatus()
    }
    if (clientId !== this.config.githubOAuthClientId) {
      this.config.githubOAuthClientId = clientId
      this.saveConfigFile()
    }

    try {
      const res = await lucentFetch(`${this.githubOAuthBase}/login/device/code`, {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/x-www-form-urlencoded',
          'User-Agent': `Lucent-Browser-Sync/${LUCENT_APP_VERSION}`
        },
        body: `client_id=${encodeURIComponent(clientId)}&scope=${encodeURIComponent('repo read:user')}`,
        timeoutMs: 15_000
      })
      const json = (await res.json()) as {
        device_code?: string
        user_code?: string
        verification_uri?: string
        expires_in?: number
        interval?: number
        error?: string
        error_description?: string
      }
      if (attempt !== this.authAttempt) return this.getGithubAuthStatus()
      if (!res.ok || !json.device_code || !json.user_code || !json.verification_uri) {
        throw new Error(json.error_description || json.error || `GitHub 设备流初始化失败 HTTP ${res.status}`)
      }

      const intervalSec = Math.max(5, Number(json.interval) || 5)
      const expiresAt = Date.now() + (Number(json.expires_in) || 900) * 1000
      this.deviceAuthCancelled = false
      this.authSession = {
        status: 'pending',
        mode,
        userCode: json.user_code,
        verificationUri: json.verification_uri,
        expiresAt,
        intervalSec
      }
      if (mode === 'local') this.openGithubAuthorization(json.user_code, json.verification_uri)
      this.emitStatus()

      this.scheduleDeviceTokenPoll(clientId, json.device_code, intervalSec, expiresAt)
      return this.getGithubAuthStatus()
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      if (attempt !== this.authAttempt) return this.getGithubAuthStatus()
      this.authSession = { status: 'error', error: msg }
      this.emitStatus()
      return this.getGithubAuthStatus()
    }
  }

  private openGithubAuthorization(code: string, uri: string): void {
    try {
      clipboard.writeText(code)
      this.currentWindow.createTab(uri, true)
      this.currentWindow.sendToast('授权码已复制，请在 GitHub 页面粘贴并确认授权。', 'info')
    } catch {
      this.currentWindow.sendToast('请在同步设置中复制授权码并打开 GitHub 授权页。', 'warn')
    }
  }

  private expireGithubAuthorization(): void {
    this.authSession = { status: 'expired', mode: this.authSession.mode }
    this.emitStatus()
  }

  private scheduleDeviceTokenPoll(
    clientId: string,
    deviceCode: string,
    intervalSec: number,
    expiresAt: number
  ): void {
    if (this.deviceAuthCancelled || this.disposed) return
    if (Date.now() >= expiresAt) {
      this.expireGithubAuthorization()
      return
    }
    const attempt = this.authAttempt
    this.deviceAuthPollTimer = setTimeout(async () => {
      this.deviceAuthPollTimer = null
      if (this.deviceAuthCancelled || this.disposed || attempt !== this.authAttempt) return
      if (Date.now() >= expiresAt) return this.expireGithubAuthorization()
      try {
        const res = await lucentFetch(`${this.githubOAuthBase}/login/oauth/access_token`, {
          method: 'POST',
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/x-www-form-urlencoded',
            'User-Agent': `Lucent-Browser-Sync/${LUCENT_APP_VERSION}`
          },
          body: `client_id=${encodeURIComponent(clientId)}&device_code=${encodeURIComponent(deviceCode)}&grant_type=${encodeURIComponent('urn:ietf:params:oauth:grant-type:device_code')}`,
          timeoutMs: 15_000
        })
        const json = (await res.json()) as {
          access_token?: string
          error?: string
          error_description?: string
          interval?: number
        }
        if (attempt !== this.authAttempt) return
        if (json.access_token) {
          const loginRes = await this.completeGithubSignIn(json.access_token)
          if (attempt !== this.authAttempt) return
          if (loginRes.ok) {
            this.authSession = { status: 'authorized' }
          } else {
            this.authSession = { status: 'error', error: loginRes.message }
          }
          this.emitStatus()
          return
        }
        if (json.error === 'authorization_pending') {
          this.scheduleDeviceTokenPoll(clientId, deviceCode, intervalSec, expiresAt)
          return
        }
        if (json.error === 'slow_down') {
          const nextInterval = Math.max(intervalSec + 5, Number(json.interval) || intervalSec + 5)
          this.authSession = { ...this.authSession, intervalSec: nextInterval }
          this.scheduleDeviceTokenPoll(clientId, deviceCode, nextInterval, expiresAt)
          return
        }
        if (json.error === 'expired_token') {
          this.expireGithubAuthorization()
          return
        }
        this.authSession = {
          status: 'error',
          error: json.error_description || json.error || 'GitHub 授权被取消或失败'
        }
        this.emitStatus()
      } catch {
        if (attempt !== this.authAttempt) return
        // Transient network hiccup — keep polling until expiry
        this.scheduleDeviceTokenPoll(clientId, deviceCode, intervalSec, expiresAt)
      }
    }, Math.min(intervalSec * 1000, expiresAt - Date.now()))
  }

  cancelGithubDeviceAuth(): GithubDeviceAuthSession {
    this.authAttempt++
    this.deviceAuthCancelled = true
    if (this.deviceAuthPollTimer) {
      clearTimeout(this.deviceAuthPollTimer)
      this.deviceAuthPollTimer = null
    }
    this.authSession = { status: 'idle' }
    this.emitStatus()
    return this.getGithubAuthStatus()
  }

  async loginWithGithubToken(
    token: string,
    customRepo?: string
  ): Promise<{ ok: boolean; message: string; user?: GithubAccountProfile; repo?: string }> {
    const cleanToken = token.trim()
    if (!cleanToken) {
      return { ok: false, message: '请输入有效的 GitHub Access Token。' }
    }
    this.cancelGithubDeviceAuth()
    return this.completeGithubSignIn(cleanToken, customRepo)
  }

  private async completeGithubSignIn(
    token: string,
    customRepo?: string
  ): Promise<{ ok: boolean; message: string; user?: GithubAccountProfile; repo?: string }> {
    const attempt = this.authAttempt
    const cancelled = { ok: false, message: '已取消 GitHub 授权' }
    const renewing = this.config.backend === 'github' && !!this.config.githubUser
    try {
      const userRes = await lucentFetch(`${this.githubApiBase}/user`, {
        method: 'GET',
        headers: this.githubHeaders(token),
        timeoutMs: 15_000
      })
      if (!userRes.ok) {
        const errBody = await userRes.text().catch(() => '')
        throw new Error(`GitHub 身份验证失败 HTTP ${userRes.status}: ${errBody.slice(0, 120)}`)
      }
      const u = (await userRes.json()) as {
        id: number
        login: string
        name?: string
        avatar_url?: string
        html_url?: string
      }
      if (!u?.login) throw new Error('未能获取 GitHub 账号信息')

      if (attempt !== this.authAttempt) return cancelled
      if (renewing && this.config.githubUser && u.id !== this.config.githubUser.id) {
        throw new Error('请使用原 GitHub 账号重新授权。切换账号前请先退出登录。')
      }
      const profile: GithubAccountProfile = {
        id: u.id,
        login: u.login,
        name: u.name || u.login,
        avatarUrl: u.avatar_url || '',
        htmlUrl: u.html_url || `https://github.com/${u.login}`
      }

      const targetRepo = (customRepo?.trim() || this.config.githubRepo.trim() || `${u.login}/${DEFAULT_SYNC_REPO_NAME}`).replace(
        /^\/+|\/+$/g,
        ''
      )
      await this.ensureGithubSyncRepo(token, u.login, targetRepo, !renewing)
      if (attempt !== this.authAttempt) return cancelled

      this.resetGithubCheck()
      this.config = {
        ...this.config,
        backend: 'github',
        githubToken: token,
        githubUser: profile,
        githubRepo: targetRepo,
        githubAuthHealth: {
          status: 'valid', checkedAt: Date.now(),
          firstAuthorizedAt: this.config.githubUser?.id === profile.id
            ? this.config.githubAuthHealth?.firstAuthorizedAt ?? Date.now()
            : Date.now()
        },
        ...(renewing ? {} : {
          autoSync: true,
          syncSettings: true,
          syncTabsAndDevices: true,
          autoReceiveHandoff: true
        }),
        lastError: undefined,
        lastInboxError: undefined,
        lastStatus: '已登录 @' + profile.login
      }
      this.handoffDirEtag = null
      this.saveConfigFile()
      this.rescheduleTimers()
      this.emitStatus()

      const msg = `已登录 GitHub (@${profile.login})，私有同步库 ${targetRepo} 已就绪`
      this.currentWindow.sendToast(msg, 'success')

      // Kick off immediate sync if E2EE passphrase is already configured
      if (this.config.passphrase.trim().length >= 4) {
        void this.syncNow({ silent: true })
      }

      return { ok: true, message: msg, user: profile, repo: targetRepo }
    } catch (err) {
      if (attempt !== this.authAttempt) return cancelled
      const msg = err instanceof Error ? err.message : String(err)
      this.config.lastError = msg
      this.saveConfigFile()
      this.emitStatus()
      return { ok: false, message: msg }
    }
  }

  private async ensureGithubSyncRepo(
    token: string,
    login: string,
    fullRepo: string,
    allowCreate: boolean
  ): Promise<void> {
    const checkRes = await lucentFetch(`${this.githubApiBase}/repos/${fullRepo}`, {
      method: 'GET',
      headers: this.githubHeaders(token),
      timeoutMs: 15_000
    })
    if (checkRes.ok) {
      return
    }
    if (checkRes.status !== 404) {
      const txt = await checkRes.text().catch(() => '')
      throw new Error(`检查同步仓库 ${fullRepo} 失败 HTTP ${checkRes.status}: ${txt.slice(0, 120)}`)
    }

    if (!allowCreate) throw new Error('无法访问原同步仓库，请检查 GitHub 仓库权限。')
    const parts = fullRepo.split('/')
    const owner = parts[0] || login
    const repoName = parts[1] || DEFAULT_SYNC_REPO_NAME
    if (owner.toLowerCase() !== login.toLowerCase()) {
      throw new Error(`仓库 ${fullRepo} 不存在，且非当前账号名下，请先手动创建该私有仓库。`)
    }

    const createRes = await lucentFetch(`${this.githubApiBase}/user/repos`, {
      method: 'POST',
      headers: {
        ...this.githubHeaders(token),
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        name: repoName,
        private: true,
        auto_init: true,
        description: 'Lucent Browser End-to-End Encrypted Sync Vault (AES-256-GCM)'
      }),
      timeoutMs: 20_000
    })
    if (!createRes.ok) {
      const txt = await createRes.text().catch(() => '')
      throw new Error(`自动创建私有仓库 ${fullRepo} 失败 HTTP ${createRes.status}: ${txt.slice(0, 140)}`)
    }
  }

  logoutGithub(): CloudSyncConfig {
    this.resetGithubCheck()
    this.cancelGithubDeviceAuth()
    this.config = {
      ...this.config,
      githubToken: '',
      githubUser: null,
      githubAuthHealth: undefined,
      lastStatus: '已退出 GitHub 账号',
      lastInboxError: undefined,
      lastError: undefined
    }
    if (this.config.backend === 'github') {
      this.config.backend = 'none'
    }
    this.devicesCache = []
    this.handoffDirEtag = null
    this.lastPushedSessionHash = ''
    this.saveConfigFile()
    this.rescheduleTimers()
    this.emitStatus()
    this.currentWindow.sendToast('已退出 GitHub 同步账号', 'info')
    return this.getConfig()
  }

  // ==================== Low-Level Multi-File Encrypted Storage ====================

  private async readRemoteJsonFile(
    relPath: string
  ): Promise<{ envelope: EncryptedEnvelope | null; sha?: string }> {
    const cleanPath = relPath.replace(/^\/+/, '')
    const cfg = this.config

    if (cfg.backend === 'folder') {
      if (!cfg.folderPath.trim()) throw new Error('请填写同步目录路径（如 iCloud Drive / OneDrive 文件夹）。')
      const target = join(cfg.folderPath.trim(), cleanPath)
      if (!existsSync(target)) return { envelope: null }
      return { envelope: JSON.parse(readFileSync(target, 'utf-8')) as EncryptedEnvelope }
    }

    if (cfg.backend === 'github') {
      if (!cfg.githubToken.trim() || !cfg.githubRepo.trim()) {
        throw new Error('请先登录 GitHub 或配置私有仓库。')
      }
      const url = `${this.githubApiBase}/repos/${cfg.githubRepo.trim()}/contents/${cleanPath}`
      const res = await this.githubFileRequest(url, {
        method: 'GET',
        headers: this.githubHeaders(),
        timeoutMs: 20_000
      })
      if (res.status === 404) return { envelope: null }
      if (!res.ok) throw new Error(`GitHub 读取 ${cleanPath} 失败 HTTP ${res.status}`)
      const json = (await res.json()) as { content?: string; sha?: string }
      if (!json.content) return { envelope: null, sha: json.sha }
      const decoded = Buffer.from(json.content.replace(/\n/g, ''), 'base64').toString('utf-8')
      return { envelope: JSON.parse(decoded) as EncryptedEnvelope, sha: json.sha }
    }

    if (cfg.backend === 'webdav') {
      if (!cfg.webdavUrl.trim()) throw new Error('请填写 WebDAV 地址。')
      const base = cfg.webdavUrl.trim().replace(/\/+$/, '')
      const url = base.endsWith('.json') ? base : `${base}/${cleanPath}`
      const auth = Buffer.from(`${cfg.webdavUsername}:${cfg.webdavPassword}`).toString('base64')
      const res = await lucentFetch(url, {
        method: 'GET',
        headers: { Authorization: `Basic ${auth}` },
        timeoutMs: 20_000
      })
      if (res.status === 404) return { envelope: null }
      if (!res.ok) throw new Error(`WebDAV 读取失败 HTTP ${res.status}`)
      const sha = res.headers.get('etag')
      if (!sha || sha.startsWith('W/')) throw new Error('WebDAV 缺少强 ETag，已阻止不安全覆盖')
      return { envelope: (await res.json()) as EncryptedEnvelope, sha }
    }

    throw new Error('请先登录 GitHub 或选择同步方式。')
  }

  private async writeRemoteJsonFile(
    relPath: string,
    env: EncryptedEnvelope,
    commitMessage: string,
    knownSha?: string | null
  ): Promise<void> {
    const cleanPath = relPath.replace(/^\/+/, '')
    const cfg = this.config
    const raw = JSON.stringify(env, null, 2)

    if (cfg.backend === 'folder') {
      const target = join(cfg.folderPath.trim(), cleanPath)
      persistOrThrow(target, env)
      return
    }

    if (cfg.backend === 'webdav') {
      const base = cfg.webdavUrl.trim().replace(/\/+$/, '')
      const url = base.endsWith('.json') ? base : `${base}/${cleanPath}`
      const auth = Buffer.from(`${cfg.webdavUsername}:${cfg.webdavPassword}`).toString('base64')
      if (!base.endsWith('.json')) {
        let directory = base
        for (const part of cleanPath.split('/').slice(0, -1)) {
          directory += '/' + encodeURIComponent(part)
          const created = await lucentFetch(directory, {
            method: 'MKCOL', headers: { Authorization: 'Basic ' + auth }, timeoutMs: 15_000
          })
          if (!created.ok && created.status !== 405) throw new Error('WebDAV MKCOL HTTP ' + created.status)
        }
      }
      const res = await lucentFetch(url, {
        method: 'PUT',
        headers: {
          Authorization: `Basic ${auth}`,
          ...(knownSha ? { 'If-Match': knownSha } : { 'If-None-Match': '*' }),
          'Content-Type': 'application/json'
        },
        body: raw,
        timeoutMs: 25_000
      })
      if ([409, 412, 422].includes(res.status)) throw new SyncConflict('WebDAV 版本冲突')
      if (!res.ok) throw new Error(`WebDAV 写入失败 HTTP ${res.status}`)
      return
    }

    if (cfg.backend === 'github') {
      const url = `${this.githubApiBase}/repos/${cfg.githubRepo.trim()}/contents/${cleanPath}`
      const attemptPut = async (sha?: string): Promise<Response> =>
        this.githubFileRequest(url, {
          method: 'PUT',
          headers: {
            ...this.githubHeaders(),
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            message: commitMessage,
            content: Buffer.from(raw, 'utf-8').toString('base64'),
            ...(sha ? { sha } : {})
          }),
          timeoutMs: 25_000
        })

      const sha = knownSha === undefined ? (await this.readRemoteJsonFile(cleanPath)).sha : knownSha
      const res = await attemptPut(sha ?? undefined)
      if (res.status === 409 || res.status === 422) throw new SyncConflict('远端已变更，请重试同步')
      if (!res.ok) {
        const err = await res.text().catch(() => '')
        throw new Error(`GitHub 写入 ${cleanPath} 失败 HTTP ${res.status}: ${err.slice(0, 160)}`)
      }
    }
  }

  private async listRemoteDirectory(
    relDir: string,
    etag?: string | null
  ): Promise<{ notModified: boolean; etag: string | null; entries: GithubContentEntry[] }> {
    const cleanDir = relDir.replace(/^\/+|\/+$/g, '')
    const cfg = this.config
    if (cfg.backend === 'webdav') {
      const base = cfg.webdavUrl.replace(/\/+$/, '')
      const auth = Buffer.from(cfg.webdavUsername + ':' + cfg.webdavPassword).toString('base64')
      const response = await lucentFetch(base + '/' + cleanDir + '/', {
        method: 'PROPFIND', headers: { Depth: '1', Authorization: 'Basic ' + auth }, timeoutMs: 18_000
      })
      if (response.status === 404) return { notModified: false, etag: null, entries: [] }
      if (!response.ok) throw new Error('WebDAV PROPFIND HTTP ' + response.status)
      const entries: GithubContentEntry[] = []
      for (const match of (await response.text()).matchAll(/<(?:[\w-]+:)?href>([^<]+)<\//gi)) {
        const name = decodeURIComponent(match[1].split('/').pop() ?? '')
        if (!/^[\w.-]+\.enc\.json$/.test(name)) continue
        entries.push({ name, path: cleanDir + '/' + name, sha: '', type: 'file' })
      }
      return { entries, notModified: false, etag: null }
    }

    if (cfg.backend === 'folder') {
      const fullDir = join(cfg.folderPath.trim(), cleanDir)
      if (!existsSync(fullDir)) return { notModified: false, etag: null, entries: [] }
      const files = readdirSync(fullDir).filter((f) => f.endsWith('.enc.json'))
      return {
        notModified: false,
        etag: null,
        entries: files.map((name) => ({
          name,
          path: `${cleanDir}/${name}`,
          sha: '',
          type: 'file'
        }))
      }
    }

    if (cfg.backend === 'github') {
      const url = `${this.githubApiBase}/repos/${cfg.githubRepo.trim()}/contents/${cleanDir}`
      const headers = this.githubHeaders()
      if (etag) headers['If-None-Match'] = etag
      const res = await this.githubFileRequest(url, {
        method: 'GET',
        headers,
        timeoutMs: 18_000
      })
      if (res.status === 304) {
        return { notModified: true, etag: etag ?? null, entries: [] }
      }
      if (res.status === 404) {
        return { notModified: false, etag: null, entries: [] }
      }
      if (!res.ok) {
        throw new Error(`GitHub 读取目录 ${cleanDir} 失败 HTTP ${res.status}`)
      }
      const nextEtag = res.headers.get('etag') || null
      const json = (await res.json()) as GithubContentEntry[] | GithubContentEntry
      const arr = Array.isArray(json) ? json : []
      return {
        notModified: false,
        etag: nextEtag,
        entries: arr.filter((e) => e.type === 'file' && e.name.endsWith('.enc.json'))
      }
    }

    return { notModified: false, etag: null, entries: [] }
  }

  private async deleteRemoteFile(relPath: string, sha: string, message: string): Promise<void> {
    const cleanPath = relPath.replace(/^\/+/, '')
    const cfg = this.config

    if (cfg.backend === 'webdav') {
      const auth = Buffer.from(cfg.webdavUsername + ':' + cfg.webdavPassword).toString('base64')
      const response = await lucentFetch(cfg.webdavUrl.replace(/\/+$/, '') + '/' + cleanPath, {
        method: 'DELETE', headers: { Authorization: 'Basic ' + auth }, timeoutMs: 18_000
      })
      if (!response.ok && response.status !== 404) throw new Error('WebDAV DELETE HTTP ' + response.status)
      return
    }
    if (cfg.backend === 'folder') {
      const target = join(cfg.folderPath.trim(), cleanPath)
      if (existsSync(target)) unlinkSync(target)
      return
    }

    if (cfg.backend === 'github') {
      const url = `${this.githubApiBase}/repos/${cfg.githubRepo.trim()}/contents/${cleanPath}`
      let deleteSha = sha
      if (!deleteSha) {
        const info = await this.readRemoteJsonFile(cleanPath)
        deleteSha = info.sha || ''
      }
      if (!deleteSha) return
      const deleted = await this.githubFileRequest(url, {
        method: 'DELETE',
        headers: {
          ...this.githubHeaders(),
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ message, sha: deleteSha }),
        timeoutMs: 18_000
      })
      if (!deleted.ok && deleted.status !== 404) throw new Error('GitHub DELETE HTTP ' + deleted.status)
    }
  }

  // ==================== Profile Data & Portable Settings Sync ====================

  private collectLocalBundle(): SyncBundlePayload {
    const bookmarks = this.currentWindow.data.listBookmarks()
    const autofillProfiles = this.currentWindow.autofill.list()
    const workflows = this.currentWindow.workflows.list()
    const pageMods = this.currentWindow.pageMods.list()
    const watches = this.currentWindow.watchMonitor.list()
    const containers = this.currentWindow.containers.list()
    const rssFeeds = this.currentWindow.rssReader.getSnapshot().feeds

    const vaultPortableJson = this.currentWindow.vault.getStatus().isLocked
      ? undefined : this.currentWindow.vault.exportToCsv() ?? undefined

    return {
      version: 1,
      exportedAt: Date.now(),
      bookmarks,
      tombstones: {
        bookmarks: this.currentWindow.data.bookmarkDeletions(),
        autofillProfiles: this.currentWindow.autofill.deletions(),
        workflows: this.currentWindow.workflows.deletions(),
        pageMods: this.currentWindow.pageMods.deletions(),
        watches: this.currentWindow.watchMonitor.deletions(),
        containers: this.currentWindow.containers.deletions(),
        rssFeeds: this.currentWindow.rssReader.deletions()
      },
      autofillProfiles,
      workflows,
      pageMods,
      watches,
      containers,
      rssFeeds,
      vaultPortableJson
    }
  }

  private applyMergedBundle(local: SyncBundlePayload, remote: SyncBundlePayload): SyncBundlePayload {
    const { bookmarks: mergedBookmarks, tombstones } = mergeBookmarks(local, remote)
    this.currentWindow.data.replaceBookmarks(mergedBookmarks, tombstones.bookmarks)
    for (const owner of this.windows()) owner.broadcastBookmarks()

    const owner = this.currentWindow
    type Key = 'autofillProfiles' | 'workflows' | 'pageMods' | 'watches' | 'containers' | 'rssFeeds'
    function merge<T extends { id: string }>(key: Key, rows: T[], incoming: T[],
      save: (items: T[], deleted: Deletions) => void): T[] {
      const marks = mergeDeletions({}, local.tombstones?.[key])
      const deleted = mergeDeletions(marks, remote.tombstones?.[key])
      const items = mergeById(rows, incoming ?? [], deleted)
      Object.assign(tombstones, { [key]: deleted })
      save(items, deleted)
      return items
    }
    const mergedAutofill = merge('autofillProfiles', local.autofillProfiles, remote.autofillProfiles,
      (items, marks) => owner.autofill.replaceAll(items, marks))
    const mergedWorkflows = merge('workflows', local.workflows, remote.workflows,
      (items, marks) => owner.workflows.replaceAll(items, marks))
    const mergedMods = merge('pageMods', local.pageMods, remote.pageMods,
      (items, marks) => owner.pageMods.replaceAll(items, marks))
    const mergedWatches = merge('watches', local.watches, remote.watches,
      (items, marks) => owner.watchMonitor.replaceAll(items, marks))
    const mergedContainers = merge('containers', local.containers, remote.containers,
      (items, marks) => owner.containers.replaceAll(items, marks))
    const mergedFeeds = merge('rssFeeds', local.rssFeeds, remote.rssFeeds,
      (items, marks) => owner.rssReader.replaceFeeds(items, marks))

    if (remote.vaultPortableJson && !this.currentWindow.vault.getStatus().isLocked) {
      this.currentWindow.vault.importFromCsv(remote.vaultPortableJson)
    }

    return {
      ...remote,
      tombstones,
      exportedAt: Date.now(),
      bookmarks: mergedBookmarks,
      autofillProfiles: mergedAutofill,
      workflows: mergedWorkflows,
      pageMods: mergedMods,
      watches: mergedWatches,
      containers: mergedContainers,
      rssFeeds: mergedFeeds,
      vaultPortableJson:
        (!this.currentWindow.vault.getStatus().isLocked
          ? this.currentWindow.vault.exportToCsv() ?? undefined
          : undefined) ||
        local.vaultPortableJson ||
        remote.vaultPortableJson
    }
  }

  private async syncPortableSettings(passphrase: string): Promise<boolean> {
    if (!this.config.syncSettings || !this.supportsMultiDeviceFiles()) return false
    const path = 'profile/settings.enc.json'
    const { envelope: remoteEnv, sha } = await this.readRemoteJsonFile(path)
    let appliedRemote = false

    const remote = remoteEnv ? await decryptEnvelope<SyncedSettingsPayload>(remoteEnv, passphrase) : null
    if (remote) {
      if (
        remote?.settings &&
        remote.sourceDeviceId !== this.config.deviceId &&
        remote.updatedAt > this.localSettingsUpdatedAt
      ) {
        this.currentWindow.applySyncedPortableSettings(remote.settings)
        this.localSettingsUpdatedAt = remote.updatedAt
        appliedRemote = true
      }
    }

    const now = Math.max(Date.now(), this.localSettingsUpdatedAt + 1)
    const portable = { ...remote?.settings, ...this.currentWindow.getPortableSettingsSnapshot() }
    delete portable.mcp
    const nextPayload: SyncedSettingsPayload = {
      ...remote,
      version: remote?.version ?? 1,
      updatedAt: now,
      sourceDeviceId: this.config.deviceId,
      settings: portable
    }
    const env = await encryptEnvelope(nextPayload, passphrase)
    await this.writeRemoteJsonFile(
      path,
      env,
      `sync(settings): ${this.config.deviceName} (${new Date(now).toISOString()})`,
      sha ?? null
    )
    this.localSettingsUpdatedAt = now
    return appliedRemote
  }

  // ==================== Multi-Device Live Snapshots & Tab Handoff ====================

  buildMyDeviceSnapshot(): SyncedDeviceSnapshot {
    const session = this.currentWindow.deviceSession()
    return {
      deviceId: this.config.deviceId,
      deviceName: this.config.deviceName,
      platform: getPlatformKind(),
      appVersion: LUCENT_APP_VERSION,
      updatedAt: Date.now(),
      spaceCount: session.spaces.length,
      groupCount: session.tabGroups.length,
      tabCount: session.tabs.length,
      session
    }
  }

  private snapshotQueue: Promise<unknown> = Promise.resolve()

  pushMyDeviceSnapshot(force = false): Promise<SyncedDeviceSnapshot | null> {
    const run = this.snapshotQueue.then(() => retryConflict(() => this.pushSnapshot(force)))
    this.snapshotQueue = run.then(() => undefined, () => undefined)
    return run
  }

  private async pushSnapshot(force: boolean): Promise<SyncedDeviceSnapshot | null> {
    if (!this.config.syncTabsAndDevices || !this.supportsMultiDeviceFiles()) return null
    const pass = this.config.passphrase.trim()
    if (pass.length < 4) return null

    const owner = this.config
    const relPath = `devices/${this.config.deviceId}.enc.json`
    const snap = this.buildMyDeviceSnapshot()
    const hash = hashSessionFingerprint(snap.session)
    if (!force && hash === this.lastPushedSessionHash) return snap
    const previous = await this.readRemoteJsonFile(relPath)
    const prior = previous.envelope ? await decryptEnvelope<SyncedDeviceSnapshot>(previous.envelope, pass) : null
    const env = await encryptEnvelope({ ...prior, ...snap }, pass)
    if (owner !== this.config || this.disposed) return null
    await this.writeRemoteJsonFile(relPath, env, 'sync(device): ' + snap.deviceName, previous.sha ?? null)
    this.lastPushedSessionHash = hash

    // Update local cache immediately
    const idx = this.devicesCache.findIndex((d) => d.deviceId === snap.deviceId)
    if (idx >= 0) this.devicesCache[idx] = snap
    else this.devicesCache.unshift(snap)
    return snap
  }

  async listDevices(forceRefresh = true): Promise<SyncedDeviceSnapshot[]> {
    if (!forceRefresh && this.devicesCache.length > 0) {
      return this.devicesCache.map((d) => ({ ...d }))
    }
    const pass = this.config.passphrase.trim()
    if (!this.supportsMultiDeviceFiles() || pass.length < 4) {
      return this.devicesCache.map((d) => ({ ...d }))
    }

    const dir = await this.listRemoteDirectory('devices')
    const out: SyncedDeviceSnapshot[] = []
    for (const entry of dir.entries) {
      try {
        const { envelope } = await this.readRemoteJsonFile(entry.path)
        if (!envelope) continue
        const dec = await decryptEnvelope<SyncedDeviceSnapshot>(envelope, pass)
        if (dec?.deviceId && dec?.session) {
          out.push(dec)
        }
      } catch {
        // Skip devices encrypted under a different passphrase or corrupted entries
      }
    }

    out.sort((a, b) => {
      if (a.deviceId === this.config.deviceId) return -1
      if (b.deviceId === this.config.deviceId) return 1
      return (b.updatedAt || 0) - (a.updatedAt || 0)
    })
    this.devicesCache = out
    this.emitStatus()
    return out.map((d) => ({ ...d }))
  }

  private buildHandoffSlice(req: SendTabsToDeviceRequest): {
    label: string
    session: SyncedSessionSnapshot
  } {
    const full = this.currentWindow.deviceSession()

    if (req.scope === 'all') {
      return {
        label: `全部空间与标签 (${full.spaces.length} 空间 · ${full.tabGroups.length} 分组 · ${full.tabs.length} 页)`,
        session: full
      }
    }

    if (req.scope === 'space') {
      const targetSpaceId = req.spaceId || full.activeSpaceId
      const sp = full.spaces.find((s) => s.id === targetSpaceId) ?? full.spaces[0]
      if (!sp) return { label: '全部标签', session: full }
      const tabs = full.tabs.filter((t) => t.spaceId === sp.id)
      const gIds = new Set(tabs.map((t) => t.groupId).filter((g): g is string => Boolean(g)))
      const tabGroups = full.tabGroups.filter((g) => gIds.has(g.id))
      return {
        label: sp.name || '当前空间',
        session: {
          version: 1,
          savedAt: Date.now(),
          activeSpaceId: sp.id,
          activeTabId: sp.activeTabId,
          spaces: [sp],
          tabGroups,
          tabs
        }
      }
    }

    if (req.scope === 'group') {
      const group = full.tabGroups.find((g) => g.id === req.groupId)
      const tabs = group ? full.tabs.filter((t) => t.groupId === group.id) : []
      const spIds = new Set(tabs.map((t) => t.spaceId))
      const spaces = full.spaces.filter((s) => spIds.has(s.id))
      return {
        label: group ? `分组「${group.name}」` : '标签分组',
        session: {
          version: 1,
          savedAt: Date.now(),
          activeSpaceId: spaces[0]?.id ?? full.activeSpaceId,
          activeTabId: tabs[0]?.id ?? null,
          spaces: spaces.length > 0 ? spaces : full.spaces.slice(0, 1),
          tabGroups: group ? [group] : [],
          tabs
        }
      }
    }

    // scope === 'tab'
    const tab = full.tabs.find((t) => t.id === (req.tabId || full.activeTabId)) ?? full.tabs[0]
    const tabs = tab ? [tab] : []
    const grp = tab?.groupId ? full.tabGroups.find((g) => g.id === tab.groupId) : undefined
    const sp = tab ? full.spaces.find((s) => s.id === tab.spaceId) : full.spaces[0]
    return {
      label: tab?.title?.slice(0, 24) || '当前标签页',
      session: {
        version: 1,
        savedAt: Date.now(),
        activeSpaceId: sp?.id ?? full.activeSpaceId,
        activeTabId: tab?.id ?? null,
        spaces: sp ? [sp] : full.spaces.slice(0, 1),
        tabGroups: grp ? [grp] : [],
        tabs
      }
    }
  }

  async sendTabsToDevice(
    req: SendTabsToDeviceRequest
  ): Promise<{ ok: boolean; message: string; handoffId?: string; tabCount?: number; groupCount?: number }> {
    const pass = this.config.passphrase.trim()
    if (!this.supportsMultiDeviceFiles()) {
      return { ok: false, message: '请先登录 GitHub（或选择云盘同步目录）。' }
    }
    if (pass.length < 4) {
      return { ok: false, message: '请先设置至少 4 位的端到端加密口令。' }
    }
    const targetId = req.targetDeviceId?.trim()
    if (!targetId) {
      return { ok: false, message: '请选择目标设备。' }
    }

    try {
      const { label, session } = this.buildHandoffSlice(req)
      if (session.tabs.length === 0) {
        return { ok: false, message: '当前没有可发送的标签页。' }
      }

      const handoffId = `ho-${Date.now().toString(36)}-${randomBytes(3).toString('hex')}`
      const payload: TabHandoffPayload = {
        id: handoffId,
        fromDeviceId: this.config.deviceId,
        fromDeviceName: this.config.deviceName,
        toDeviceId: targetId,
        scope: req.scope,
        label,
        createdAt: Date.now(),
        spaceCount: session.spaces.length,
        groupCount: session.tabGroups.length,
        tabCount: session.tabs.length,
        session
      }

      const env = await encryptEnvelope(payload, pass)
      const relPath = `handoff/${targetId}/${handoffId}.enc.json`
      await this.writeRemoteJsonFile(
        relPath,
        env,
        `handoff: ${this.config.deviceName} -> ${targetId} (${payload.tabCount} tabs, ${payload.groupCount} groups)`
      )

      const peer = this.devicesCache.find((d) => d.deviceId === targetId)
      const peerName = peer?.deviceName || targetId
      this.appendHandoffActivity({
        id: handoffId,
        direction: 'sent',
        peerDeviceName: peerName,
        label,
        tabCount: payload.tabCount,
        groupCount: payload.groupCount,
        spaceCount: payload.spaceCount,
        timestamp: payload.createdAt,
        status: 'ok'
      })
      this.emitStatus()

      const msg = `已加密发送 ${payload.tabCount} 个标签页（${payload.groupCount} 个分组）至「${peerName}」，对方在线后将自动静默新建空间打开`
      this.currentWindow.sendToast(msg, 'success')
      return { ok: true, message: msg, handoffId, tabCount: payload.tabCount, groupCount: payload.groupCount }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      return { ok: false, message: `发送失败：${msg}` }
    }
  }

  /**
   * Zero-quota ETag-conditional check for incoming cross-device tab handoffs.
   * When autoReceiveHandoff is enabled (default), silently creates fresh Space(s) with all groups & hibernated tabs!
   */
  checkHandoffInboxNow(opts: { silent?: boolean } = {}): Promise<InboxResult> {
    const source = this.config
    if (this.inbox?.source === source) return this.inbox.result
    const result = this.receiveInbox(opts).then(outcome => {
      if (source !== this.config || this.disposed || this.githubPaused) return outcome
      const previous = source.lastInboxError
      const warning = outcome.ok ? undefined : '收件失败：' + outcome.message
      if (previous === warning) return outcome
      source.lastInboxError = warning
      if (previous && source.lastError === previous && source.lastStatus === '部分成功') {
        source.lastError = warning
        if (!warning) source.lastStatus = '同步成功'
      }
      this.saveConfigFile()
      this.emitStatus()
      return outcome
    }).catch(() => ({
      ok: false, receivedCount: 0, tabCount: 0, groupCount: 0, message: '无法保存收件状态，请检查本地存储。'
    })).finally(() => {
      if (this.inbox?.result === result) this.inbox = undefined
    })
    this.inbox = { source, result }
    return result
  }

  private async receiveInbox(opts: { silent?: boolean }): Promise<InboxResult> {
    const pass = this.config.passphrase.trim()
    if (!this.supportsMultiDeviceFiles() || pass.length < 4) {
      return { ok: false, receivedCount: 0, tabCount: 0, groupCount: 0, message: '尚未配置同步账号或加密口令' }
    }

    const source = this.config
    let unreadable = 0
    let receivedCount = 0
    let totalTabs = 0
    let totalGroups = 0
    try {
      const inboxDir = `handoff/${this.config.deviceId}`
      const dir = await this.listRemoteDirectory(inboxDir, opts.silent ? this.handoffDirEtag : null)
      if (source !== this.config || this.disposed) throw Error('同步配置已变更')
      if (dir.notModified) {
        return { ok: true, receivedCount: 0, tabCount: 0, groupCount: 0, message: '暂无新推送' }
      }
      this.handoffDirEtag = dir.entries.length ? null : dir.etag

      const sorted = [...dir.entries].sort((a, b) => a.name.localeCompare(b.name))
      for (const entry of sorted) {
        if (source !== this.config || this.disposed) throw Error('同步配置已变更')
        const fileId = entry.name.replace(/\.enc\.json$/, '')
        if (this.consumedHandoffIds.includes(fileId) || this.currentWindow.sessions.hasReceipt(fileId)) {
          // Already applied earlier — clean up lingering remote file silently
          await this.deleteRemoteFile(entry.path, entry.sha, `handoff(cleanup): ${fileId}`)
          continue
        }

        const { envelope, sha } = await this.readRemoteJsonFile(entry.path)
        if (!envelope) continue

        let payload: TabHandoffPayload
        try {
          payload = await decryptEnvelope<TabHandoffPayload>(envelope, pass)
        } catch {
          unreadable++
          continue
        }

        if (source !== this.config || this.disposed) throw Error('同步配置已变更')
        if (!payload.id || payload.id !== fileId) throw Error('推送文件与消息 ID 不一致')
        const browser = this.currentWindow
        let imported = { tabCount: 0, groupCount: 0, spaceCount: 0 }
        browser.sessions.commitHandoff(fileId, () => browser.deviceSession(), () => {
          imported = browser.importSyncedSession(payload.session, {
            mode: 'new-spaces', silent: true, sourceDeviceName: payload.fromDeviceName, label: payload.label
          })
          if (!imported.tabCount) throw new Error('推送未导入任何标签，保留远端消息')
        })
        this.consumedHandoffIds = [...new Set([...this.consumedHandoffIds, fileId, payload.id])].slice(-120)
        this.saveConfigFile()
        await this.deleteRemoteFile(
          entry.path,
          sha || entry.sha,
          `handoff(ack): received by ${this.config.deviceName}`
        )
        if (source !== this.config || this.disposed) throw Error('同步配置已变更')
        this.handoffDirEtag = null

        receivedCount += 1
        totalTabs += imported.tabCount
        totalGroups += imported.groupCount

        this.appendHandoffActivity({
          id: payload.id || fileId,
          direction: 'received',
          peerDeviceName: payload.fromDeviceName,
          label: payload.label,
          tabCount: imported.tabCount,
          groupCount: imported.groupCount,
          spaceCount: imported.spaceCount,
          timestamp: Date.now(),
          status: 'ok'
        })

        this.currentWindow.sendToast(
          `已自动静默接收来自「${payload.fromDeviceName}」的 ${imported.tabCount} 个标签页（${imported.groupCount} 个分组）并新建 ${imported.spaceCount} 个空间`,
          'success'
        )
      }

      if (receivedCount > 0) this.emitStatus()
      if (unreadable) {
        return {
          ok: false, receivedCount, tabCount: totalTabs, groupCount: totalGroups,
          message: '有 ' + unreadable + ' 条推送无法解密，已保留。请核对两台设备的同步口令。'
        }
      }
      const msg =
        receivedCount > 0
          ? `已自动接收 ${receivedCount} 条推送（共 ${totalTabs} 页 · ${totalGroups} 分组）`
          : '暂无新的跨设备推送'
      return { ok: true, receivedCount, tabCount: totalTabs, groupCount: totalGroups, message: msg }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      return { ok: false, receivedCount, tabCount: totalTabs, groupCount: totalGroups, message: msg }
    }
  }

  async pullDeviceTabs(
    req: PullDeviceTabsRequest
  ): Promise<{ ok: boolean; message: string; spaceCount?: number; groupCount?: number; tabCount?: number }> {
    let device = this.devicesCache.find((d) => d.deviceId === req.deviceId)
    if (!device) {
      await this.listDevices(true)
      device = this.devicesCache.find((d) => d.deviceId === req.deviceId)
    }
    if (!device) {
      return { ok: false, message: '未找到该设备的云端快照，请先刷新设备列表。' }
    }

    if (req.tabUrl) {
      this.currentWindow.createTab(req.tabUrl, true)
      return { ok: true, message: '已打开远端标签页', spaceCount: 0, groupCount: 0, tabCount: 1 }
    }

    let session = device.session
    let label = device.deviceName
    if (req.groupId) {
      const grp = session.tabGroups.find((g) => g.id === req.groupId)
      const tabs = session.tabs.filter((t) => t.groupId === req.groupId)
      const sp = session.spaces.find((s) => tabs[0] && s.id === tabs[0].spaceId) ?? session.spaces[0]
      session = {
        version: 1,
        savedAt: Date.now(),
        activeSpaceId: sp?.id ?? session.activeSpaceId,
        activeTabId: tabs[0]?.id ?? null,
        spaces: sp ? [sp] : session.spaces.slice(0, 1),
        tabGroups: grp ? [grp] : [],
        tabs
      }
      label = grp ? `分组「${grp.name}」` : label
    } else if (req.spaceId) {
      const sp = session.spaces.find((s) => s.id === req.spaceId)
      if (sp) {
        const tabs = session.tabs.filter((t) => t.spaceId === sp.id)
        const gIds = new Set(tabs.map((t) => t.groupId).filter((g): g is string => Boolean(g)))
        session = {
          version: 1,
          savedAt: Date.now(),
          activeSpaceId: sp.id,
          activeTabId: sp.activeTabId,
          spaces: [sp],
          tabGroups: session.tabGroups.filter((g) => gIds.has(g.id)),
          tabs
        }
        label = sp.name || label
      }
    }

    const res = this.currentWindow.importSyncedSession(session, {
      mode: req.mode ?? 'new-spaces',
      silent: Boolean(req.silent),
      sourceDeviceName: device.deviceName,
      label
    })
    const msg = `已从「${device.deviceName}」恢复 ${res.tabCount} 个标签页（${res.groupCount} 个分组）`
    this.currentWindow.sendToast(msg, 'success')
    return { ok: true, message: msg, ...res }
  }

  // ==================== Full Bi-Directional Cloud Sync ====================

  private syncing?: Promise<CloudSyncResult>

  syncNow(opts: { silent?: boolean } = {}): Promise<CloudSyncResult> {
    this.syncing ??= this.syncProfile(opts).finally(() => { this.syncing = undefined })
    return this.syncing
  }

  private async syncProfile(opts: { silent?: boolean }): Promise<CloudSyncResult> {
    const source = this.config
    if (this.githubPaused) return { ok: false, message: AUTH_PAUSED }
    if (this.config.backend === 'none') {
      return { ok: false, message: '请先登录 GitHub 或选择同步通道（WebDAV / 云盘文件夹）。' }
    }
    const pass = this.config.passphrase.trim()
    if (pass.length < 4) {
      return { ok: false, message: '请先设置至少 4 位的端到端同步加密口令。' }
    }

    try {
      // 1. Sync encrypted profile data (bookmarks, passwords, workflows, pageMods, watches, containers, rss)
      const dataPath =
        this.config.backend === 'github'
          ? (this.config.githubPath || 'profile/data.enc.json').replace(/^\/+/, '')
          : 'lucent-sync-vault.enc.json'

      const merged = await retryConflict(async () => {
        let pulled = await this.readRemoteJsonFile(dataPath)
        // Backward compatibility: migrate legacy v1 root file if profile/data.enc.json doesn't exist yet
        if (!pulled.envelope && this.config.backend === 'github' && dataPath !== 'lucent-sync-vault.enc.json') {
          const legacy = await this.readRemoteJsonFile('lucent-sync-vault.enc.json')
          if (legacy.envelope) {
            pulled = { envelope: legacy.envelope, sha: undefined }
          }
        }
        const remote = pulled.envelope ? await decryptEnvelope<SyncBundlePayload>(pulled.envelope, pass) : null
        if (source !== this.config || this.disposed) throw new Error('同步配置已变更')
        const local = this.collectLocalBundle()
        const next = remote ? this.applyMergedBundle(local, remote) : local
        const envelope = await encryptEnvelope(next, pass)
        if (source !== this.config || this.disposed) throw new Error('同步配置已变更')
        await this.writeRemoteJsonFile(dataPath, envelope, 'sync(profile): ' + this.config.deviceName, pulled.sha ?? null)
        if (source !== this.config || this.disposed) throw new Error('同步配置已变更')
        return next
      })

      // 2. Sync portable browser settings
      let settingsApplied = false
      if (this.config.syncSettings && this.supportsMultiDeviceFiles()) {
        settingsApplied = await retryConflict(() => this.syncPortableSettings(pass))
      }

      // 3. Push this device's live spaces / groups / tabs & refresh all remote devices
      let mySnap: SyncedDeviceSnapshot | null = null
      let devices: SyncedDeviceSnapshot[] = []
      if (this.config.syncTabsAndDevices && this.supportsMultiDeviceFiles()) {
        mySnap = await this.pushMyDeviceSnapshot(true)
        devices = await this.listDevices(true)
      }

      // 4. Process any pending incoming cross-device tab handoffs immediately
      if (source !== this.config || this.disposed) throw Error('同步配置已变更')
      const inbox = source.autoReceiveHandoff && this.supportsMultiDeviceFiles()
        ? await this.checkHandoffInboxNow({ silent: false }) : undefined
      if (this.githubPaused) return { ok: false, message: AUTH_PAUSED }
      if (source !== this.config || this.disposed) throw Error('同步配置已变更')
      const partial = inbox?.ok === false
      const syncedAt = Date.now()
      source.lastSyncedAt = syncedAt
      source.lastStatus = partial ? '部分成功' : '同步成功'
      source.lastInboxError = partial ? '收件失败：' + inbox.message : undefined
      source.lastError = source.lastInboxError
      this.saveConfigFile()
      this.emitStatus()

      const msg = `端到端加密同步完成（书签 ${merged.bookmarks.length} · 本机 ${mySnap?.tabCount ?? 0} 页/${mySnap?.groupCount ?? 0} 组 · ${devices.length || 1} 台设备）`
      if (!opts.silent && !partial) this.currentWindow.sendToast(msg, 'success')
      return {
        ok: !partial,
        partial,
        message: partial ? '资料已同步，跨设备收件失败。请重试收件。' : msg,
        syncedAt,
        counts: {
          bookmarks: merged.bookmarks.length,
          passwords: merged.vaultPortableJson
            ? Math.max(0, merged.vaultPortableJson.split('\n').length - 1)
            : 0,
          workflows: merged.workflows.length,
          mods: merged.pageMods.length,
          feeds: merged.rssFeeds.length,
          settingsApplied,
          spaces: mySnap?.spaceCount ?? 0,
          groups: mySnap?.groupCount ?? 0,
          tabs: mySnap?.tabCount ?? 0,
          devices: devices.length,
          handoffsReceived: inbox?.receivedCount ?? 0
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      if (this.githubPaused) return { ok: false, message: AUTH_PAUSED }
      if (source !== this.config || this.disposed) return { ok: false, message: msg }
      this.config.lastError = msg
      this.config.lastStatus = '同步失败'
      this.saveConfigFile()
      this.emitStatus()
      return { ok: false, message: msg }
    }
  }
}
