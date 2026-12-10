import { app } from 'electron'
import { createCipheriv, createDecipheriv, pbkdf2Sync, randomBytes } from 'crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs'
import { dirname, join } from 'path'
import type { CloudSyncConfig, CloudSyncResult } from '@shared/types'
import { lucentFetch } from '@main/ai/llm-client'
import type { BrowserManager } from '@main/window/browser-manager'

const DEFAULT_SYNC_CONFIG: CloudSyncConfig = {
  backend: 'none',
  passphrase: '',
  autoSync: false,
  githubToken: '',
  githubRepo: '',
  githubPath: 'lucent-sync-vault.enc.json',
  webdavUrl: '',
  webdavUsername: '',
  webdavPassword: '',
  folderPath: ''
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

function encryptEnvelope(payload: SyncBundlePayload, passphrase: string): EncryptedEnvelope {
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

function decryptEnvelope(env: EncryptedEnvelope, passphrase: string): SyncBundlePayload {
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
  return JSON.parse(decrypted.toString('utf-8')) as SyncBundlePayload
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

export class CloudSyncEngine {
  private configPath: string
  private config: CloudSyncConfig
  private timer: ReturnType<typeof setInterval> | null = null

  constructor(private browser: BrowserManager) {
    this.configPath = join(app.getPath('userData'), 'lucent-cloud-sync-config.json')
    this.config = this.loadConfig()
    this.rescheduleAutoSync()
  }

  private loadConfig(): CloudSyncConfig {
    try {
      if (!existsSync(this.configPath)) return { ...DEFAULT_SYNC_CONFIG }
      const parsed = JSON.parse(readFileSync(this.configPath, 'utf-8')) as Partial<CloudSyncConfig>
      return { ...DEFAULT_SYNC_CONFIG, ...parsed }
    } catch {
      return { ...DEFAULT_SYNC_CONFIG }
    }
  }

  private saveConfigFile(): void {
    try {
      mkdirSync(dirname(this.configPath), { recursive: true })
      writeFileSync(this.configPath, JSON.stringify(this.config, null, 2), 'utf-8')
    } catch {
      // Ignore
    }
  }

  private rescheduleAutoSync(): void {
    if (this.timer) {
      clearInterval(this.timer)
      this.timer = null
    }
    if (this.config.autoSync && this.config.backend !== 'none' && this.config.passphrase.trim()) {
      this.timer = setInterval(() => {
        void this.syncNow()
      }, 15 * 60_000)
    }
  }

  dispose(): void {
    if (this.timer) clearInterval(this.timer)
    this.timer = null
  }

  getConfig(): CloudSyncConfig {
    return { ...this.config }
  }

  saveConfig(patch: Partial<CloudSyncConfig>): CloudSyncConfig {
    this.config = { ...this.config, ...patch }
    this.saveConfigFile()
    this.rescheduleAutoSync()
    return this.getConfig()
  }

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
    // Add any remote bookmarks missing locally
    const existingUrls = new Set(this.browser.data.listBookmarks().map((b) => b.url))
    for (const bm of mergedBookmarks) {
      if (bm.url && !existingUrls.has(bm.url)) {
        this.browser.data.toggleBookmark(
          bm.url,
          bm.title || bm.url,
          undefined,
          bm.folder || '同步书签'
        )
      }
    }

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

    // Merge decrypted password entries if vault is unlocked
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

  private async pullRemoteEnvelope(): Promise<{ envelope: EncryptedEnvelope | null; sha?: string }> {
    const cfg = this.config
    if (cfg.backend === 'folder') {
      if (!cfg.folderPath.trim()) throw new Error('请填写同步目录路径（如 iCloud Drive / OneDrive 文件夹）。')
      const target = join(cfg.folderPath.trim(), 'lucent-sync-vault.enc.json')
      if (!existsSync(target)) return { envelope: null }
      return { envelope: JSON.parse(readFileSync(target, 'utf-8')) as EncryptedEnvelope }
    }

    if (cfg.backend === 'webdav') {
      if (!cfg.webdavUrl.trim()) throw new Error('请填写 WebDAV 地址。')
      const base = cfg.webdavUrl.trim().replace(/\/+$/, '')
      const url = base.endsWith('.json') ? base : `${base}/lucent-sync-vault.enc.json`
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

    if (cfg.backend === 'github') {
      if (!cfg.githubToken.trim() || !cfg.githubRepo.trim()) {
        throw new Error('请填写 GitHub Token 与私有仓库名（格式 owner/repo）。')
      }
      const path = (cfg.githubPath || 'lucent-sync-vault.enc.json').replace(/^\/+/, '')
      const url = `https://api.github.com/repos/${cfg.githubRepo.trim()}/contents/${path}`
      const res = await lucentFetch(url, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${cfg.githubToken.trim()}`,
          Accept: 'application/vnd.github+json',
          'User-Agent': 'Lucent-Browser-Sync'
        },
        timeoutMs: 20_000
      })
      if (res.status === 404) return { envelope: null }
      if (!res.ok) throw new Error(`GitHub API 读取失败 HTTP ${res.status}`)
      const json = (await res.json()) as { content?: string; sha?: string }
      if (!json.content) return { envelope: null, sha: json.sha }
      const decoded = Buffer.from(json.content.replace(/\n/g, ''), 'base64').toString('utf-8')
      return { envelope: JSON.parse(decoded) as EncryptedEnvelope, sha: json.sha }
    }

    throw new Error('请先选择同步方式（私有 GitHub / WebDAV / 本地云盘目录）。')
  }

  private async pushRemoteEnvelope(env: EncryptedEnvelope, sha?: string): Promise<void> {
    const cfg = this.config
    const raw = JSON.stringify(env, null, 2)

    if (cfg.backend === 'folder') {
      const target = join(cfg.folderPath.trim(), 'lucent-sync-vault.enc.json')
      mkdirSync(dirname(target), { recursive: true })
      writeFileSync(target, raw, 'utf-8')
      return
    }

    if (cfg.backend === 'webdav') {
      const base = cfg.webdavUrl.trim().replace(/\/+$/, '')
      const url = base.endsWith('.json') ? base : `${base}/lucent-sync-vault.enc.json`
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
      const path = (cfg.githubPath || 'lucent-sync-vault.enc.json').replace(/^\/+/, '')
      const url = `https://api.github.com/repos/${cfg.githubRepo.trim()}/contents/${path}`
      const res = await lucentFetch(url, {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${cfg.githubToken.trim()}`,
          Accept: 'application/vnd.github+json',
          'Content-Type': 'application/json',
          'User-Agent': 'Lucent-Browser-Sync'
        },
        body: JSON.stringify({
          message: `sync: Lucent encrypted vault (${new Date().toISOString()})`,
          content: Buffer.from(raw, 'utf-8').toString('base64'),
          ...(sha ? { sha } : {})
        }),
        timeoutMs: 25_000
      })
      if (!res.ok) {
        const err = await res.text().catch(() => '')
        throw new Error(`GitHub 写入失败 HTTP ${res.status}: ${err.slice(0, 160)}`)
      }
    }
  }

  async syncNow(): Promise<CloudSyncResult> {
    if (this.config.backend === 'none') {
      return { ok: false, message: '请先选择同步通道（GitHub 私有库 / WebDAV / 云盘文件夹）。' }
    }
    if (!this.config.passphrase || this.config.passphrase.trim().length < 4) {
      return { ok: false, message: '请先设置至少 4 位的端到端同步加密口令。' }
    }

    try {
      const local = this.collectLocalBundle()
      const { envelope: remoteEnv, sha } = await this.pullRemoteEnvelope()
      let merged = local
      if (remoteEnv) {
        try {
          const remoteBundle = decryptEnvelope(remoteEnv, this.config.passphrase.trim())
          merged = this.applyMergedBundle(local, remoteBundle)
        } catch {
          throw new Error('远端加密数据解密失败，请核对两台电脑的「端到端加密口令」是否一致。')
        }
      }

      const nextEnvelope = encryptEnvelope(merged, this.config.passphrase.trim())
      await this.pushRemoteEnvelope(nextEnvelope, sha)

      const syncedAt = Date.now()
      this.config.lastSyncedAt = syncedAt
      this.config.lastStatus = '同步成功'
      this.config.lastError = undefined
      this.saveConfigFile()

      const msg = `端到端加密同步完成（书签 ${merged.bookmarks.length} · 技能 ${merged.workflows.length} · 改网页 ${merged.pageMods.length}）`
      this.browser.sendToast(msg, 'success')
      return {
        ok: true,
        message: msg,
        syncedAt,
        counts: {
          bookmarks: merged.bookmarks.length,
          passwords: merged.vaultPortableJson ? Math.max(0, merged.vaultPortableJson.split('\n').length - 1) : 0,
          workflows: merged.workflows.length,
          mods: merged.pageMods.length,
          feeds: merged.rssFeeds.length
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      this.config.lastError = msg
      this.config.lastStatus = '同步失败'
      this.saveConfigFile()
      return { ok: false, message: msg }
    }
  }
}
