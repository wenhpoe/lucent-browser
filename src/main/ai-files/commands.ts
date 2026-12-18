import type { FilePurpose } from '@shared/ai-files'
import { publicLocation } from './storage'
import type { Context } from './operations'

const purposes: FilePurpose[] = ['downloads', 'screenshots', 'exports', 'software']

function required(value: unknown, field: string) {
  if (typeof value !== 'string' || !value.trim() || value.length > 4096) throw Error('INVALID_' + field)
  return value.trim()
}

export async function fileCommand(ctx: Context, name: string, args: Record<string, unknown>) {
  const { files, agentDownloads, tasks } = ctx.browser
  if (name === 'lucent_storage_plan') {
    await files.ready(ctx)
    const purpose = (args.purpose ?? 'downloads') as FilePurpose
    if (!purposes.includes(purpose)) throw Error('INVALID_PURPOSE')
    const bytes = args.expectedBytes ?? 0
    if (typeof bytes !== 'number') throw Error('INVALID_SIZE')
    const choices = files.storage.choices(purpose, ctx.taskId, bytes).map(publicLocation)
    return { selected: choices[0], choices }
  }
  if (name === 'lucent_download') {
    return agentDownloads.request(ctx, required(args.url, 'URL'), args.preview === true, args.requestId as string | undefined)
  }
  if (name === 'lucent_software') {
    if (args.product !== 'Blender') throw Error('INSTALL_UNSUPPORTED')
    if (args.action === 'inspect' || args.action === 'verify') return files.software.inspect(ctx)
    if (args.action === 'install') return files.software.plan(ctx, required(args.downloadId, 'DOWNLOAD_ID'))
    if (args.action !== 'status') throw Error('INVALID_ACTION')
    const id = required(args.operationId, 'OPERATION_ID')
    const file = tasks.get(ctx.taskId)?.files?.find(row => row.id === id)
    if (!file) throw Error('OPERATION_NOT_FOUND')
    return file
  }
  const filenameContains = typeof args.filenameContains === 'string' ? args.filenameContains.trim().toLowerCase() : ''
  const operationId = args.operationId === undefined ? undefined : required(args.operationId, 'OPERATION_ID')
  const limit = Math.max(1, Math.min(50, Number(args.limit) || 15))
  const timeoutMs = Math.max(1000, Math.min(55_000, Number(args.timeoutMs) || 15_000))
  const completed = args.waitForComplete === true ? await agentDownloads.wait(ctx, { operationId, filenameContains, timeoutMs }) : null
  const downloads = agentDownloads.list(ctx.taskId).filter(row => (!operationId || row.operationId === operationId) &&
    row.filename.toLowerCase().includes(filenameContains)).slice(0, limit)
  return { count: downloads.length, downloads, ...(completed ? { ok: true, completed } : {}) }
}
