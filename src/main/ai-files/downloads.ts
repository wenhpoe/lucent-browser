import type { DownloadItem, Session, WebContents } from 'electron'
import { createHash, randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { lstatSync } from 'node:fs'
import type { BrowserManager } from '@main/window/browser-manager'
import type { DownloadItemInfo } from '@shared/types'
import { filename } from './paths'
import { publicLocation } from './storage'
import { assertActive, operation, publish, type Context, type FileOperations, type Operation } from './operations'

interface Intent {
  ctx: Context
  expires: number
  url?: string
  op?: Operation
  directory?: string
  timer?: NodeJS.Timeout
  unavailable?: boolean
}

export interface DownloadTarget {
  id: string
  taskId: string
  operationId: string
  temp: string
  filename: string
  progress: (entry: DownloadItemInfo) => void
  finish: (entry: DownloadItemInfo) => void
}

export class AgentDownloads {
  private sessions = new Map<Session, Set<BrowserManager>>()
  private tabs = new WeakMap<WebContents, Intent>()
  private readonly suppressed = new WeakMap<WebContents, Set<string>>()
  private active = new Map<string, Context>()
  private pending = new Map<string, Intent>()
  private results = new Map<string, DownloadItemInfo>()
  private requests = new Map<string, { key: string; result: ReturnType<AgentDownloads['begin']> }>()

  constructor(private files: FileOperations) {}

  attach(session: Session, browser: BrowserManager) {
    let owners = this.sessions.get(session)
    if (!owners) {
      owners = new Set()
      this.sessions.set(session, owners)
      session.on('will-download', this.handle)
    }
    owners.add(browser)
  }

  detach(browser: BrowserManager) {
    this.stop(browser)
    for (const [session, owners] of this.sessions) {
      owners.delete(browser)
      if (owners.size) continue
      session.off('will-download', this.handle)
      this.sessions.delete(session)
    }
  }

  humanInput(wc: WebContents) {
    const intent = this.tabs.get(wc)
    if (!intent || intent.ctx.browser.getAgentControlState(intent.ctx.spaceId)?.mode === 'agent-controlling') return
    this.tabs.delete(wc)
  }

  pause(browser: BrowserManager, spaceId?: string) {
    for (const [id, intent] of this.pending) {
      if (intent.ctx.browser !== browser || (spaceId && intent.ctx.spaceId !== spaceId)) continue
      this.pending.delete(id)
      clearTimeout(intent.timer)
      const wc = browser.getTabWebContents(intent.ctx.tabId)
      if (wc && intent.url) {
        const urls = this.suppressed.get(wc) ?? new Set<string>()
        urls.add(intent.url)
        this.suppressed.set(wc, urls)
        const url = intent.url
        setTimeout(() => urls.delete(url), Math.max(1, intent.expires - Date.now())).unref()
      }
      intent.op?.put({ stage: 'cancelled', reason: '下载请求已停止' })
    }
  }

  stop(browser: BrowserManager, spaceId?: string) {
    this.files.invalidate(browser, spaceId)
    for (const [id, ctx] of this.active) {
      if (ctx.browser === browser && (!spaceId || spaceId === ctx.spaceId)) browser.data.cancelDownload(id)
    }
    this.pause(browser, spaceId)
  }

  inherit(parent: WebContents, child: WebContents | null) {
    const intent = this.tabs.get(parent)
    if (child && intent) this.tabs.set(child, intent)
  }

  async arm(ctx: Context) {
    const wc = ctx.browser.getTabWebContents(ctx.tabId)
    if (!wc || ctx.browser.isIncognito) return
    const epoch = this.files.epoch(ctx.browser, ctx.spaceId)
    const active = { ...ctx, valid: () => ctx.valid() && this.files.epoch(ctx.browser, ctx.spaceId) === epoch }
    const intent: Intent = { ctx: active, expires: Date.now() + 90_000, unavailable: true }
    this.tabs.set(wc, intent)
    try {
      await this.files.ready(active)
    } catch (error) {
      // A browser without a usable local disk can still navigate. Its AI downloads fail closed.
      if (error instanceof Error && ['NO_SAFE_VOLUME', 'PATH_DENIED'].includes(error.message)) return
      throw error
    }
    if (ctx.browser.getTabWebContents(ctx.tabId) !== wc) throw Error('TAB_DESTROYED')
    intent.unavailable = false
  }

  request(ctx: Context, input: string, preview = false, requestId?: string) {
    assertActive(ctx)
    if (requestId === undefined) return this.begin(ctx, input, preview)
    if (typeof requestId !== 'string' || !/^[a-z0-9._-]{1,100}$/i.test(requestId)) throw Error('INVALID_REQUEST_ID')
    const id = ctx.taskId + '/' + requestId
    const key = createHash('sha256').update(JSON.stringify([ctx.tabId, input, preview])).digest('hex')
    const previous = this.requests.get(id)
    if (previous && previous.key !== key) throw Error('REQUEST_CONFLICT')
    if (previous) return previous.result
    const result = this.begin(ctx, input, preview).catch(error => {
      this.requests.delete(id)
      throw error
    })
    this.requests.set(id, { key, result })
    if (this.requests.size > 500) this.requests.delete(this.requests.keys().next().value!)
    return result
  }

  private async begin(ctx: Context, input: string, preview: boolean) {
    const url = new URL(input)
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) throw Error('INVALID_URL')
    url.hash = ''
    await this.files.ready(ctx)
    const [location, fallback] = this.files.storage.choices('downloads', ctx.taskId)
    const op = operation(ctx, '下载 ' + (filename(url.pathname) || url.hostname))
    const begin = async () => {
      assertActive(ctx)
      const wc = ctx.browser.getTabWebContents(ctx.tabId)
      if (!wc) throw Error('TAB_DESTROYED')
      if (Array.from(this.pending.values()).some(v => v.ctx.tabId === ctx.tabId)) throw Error('DOWNLOAD_BUSY')
      this.suppressed.get(wc)?.delete(url.href)
      const intent: Intent = { ctx: op, op, url: url.href, directory: preview ? location.directory : undefined,
        expires: Date.now() + 90_000 }
      this.pending.set(op.id, intent)
      this.tabs.set(wc, intent)
      op.put({ stage: 'checking', description: '正在等待下载响应' })
      const timer = setTimeout(() => {
        if (this.pending.delete(op.id)) op.put({ stage: 'failed', reason: '下载请求超时' })
      }, 90_000)
      timer.unref()
      intent.timer = timer
      try {
        wc.downloadURL(url.href)
      } catch (err) {
        this.pending.delete(op.id)
        clearTimeout(timer)
        op.put({ stage: 'failed', reason: '无法发起下载' })
        throw err
      }
    }
    if (preview) {
      this.files.hold(op, ['start', 'reject'], begin)
      op.put({ stage: 'before', location: publicLocation(location),
        fallback: fallback && publicLocation(fallback), host: url.hostname })
    } else await begin()
    return { operationId: op.id, state: preview ? 'before' : 'requested', directory: location.directory }
  }

  private target(item: DownloadItem, intent: Intent): DownloadTarget {
    const { ctx } = intent
    assertActive(ctx)
    if (intent.unavailable || Date.now() > intent.expires) throw Error('DOWNLOAD_UNATTRIBUTED')
    const storage = this.files.storage
    const bytes = Math.max(0, item.getTotalBytes() || 0)
    const budget = bytes || 8 * 1024 ** 2
    const location = storage.allocate('downloads', ctx.taskId, budget)
    if (intent.directory && location.directory !== intent.directory) throw Error('VOLUME_CHANGED')
    const id = 'dl-' + randomUUID()
    const name = filename(item.getFilename() || 'download')
    const op = intent.op ?? operation(ctx, '下载 ' + name)
    const temp = join(location.directory, '.' + id + '.partial')
    storage.validate(temp)
    const adjust = storage.reserve(location.volume, budget)
    this.active.set(id, ctx)
    op.put({ stage: 'saving', location: publicLocation(location), filename: name, downloadId: id })
    const progress = (entry: DownloadItemInfo) => {
      this.results.set(op.id, entry)
      try {
        storage.validate(temp)
        adjust(entry.totalBytes > 0 ? Math.max(0, entry.totalBytes - entry.receivedBytes) : budget)
      } catch {
        item.cancel()
      }
    }
    const finish = (entry: DownloadItemInfo) => {
      this.active.delete(id)
      adjust(0)
      if (entry.state === 'completed' && ctx.browser.tasks.get(ctx.taskId)?.state === 'stopped') entry.state = 'cancelled'
      if (entry.state === 'completed') this.finishFile(entry, op, temp, location.directory)
      else op.put(entry.state === 'cancelled' ? { stage: 'cancelled', reason: '下载已取消' } :
        { stage: 'interrupted', reason: '下载中断，未发布文件' })
      this.results.set(op.id, entry)
      if (this.results.size > 500) {
        const earliest = Array.from(this.results).find(([, row]) => !this.active.has(row.id))
        if (earliest) this.results.delete(earliest[0])
      }
    }
    return { id, taskId: ctx.taskId, operationId: op.id, filename: name, temp, progress, finish }
  }

  private finishFile(entry: DownloadItemInfo, op: Operation, temp: string, dir: string) {
    try {
      this.files.storage.validate(temp)
      const file = lstatSync(temp)
      if (!file.isFile() || file.size !== entry.receivedBytes || (entry.totalBytes > 0 && file.size !== entry.totalBytes)) {
        throw Error('SIZE_MISMATCH')
      }
      const path = publish(this.files.storage, temp, join(dir, entry.filename))
      entry.savePath = path
      entry.filename = filename(path)
      op.put({ stage: 'saved', path, bytes: file.size, downloadId: entry.id })
    } catch {
      entry.state = 'interrupted'
      entry.savePath = ''
      op.put({ stage: 'failed', reason: '文件大小或保存位置异常，未交付文件' })
    }
  }

  private handle = (event: Electron.Event, item: DownloadItem, wc: WebContents) => {
    const expired = this.suppressed.get(wc)
    if (expired?.size && item.getURLChain().some(url => expired.delete(url))) {
      event.preventDefault()
      return
    }
    const intent = this.tabs.get(wc)
    const owners = wc && !wc.isDestroyed() ? this.sessions.get(wc.session) : undefined
    const browser = intent?.ctx.browser ?? (owners && Array.from(owners).find(b => b.findTabIdByWebContents(wc))) ??
      owners?.values().next().value
    if (!browser) return
    const tabId = wc && browser.findTabIdByWebContents(wc)
    const space = tabId ? browser.getTabInfo(tabId)?.spaceId : intent?.ctx.spaceId
    const control = space && browser.getAgentControlState(space)
    let target: DownloadTarget | undefined
    if (intent && control && control.mode === 'agent-controlling') {
      const direct = Array.from(this.pending.values()).find(i => i.ctx.tabId === intent.ctx.tabId &&
        i.ctx.taskId === intent.ctx.taskId && i.url && item.getURLChain().includes(i.url))
      const match = direct ?? intent
      try {
        if (match.url && !direct) throw Error('DOWNLOAD_UNATTRIBUTED')
        if (direct?.op) {
          this.pending.delete(direct.op.id)
          clearTimeout(direct.timer)
        }
        target = this.target(item, match)
      } catch {
        event.preventDefault()
        const op = match.op ?? operation(match.ctx, '下载文件')
        op.put({ stage: 'failed', reason: '无法确认操作归属或安全保存位置，下载已停止' })
        return
      }
    } else if (intent && Date.now() < intent.expires) {
      event.preventDefault()
      return
    } else if (!intent && control && control.mode === 'agent-controlling' && space && browser.isAiTaskSpace(space)) {
      event.preventDefault()
      return
    }
    try {
      if (target) item.setSavePath(target.temp)
    } catch {
      event.preventDefault()
      if (target) {
        target.finish({ id: target.id, taskId: target.taskId, operationId: target.operationId,
          filename: target.filename, state: 'interrupted', totalBytes: 0, receivedBytes: 0,
          isPaused: false, savePath: '', url: '', startedAt: Date.now() })
      }
      return
    }
    browser.data.trackDownload(item, browser.settings.get().browser.askBeforeDownload, (_rows, completed) => {
      for (const b of owners ?? [browser]) {
        b.broadcastDownloads()
        b.broadcastState(false, false)
      }
      if (completed && !target && !browser.window.isDestroyed()) browser.sendToast('下载完成：' + completed.filename, 'success')
    }, target)
  }

  async wait(ctx: Context, options: { operationId?: string; filenameContains?: string; timeoutMs: number }) {
    const deadline = Date.now() + options.timeoutMs
    while (Date.now() < deadline) {
      assertActive(ctx)
      const rows = this.list(ctx.taskId).filter(row =>
        (!options.operationId || row.operationId === options.operationId) &&
        (!options.filenameContains || row.filename.toLowerCase().includes(options.filenameContains)))
      if (!options.operationId && rows.length > 1) throw Error('DOWNLOAD_AMBIGUOUS: 请指定 operationId')
      const item = rows[0]
      if (item?.state === 'completed') return item
      if (item && item.state !== 'progressing') throw Error('DOWNLOAD_' + item.state.toUpperCase())
      if (options.operationId) {
        const file = ctx.browser.tasks.get(ctx.taskId)?.files?.find(f => f.id === options.operationId)
        if (file && ['failed', 'cancelled', 'interrupted'].includes(file.stage)) throw Error('DOWNLOAD_FAILED')
      }
      await new Promise(resolve => setTimeout(resolve, 200))
    }
    throw Error('DOWNLOAD_TIMEOUT')
  }

  list(taskId: string) {
    return Array.from(this.results.values()).filter(row => row.taskId === taskId).reverse()
  }
}
