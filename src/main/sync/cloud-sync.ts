import { app, clipboard, safeStorage } from 'electron'
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  pbkdf2Sync,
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

interface EncryptedEnvelope {
  v: 1
  algo: 'aes-256-gcm'
  salt: string
  iv: string
  tag: string
  ciphertext: string
  updatedAt: number
}

interface SyncBundlePayload {
  version: 1
  exportedAt: number
  bookmarks: unknown[]
  autofillProfiles: unknown[]
  workflows: unknown[]
  pageMods: unknown[]
  watches: unknown[]
  containers: unknown[]
  rssFeeds: unknown[]
  vaultPortableJson?: string
}

interface SyncedSettingsPayload {
  version: 1
  updatedAt: number
  sourceDeviceId: string
  settings: Partial<LucentSettings>
}

interface GithubContentEntry {
  name: string
  path: string
  sha: string
  type: 'file' | 'dir'
  content?: string
}

function encryptEnvelope<T>(payload: T, passphrase: string): EncryptedEnvelope {
  const salt = randomBytes(16)
  const iv = randomBytes(12)
  const key = pbkdf2Sync(passphrase, salt, 120_000, 32, 'sha256')
  const cipher = createCipheriv('aes-256-gcm', key, iv)
  const plain = Buffer.from(JSON.stringify(payload), 'utf-8')
  const enc = Buffer.concat([cipher.update(plain), cipher.final()])
  const tag = cipher.getAuthTag()
  return {
    v: 1,
    algo: 'aes-256-gcm',
    salt: salt.toString('base64'),
    iv: iv.toString('base64'),
    tag: tag.toString('base64'),
    ciphertext: enc.toString('base64'),
    updatedAt: Date.now()
  }
}

function decryptEnvelope<T>(env: EncryptedEnvelope, passphrase: string): T {
  const salt = Buffer.from(env.salt, 'base64')
  const iv = Buffer.from(env.iv, 'base64')
  const tag = Buffer.from(env.tag, 'base64')
  const key = pbkdf2Sync(passphrase, salt, 120_000, 32, 'sha256')
  const decipher = createDecipheriv('aes-256-gcm', key, iv)
  decipher.setAuthTag(tag)
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(env.ciphertext, 'base64')),
    decipher.final()
  ])
  return JSON.parse(decrypted.toString('utf-8')) as T
}

