import { app, Notification } from 'electron'
import { readJson, persistOrThrow } from '@main/storage/atomic-json-store'
import { join } from 'path'
import type { AiWatchRule } from '@shared/types'
import { IPC } from '@shared/ipc-channels'
import type { BrowserManager } from '@main/window/browser-manager'
import { completeLlmJson, hasConfiguredLlm } from '@main/ai/llm-client'
import { extractPageContent } from '@main/ai/page-extractor'
import { runInSilentLoggedInWindow } from '@main/ai/deep-research'

function computeSimpleDiff(prevText: string, nextText: string): { changed: boolean; diffText: string } {
  const prevLines = prevText
    .split(/\n+/)
    .map((l) => l.trim())
    .filter((l) => l.length >= 2)
  const nextLines = nextText
    .split(/\n+/)
    .map((l) => l.trim())
    .filter((l) => l.length >= 2)

  const prevSet = new Set(prevLines)
  const nextSet = new Set(nextLines)

  const added = nextLines.filter((l) => !prevSet.has(l)).slice(0, 24)
  const removed = prevLines.filter((l) => !nextSet.has(l)).slice(0, 16)

  if (added.length === 0 && removed.length === 0) {
    return { changed: false, diffText: '' }
  }
  const parts: string[] = []
  if (added.length > 0) parts.push(`【新增内容】\n${added.join('\n')}`)
  if (removed.length > 0) parts.push(`【消失/替换内容】\n${removed.join('\n')}`)
  return { changed: true, diffText: parts.join('\n\n').slice(0, 3200) }
}

export class AiWatchMonitor {
  private filePath: string
  private rules: AiWatchRule[]
  private timer: ReturnType<typeof setInterval> | null = null
  private inFlight = new Set<string>()

  constructor(private owner: BrowserManager | (() => BrowserManager[])) {
    this.filePath = join(app.getPath('userData'), 'lucent-ai-watches.json')
    this.rules = readJson<AiWatchRule[]>(this.filePath, [], Array.isArray)
    this.startScheduler()
  }

  private windows(): BrowserManager[] {
    return typeof this.owner === 'function' ? this.owner() : [this.owner]
  }

  replaceAll(rules: AiWatchRule[]): void {
    this.commit(structuredClone(rules))
  }

  private commit(next: AiWatchRule[]): void {
    persistOrThrow(this.filePath, next)
    this.rules = next
    this.emitUpdated()
  }

  private emitUpdated(): void {
    const visible = this.list()
    for (const rule of visible) {
      if (this.inFlight.has(rule.id)) rule.lastStatus = 'checking'
    }
    for (const owner of this.windows()) {
      const wc = owner.chromeView.webContents
      if (!wc.isDestroyed()) wc.send(IPC.WATCH_UPDATED, visible)
    }
  }

  private schedule(id: string): void {
    void this.checkNow(id).catch(error => console.error('巡检结果保存失败', error.message))
  }

  private startScheduler(): void {
    if (this.timer) clearInterval(this.timer)
    this.timer = setInterval(() => {
      if (!this.windows().length) return
      const now = Date.now()
      for (const rule of this.rules) {
        if (!rule.enabled || this.inFlight.has(rule.id)) continue
        const intervalMs = Math.max(5, rule.intervalMinutes) * 60_000
        const last = rule.lastCheckedAt ?? 0
        if (now - last >= intervalMs) {
          this.schedule(rule.id)
          break // Stagger checks to keep memory & CPU tiny
        }
      }
    }, 30_000)
  }

  dispose(): void {
    if (this.timer) {
      clearInterval(this.timer)
      this.timer = null
    }
  }

  list(): AiWatchRule[] {
    return structuredClone(this.rules)
  }

