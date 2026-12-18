import { app, shell } from 'electron'
import { randomUUID } from 'node:crypto'
import { basename, dirname, extname, join } from 'node:path'
import { linkSync, lstatSync, unlinkSync } from 'node:fs'
import { open } from 'node:fs/promises'
import type { BrowserManager } from '@main/window/browser-manager'
import type { AiTask } from '@shared/types'
import type { FileDecision, FileStage, TaskFile } from '@shared/ai-files'
import { SoftwareService } from './software'
import { filename, safeFilename } from './paths'
import { FileStorage } from './storage'

export interface Context {
  browser: BrowserManager
  taskId: string
  spaceId: string
  tabId: string
  source: AiTask['source']
  valid: () => boolean
}

export function assertActive(ctx: Context) {
  const b = ctx.browser
  if (!ctx.valid() || b.isIncognito || b.getTabInfo(ctx.tabId)?.spaceId !== ctx.spaceId) throw Error('TASK_EXPIRED')
  b.controls.check(ctx.spaceId)
  const task = b.tasks.get(ctx.taskId)
  if (task && (task.spaceId !== ctx.spaceId || ['stopped', 'interrupted'].includes(task.state))) throw Error('TASK_EXPIRED')
}

export function operation(ctx: Context, title: string, id: string = randomUUID()) {
  const { browser, taskId, tabId, source } = ctx
  const put = (state: FileStage, downloadId?: string) => {
    if (!browser.tasks.get(taskId)) browser.tasks.begin(taskId, source, title, browser.getTabInfo(tabId))
    const previous = browser.tasks.get(taskId)?.files?.find(f => f.id === id)
    const next: TaskFile = { id, title, updatedAt: Date.now(), downloadId: downloadId ?? previous?.downloadId, ...state }
    browser.tasks.putFile(taskId, next)
    return next
  }
  const generation = browser.files.epoch(browser, ctx.spaceId)
  return { ...ctx, id, put, valid: () => ctx.valid() && browser.files.epoch(browser, ctx.spaceId) === generation }
}

export type Operation = ReturnType<typeof operation>

export function publish(storage: FileStorage, temp: string, requested: string) {
  storage.validate(temp)
  const ext = extname(requested)
  const stem = basename(requested, ext)
  const directory = dirname(requested)
  for (let i = 1; i <= 1000; i++) {
    const path = i === 1 ? requested : join(directory, stem + ' (' + i + ')' + ext)
    storage.validate(path)
    try {
      linkSync(temp, path)
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'EEXIST') continue
      throw error
    }
    unlinkSync(temp)
    return path
  }
  throw Error('NAME_CONFLICT')
}

export function cleanTemp(storage: FileStorage, path: string, identity: bigint) {
  storage.validate(path)
  const info = lstatSync(path, { bigint: true, throwIfNoEntry: false })
  if (info?.isFile() && info.ino === identity) unlinkSync(path)
}

type Decision = { op: Operation; actions: FileDecision[]; run: (action: FileDecision) => Promise<void>; timer: NodeJS.Timeout }

export class FileOperations {
  private decisions = new Map<string, Decision>()
  private generations = new WeakMap<BrowserManager, Map<string, number>>()

  epoch(browser: BrowserManager, spaceId: string) {
    let generations = this.generations.get(browser)
    if (!generations) {
      generations = new Map()
      this.generations.set(browser, generations)
    }
    if (!generations.has(spaceId)) generations.set(spaceId, 0)
    return generations.get(spaceId)!
  }
  readonly software = new SoftwareService(this)

  constructor(readonly storage = new FileStorage()) {}

  async ready(ctx: Context) {
    assertActive(ctx)
    await this.storage.prepare()
    assertActive(ctx)
    this.storage.validate(app.getPath('userData'))
    if (process.platform === 'win32') this.storage.validate(app.getPath('temp'))
  }

  hold(op: Operation, actions: FileDecision[], run: Decision['run']) {
    assertActive(op)
    if (this.decisions.size >= 24 || this.decisions.has(op.id)) throw Error('TOO_MANY_PENDING')
    const timer = setTimeout(() => this.revoke(op.id, '请求已过期，请重新发起'), 300_000)
    timer.unref()
    this.decisions.set(op.id, { op, actions, run, timer })
  }

  private revoke(id: string, reason: string) {
    const entry = this.decisions.get(id)
    if (!entry) return
    this.decisions.delete(id)
    clearTimeout(entry.timer)
    entry.op.put({ stage: 'cancelled', reason })
  }

  invalidate(browser: BrowserManager, spaceId?: string) {
    const generations = this.generations.get(browser)
    if (generations && spaceId) generations.set(spaceId, this.epoch(browser, spaceId) + 1)
    else if (generations) for (const [id, epoch] of generations) generations.set(id, epoch + 1)
    this.software.stop(browser, spaceId)
    for (const { op } of this.decisions.values()) {
      if (op.browser === browser && (!spaceId || op.spaceId === spaceId)) this.revoke(op.id, '控制权已变化，请重新发起')
    }
  }

