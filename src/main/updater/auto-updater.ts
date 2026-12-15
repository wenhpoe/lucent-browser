import { execFile, spawn } from 'child_process'
import { app, net, shell } from 'electron'
import { existsSync, mkdirSync, renameSync, rmSync, statSync } from 'fs'
import { open } from 'node:fs/promises'
import { once } from 'node:events'
import { createHash } from 'node:crypto'
import { tmpdir } from 'os'
import { dirname, join, resolve } from 'path'
import type { AppUpdateState } from '@shared/types'
import { DEFAULT_GITHUB_UPDATE_REPO, LUCENT_APP_VERSION } from '@shared/version'
import { getDefaultInstallDir } from '@main/installer/installer-engine'
import type { SettingsStore } from '@main/settings/settings-store'

interface GithubReleaseAsset {
  name: string
  browser_download_url: string
  size: number
}

interface GithubReleasePayload {
  tag_name: string
  name?: string
  body?: string
  html_url?: string
  published_at?: string
  draft?: boolean
  prerelease?: boolean
  assets?: GithubReleaseAsset[]
}

function normalizeRepoSlug(raw?: string): string {
  const s = (raw || '').trim()
  if (!s) return DEFAULT_GITHUB_UPDATE_REPO
  const cleaned = s
    .replace(/^https?:\/\/github\.com\//i, '')
    .replace(/\.git$/i, '')
    .replace(/^\/+|\/+$/g, '')
  const parts = cleaned.split('/').filter(Boolean)
  if (parts.length >= 2) return `${parts[0]}/${parts[1]}`
  return DEFAULT_GITHUB_UPDATE_REPO
}

export function compareSemver(a: string, b: string): number {
  const parse = (raw: string) => {
    const match = /^v?(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([\w.-]+))?(?:\+[a-zA-Z0-9.-]+)?$/.exec(raw.trim())
    if (!match) throw new Error('Invalid semantic version: ' + raw)
    const pre = match[4]?.split('.') ?? []
    if (pre.some(id => !id || /^0\d+$/.test(id) || id.includes('_'))) throw new Error('Invalid prerelease')
    return { core: match.slice(1, 4).map(BigInt), pre }
  }
  const left = parse(a)
  const right = parse(b)
  for (let i = 0; i < 3; i++) {
    if (left.core[i] !== right.core[i]) return left.core[i] > right.core[i] ? 1 : -1
  }
  if (!left.pre.length || !right.pre.length) return Number(!left.pre.length) - Number(!right.pre.length)
  for (let i = 0; i < Math.min(left.pre.length, right.pre.length); i++) {
    const x = left.pre[i]
    const y = right.pre[i]
    if (x === y) continue
    const numeric = /^\d+$/
    if (numeric.test(x) && numeric.test(y)) return BigInt(x) < BigInt(y) ? -1 : 1
    if (numeric.test(x) !== numeric.test(y)) return numeric.test(x) ? -1 : 1
    return x < y ? -1 : 1
  }
  return Math.sign(left.pre.length - right.pre.length)
}

export function pickPlatformAsset(assets: GithubReleaseAsset[], platform = process.platform, arch = process.arch): GithubReleaseAsset | null {
  if (!Array.isArray(assets) || assets.length === 0) return null
  const lower = assets.map((a) => ({ a, name: (a.name || '').toLowerCase() }))

  if (platform === 'win32') {
    return (
      lower.find((x) => x.name.includes('setup') && x.name.endsWith('.exe'))?.a ??
      lower.find((x) => x.name.endsWith('.exe'))?.a ??
      null
    )
  }

  if (platform === 'darwin') {
    const archTag = arch === 'arm64' ? 'arm64' : 'x64'
    return (
      lower.find((x) => x.name.includes(archTag) && x.name.endsWith('.dmg'))?.a ??
      lower.find((x) => x.name.includes('universal') && x.name.endsWith('.dmg'))?.a ??
      null
    )
  }

  return lower.find((x) => x.name.endsWith('.appimage') || x.name.endsWith('.deb'))?.a ?? null
}

function resolveCurrentInstallDir(): string {
  if (process.platform === 'darwin') {
    const exe = process.execPath
    const idx = exe.indexOf('.app/')
    if (idx !== -1) return exe.slice(0, idx + 4)
    return getDefaultInstallDir()
  }
  const exeDir = dirname(process.execPath)
  if (existsSync(join(exeDir, 'Lucent.exe')) && !exeDir.toLowerCase().includes('node_modules')) {
    return exeDir
  }
  return getDefaultInstallDir()
}

function stripHtmlToText(html: string): string {
  return html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|li|h[1-6]|div)>/gi, '\n')
    .replace(/<li[^>]*>/gi, '• ')
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

