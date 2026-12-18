import { inFlight, needsFileDecision, type TaskFile } from '@shared/ai-files'
import type { AiTask } from '@shared/types'

export type FileEntry = { task: AiTask; file: TaskFile }

export function fileEntries(tasks: AiTask[] = []): FileEntry[] {
  return tasks.flatMap(task => (task.files ?? []).map(file => ({ task, file })))
    .sort((a, b) => b.file.updatedAt - a.file.updatedAt)
}

export function selectedEntry(entries: FileEntry[], selected: string): FileEntry | undefined {
  return entries.find(e => e.file.id === selected) ??
    entries.find(e => needsFileDecision(e.file)) ?? entries.find(e => inFlight(e.file)) ?? entries[0]
}

export const stages = {
  before: ['准备选址', '准备中', '文件去向和操作结果集中在当前任务'],
  saving: ['静默下载', '下载中', '文件去向和操作结果集中在当前任务'],
  saved: ['文件交付', '已保存', '下载和导出结果保留在当前任务'],
  blocked: ['位置受限', '已阻止', '受限位置会在写入前被拦截'],
  pictures: ['截图交付', '已完成', '交付截图与观察截图分开处理'],
  checking: ['文件检查', '检查中', '正在核对本机信息'],
  permit: ['安装许可', '等待许可', '下载授权和安装授权分开记录'],
  installing: ['执行安装', '安装中', '安装完成后将复查软件信息'],
  verified: ['安装已验证', '已验证', '安装任务完成后，结果仍可追溯'],
  takeover: ['人工接管', '需要你接管', '等待人工操作，任务已暂停'],
  failed: ['执行失败', '失败', '请查看本次操作的失败原因'],
  cancelled: ['已取消', '已取消', '本次操作已取消'],
  interrupted: ['已中断', '已中断', '恢复页面不会自动执行安装']
} satisfies Record<TaskFile['stage'], string[]>

export function fileTone(file: TaskFile) {
  if (file.stage === 'blocked' || needsFileDecision(file) && file.stage !== 'before') return 'notice'
  if (['verified', 'saved', 'pictures'].includes(file.stage)) return 'success'
  if (['failed', 'cancelled', 'interrupted'].includes(file.stage)) return 'danger'
  return 'normal'
}

export function fileSummary(file: TaskFile): string {
  switch (file.stage) {
    case 'saving': return file.filename + ' · ' + file.location.directory
    case 'before': return '正在为本次任务准备安全保存位置。人工下载仍按原设置询问路径。'
    case 'saved': return file.path
    case 'checking': return file.description
    case 'pictures': return file.names.length + ' 张交付截图已保存到 ' + file.directory
    case 'permit': return '需要管理员权限时，Lucent 暂停并交还控制权，不代替你确认。'
    case 'installing': return '正在安装至 ' + file.product.directory
    case 'verified': return '已核实版本和实际位置 · ' + file.product.directory
    default: return file.reason
  }
}

export function sizeLabel(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '未知'
  const power = bytes ? Math.max(0, Math.min(4, Math.floor(Math.log(bytes) / Math.log(1024)))) : 0
  return Number((bytes / (1024 ** power)).toFixed(1)) + ' ' + ['B', 'KB', 'MB', 'GB', 'TB'][power]
}