  upsert(input: {
    id?: string
    name: string
    url: string
    condition: string
    intervalMinutes: number
    enabled?: boolean
  }): AiWatchRule {
    const cleanUrl = /^https?:\/\//i.test(input.url.trim()) ? input.url.trim() : `https://${input.url.trim()}`
    const previous = this.rules.find(row => row.id === input.id)
    if (previous) {
      const existing = {
        ...previous,
        name: input.name.trim() || previous.name,
        url: cleanUrl,
        condition: input.condition.trim() || '页面内容出现明显更新或关键数据变化',
        intervalMinutes: Math.max(5, Math.min(1440, Math.round(input.intervalMinutes || 30))),
        enabled: input.enabled ?? previous.enabled,
        updatedAt: Date.now()
      }
      this.commit(this.rules.map(row => row === previous ? existing : row))
      return structuredClone(existing)
    }

    const rule: AiWatchRule = {
      id: `watch-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: input.name.trim() || cleanUrl.slice(0, 36),
      url: cleanUrl,
      condition: input.condition.trim() || '页面出现新内容、价格变动或关键指标变化',
      intervalMinutes: Math.max(5, Math.min(1440, Math.round(input.intervalMinutes || 30))),
      enabled: input.enabled !== false,
      createdAt: Date.now(),
      lastStatus: 'idle',
      history: []
    }
    this.commit([rule, ...this.rules])
    if (rule.enabled) this.schedule(rule.id)
    return structuredClone(rule)
  }

  toggle(id: string, enabled?: boolean): AiWatchRule[] {
    const rule = this.rules.find((r) => r.id === id)
    if (rule) {
      const next = { ...rule, enabled: enabled ?? !rule.enabled, updatedAt: Date.now() }
      this.commit(this.rules.map(row => row === rule ? next : row))
    }
    return this.list()
  }

  remove(id: string): AiWatchRule[] {
    this.commit(this.rules.filter(r => r.id !== id))
    return this.list()
  }

  async checkNow(id: string): Promise<AiWatchRule | null> {
    const previous = this.rules.find(r => r.id === id)
    const owner = this.windows()[0]
    if (!previous || !owner || this.inFlight.has(id)) return previous ? structuredClone(previous) : null
    this.inFlight.add(id)
    try {
      this.emitUpdated()
      const rule = structuredClone(previous)
      rule.history ??= []
      delete rule.lastError
      await this.evaluate(rule, owner).catch((error: unknown) => {
        rule.lastCheckedAt = Date.now()
        rule.lastStatus = 'error'
        rule.lastError = error instanceof Error ? error.message : String(error)
      })
      if (!this.rules.includes(previous) || !this.timer) return null
      this.inFlight.delete(id)
      this.commit(this.rules.map(row => row === previous ? rule : row))
      if (rule.lastStatus === 'triggered') this.notify(rule)
      return structuredClone(rule)
    } finally {
      if (this.inFlight.delete(id)) this.emitUpdated()
    }
  }

  private async evaluate(rule: AiWatchRule, owner: BrowserManager): Promise<void> {
    const extracted = await runInSilentLoggedInWindow(
      rule.url,
      async (win) => extractPageContent(`watch-${rule.id}`, win.webContents),
      { timeoutMs: 16_000, settleMs: 900 }
    )

    const snapshotText = (extracted.markdown || '').replace(/\r/g, '').trim().slice(0, 6000)
    const now = Date.now()
    const prevText = rule.lastSnapshotText

    if (!prevText) {
      rule.lastSnapshotText = snapshotText
      rule.lastCheckedAt = now
      rule.lastStatus = 'ok'
      rule.lastSummary = `已建立初始监控基线（${snapshotText.length} 字符）`
      rule.history = [
        {
          checkedAt: now,
          changed: false,
          triggered: false,
          summary: rule.lastSummary,
          excerpt: snapshotText.slice(0, 180)
        },
        ...rule.history
      ].slice(0, 15)
      return
    }

    const diff = computeSimpleDiff(prevText, snapshotText)
    let triggered = false
    let summary = diff.changed ? '检测到页面内容发生变化' : '页面内容暂无明显变化'

    const settings = owner.settings.get()
    if (diff.changed && hasConfiguredLlm(settings)) {
      try {
        const evalRes = await completeLlmJson<{
          triggered?: boolean
          summary?: string
        }>(
          settings,
          `你是网页变化巡检评估助手。对比网页前后差异，判断是否满足用户的监控条件，并用不超过 70 字的简洁中文总结「具体变了什么」。
严格输出 JSON：{"triggered": true或false, "summary": "中文变化总结"}`,
          `监控名称：${rule.name}
监控条件：${rule.condition}
页面网址：${rule.url}

前后文本差异：
${diff.diffText}

当前页面摘要：
${snapshotText.slice(0, 1800)}`,
          { preferFast: true, temperature: 0.1, timeoutMs: 25_000 }
        )
        triggered = Boolean(evalRes.triggered)
        if (evalRes.summary?.trim()) summary = evalRes.summary.trim()
      } catch {
        triggered = diff.changed
        summary = `检测到内容变更：${diff.diffText.slice(0, 90)}`
      }
    } else if (diff.changed) {
      triggered = true
      summary = `页面发生变更：${diff.diffText.replace(/\s+/g, ' ').slice(0, 95)}`
    }

    rule.lastSnapshotText = snapshotText
    rule.lastCheckedAt = now
    if (diff.changed) rule.lastChangedAt = now
    rule.lastStatus = triggered ? 'triggered' : 'ok'
    rule.lastSummary = summary
    rule.history = [
      {
        checkedAt: now,
        changed: diff.changed,
        triggered,
        summary,
        excerpt: (diff.diffText || snapshotText).slice(0, 220)
      },
      ...rule.history
    ].slice(0, 15)
  }

  private notify(rule: AiWatchRule): void {
    const owner = this.windows()[0]
    if (!owner) return
    const summary = rule.lastSummary ?? ''
    owner.sendToast(`监控命中「${rule.name}」：${summary}`, 'success')
    if (!Notification.isSupported()) return
    const notif = new Notification({ title: 'Lucent AI 监控命中 · ' + rule.name, body: summary })
    notif.on('click', () => {
      const target = this.windows()[0]
      if (!target) return
      target.window.show()
      target.window.focus()
      target.createTab(rule.url, true)
    })
    notif.show()
  }
}