function parseHumanSizeToBytes(raw: string): number {
  const m = raw.trim().match(/^([\d.]+)\s*(B|KB|MB|GB)$/i)
  if (!m) return 0
  const num = Number.parseFloat(m[1])
  if (!Number.isFinite(num)) return 0
  const unit = m[2].toUpperCase()
  if (unit === 'GB') return Math.round(num * 1024 * 1024 * 1024)
  if (unit === 'MB') return Math.round(num * 1024 * 1024)
  if (unit === 'KB') return Math.round(num * 1024)
  return Math.round(num)
}

async function fetchWithProxy(url: string, init?: RequestInit): Promise<Response> {
  try {
    return await net.fetch(url, init)
  } catch (err) {
    if (init?.signal?.aborted) throw err
    return await fetch(url, init)
  }
}

export class LucentAutoUpdater {
  private state: AppUpdateState
  private taskId = 0
  private checking?: AbortController

  refreshConfiguration(): number {
    const cfg = this.settings.get().updates
    const repo = normalizeRepoSlug(cfg.githubRepo)
    if (repo !== this.state.repo || Boolean(cfg.includePrerelease) !== this.state.includePrerelease) {
      this.checking?.abort()
      this.downloadAbort?.abort()
      this.lastApiEtag = null
      this.lastApiRelease = null
      this.state = { status: 'idle', currentVersion: this.getCurrentVersion(), repo,
        includePrerelease: Boolean(cfg.includePrerelease), platform: process.platform,
        arch: process.arch, taskId: ++this.taskId }
      this.onStateChange?.({ ...this.state })
    }
    return this.taskId
  }

  private updatesDirectory(): string {
    const key = [this.state.repo, this.state.includePrerelease, process.platform, process.arch].join('|')
    return join(tmpdir(), 'LucentUpdates', createHash('sha256').update(key).digest('hex').slice(0, 20))
  }
  private downloadAbort: AbortController | null = null
  private lastApiEtag: string | null = null
  private lastApiRelease: GithubReleasePayload | null = null
  private onStateChange?: (state: AppUpdateState) => void
  private onRequestQuit?: () => void
  private onNotifyUser?: (message: string, tone?: 'info' | 'success' | 'warn') => void

  constructor(
    private settings: SettingsStore,
    callbacks?: {
      onStateChange?: (state: AppUpdateState) => void
      onRequestQuit?: () => void
      onNotifyUser?: (message: string, tone?: 'info' | 'success' | 'warn') => void
    }
  ) {
    this.onStateChange = callbacks?.onStateChange
    this.onRequestQuit = callbacks?.onRequestQuit
    this.onNotifyUser = callbacks?.onNotifyUser
    const repo = normalizeRepoSlug(settings.get().updates?.githubRepo)
    this.state = {
      status: 'idle', taskId: this.taskId, platform: process.platform, arch: process.arch,
      includePrerelease: Boolean(settings.get().updates.includePrerelease),
      currentVersion: this.getCurrentVersion(), repo
    }
  }

  getCurrentVersion(): string {
    const appVer = app.getVersion()
    if (appVer && /^\d+\.\d+\.\d+/.test(appVer) && appVer !== '0.1.0') {
      return appVer
    }
    return LUCENT_APP_VERSION
  }