function mergeById<T extends { id?: string; updatedAt?: number; createdAt?: number }>(
  localList: T[],
  remoteList: T[]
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
      if (localTs >= remoteTs) map.set(item.id, item)
    }
  }
  return Array.from(map.values())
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
  private handoffPollInFlight = false
  private disposed = false

  constructor(private browser: BrowserManager) {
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
          void this.checkHandoffInboxNow({ silent: true }).catch(() => {})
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
      if (!existsSync(this.configPath)) {
        return defaults
      }
      const raw = JSON.parse(readFileSync(this.configPath, 'utf-8')) as
        | PersistedSyncConfigFile
        | Partial<CloudSyncConfig>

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
    try {
      mkdirSync(dirname(this.configPath), { recursive: true })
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
      const tmp = `${this.configPath}.${process.pid}.tmp`
      writeFileSync(tmp, JSON.stringify(payload, null, 2), 'utf-8')
      renameSync(tmp, this.configPath)
    } catch {
      // Ignore write failures
    }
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
    this.browser.emitSyncStatus(event)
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
    const prevRepo = this.config.githubRepo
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
    if (this.config.githubRepo !== prevRepo) {
      this.handoffDirEtag = null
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
    if (this.githubPaused && this.sessionPushTimer) clearTimeout(this.sessionPushTimer)
    if (health.status !== 'checking') {
      this.config.lastStatus = this.githubPaused ? AUTH_PAUSED : 'GitHub 授权有效'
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
      this.browser.createTab(uri, true)
      this.browser.sendToast('授权码已复制，请在 GitHub 页面粘贴并确认授权。', 'info')
    } catch {
      this.browser.sendToast('请在同步设置中复制授权码并打开 GitHub 授权页。', 'warn')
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
        lastStatus: `已登录 @${profile.login}`
      }
      this.handoffDirEtag = null
      this.saveConfigFile()
      this.rescheduleTimers()
      this.emitStatus()

      const msg = `已登录 GitHub (@${profile.login})，私有同步库 ${targetRepo} 已就绪`
      this.browser.sendToast(msg, 'success')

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
    this.browser.sendToast('已退出 GitHub 同步账号', 'info')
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
      return { envelope: (await res.json()) as EncryptedEnvelope }
    }

    throw new Error('请先登录 GitHub 或选择同步方式。')
  }

  private async writeRemoteJsonFile(
    relPath: string,
    env: EncryptedEnvelope,
    commitMessage: string,
    knownSha?: string
  ): Promise<void> {
    const cleanPath = relPath.replace(/^\/+/, '')
    const cfg = this.config
    const raw = JSON.stringify(env, null, 2)

    if (cfg.backend === 'folder') {
      const target = join(cfg.folderPath.trim(), cleanPath)
      mkdirSync(dirname(target), { recursive: true })
      const tmp = `${target}.${process.pid}.tmp`
      writeFileSync(tmp, raw, 'utf-8')
      renameSync(tmp, target)
      return
    }

    if (cfg.backend === 'webdav') {
      const base = cfg.webdavUrl.trim().replace(/\/+$/, '')
      const url = base.endsWith('.json') ? base : `${base}/${cleanPath}`
      const auth = Buffer.from(`${cfg.webdavUsername}:${cfg.webdavPassword}`).toString('base64')
      const res = await lucentFetch(url, {
        method: 'PUT',
        headers: {
          Authorization: `Basic ${auth}`,
          'Content-Type': 'application/json'
        },
        body: raw,
        timeoutMs: 25_000
      })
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

      let shaToUse = knownSha
      if (!shaToUse) {
        try {
          const existing = await this.readRemoteJsonFile(cleanPath)
          shaToUse = existing.sha
        } catch {
          // File may not exist yet
        }
      }

      let res = await attemptPut(shaToUse)
      // Auto-resolve 409 SHA conflicts once
      if (res.status === 409 || res.status === 422) {
        const refreshed = await this.readRemoteJsonFile(cleanPath).catch(() => ({ sha: undefined }))
        if (refreshed.sha && refreshed.sha !== shaToUse) {
          res = await attemptPut(refreshed.sha)
        }
      }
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

    if (cfg.backend === 'folder') {
      const target = join(cfg.folderPath.trim(), cleanPath)
      try {
        if (existsSync(target)) unlinkSync(target)
      } catch {
        // Ignore
      }
      return
    }

    if (cfg.backend === 'github') {
      const url = `${this.githubApiBase}/repos/${cfg.githubRepo.trim()}/contents/${cleanPath}`
      let deleteSha = sha
      if (!deleteSha) {
        const info = await this.readRemoteJsonFile(cleanPath).catch(() => ({ sha: undefined }))
        deleteSha = info.sha || ''
      }
      if (!deleteSha) return
      await this.githubFileRequest(url, {
        method: 'DELETE',
        headers: {
          ...this.githubHeaders(),
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ message, sha: deleteSha }),
        timeoutMs: 18_000
      }).catch(() => {})
    }
  }

  // ==================== Profile Data & Portable Settings Sync ====================

  private readLocalJsonArray(filename: string): unknown[] {
    try {
      const p = join(app.getPath('userData'), filename)
      if (!existsSync(p)) return []
      const parsed = JSON.parse(readFileSync(p, 'utf-8'))
      return Array.isArray(parsed) ? parsed : []
    } catch {
      return []
    }
  }

  private writeLocalJsonArray(filename: string, data: unknown[]): void {
    try {
      const p = join(app.getPath('userData'), filename)
      mkdirSync(dirname(p), { recursive: true })
      writeFileSync(p, JSON.stringify(data, null, 2), 'utf-8')
    } catch {
      // Ignore
    }
  }

  private collectLocalBundle(): SyncBundlePayload {
    const bookmarks = this.browser.data.listBookmarks()
    const autofillProfiles = this.browser.autofill.list()
    const workflows = this.browser.workflows.list()
    const pageMods = this.browser.pageMods.list()
    const watches = this.browser.watchMonitor.list()
    const containers = this.browser.containers.list()
    const rssFeeds = this.readLocalJsonArray('lucent-rss-feeds.json')

    let vaultPortableJson: string | undefined
    try {
      if (!this.browser.vault.getStatus().isLocked) {
        vaultPortableJson = this.browser.vault.exportToCsv() ?? undefined
      }
    } catch {
      // Keep password vault skipped if locked
    }

    return {
      version: 1,
      exportedAt: Date.now(),
      bookmarks,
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
    const mergedBookmarks = mergeById(
      local.bookmarks as Array<{ id?: string; url?: string; title?: string; folder?: string; createdAt?: number }>,
      (remote.bookmarks ?? []) as Array<{ id?: string; url?: string; title?: string; folder?: string; createdAt?: number }>
    )
    const existingUrls = new Set(this.browser.data.listBookmarks().map((b) => b.url))
    let addedBookmark = false
    for (const bm of mergedBookmarks) {
      if (bm.url && !existingUrls.has(bm.url)) {
        this.browser.data.toggleBookmark(
          bm.url,
          bm.title || bm.url,
          undefined,
          bm.folder || '同步书签'
        )
        addedBookmark = true
      }
    }
    if (addedBookmark) this.browser.broadcastBookmarks()

    const mergedAutofill = mergeById(
      local.autofillProfiles as Array<{ id?: string; updatedAt?: number }>,
      (remote.autofillProfiles ?? []) as Array<{ id?: string; updatedAt?: number }>
    )
    this.writeLocalJsonArray('lucent-autofill-profiles.json', mergedAutofill)

    const mergedWorkflows = mergeById(
      local.workflows as Array<{ id?: string; updatedAt?: number }>,
      (remote.workflows ?? []) as Array<{ id?: string; updatedAt?: number }>
    )
    this.writeLocalJsonArray('lucent-ai-workflows.json', mergedWorkflows)

    const mergedMods = mergeById(
      local.pageMods as Array<{ id?: string; updatedAt?: number }>,
      (remote.pageMods ?? []) as Array<{ id?: string; updatedAt?: number }>
    )
    this.writeLocalJsonArray('lucent-page-mods.json', mergedMods)

    const mergedWatches = mergeById(
      local.watches as Array<{ id?: string; createdAt?: number }>,
      (remote.watches ?? []) as Array<{ id?: string; createdAt?: number }>
    )
    this.writeLocalJsonArray('lucent-ai-watches.json', mergedWatches)

    const mergedContainers = mergeById(
      local.containers as Array<{ id?: string; createdAt?: number }>,
      (remote.containers ?? []) as Array<{ id?: string; createdAt?: number }>
    )
    if (mergedContainers.length > 0) {
      this.browser.containers.replaceAll(mergedContainers as import('@shared/types').AccountContainer[])
    }

    const mergedFeeds = mergeById(
      local.rssFeeds as Array<{ id?: string }>,
      (remote.rssFeeds ?? []) as Array<{ id?: string }>
    )
    this.writeLocalJsonArray('lucent-rss-feeds.json', mergedFeeds)

    if (remote.vaultPortableJson && !this.browser.vault.getStatus().isLocked) {
      try {
        this.browser.vault.importFromCsv(remote.vaultPortableJson)
      } catch {
        // Ignore duplicate/locked errors
      }
    }

    return {
      version: 1,
      exportedAt: Date.now(),
      bookmarks: mergedBookmarks,
      autofillProfiles: mergedAutofill,
      workflows: mergedWorkflows,
      pageMods: mergedMods,
      watches: mergedWatches,
      containers: mergedContainers,
      rssFeeds: mergedFeeds,
      vaultPortableJson:
        (!this.browser.vault.getStatus().isLocked
          ? this.browser.vault.exportToCsv() ?? undefined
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

    if (remoteEnv) {
      const remote = decryptEnvelope<SyncedSettingsPayload>(remoteEnv, passphrase)
      if (
        remote?.settings &&
        remote.sourceDeviceId !== this.config.deviceId &&
        remote.updatedAt > this.localSettingsUpdatedAt
      ) {
        this.browser.applySyncedPortableSettings(remote.settings)
        this.localSettingsUpdatedAt = remote.updatedAt
        appliedRemote = true
      }
    }

    const now = Math.max(Date.now(), this.localSettingsUpdatedAt + 1)
    const nextPayload: SyncedSettingsPayload = {
      version: 1,
      updatedAt: now,
      sourceDeviceId: this.config.deviceId,
      settings: this.browser.getPortableSettingsSnapshot()
    }
    const env = encryptEnvelope(nextPayload, passphrase)
    await this.writeRemoteJsonFile(
      path,
      env,
      `sync(settings): ${this.config.deviceName} (${new Date(now).toISOString()})`,
      sha
    )
    this.localSettingsUpdatedAt = now
    return appliedRemote
  }

  // ==================== Multi-Device Live Snapshots & Tab Handoff ====================

  buildMyDeviceSnapshot(): SyncedDeviceSnapshot {
    const session = this.browser.buildPersistedSession()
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

  async pushMyDeviceSnapshot(force = false): Promise<SyncedDeviceSnapshot | null> {
    if (!this.config.syncTabsAndDevices || !this.supportsMultiDeviceFiles()) return null
    const pass = this.config.passphrase.trim()
    if (pass.length < 4) return null

    const snap = this.buildMyDeviceSnapshot()
    const hash = hashSessionFingerprint(snap.session)
    if (!force && hash === this.lastPushedSessionHash) {
      return snap
    }

    const relPath = `devices/${this.config.deviceId}.enc.json`
    const env = encryptEnvelope(snap, pass)
    await this.writeRemoteJsonFile(
      relPath,
      env,
      `sync(device): ${snap.deviceName} (${snap.spaceCount} spaces, ${snap.groupCount} groups, ${snap.tabCount} tabs)`
    )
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
        const dec = decryptEnvelope<SyncedDeviceSnapshot>(envelope, pass)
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
    const full = this.browser.buildPersistedSession()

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

      const env = encryptEnvelope(payload, pass)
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
      this.browser.sendToast(msg, 'success')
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
  async checkHandoffInboxNow(opts: { silent?: boolean } = {}): Promise<{
    ok: boolean
    receivedCount: number
    tabCount: number
    groupCount: number
    message: string
  }> {
    if (this.handoffPollInFlight) {
      return { ok: true, receivedCount: 0, tabCount: 0, groupCount: 0, message: '检查进行中' }
    }
    const pass = this.config.passphrase.trim()
    if (!this.supportsMultiDeviceFiles() || pass.length < 4) {
      return { ok: false, receivedCount: 0, tabCount: 0, groupCount: 0, message: '尚未配置同步账号或加密口令' }
    }

    this.handoffPollInFlight = true
    let receivedCount = 0
    let totalTabs = 0
    let totalGroups = 0
    try {
      const inboxDir = `handoff/${this.config.deviceId}`
      const dir = await this.listRemoteDirectory(inboxDir, opts.silent ? this.handoffDirEtag : null)
      if (dir.notModified) {
        return { ok: true, receivedCount: 0, tabCount: 0, groupCount: 0, message: '暂无新推送' }
      }
      this.handoffDirEtag = dir.etag

      const sorted = [...dir.entries].sort((a, b) => a.name.localeCompare(b.name))
      for (const entry of sorted) {
        const fileId = entry.name.replace(/\.enc\.json$/, '')
        if (this.consumedHandoffIds.includes(fileId)) {
          // Already applied earlier — clean up lingering remote file silently
          await this.deleteRemoteFile(entry.path, entry.sha, `handoff(cleanup): ${fileId}`)
          continue
        }

        const { envelope, sha } = await this.readRemoteJsonFile(entry.path)
        if (!envelope) continue

        let payload: TabHandoffPayload
        try {
          payload = decryptEnvelope<TabHandoffPayload>(envelope, pass)
        } catch {
          this.config.lastError = '收到跨设备推送，但加密口令不匹配，无法解密。请核对两台设备的端到端同步口令。'
          this.saveConfigFile()
          this.emitStatus()
          continue
        }

        const imported = this.browser.importSyncedSession(payload.session, {
          mode: 'new-spaces',
          silent: true,
          sourceDeviceName: payload.fromDeviceName,
          label: payload.label
        })

        this.consumedHandoffIds.push(payload.id || fileId)
        if (this.consumedHandoffIds.length > 120) {
          this.consumedHandoffIds = this.consumedHandoffIds.slice(-120)
        }

        // Remove consumed handoff file from inbox
        await this.deleteRemoteFile(
          entry.path,
          sha || entry.sha,
          `handoff(ack): received by ${this.config.deviceName}`
        )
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

        this.browser.sendToast(
          `已自动静默接收来自「${payload.fromDeviceName}」的 ${imported.tabCount} 个标签页（${imported.groupCount} 个分组）并新建 ${imported.spaceCount} 个空间`,
          'success'
        )
      }

      if (receivedCount > 0) {
        this.emitStatus()
      }
      const msg =
        receivedCount > 0
          ? `已自动接收 ${receivedCount} 条推送（共 ${totalTabs} 页 · ${totalGroups} 分组）`
          : '暂无新的跨设备推送'
      return { ok: true, receivedCount, tabCount: totalTabs, groupCount: totalGroups, message: msg }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      return { ok: false, receivedCount, tabCount: totalTabs, groupCount: totalGroups, message: msg }
    } finally {
      this.handoffPollInFlight = false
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
      this.browser.createTab(req.tabUrl, true)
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

    const res = this.browser.importSyncedSession(session, {
      mode: req.mode ?? 'new-spaces',
      silent: Boolean(req.silent),
      sourceDeviceName: device.deviceName,
      label
    })
    const msg = `已从「${device.deviceName}」恢复 ${res.tabCount} 个标签页（${res.groupCount} 个分组）`
    this.browser.sendToast(msg, 'success')
    return { ok: true, message: msg, ...res }
  }

  // ==================== Full Bi-Directional Cloud Sync ====================

  async syncNow(opts: { silent?: boolean } = {}): Promise<CloudSyncResult> {
    if (this.githubPaused) return { ok: false, message: AUTH_PAUSED }
    const token = this.config.githubToken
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

      const local = this.collectLocalBundle()
      let pulled = await this.readRemoteJsonFile(dataPath)
      // Backward compatibility: migrate legacy v1 root file if profile/data.enc.json doesn't exist yet
      if (!pulled.envelope && this.config.backend === 'github' && dataPath !== 'lucent-sync-vault.enc.json') {
        const legacy = await this.readRemoteJsonFile('lucent-sync-vault.enc.json').catch(() => ({
          envelope: null,
          sha: undefined
        }))
        if (legacy.envelope) {
          pulled = { envelope: legacy.envelope, sha: undefined }
        }
      }

      let merged = local
      if (pulled.envelope) {
        try {
          const remoteBundle = decryptEnvelope<SyncBundlePayload>(pulled.envelope, pass)
          merged = this.applyMergedBundle(local, remoteBundle)
        } catch {
          throw new Error('远端加密数据解密失败，请核对两台电脑的「端到端加密口令」是否一致。')
        }
      }

      const nextEnvelope = encryptEnvelope(merged, pass)
      await this.writeRemoteJsonFile(
        dataPath,
        nextEnvelope,
        `sync(profile): ${this.config.deviceName} (${new Date().toISOString()})`,
        pulled.sha
      )

      // 2. Sync portable browser settings
      let settingsApplied = false
      if (this.config.syncSettings && this.supportsMultiDeviceFiles()) {
        settingsApplied = await this.syncPortableSettings(pass)
      }

      // 3. Push this device's live spaces / groups / tabs & refresh all remote devices
      let mySnap: SyncedDeviceSnapshot | null = null
      let devices: SyncedDeviceSnapshot[] = []
      if (this.config.syncTabsAndDevices && this.supportsMultiDeviceFiles()) {
        mySnap = await this.pushMyDeviceSnapshot(true)
        devices = await this.listDevices(true)
      }

      // 4. Process any pending incoming cross-device tab handoffs immediately
      let handoffsReceived = 0
      if (this.config.autoReceiveHandoff && this.supportsMultiDeviceFiles()) {
        const ho = await this.checkHandoffInboxNow({ silent: false })
        handoffsReceived = ho.receivedCount
      }

      if (this.githubPaused) return { ok: false, message: AUTH_PAUSED }
      const syncedAt = Date.now()
      this.config.lastSyncedAt = syncedAt
      this.config.lastStatus = '同步成功'
      this.config.lastError = undefined
      this.saveConfigFile()
      this.emitStatus()

      const msg = `端到端加密同步完成（书签 ${merged.bookmarks.length} · 本机 ${mySnap?.tabCount ?? 0} 页/${mySnap?.groupCount ?? 0} 组 · ${devices.length || 1} 台设备）`
      if (!opts.silent) {
        this.browser.sendToast(msg, 'success')
      }
      return {
        ok: true,
        message: msg,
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
          handoffsReceived
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      if (this.githubPaused) return { ok: false, message: AUTH_PAUSED }
      if (token !== this.config.githubToken) return { ok: false, message: msg }
      this.config.lastError = msg
      this.config.lastStatus = '同步失败'
      this.saveConfigFile()
      this.emitStatus()
      return { ok: false, message: msg }
    }
  }
}
