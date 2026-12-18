import type { AutopilotStepEvent, WorkflowStep } from '@shared/types'
import { instructions, localAction, type LocalAction, type FileRequest } from '@main/ai-files/autopilot'
import { IPC } from '@shared/ipc-channels'
import type { BrowserManager } from '@main/window/browser-manager'
import { completeLlmJson } from '@main/ai/llm-client'
import {
  buildClickExecScript,
  buildFillExecScript,
  buildResolveRectExecScript,
  buildScrollExecScript,
  buildSnapshotExecScript,
  type SnapshotResult
} from '@main/mcp/snapshot-engine'
import { quickBackgroundWebSearch } from '@main/ai/deep-research'

interface OmniAutopilotDecision extends FileRequest {
  thought?: string
  action:
    | LocalAction
    | 'click'
    | 'fill'
    | 'press_key'
    | 'scroll'
    | 'navigate'
    | 'open_tab'
    | 'switch_tab'
    | 'web_search'
    | 'read_xray'
    | 'search_memory'
    | 'ask_human'
    | 'done'
  target?: string
  text?: string
  key?: string
  pressEnter?: boolean
  direction?: 'down' | 'up' | 'top' | 'bottom'
  url?: string
  tabId?: string
  query?: string
  reason?: string
  summary?: string
}

export interface RecordedAutopilotTrace {
  goal: string
  startUrl: string
  steps: WorkflowStep[]
  completedAt: number
}

export class AutopilotAgent {
  private activeControllers = new Map<string, AbortController>()
  private lastTrace: RecordedAutopilotTrace | null = null

  constructor(private browser: BrowserManager) {}

  getLastTrace(): RecordedAutopilotTrace | null {
    return this.lastTrace
  }

  private emit(ev: AutopilotStepEvent): void {
    if (!this.activeControllers.has(ev.runId)) return
    this.browser.tasks.progress(ev.runId, ev.status, ev.action === 'type' ? '填写表单' : ev.detail)
    if (!this.browser.chromeView.webContents.isDestroyed()) {
      this.browser.chromeView.webContents.send(IPC.AUTOPILOT_EVENT, ev)
    }
  }

  stop(runId?: string): boolean {
    const ids = runId === undefined ? [...this.activeControllers.keys()] : [runId]
    let stopped = false
    for (const id of ids) {
      const ctrl = this.activeControllers.get(id)
      if (!ctrl) continue
      ctrl.abort()
      const task = this.browser.tasks.get(id)
      this.emit({ runId: id, status: 'stopped', step: 0, action: 'stopped', detail: '任务已停止', timestamp: Date.now() })
      if (task?.spaceId) this.browser.agentDownloads.stop(this.browser, task.spaceId)
      this.activeControllers.delete(id)
      stopped = true
    }
    return stopped
  }