  getState(): AppUpdateState {
    this.refreshConfiguration()
    return { ...this.state }
  }

  private setState(patch: Partial<AppUpdateState>): AppUpdateState {
    const repo = normalizeRepoSlug(this.settings.get().updates?.githubRepo)
    this.state = {
      ...this.state,
      ...patch,
      repo,
      currentVersion: this.getCurrentVersion()
    }
    this.onStateChange?.(this.getState())
    return this.getState()
  }

  /**
   * Channel 1 (Zero GitHub API Rate Limit):
   * Fetches static `latest.json` hosted directly on GitHub Releases CDN (`objects.githubusercontent.com`).
   */
  private async fetchReleaseViaCdnManifest(
    repo: string,
    currentVersion: string,
    signal: AbortSignal
  ): Promise<GithubReleasePayload | null> {
    const url = `https://github.com/${repo}/releases/latest/download/latest.json`
    const resp = await fetchWithProxy(url, {
      headers: {
        Accept: 'application/json',
        'User-Agent': `Lucent-Browser/${currentVersion}`
      },
      cache: 'no-store',
      redirect: 'follow',
      signal
    })
    if (!resp.ok) return null
    const data = (await resp.json()) as Partial<GithubReleasePayload>
    if (!data?.tag_name || !Array.isArray(data.assets) || data.assets.length === 0) {
      return null
    }
    return {
      tag_name: data.tag_name,
      name: data.name || data.tag_name,
      body: data.body || '',
      html_url: data.html_url || `https://github.com/${repo}/releases/tag/${encodeURIComponent(data.tag_name)}`,
      published_at: data.published_at,
      assets: data.assets
    }
  }