  async decide(task: AiTask, file: TaskFile, action: FileDecision) {
    if (action === 'launch') return this.software.launch(file)
    if (action === 'folder') {
      const path = file.stage === 'verified' ? file.product.directory : file.stage === 'pictures' ? file.directory :
        file.stage === 'saved' ? dirname(file.path) : null
      if (!path) throw Error('没有可打开的目录')
      await this.storage.prepare()
      this.storage.validate(path)
      if (!lstatSync(path).isDirectory() || await shell.openPath(path)) throw Error('无法打开目录')
      return
    }
    const entry = this.decisions.get(file.id)
    if (!entry || entry.op.taskId !== task.id || !entry.actions.includes(action)) throw Error('请求已失效')
    const { op } = entry
    this.decisions.delete(file.id)
    clearTimeout(entry.timer)
    if (action === 'reject') {
      op.put({ stage: 'cancelled', reason: '已拒绝本次操作' })
      return
    }
    if (action === 'manual') {
      assertActive(op)
      op.browser.requestAgentHumanTakeover(op.spaceId, '请手动处理文件')
      op.put({ stage: 'takeover', reason: '文件已交由你处理，完成后请交还控制权。', controlled: true })
      return
    }
    try {
      await this.ready(op)
      if (op.browser.tasks.get(task.id)?.files?.find(f => f.id === file.id)?.stage !== file.stage) throw Error('TASK_EXPIRED')
      await entry.run(action)
    } catch (error) {
      op.put({ stage: 'failed', reason: '执行失败，目标或任务已发生变化。' })
      throw error
    }
  }

  private async deliver(op: Operation, path: string, bytes: Buffer, screenshot: boolean) {
    assertActive(op)
    const directory = dirname(path)
    const volume = this.storage.validate(path)
    const release = this.storage.reserve(volume, bytes.length)
    const temp = join(directory, '.' + randomUUID() + '.partial')
    let identity: bigint | undefined
    let artifactId = op.id
    try {
      this.storage.ensure(directory)
      this.storage.validate(temp)
      const handle = await open(temp, 'wx', 0o600)
      try {
        identity = (await handle.stat({ bigint: true })).ino
        await handle.writeFile(bytes)
        await handle.sync()
      } finally {
        await handle.close()
      }
      assertActive(op)
      if (this.storage.validate(temp).volume !== volume.volume || lstatSync(temp, { bigint: true }).ino !== identity) {
        throw Error('FILE_CHANGED')
      }
      const savePath = publish(this.storage, temp, path)
      if (screenshot) {
        const previous = op.browser.tasks.get(op.taskId)?.files?.find(row => row.stage === 'pictures' && row.directory === directory)
        const names = previous?.stage === 'pictures' ? previous.names : []
        const group = previous ? operation(op, '保存截图', previous.id) : op
        artifactId = group.id
        group.put({ stage: 'pictures', directory, names: [...names, basename(savePath)] })
        if (previous && op.id !== previous.id && op.browser.tasks.get(op.taskId)?.files?.some(f => f.id === op.id)) {
          op.put({ stage: 'saved', path: savePath, bytes: bytes.length })
        }
      } else op.put({ stage: 'saved', path: savePath, bytes: bytes.length })
      return { savePath, bytes: bytes.length, artifactId }
    } finally {
      release(0)
      if (identity !== undefined) cleanTemp(this.storage, temp, identity)
    }
  }

  async save(ctx: Context, data: Buffer, suffix: '.jpg' | '.png' | '.pdf' | '.csv' | '.html',
    name: string, requested?: string) {
    await this.ready(ctx)
    const screenshot = suffix === '.jpg' || suffix === '.png'
    const purpose = screenshot ? 'screenshots' : 'exports'
    const op = operation(ctx, screenshot ? '保存截图' : '导出文件')
    assertActive(op)
    const base = filename(name).replace(/\.(?:jpeg|jpg|png|pdf|html|csv)$/i, '')
    const defaultName = (base || 'Lucent') + suffix
    let path: string
    if (requested !== undefined) {
      if (typeof requested !== 'string' || !requested.trim()) throw Error('INVALID_PATH')
      try {
        this.storage.validate(requested)
        path = safeFilename(requested, suffix)
      } catch {
        const location = this.storage.choices(purpose, ctx.taskId, data.length)[0]
        const alternate = join(location.directory, defaultName)
        const reason = /^e:/i.test(requested) ? 'E 盘是外接工作盘，AI 禁止写入。' : '该位置或文件格式不允许 AI 写入。'
        if (data.length <= 32 * 1024 ** 2) {
          this.hold(op, ['alternate', 'manual'], async () => { await this.deliver(op, alternate, data, screenshot) })
        }
        op.put({ stage: 'blocked', requested: requested.slice(0, 900), reason,
          alternate: this.decisions.has(op.id) ? alternate : undefined })
        throw Error('PATH_DENIED: ' + reason)
      }
    } else {
      const location = this.storage.allocate(purpose, ctx.taskId, data.length)
      path = join(location.directory, defaultName)
    }
    try {
      return await this.deliver(op, path, data, screenshot)
    } catch (error) {
      op.put({ stage: 'failed', reason: '文件保存失败，请核对目录权限和剩余空间。' })
      throw error
    }
  }
}
