import { app } from 'electron'
import { join } from 'node:path'
import type { AiTask } from '@shared/types'
import { inFlight, needsFileDecision, type TaskFile } from '@shared/ai-files'
import { readJson, queueJson } from '@main/storage/atomic-json-store'

export class AiTaskService {
  private records: AiTask[]

  constructor(private changed = () => {}, private path = join(app.getPath('userData'), 'lucent-tasks.json')) {
    this.records = readJson<AiTask[]>(path, [], Array.isArray).filter(t => t?.id && Array.isArray(t.steps))
    for (const task of this.records) {
      if (task.state === 'running' || task.state === 'waiting') task.state = 'interrupted'
      if (Array.isArray(task.files)) {
        task.files = task.files.filter(f => f?.id).map(file => inFlight(file) ? {
          id: file.id, title: file.title, updatedAt: file.updatedAt,
          stage: 'interrupted', reason: '任务中断，请重新核对结果。不会自动执行安装。'
        } : file)
      } else delete task.files
    }
  }

  list(): AiTask[] {
    return this.records.map(t => ({ ...t, evidence: [], evidenceCount: t.evidence.length }))
  }

  get(id: string): AiTask | undefined {
    return this.records.find(row => row.id === id)
  }

  putFile(id: string, file: TaskFile): void {
    const task = this.get(id)
    if (!task || task.state === 'stopped' || task.state === 'interrupted') return
    const previous = task.files?.find(f => f.id === file.id)
    const others = task.files?.filter(f => f.id !== file.id) ?? []
    task.files = [file, ...others.filter((f, i) => i < 39 || inFlight(f))]
    task.updatedAt = file.updatedAt
    if (task.files.some(needsFileDecision)) task.state = 'waiting'
    else if (previous && inFlight(previous) && !task.files.some(inFlight)) {
      task.state = file.stage === 'failed' ? 'failed' : 'completed'
    } else if (inFlight(file)) task.state = 'running'
    else if (file.stage === 'failed' || file.stage === 'blocked') task.state = 'failed'
    this.records = [task, ...this.records.filter(r => r.id !== id)]
    void queueJson(this.path, this.records, 250)
    this.changed()
  }

  evidence(id: string): string[] {
    return this.records.find(t => t.id === id)?.evidence ?? []
  }

  begin(id: string, source: AiTask['source'], title: string, tab?: { id: string; spaceId: string; url: string } | null): void {
    this.record({ id, source, title, tabId: tab?.id ?? '', spaceId: tab?.spaceId ?? '', url: tab?.url ?? '' }, '开始任务', 'running')
  }

  progress(id: string, status: string, detail: string): void {
    const task = this.records.find(t => t.id === id)
    if (!task || task.state === 'stopped') return
    const state = status === 'done' ? 'completed' : status === 'needs-human' ? 'waiting' :
      status === 'error' ? 'failed' : status === 'stopped' ? 'stopped' : 'running'
    if (task.steps.at(-1)?.label === detail && task.state === state) return
    this.record(task, detail, state)
  }

  control(spaceId: string, action: 'takeover' | 'handback' | 'stop'): void {
    for (const task of this.records) {
      if (task.spaceId !== spaceId || task.source === 'research' || !['running', 'waiting'].includes(task.state)) continue
      if (action !== 'stop' && task.files?.some(file => file.stage === 'takeover')) {
        task.files = task.files.map(file => {
          if (file.stage !== 'takeover') return file
          if (action === 'takeover') return { ...file, controlled: true }
          return { ...file, stage: 'interrupted', reason: '已交还控制权，请重新检查软件版本和位置。' }
        })
      }
      this.progress(task.id, action === 'stop' ? 'stopped' : action === 'takeover' ? 'needs-human' : 'running',
        action === 'stop' ? '用户已停止' : action === 'takeover' ? '已接管 · 等待交还' : '已交还给 Agent')
    }
  }

  record(target: Pick<AiTask, 'id' | 'source' | 'title' | 'spaceId' | 'tabId' | 'url'>,
    label: string, state: AiTask['state'], image?: string): void {
    const old = this.records.find(t => t.id === target.id)
    if (old?.state === 'stopped' && old.files?.length) return
    let files = old?.files
    if (files?.length && state === 'stopped') {
      files = files.map(f => inFlight(f) ? {
        id: f.id, title: f.title, updatedAt: Date.now(), stage: 'cancelled', reason: '任务已停止'
      } : f)
    } else if (files?.some(needsFileDecision)) state = 'waiting'
    else if (files?.some(inFlight) && state === 'completed') state = 'running'
    const updatedAt = Date.now()
    const steps = old?.steps.slice(-99) ?? []
    const last = steps.at(-1)
    if (last?.state === 'running') last.state = 'completed'
    if (last?.state === 'waiting' && state === 'running') last.state = 'completed'
    steps.push({ label: label.slice(0, 160), state, at: updatedAt })
    const evidence = old?.evidence.slice() ?? []
    if (image && image.length < 2_000_000) evidence.splice(1, 1, image)
    const task = { ...target, files, state, updatedAt, steps, evidence,
      title: target.title || old?.title || 'AI 任务', url: target.url.split(/[?#]/)[0] || old?.url || '',
      tabId: target.tabId || old?.tabId || '' }
    this.records = [task, ...this.records.filter(t => t.id !== target.id)]
      .filter((t, i) => i < 60 || t.files?.some(inFlight))
    for (const row of this.records.slice(8)) row.evidence = []
    void queueJson(this.path, this.records, 250)
    this.changed()
  }
}
