import { app } from 'electron'
import { join } from 'node:path'
import type { AiTask } from '@shared/types'
import { readJson, queueJson } from '@main/storage/atomic-json-store'

export class AiTaskService {
  private records: AiTask[]

  constructor(private changed = () => {}, private path = join(app.getPath('userData'), 'lucent-tasks.json')) {
    this.records = readJson<AiTask[]>(path, [], Array.isArray).filter(t => t?.id && Array.isArray(t.steps))
    for (const task of this.records) {
      if (task.state === 'running' || task.state === 'waiting') task.state = 'interrupted'
    }
  }

  list(): AiTask[] {
    return this.records.map(t => ({ ...t, evidence: [], evidenceCount: t.evidence.length }))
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
      this.progress(task.id, action === 'stop' ? 'stopped' : action === 'takeover' ? 'needs-human' : 'running',
        action === 'stop' ? '用户已停止' : action === 'takeover' ? '已接管 · 等待交还' : '已交还给 Agent')
    }
  }

  record(target: Pick<AiTask, 'id' | 'source' | 'title' | 'spaceId' | 'tabId' | 'url'>,
    label: string, state: AiTask['state'], image?: string): void {
    const old = this.records.find(t => t.id === target.id)
    const updatedAt = Date.now()
    const steps = old?.steps.slice(-99) ?? []
    const last = steps.at(-1)
    if (last?.state === 'running') last.state = 'completed'
    if (last?.state === 'waiting' && state === 'running') last.state = 'completed'
    steps.push({ label: label.slice(0, 160), state, at: updatedAt })
    const evidence = old?.evidence.slice() ?? []
    if (image && image.length < 2_000_000) evidence.splice(1, 1, image)
    const task = { ...target, state, updatedAt, steps, evidence,
      title: target.title || old?.title || 'AI 任务', url: target.url.split(/[?#]/)[0] || old?.url || '',
      tabId: target.tabId || old?.tabId || '' }
    this.records = [task, ...this.records.filter(t => t.id !== target.id)].slice(0, 60)
    for (const row of this.records.slice(8)) row.evidence = []
    void queueJson(this.path, this.records, 250)
    this.changed()
  }
}
