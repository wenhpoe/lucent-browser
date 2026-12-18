import { app, shell } from 'electron'
import { join } from 'node:path'
import { persistOrThrow } from '@main/storage/atomic-json-store'
import type { SoftwarePlan, TaskFile } from '@shared/ai-files'
import { assertActive, operation, type Context, type FileOperations, type Operation } from './operations'
import { checkPackage, distribution, findBlender, installBlender, trustedInstallGoal, verifyProgram } from './blender'

export class SoftwareService {
  private installing?: { op: Operation; abort: AbortController }
  private readonly checks = new Map<string, Promise<TaskFile>>()
  constructor(private files: FileOperations) {}

  stop(browser: Context['browser'], spaceId?: string) {
    const current = this.installing
    if (current && current.op.browser === browser && (!spaceId || spaceId === current.op.spaceId)) current.abort.abort()
  }

  async launch(file: TaskFile) {
    if (file.stage !== 'verified' || file.product.name !== 'Blender') throw Error('程序尚未验证')
    await this.files.storage.prepare(true)
    const actual = await findBlender(this.files.storage)
    if (!actual || actual.directory !== file.product.directory) throw Error('安装位置已变化，请重新检查')
    await verifyProgram(this.files.storage, actual.directory, file.product.version)
    if (await shell.openPath(join(actual.directory, 'blender.exe'))) throw Error('无法打开软件')
  }

  async inspect(ctx: Context) {
    await this.files.ready(ctx)
    const product = await findBlender(this.files.storage)
    assertActive(ctx)
    if (product) operation(ctx, '检查 Blender').put({ stage: 'verified', product, bytes: 0, existing: true })
    return { installed: !!product, product }
  }

  async plan(ctx: Context, downloadId: string, userGoal?: string): Promise<TaskFile> {
    if (process.env.LUCENT_MCP_VERIFY === '1') throw Error('INSTALL_UNAVAILABLE_IN_DIAGNOSTICS')
    await this.files.ready(ctx)
    const download = ctx.browser.agentDownloads.list(ctx.taskId).find(row => row.id === downloadId)
    if (!download || download.state !== 'completed' || !download.savePath) throw Error('DOWNLOAD_NOT_READY')
    const key = ctx.taskId + '/' + downloadId
    const pending = this.checks.get(key)
    if (pending) return pending
    const previous = ctx.browser.tasks.get(ctx.taskId)?.files?.find(f => f.downloadId === downloadId && f.stage !== 'saved')
    if (previous) return previous
    const op = operation(ctx, '安装 Blender')
    op.put({ stage: 'checking', description: '正在检查已安装版本、文件来源和完整性' }, downloadId)
    const check = this.review(op, download.url, download.savePath, download.receivedBytes, userGoal)
      .catch(() => op.put({ stage: 'failed', reason: '安装前检查失败，请核对来源、文件和已安装版本。未启动安装。' }))
      .finally(() => this.checks.delete(key))
    this.checks.set(key, check)
    return check
  }

  private async review(op: Operation, url: string, path: string, bytes: number, goal?: string) {
    const { storage } = this.files
    storage.validate(path)
    const spec = distribution(url)
    const existing = await findBlender(storage)
    assertActive(op)
    if (existing) {
      if (existing.version !== spec.version) return op.put({ stage: 'takeover', controlled: false,
        directory: existing.directory, reason: '已安装其他版本，请接管并核对。不会自动覆盖或卸载。' })
      return op.put({ stage: 'verified', product: existing, bytes: 0, existing: true })
    }
    const digest = await checkPackage(path, spec)
    assertActive(op)
    const location = storage.choices('software', 'Blender', 8 * 1024 ** 3)[0]
    const product: SoftwarePlan = { name: 'Blender', version: spec.version, publisher: 'Blender Foundation',
      source: new URL(url).hostname, platform: 'Windows x64', directory: location.directory }
    if (!spec.portable) return op.put({ stage: 'takeover', controlled: false, directory: product.directory,
      reason: '此安装器需要人工确认目标位置和系统权限。请接管，完成后交还并重新检查安装结果。' })
    const commit = async () => {
      await this.commit(op, product, bytes, path, digest, location.volume.volume)
    }
    if (op.source === 'autopilot' && goal && trustedInstallGoal(goal)) {
      return this.commit(op, product, bytes, path, digest, location.volume.volume)
    }
    this.files.hold(op, ['allow', 'reject'], commit)
    return op.put({ stage: 'permit', product, bytes })
  }

  private async commit(op: Operation, product: SoftwarePlan, bytes: number, path: string, digest: string, volume: string) {
    if (this.installing) throw Error('INSTALL_BUSY')
    const abort = new AbortController()
    this.installing = { op, abort }
    const storage = this.files.storage
    const check = () => {
      assertActive(op)
      abort.signal.throwIfAborted()
      if (storage.validate(product.directory).volume !== volume) throw Error('VOLUME_CHANGED')
    }
    try {
      op.put({ stage: 'installing', product, bytes })
      await storage.prepare(true)
      if (await findBlender(storage)) throw Error('TARGET_EXISTS')
      check()
      const journal = join(app.getPath('userData'), 'lucent-install.json')
      storage.validate(journal)
      storage.validate(journal + '.bak')
      const record = { taskId: op.taskId, id: op.id, product, at: Date.now() }
      persistOrThrow(journal, { ...record, state: 'submitted' })
      const actual = await installBlender(storage, path, digest, product, op.id, check, abort.signal)
      storage.validate(journal)
      persistOrThrow(journal, { ...record, state: 'verified' })
      return op.put({ stage: 'verified', product: actual, bytes, existing: false })
    } catch {
      return op.put({ stage: 'failed', reason: '未能验证安装结果。请核对安装目录，不会自动重试。' })
    } finally {
      this.installing = undefined
    }
  }
}