  async start(goal: string, targetTabId?: string): Promise<{ runId: string }> {
    const runId = `ap-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
    const ctrl = new AbortController()
    this.activeControllers.set(runId, ctrl)

    const tabId = targetTabId || this.browser.getStateSnapshot().activeTabId
    if (!tabId) {
      this.emit({
        runId,
        status: 'error',
        step: 0,
        action: 'error',
        detail: '当前没有可操作的网页标签。',
        timestamp: Date.now()
      })
      this.activeControllers.delete(runId)
      return { runId }
    }

    if (!this.browser.isIncognito) this.browser.tasks.begin(runId, 'autopilot', goal, this.browser.getTabInfo(tabId))
    void this.runLoop(runId, goal.trim(), tabId, ctrl.signal).finally(() => {
      if (ctrl.signal.aborted) this.browser.tasks.progress(runId, 'stopped', '任务已停止')
      this.activeControllers.delete(runId)
    })

    return { runId }
  }

  private async runLoop(
    runId: string,
    goal: string,
    initialTabId: string,
    signal: AbortSignal
  ): Promise<void> {
    const settings = this.browser.settings.get()
    if (!settings.deepseek.apiKey.trim() && !settings.openai.apiKey.trim()) {
      this.emit({
        runId,
        status: 'error',
        step: 0,
        action: 'config',
        detail: '使用全能版 Autopilot 需先在设置页填写 DeepSeek 或 OpenAI API Key。',
        timestamp: Date.now()
      })
      return
    }

    let activeTabId = initialTabId
    const initInfo = this.browser.getTabInfo(activeTabId)
    const controlledSpaceId = initInfo?.spaceId || this.browser.getStateSnapshot().activeSpaceId
    const startUrl = initInfo && !initInfo.isInternal ? initInfo.url : ''
    const recordedSteps: WorkflowStep[] = []
    const historyLog: string[] = []
    let extraContext = ''
    const MAX_STEPS = 16

    this.browser.beginAgentControl(controlledSpaceId, {
      source: 'autopilot',
      taskTitle: goal || 'Lucent 全能 Agent 任务',
      statusText: 'Agent 正在控制',
      forceResetStopped: true
    })

    this.emit({
      runId,
      status: 'running',
      step: 0,
      action: 'start',
      detail: `启动全能版 Agent（支持 @N 快照、多标签、联网搜索、X-Ray 与记忆）：${goal}`,
      timestamp: Date.now()
    })

    try {
      for (let step = 1; step <= MAX_STEPS; step++) {
        if (signal.aborted || this.browser.isAgentTaskStopped(controlledSpaceId)) {
          this.emit({
            runId,
            status: 'stopped',
            step,
            action: 'stopped',
            detail: '已手动停止自主执行。',
            timestamp: Date.now()
          })
          return
        }

        // Respect user 「接管」 takeover pause cleanly
        if (this.browser.getAgentControlState(controlledSpaceId)?.mode === 'user-controlling') {
          this.emit({
            runId,
            status: 'needs-human',
            step,
            action: 'takeover',
            detail: '你已接管当前页面，完成后点击底部「交还给 Agent」继续执行。',
            timestamp: Date.now()
          })
          const resumed = await this.browser.waitForAgentResume(controlledSpaceId, 300_000, signal)
          if (resumed !== 'agent-controlling' || signal.aborted) {
            this.emit({
              runId,
              status: 'stopped',
              step,
              action: 'stopped',
              detail: '任务已终止。',
              timestamp: Date.now()
            })
            return
          }
          this.emit({
            runId,
            status: 'running',
            step,
            action: 'resume',
            detail: '控制权已交还，Agent 继续执行...',
            timestamp: Date.now()
          })
        }

        const info = this.browser.getTabInfo(activeTabId)
        const wc = this.browser.getTabWebContents(activeTabId)
        const spaceTabs = this.browser
          .getStateSnapshot()
          .tabs.filter((t) => t.spaceId === controlledSpaceId && !t.isInternal)
          .slice(0, 12)
          .map((t) => ({ id: t.id, title: t.title.slice(0, 48), url: t.url.slice(0, 90), active: t.id === activeTabId }))

        let snapshotText = '（当前为新标签页/内置页，可使用 navigate、open_tab 或 web_search）'
        let pageUrl = info?.url ?? 'lucent://newtab'
        let pageTitle = info?.title ?? '新标签页'
        let hasPassword = false

        if (info && wc && !info.isInternal && !wc.isDestroyed()) {
          this.browser.emitAgentCursor(activeTabId, { label: '正在观察页面', kind: 'browse' })
          try {
            const snap = (await wc.executeJavaScript(
              buildSnapshotExecScript({ maxElements: 75 })
            )) as SnapshotResult
            snapshotText = snap.text || ''
            pageUrl = snap.url || pageUrl
            pageTitle = snap.title || pageTitle
            hasPassword = Boolean(
              await wc.executeJavaScript(`Boolean(document.querySelector('input[type="password"]'))`)
            )
          } catch {
            // Page may still be navigating
          }
        }

        const sysPrompt = `你是 Lucent 浏览器的全能自主执行引擎（Omni-Autopilot）。
每次只输出纯 JSON 对象。也支持以下本机文件动作，按需添加所列字段。
${instructions}
网页动作和通用字段
{
  "thought": "简短思考（中文，<=45字）",
  "action": "click" | "fill" | "press_key" | "scroll" | "navigate" | "open_tab" | "switch_tab" | "web_search" | "read_xray" | "search_memory" | "ask_human" | "done",
  "target": "@12 或 text=登录 或 css=... (click/fill 时必填)",
  "text": "要填入的文本 (fill 时必填)",
  "pressEnter": true或false (fill 时可选),
  "key": "Enter / Escape / Tab (press_key 时必填)",
  "direction": "down" | "up" | "top" | "bottom" (scroll 时必填),
  "url": "https://... (navigate/open_tab 时必填)",
  "tabId": "标签ID (switch_tab 时必填)",
  "query": "检索关键词 (web_search/search_memory 时必填)",
  "reason": "需要人工处理的原因 (ask_human 时必填)",
  "summary": "最终结果总结，支持简洁 Markdown (done 时必填)"
}

安全与效率规则：
1. 优先用页面快照里的 @N 编号定位元素（如 "@5"），准确又快速。
2. 遇到登录密码、扫码、验证码、支付确认或高风险删除操作，必须返回 action="ask_human"，绝不擅自提交。
3. 需要查资料或找不到网址时，可用 action="web_search"；需要读取后台接口 JSON 时用 action="read_xray"；需要回忆用户看过的历史页面用 action="search_memory"。
4. 目标达成后立刻返回 action="done"，在 summary 中给出清晰结论。`

        const userPrompt = `用户目标：${goal}
当前步骤：${step} / ${MAX_STEPS}
当前标签页：id=${activeTabId} | ${pageTitle} (${pageUrl}) | 含密码框：${hasPassword ? '是' : '否'}
同空间打开的标签页：${JSON.stringify(spaceTabs)}
已执行历史：
${historyLog.length > 0 ? historyLog.join('\n') : '（无）'}
${extraContext ? `\n上一轮工具返回数据：\n${extraContext.slice(0, 3500)}\n` : ''}
当前页面语义快照（@N 交互元素 + 可见正文）：
${snapshotText.slice(0, 4800)}`

        extraContext = ''

        let decision: OmniAutopilotDecision
        try {
          decision = await completeLlmJson<OmniAutopilotDecision>(
            this.browser.settings.get(),
            sysPrompt,
            userPrompt,
            { preferFast: false, temperature: 0.15, signal, timeoutMs: 45_000 }
          )
        } catch (err) {
          if (signal.aborted) return
          throw err
        }
        signal.throwIfAborted()

        const thought = (decision.thought || '').trim()

        if (decision.action === 'ask_human') {
          const reason = decision.reason || '检测到需要人工确认或登录验证，请完成后点击「交还给 Agent」。'
          this.browser.requestAgentHumanTakeover(controlledSpaceId, reason)
          this.emit({
            runId,
            status: 'needs-human',
            step,
            action: 'ask_human',
            detail: reason,
            thought,
            timestamp: Date.now()
          })
          const resumed = await this.browser.waitForAgentResume(controlledSpaceId, 300_000, signal)
          if (resumed !== 'agent-controlling' || signal.aborted) {
            this.emit({
              runId,
              status: 'stopped',
              step,
              action: 'stopped',
              detail: '任务已终止。',
              timestamp: Date.now()
            })
            return
          }
          historyLog.push(`Step ${step}: 人工介入已完成（${reason}）`)
          this.emit({
            runId,
            status: 'running',
            step,
            action: 'resume',
            detail: '你已交还控制权，Agent 继续执行...',
            timestamp: Date.now()
          })
          continue
        }

        if (decision.action === 'done') {
          if (recordedSteps.length > 0) {
            this.lastTrace = {
              goal,
              startUrl: startUrl || pageUrl,
              steps: recordedSteps,
              completedAt: Date.now()
            }
          }
          this.emit({
            runId,
            status: 'done',
            step,
            action: 'done',
            detail: decision.summary || '目标已执行完成。',
            thought,
            timestamp: Date.now()
          })
          return
        }

        signal.throwIfAborted()
        this.browser.controls.check(controlledSpaceId)
        const context = { browser: this.browser, taskId: runId, tabId: activeTabId, spaceId: controlledSpaceId,
          source: 'autopilot' as const, valid: () => !signal.aborted && this.activeControllers.has(runId) }
        const result = await localAction(context, decision, goal, signal)
        if (result !== undefined) {
          extraContext = JSON.stringify(result)
          const message = 'savePath' in result ? '已保存到 ' + result.savePath : '本机操作 · ' + decision.action
          historyLog.push('Step ' + step + ': ' + message + ' ' + extraContext.slice(0, 700))
          this.emit({ runId, status: 'running', step, action: decision.action, detail: message, timestamp: Date.now() })
          continue
        }
        if (['click', 'fill', 'press_key', 'navigate'].includes(decision.action)) {
          await this.browser.agentDownloads.arm(context)
          signal.throwIfAborted()
          this.browser.controls.check(controlledSpaceId)
        }
        if (decision.action === 'click' && decision.target && wc && !wc.isDestroyed()) {
          const target = decision.target.trim()
          const rect = (await wc
            .executeJavaScript(buildResolveRectExecScript(target))
            .catch(() => null)) as { ok?: boolean; x?: number; y?: number; label?: string } | null
          const label = rect?.label ? `正在点击「${rect.label.slice(0, 14)}」` : `正在点击 ${target}`
          if (rect?.ok && typeof rect.x === 'number' && typeof rect.y === 'number') {
            this.browser.emitAgentCursor(activeTabId, { x: rect.x, y: rect.y, label, kind: 'click' })
            await new Promise((r) => setTimeout(r, 260))
          } else {
            this.browser.emitAgentCursor(activeTabId, { label, kind: 'click' })
          }
          signal.throwIfAborted()
          this.browser.controls.check(controlledSpaceId)
          const clickRes = (await wc
            .executeJavaScript(buildClickExecScript(target))
            .catch(() => ({ ok: false, error: '点击执行失败' }))) as {
            ok?: boolean
            label?: string
            error?: string
          }
          if (!clickRes.ok) throw Error(clickRes.error || '点击未能完成')
          const desc = '点击 ' + (rect?.label || clickRes.label || target)
          historyLog.push(`Step ${step}: ${desc}`)
          recordedSteps.push({
            id: `st-${step}`,
            kind: 'click',
            label: desc,
            selector: target.startsWith('css=') ? target.slice(4) : undefined,
            textHint: (rect?.label || clickRes.label || target.replace(/^text=/, '')).slice(0, 40)
          })
          this.emit({ runId, status: 'running', step, action: 'click', detail: desc, thought, timestamp: Date.now() })
          await new Promise((r) => setTimeout(r, 850))
        } else if (decision.action === 'fill' && decision.target && wc && !wc.isDestroyed()) {
          const target = decision.target.trim()
          const textVal = decision.text ?? ''
          const rect = (await wc
            .executeJavaScript(buildResolveRectExecScript(target))
            .catch(() => null)) as { ok?: boolean; x?: number; y?: number; label?: string } | null
          const label = rect?.label ? `正在填写「${rect.label.slice(0, 12)}」` : '正在填写表单'
          if (rect?.ok && typeof rect.x === 'number' && typeof rect.y === 'number') {
            this.browser.emitAgentCursor(activeTabId, { x: rect.x, y: rect.y, label, kind: 'fill' })
            await new Promise((r) => setTimeout(r, 240))
          }
          signal.throwIfAborted()
          this.browser.controls.check(controlledSpaceId)
          const fillRes = (await wc
            .executeJavaScript(buildFillExecScript(target, textVal, Boolean(decision.pressEnter)))
            .catch(() => ({ ok: false }))) as { ok?: boolean; error?: string }
          if (!fillRes.ok) throw Error(fillRes.error || '表单填写失败')
          const desc = '填写表单'
          historyLog.push(`Step ${step}: ${desc}`)
          recordedSteps.push({
            id: `st-${step}`,
            kind: 'fill',
            label: desc,
            selector: target.startsWith('css=') ? target.slice(4) : undefined,
            textHint: (rect?.label || target).slice(0, 40),
            value: textVal
          })
          this.emit({ runId, status: 'running', step, action: 'type', detail: desc, thought, timestamp: Date.now() })
          await new Promise((r) => setTimeout(r, decision.pressEnter ? 1100 : 500))
        } else if (decision.action === 'press_key' && decision.key && wc && !wc.isDestroyed()) {
          const key = decision.key.trim()
          this.browser.emitAgentCursor(activeTabId, { label: `正在按键 ${key}`, kind: 'browse' })
          await this.browser.withAgentShieldBypass(activeTabId, async () => {
            signal.throwIfAborted()
            wc.sendInputEvent({ type: 'keyDown', keyCode: key })
            wc.sendInputEvent({ type: 'keyUp', keyCode: key })
          })
          const desc = `按下按键 ${key}`
          historyLog.push(`Step ${step}: ${desc}`)
          recordedSteps.push({ id: `st-${step}`, kind: 'press_key', label: desc, key })
          this.emit({ runId, status: 'running', step, action: 'press_key', detail: desc, thought, timestamp: Date.now() })
          await new Promise((r) => setTimeout(r, 700))
        } else if (decision.action === 'scroll' && wc && !wc.isDestroyed()) {
          const dir = decision.direction || 'down'
          this.browser.emitAgentCursor(activeTabId, {
            label: dir === 'up' || dir === 'top' ? '正在向上滚动' : '正在向下滚动浏览',
            kind: 'scroll'
          })
          await wc.executeJavaScript(buildScrollExecScript({ direction: dir, amount: 640 }))
          const desc = `页面滚动：${dir}`
          historyLog.push(`Step ${step}: ${desc}`)
          recordedSteps.push({ id: `st-${step}`, kind: 'scroll', label: desc, direction: dir })
          this.emit({ runId, status: 'running', step, action: 'scroll', detail: desc, thought, timestamp: Date.now() })
          await new Promise((r) => setTimeout(r, 550))
        } else if (decision.action === 'navigate' && decision.url) {
          const safeUrl = /^https?:\/\//i.test(decision.url) ? decision.url : `https://${decision.url}`
          this.browser.emitAgentCursor(activeTabId, { label: '正在打开页面', kind: 'browse' })
          this.browser.navigate(activeTabId, safeUrl)
          const desc = `跳转到 ${safeUrl}`
          historyLog.push(`Step ${step}: ${desc}`)
          recordedSteps.push({ id: `st-${step}`, kind: 'navigate', label: desc, url: safeUrl })
          this.emit({ runId, status: 'running', step, action: 'navigate', detail: desc, thought, timestamp: Date.now() })
          await new Promise((r) => setTimeout(r, 1700))
        } else if (decision.action === 'open_tab' && decision.url) {
          const safeUrl = /^https?:\/\//i.test(decision.url) ? decision.url : `https://${decision.url}`
          const newId = this.browser.createTab(safeUrl, true, controlledSpaceId)
          activeTabId = newId
          await this.browser.agentDownloads.arm({ ...context, tabId: newId })
          const desc = `新标签打开 ${safeUrl}`
          historyLog.push(`Step ${step}: ${desc} (tabId=${newId})`)
          recordedSteps.push({ id: `st-${step}`, kind: 'navigate', label: desc, url: safeUrl })
          this.emit({ runId, status: 'running', step, action: 'open_tab', detail: desc, thought, timestamp: Date.now() })
          await new Promise((r) => setTimeout(r, 1800))
        } else if (decision.action === 'switch_tab' && decision.tabId) {
          if (this.browser.getTabInfo(decision.tabId)?.spaceId === controlledSpaceId) {
            activeTabId = decision.tabId
            this.browser.switchTab(decision.tabId)
            const desc = `切换到标签页 ${this.browser.getTabInfo(decision.tabId)?.title || decision.tabId}`
            historyLog.push(`Step ${step}: ${desc}`)
            this.emit({ runId, status: 'running', step, action: 'switch_tab', detail: desc, thought, timestamp: Date.now() })
            await new Promise((r) => setTimeout(r, 500))
          }
        } else if (decision.action === 'web_search' && decision.query) {
          this.browser.setAgentControlStatus(controlledSpaceId, `正在联网检索：${decision.query.slice(0, 16)}`)
          this.emit({
            runId,
            status: 'running',
            step,
            action: 'web_search',
            detail: `联网搜索：${decision.query}`,
            thought,
            timestamp: Date.now()
          })
          const results = await quickBackgroundWebSearch(decision.query, 6)
          extraContext = results
            .map((r, idx) => `${idx + 1}. ${r.title} (${r.url})\n   ${r.snippet}`)
            .join('\n')
          historyLog.push(`Step ${step}: 联网搜索「${decision.query}」获得 ${results.length} 条结果`)
          this.browser.setAgentControlStatus(controlledSpaceId, 'Agent 正在控制')
        } else if (decision.action === 'read_xray') {
          if (info && !info.xRayEnabled) {
            await this.browser.cdp.toggleXRay(activeTabId, true)
            await new Promise((r) => setTimeout(r, 500))
          }
          const digest = this.browser.cdp.formatXRayDigest(activeTabId, 4500)
          extraContext = digest || '当前尚未捕获到 JSON 接口请求，可尝试滚动或触发筛选操作后再读。'
          historyLog.push(`Step ${step}: 读取 Network X-Ray 接口载荷（${extraContext.length} 字符）`)
          this.emit({
            runId,
            status: 'running',
            step,
            action: 'read_xray',
            detail: '读取页面底层 Network X-Ray JSON 数据',
            thought,
            timestamp: Date.now()
          })
        } else if (decision.action === 'search_memory' && decision.query) {
          const hits = await this.browser.semanticMemory.search(
            decision.query,
            this.browser.settings.get(),
            5
          )
          extraContext =
            hits.length > 0
              ? hits.map((h, i) => `${i + 1}. ${h.title} (${h.url})\n   ${h.snippet}`).join('\n')
              : '本地语义记忆库未命中相关记录。'
          historyLog.push(`Step ${step}: 检索本地记忆「${decision.query}」命中 ${hits.length} 条`)
          this.emit({
            runId,
            status: 'running',
            step,
            action: 'search_memory',
            detail: `检索本地语义记忆：${decision.query}（${hits.length} 条）`,
            thought,
            timestamp: Date.now()
          })
        } else {
          historyLog.push(`Step ${step}: 未识别动作 ${decision.action}`)
        }
      }

      if (recordedSteps.length > 0) {
        this.lastTrace = {
          goal,
          startUrl,
          steps: recordedSteps,
          completedAt: Date.now()
        }
      }

      this.emit({
        runId,
        status: 'done',
        step: MAX_STEPS,
        action: 'done',
        detail: `已达到最大步数（${MAX_STEPS} 步），当前已完成：\n${historyLog.slice(-5).join('\n')}`,
        timestamp: Date.now()
      })
    } catch (err) {
      if (signal.aborted) return
      this.emit({
        runId,
        status: 'error',
        step: 0,
        action: 'error',
        detail: err instanceof Error ? err.message : String(err),
        timestamp: Date.now()
      })
    } finally {
      this.browser.clearAgentControl(controlledSpaceId)
    }
  }
}
