import { app, Notification } from 'electron'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs'
import { dirname, join } from 'path'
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

  constructor(private browser: BrowserManager) {
    this.filePath = join(app.getPath('userData'), 'lucent-ai-watches.json')
    this.rules = this.load()
    this.startScheduler()
  }

  private load(): AiWatchRule[] {
    try {
      if (!existsSync(this.filePath)) return []
      const parsed = JSON.parse(readFileSync(this.filePath, 'utf-8'))
      return Array.isArray(parsed) ? (parsed as AiWatchRule[]) : []
    } catch {
      return []
    }
  }

  private save(): void {
    try {
      mkdirSync(dirname(this.filePath), { recursive: true })
      writeFileSync(this.filePath, JSON.stringify(this.rules, null, 2), 'utf-8')
    } catch {
      // Ignore disk errors
    }
  }

  private emitUpdated(): void {
    if (!this.browser.chromeView.webContents.isDestroyed()) {
      this.browser.chromeView.webContents.send(IPC.WATCH_UPDATED, this.list())
    }
  }

  private startScheduler(): void {
    if (this.timer) clearInterval(this.timer)
    this.timer = setInterval(() => {
      const now = Date.now()
      for (const rule of this.rules) {
        if (!rule.enabled || this.inFlight.has(rule.id)) continue
        const intervalMs = Math.max(5, rule.intervalMinutes) * 60_000
        const last = rule.lastCheckedAt ?? 0
        if (now - last >= intervalMs) {
          void this.checkNow(rule.id)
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
    return this.rules.map((r) => ({ ...r, history: [...(r.history ?? [])] }))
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
    const existing = input.id ? this.rules.find((r) => r.id === input.id) : undefined
    if (existing) {
      existing.name = input.name.trim() || existing.name
      existing.url = cleanUrl
      existing.condition = input.condition.trim() || '页面内容出现明显更新或关键数据变化'
      existing.intervalMinutes = Math.max(5, Math.min(1440, Math.round(input.intervalMinutes || 30)))
      if (typeof input.enabled === 'boolean') existing.enabled = input.enabled
      this.save()
      this.emitUpdated()
      return existing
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
    this.rules.unshift(rule)
    this.save()
    this.emitUpdated()
    // Automatically run initial baseline capture in background
    void this.checkNow(rule.id)
    return rule
  }

  toggle(id: string, enabled?: boolean): AiWatchRule[] {
    const rule = this.rules.find((r) => r.id === id)
    if (rule) {
      rule.enabled = typeof enabled === 'boolean' ? enabled : !rule.enabled
      this.save()
      this.emitUpdated()
    }
    return this.list()
  }

  remove(id: string): AiWatchRule[] {
    this.rules = this.rules.filter((r) => r.id !== id)
    this.save()
    this.emitUpdated()
    return this.list()
  }

  async checkNow(id: string): Promise<AiWatchRule | null> {
    const rule = this.rules.find((r) => r.id === id)
    if (!rule || this.inFlight.has(id)) return rule ?? null

    this.inFlight.add(id)
    rule.lastStatus = 'checking'
    rule.lastError = undefined
    this.emitUpdated()

    try {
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
        this.save()
        this.emitUpdated()
        return rule
      }

      const diff = computeSimpleDiff(prevText, snapshotText)
      let triggered = false
      let summary = diff.changed ? '检测到页面内容发生变化' : '页面内容暂无明显变化'

      const settings = this.browser.settings.get()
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

      this.save()
      this.emitUpdated()

      if (triggered) {
        this.browser.sendToast(`监控命中「${rule.name}」：${summary}`, 'success')
        try {
          if (Notification.isSupported()) {
            const notif = new Notification({
              title: `Lucent AI 监控命中 · ${rule.name}`,
              body: summary
            })
            notif.on('click', () => {
              this.browser.window.show()
              this.browser.window.focus()
              this.browser.createTab(rule.url, true)
            })
            notif.show()
          }
        } catch {
          // Ignore notification permission errors
        }
      }

      return rule
    } catch (err) {
      rule.lastCheckedAt = Date.now()
      rule.lastStatus = 'error'
      rule.lastError = err instanceof Error ? err.message : String(err)
      this.save()
      this.emitUpdated()
      return rule
    } finally {
      this.inFlight.delete(id)
    }
  }
}