  /**
   * Channel 2 (Zero GitHub API Rate Limit — works for ALL public GitHub repos & releases):
   * Resolves `/releases/latest` HTTP redirect -> tag name, then parses `/releases/expanded_assets/<tag>`.
   */
  private async fetchReleaseViaWeb(
    repo: string,
    currentVersion: string,
    signal: AbortSignal
  ): Promise<GithubReleasePayload | null> {
    const latestResp = await fetchWithProxy(`https://github.com/${repo}/releases/latest`, {
      headers: {
        Accept: 'text/html,application/xhtml+xml',
        'User-Agent': `Lucent-Browser/${currentVersion}`
      },
      cache: 'no-store',
      redirect: 'follow',
      signal
    })
    if (!latestResp.ok) return null

    const pageHtml = await latestResp.text()
    const escapedRepo = repo.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    const finalUrl = latestResp.url || ''
    const tagMatch =
      finalUrl.match(/\/releases\/tag\/([^/?#]+)/i) ??
      pageHtml.match(/property=["']og:url["'][^>]*content=["'][^"']*\/releases\/tag\/([^"/?#]+)/i) ??
      pageHtml.match(/\/releases\/expanded_assets\/([^"/?#<\s]+)/i) ??
      pageHtml.match(new RegExp(`/${escapedRepo}/releases/tag/([^"/?#<\\s]+)`, 'i'))
    if (!tagMatch) return null
    const tag = decodeURIComponent(tagMatch[1])

    const pubMatch = pageHtml.match(/<relative-time[^>]*datetime="([^"]+)"/i)
    const bodyMatch = pageHtml.match(/<div[^>]*class="[^"]*markdown-body[^"]*"[^>]*>([\s\S]*?)<\/div>/i)
    const releaseNotes = bodyMatch ? stripHtmlToText(bodyMatch[1]).slice(0, 1500) : ''

    const expResp = await fetchWithProxy(
      `https://github.com/${repo}/releases/expanded_assets/${encodeURIComponent(tag)}`,
      {
        headers: {
          Accept: 'text/html',
          'User-Agent': `Lucent-Browser/${currentVersion}`,
          'X-Requested-With': 'XMLHttpRequest'
        },
        cache: 'no-store',
        redirect: 'follow',
        signal
      }
    )

    const assets: GithubReleaseAsset[] = []
    if (expResp.ok) {
      const expHtml = await expResp.text()
      const liBlocks = expHtml.match(/<li[\s\S]*?<\/li>/gi) ?? [expHtml]
      const seen = new Set<string>()
      for (const block of liBlocks) {
        const hrefMatch = block.match(/href="(\/[^"]+\/releases\/download\/[^"]+)"/i)
        if (!hrefMatch) continue
        const relHref = hrefMatch[1]
        if (seen.has(relHref)) continue
        seen.add(relHref)
        const name = decodeURIComponent(relHref.split('/').pop() || '')
        if (!name || name === 'latest.json') continue
        const sizeMatch = block.match(/>(\d+(?:\.\d+)?\s*(?:B|KB|MB|GB))</i)
        assets.push({
          name,
          browser_download_url: `https://github.com${relHref}`,
          size: sizeMatch ? parseHumanSizeToBytes(sizeMatch[1]) : 0
        })
      }
    }

    return {
      tag_name: tag,
      name: `Lucent Browser ${tag}`,
      body: releaseNotes,
      html_url: `https://github.com/${repo}/releases/tag/${encodeURIComponent(tag)}`,
      published_at: pubMatch?.[1],
      assets
    }
  }

  /**
   * Channel 3 (GitHub REST API with ETag 304 caching — used for prereleases or fallback).
   */
  private async fetchReleaseViaApi(
    repo: string,
    includePrerelease: boolean,
    currentVersion: string,
    signal: AbortSignal
  ): Promise<{ release: GithubReleasePayload | null; notFound?: boolean; error?: string }> {
    const endpoint = includePrerelease
      ? `https://api.github.com/repos/${repo}/releases?per_page=10`
      : `https://api.github.com/repos/${repo}/releases/latest`

    const headers: Record<string, string> = {
      Accept: 'application/vnd.github+json',
      'User-Agent': `Lucent-Browser/${currentVersion}`
    }
    if (!includePrerelease && this.lastApiEtag && this.lastApiRelease) {
      headers['If-None-Match'] = this.lastApiEtag
    }

    const resp = await fetchWithProxy(endpoint, { headers, signal })
    if (resp.status === 304 && this.lastApiRelease) {
      return { release: this.lastApiRelease }
    }
    if (resp.status === 404) {
      return { release: null, notFound: true }
    }
    if (!resp.ok) {
      if (resp.status === 403 || resp.status === 429) {
        return { release: null, error: 'GitHub API 当前 IP 访问频率已达上限' }
      }
      const errBody = (await resp.text()).slice(0, 120)
      return { release: null, error: `GitHub API 返回 HTTP ${resp.status}${errBody ? `: ${errBody}` : ''}` }
    }

    let release: GithubReleasePayload | undefined
    if (includePrerelease) {
      const list = (await resp.json()) as GithubReleasePayload[]
      release = Array.isArray(list) ? list.find((r) => !r.draft) : undefined
    } else {
      release = (await resp.json()) as GithubReleasePayload
      const etag = resp.headers.get('etag')
      if (etag && release?.tag_name && !signal.aborted && repo === this.state.repo) {
        this.lastApiEtag = etag
        this.lastApiRelease = release
      }
    }
    return { release: release ?? null }
  }

  async checkForUpdates(opts?: { silent?: boolean }): Promise<AppUpdateState> {
    this.refreshConfiguration()
    if (this.state.status === 'downloading' || this.state.status === 'installing') {
      return this.getState()
    }
    const cfg = this.settings.get().updates
    const repo = normalizeRepoSlug(cfg?.githubRepo)
    const currentVersion = this.getCurrentVersion()
    const includePrerelease = Boolean(cfg?.includePrerelease)
    this.checking?.abort()
    const taskId = ++this.taskId
    this.state = { taskId, repo, currentVersion, status: 'checking', platform: process.platform,
      arch: process.arch, includePrerelease }
    this.setState({ checkedAt: Date.now() })
    const controller = new AbortController()
    this.checking = controller
    const timer = setTimeout(() => controller.abort(), 18_000)

    try {
      let release: GithubReleasePayload | null = null
      let lastError = ''

      if (includePrerelease) {
        // Prerelease opt-in checks API first, then falls back cleanly to zero-rate-limit Web/CDN
        const apiRes = await this.fetchReleaseViaApi(repo, true, currentVersion, controller.signal)
        if (apiRes.release) {
          release = apiRes.release
        } else {
          if (apiRes.error) lastError = apiRes.error
          release =
            (await this.fetchReleaseViaCdnManifest(repo, currentVersion, controller.signal).catch(() => null)) ??
            (await this.fetchReleaseViaWeb(repo, currentVersion, controller.signal).catch(() => null))
        }
      } else {
        // Stable updates prioritize ZERO-RATE-LIMIT channels (works even on shared VPN/proxy exit IPs!)
        release = await this.fetchReleaseViaCdnManifest(repo, currentVersion, controller.signal).catch(() => null)
        if (!release) {
          release = await this.fetchReleaseViaWeb(repo, currentVersion, controller.signal).catch(() => null)
        }
        if (!release) {
          const apiRes = await this.fetchReleaseViaApi(repo, false, currentVersion, controller.signal)
          if (taskId !== this.refreshConfiguration()) return this.getState()
          if (apiRes.notFound) {
            return this.setState({
              status: 'up-to-date',
              latestVersion: currentVersion,
              releaseNotes: '远程仓库暂未发布更高版本的 Release。',
              checkedAt: Date.now(),
              error: undefined
            })
          }
          if (apiRes.release) {
            release = apiRes.release
          } else if (apiRes.error) {
            lastError = apiRes.error
          }
        }
      }

      if (taskId !== this.refreshConfiguration()) return this.getState()
      if (!release?.tag_name) {
        if (lastError) {
          throw new Error(lastError)
        }
        return this.setState({
          status: 'up-to-date',
          latestVersion: currentVersion,
          checkedAt: Date.now(),
          error: undefined
        })
      }

      const latestVersion = release.tag_name.replace(/^v/i, '').trim()
      const asset = pickPlatformAsset(release.assets ?? [])
      if (asset && /[\\/:]/.test(asset.name)) throw Error('安装包文件名无效')
      const isNewer = compareSemver(latestVersion, currentVersion) > 0

      if (!isNewer) {
        return this.setState({
          status: 'up-to-date',
          latestVersion,
          releaseName: release.name || release.tag_name,
          releaseNotes: release.body || '',
          releaseUrl: release.html_url,
          publishedAt: release.published_at,
          assetName: asset?.name,
          assetUrl: asset?.browser_download_url,
          assetSizeBytes: asset?.size || undefined,
          checkedAt: Date.now(),
          error: undefined
        })
      }

      // Check if we already downloaded this exact file earlier (require exact non-zero size match)
      const updatesDir = this.updatesDirectory()
      const cachedFile = asset ? join(updatesDir, asset.name) : ''
      const alreadyDownloaded = Boolean(
        cachedFile &&
          asset &&
          asset.size > 0 &&
          existsSync(cachedFile) &&
          statSync(cachedFile).size === asset.size
      )

      const nextState = this.setState({
        status: alreadyDownloaded ? 'downloaded' : 'available',
        latestVersion,
        releaseName: release.name || `Lucent Browser v${latestVersion}`,
        releaseNotes: release.body || '性能优化与体验升级。',
        releaseUrl: release.html_url,
        publishedAt: release.published_at,
        assetName: asset?.name,
        assetUrl: asset?.browser_download_url,
        assetSizeBytes: asset?.size || undefined,
        downloadedFilePath: alreadyDownloaded ? cachedFile : undefined,
        downloadedBytes: alreadyDownloaded ? asset?.size : 0,
        progressPercent: alreadyDownloaded ? 100 : 0,
        checkedAt: Date.now(),
        error: undefined
      })

      if (opts?.silent) {
        this.onNotifyUser?.(
          `发现 Lucent 新版本 v${latestVersion}，可在「设置 → 软件更新」一键升级`,
          'info'
        )
      }
      return nextState
    } catch (err) {
      if (taskId !== this.refreshConfiguration()) return this.getState()
      const msg = err instanceof Error ? err.message : String(err)
      if (opts?.silent) {
        // Keep silent startup checks non-intrusive
        return this.setState({ status: 'idle', checkedAt: Date.now() })
      }
      return this.setState({
        status: 'error',
        error: `检查更新失败：${msg}`,
        checkedAt: Date.now()
      })
    } finally {
      clearTimeout(timer)
    }
  }

  async downloadUpdate(): Promise<AppUpdateState> {
    const taskId = this.refreshConfiguration()
    const expected = this.state.assetSizeBytes
    if (['downloading', 'checking', 'installing'].includes(this.state.status)) return this.getState()
    if (!this.state.assetUrl || !this.state.assetName) {
      if (this.state.releaseUrl) {
        void shell.openExternal(this.state.releaseUrl)
        return this.setState({
          status: 'error',
          error: '该版本暂未附带当前系统架构的安装包，已为你打开 GitHub Release 页面。'
        })
      }
      return this.setState({ status: 'error', error: '未找到可供下载的安装包文件。' })
    }

    const updatesDir = this.updatesDirectory()
    const finalPath = join(updatesDir, this.state.assetName)
    const partPath = finalPath + '.' + taskId + '.part'

    const abort = new AbortController()
    const timeout = setTimeout(() => abort.abort(new Error('下载超时')), 600_000)
    this.downloadAbort = abort
    this.setState({
      status: 'downloading',
      downloadedBytes: 0,
      progressPercent: 0,
      speedBytesPerSec: 0,
      error: undefined
    })

    try {
      mkdirSync(updatesDir, { recursive: true })
      const resp = await fetchWithProxy(this.state.assetUrl, {
        headers: {
          'User-Agent': `Lucent-Browser/${this.getCurrentVersion()}`,
          Accept: 'application/octet-stream'
        },
        redirect: 'follow',
        signal: abort.signal
      })

      if (!resp.ok || !resp.body) {
        throw new Error(`下载服务器返回 HTTP ${resp.status}`)
      }

      const contentLength =
        Number(resp.headers.get('content-length') || 0) || this.state.assetSizeBytes || 0
      const out = await open(partPath, 'w')
      const reader = resp.body.getReader()

      let downloaded = 0
      let lastTickAt = Date.now()
      let lastTickBytes = 0

      try {
        while (true) {
          const { done, value } = await reader.read()
          if (done) break
          if (!value) continue

          if (taskId !== this.refreshConfiguration() || abort.signal.aborted) throw new Error('更新任务已取消')
          await out.writeFile(value)
          if (taskId !== this.refreshConfiguration() || abort.signal.aborted) throw new Error('更新任务已取消')
          downloaded += value.byteLength

          const now = Date.now()
          if (now - lastTickAt >= 120) {
            const elapsedSec = Math.max(0.05, (now - lastTickAt) / 1000)
            const speed = Math.round((downloaded - lastTickBytes) / elapsedSec)
            lastTickAt = now
            lastTickBytes = downloaded
            const pct =
              contentLength > 0 ? Math.min(99, Math.round((downloaded / contentLength) * 100)) : 0
            this.setState({
              status: 'downloading',
              assetSizeBytes: contentLength || downloaded,
              downloadedBytes: downloaded,
              progressPercent: pct,
              speedBytesPerSec: speed
            })
          }
        }
      } finally {
        await out.close()
        reader.releaseLock()
      }
      if (taskId !== this.refreshConfiguration() || abort.signal.aborted) throw new Error('更新任务已取消')
      if (!downloaded || (expected && downloaded !== expected) || (contentLength && downloaded !== contentLength)
        || statSync(partPath).size !== downloaded) throw new Error('下载文件大小校验失败')

      if (existsSync(finalPath)) {
        rmSync(finalPath, { force: true })
      }
      renameSync(partPath, finalPath)

      const doneState = this.setState({
        status: 'downloaded',
        downloadedBytes: downloaded,
        assetSizeBytes: contentLength || downloaded,
        progressPercent: 100,
        speedBytesPerSec: 0,
        downloadedFilePath: finalPath,
        error: undefined
      })
      this.onNotifyUser?.(
        `Lucent v${this.state.latestVersion} 已下载完成，点击「立即重启并更新」即可无缝升级`,
        'success'
      )
      return doneState
    } catch (err) {
      try {
        if (existsSync(partPath)) rmSync(partPath, { force: true })
      } catch {
        // Ignore
      }
      if (taskId !== this.refreshConfiguration()) return this.getState()
      if (abort.signal.aborted) {
        return this.setState({
          status: 'available',
          downloadedBytes: 0,
          progressPercent: 0,
          speedBytesPerSec: 0,
          error: undefined
        })
      }
      const msg = err instanceof Error ? err.message : String(err)
      return this.setState({
        status: 'error',
        error: `下载更新包失败：${msg}`
      })
    } finally {
      clearTimeout(timeout)
      if (this.downloadAbort === abort) this.downloadAbort = null
    }
  }

  cancelDownload(): AppUpdateState {
    if (this.downloadAbort) {
      this.downloadAbort.abort()
      this.downloadAbort = null
    }
    return this.getState()
  }

  async installDownloadedUpdate(): Promise<{ ok: boolean; error?: string }> {
    const taskId = this.refreshConfiguration()
    const filePath = this.state.downloadedFilePath
    if (this.state.status !== 'downloaded' || !filePath || !existsSync(filePath) ||
        statSync(filePath).size !== this.state.assetSizeBytes) {
      this.setState({ status: 'error', error: '更新安装包不存在，请重新下载。' })
      return { ok: false, error: '更新安装包不存在' }
    }

    this.setState({ status: 'installing' })
    const targetDir = resolveCurrentInstallDir()

    try {
      if (process.platform === 'win32') {
        const child = spawn(
          filePath,
          ['--auto-update', `--install-dir=${targetDir}`],
          {
            cwd: dirname(filePath),
            detached: true,
            stdio: 'ignore',
            windowsHide: false
          }
        )
        await once(child, 'spawn')
        child.unref()
        if (this.refreshConfiguration() === taskId) this.onRequestQuit?.()
        return { ok: true }
      }

      if (process.platform === 'darwin' && filePath.toLowerCase().endsWith('.dmg')) {
        const mountDir = join(tmpdir(), `LucentUpdateMount-${Date.now()}`)
        mkdirSync(mountDir, { recursive: true })
        await new Promise<void>((res, rej) => {
          execFile(
            'hdiutil',
            ['attach', filePath, '-nobrowse', '-quiet', '-mountpoint', mountDir],
            { timeout: 30_000 },
            (err) => (err ? rej(err) : res())
          )
        })
        const mountedApp = join(mountDir, 'Lucent Browser.app')
        const mountedBin = join(mountedApp, 'Contents', 'MacOS', 'Lucent')
        if (taskId !== this.refreshConfiguration()) return { ok: false, error: '更新来源已变更' }
        if (existsSync(mountedBin)) {
          const child = spawn(
            mountedBin,
            [
              '--installer',
              '--auto-update',
              `--payload-dir=${mountedApp}`,
              `--install-dir=${resolve(targetDir)}`
            ],
            { detached: true, stdio: 'ignore' }
          )
          await once(child, 'spawn')
          child.unref()
          if (this.refreshConfiguration() === taskId) this.onRequestQuit?.()
          return { ok: true }
        }
        throw new Error('安装镜像中未找到对应程序')
      }

      const failure = await shell.openPath(filePath)
      if (failure) throw new Error(failure)
      return { ok: true }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      this.setState({ status: 'error', error: `启动更新安装失败：${msg}` })
      return { ok: false, error: msg }
    }
  }
}
