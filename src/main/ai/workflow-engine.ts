import type { WebContents } from 'electron'
import { StoredList } from '@main/storage/stored-list'
import { markRemoved, type Deletions } from '@main/storage/collection-file'
import type {
  WorkflowRecordStatus,
  WorkflowRunEvent,
  WorkflowSkill,
  WorkflowStep
} from '@shared/types'
import { IPC } from '@shared/ipc-channels'
import type { BrowserManager } from '@main/window/browser-manager'
import { completeLlmJson, hasConfiguredLlm } from '@main/ai/llm-client'
import {
  buildClickExecScript,
  buildFillExecScript,
  buildResolveRectExecScript,
  buildScrollExecScript,
  buildSnapshotExecScript,
  type SnapshotResult
} from '@main/mcp/snapshot-engine'

function extractParamNames(steps: WorkflowStep[], startUrl: string): string[] {
  const found = new Set<string>()
  const scan = (s?: string): void => {
    if (!s) return
    const re = /\{\{\s*([a-zA-Z0-9_\u4e00-\u9fff-]+)\s*\}\}/g
    let m: RegExpExecArray | null
    while ((m = re.exec(s)) !== null) {
      if (m[1]) found.add(m[1])
    }
  }
  scan(startUrl)
  for (const st of steps) {
    scan(st.url)
    scan(st.value)
    scan(st.textHint)
  }
  return Array.from(found)
}

function interpolateParams(raw: string | undefined, params: Record<string, string>): string {
  if (!raw) return ''
  return raw.replace(/\{\{\s*([a-zA-Z0-9_\u4e00-\u9fff-]+)\s*\}\}/g, (_all, key: string) => {
    return params[key] ?? ''
  })
}

export class WorkflowEngine {
  private activeRunControllers = new Map<string, AbortController>()

  private recordingTabId: string | null = null
  private recordingStartUrl = ''
  private recordingSteps: WorkflowStep[] = []

  constructor(
    private browser: BrowserManager,
    private store = new StoredList<WorkflowSkill>('lucent-ai-workflows.json')
  ) {}

  deletions(): Deletions {
    return this.store.deletions()
  }

  replaceAll(skills: WorkflowSkill[], deleted?: Deletions): void {
    this.store.replaceAll(skills, deleted)
  }

  private emitRun(ev: WorkflowRunEvent): void {
    if (!this.activeRunControllers.has(ev.runId)) return
    this.browser.tasks.progress(ev.runId, ev.status, ev.detail)
    if (!this.browser.chromeView.webContents.isDestroyed()) {
      this.browser.chromeView.webContents.send(IPC.WORKFLOW_EVENT, ev)
    }
  }

  private emitRecordStatus(): void {
    if (!this.browser.chromeView.webContents.isDestroyed()) {
      this.browser.chromeView.webContents.send(IPC.WORKFLOW_RECORD_STATUS, this.getRecordStatus())
    }
  }

  list(): WorkflowSkill[] {
    return this.store.list()
  }

  getRecordStatus(): WorkflowRecordStatus {
    return {
      recording: Boolean(this.recordingTabId),
      tabId: this.recordingTabId,
      startUrl: this.recordingStartUrl,
      steps: [...this.recordingSteps]
    }
  }

  isRecordingTab(tabId: string): boolean {
    return this.recordingTabId === tabId
  }

  syncRecordingToWebContents(tabId: string, wc: WebContents): void {
    if (wc.isDestroyed()) return
    const active = this.recordingTabId === tabId
    try {
      wc.send(IPC.PAGE_WORKFLOW_RECORD_STATE, { recording: active, count: this.recordingSteps.length })
    } catch {
      // Ignore
    }
  }

  startRecording(tabId?: string): WorkflowRecordStatus {
    const id = tabId || this.browser.getStateSnapshot().activeTabId
    if (!id) throw new Error('请先打开一个网页再开始录制技能。')
    const info = this.browser.getTabInfo(id)
    const wc = this.browser.getTabWebContents(id)
    if (!info || !wc || info.isInternal) {
      throw new Error('内置页面无法录制，请先打开目标网站。')
    }

    this.recordingTabId = id
    this.recordingStartUrl = info.url
    this.recordingSteps = []
    this.syncRecordingToWebContents(id, wc)
    this.emitRecordStatus()
    this.browser.sendToast('已开始录制操作步骤，完成后点击「停止并保存」', 'info')
    return this.getRecordStatus()
  }

  handleRecordedStepFromPage(wc: WebContents, rawStep: Partial<WorkflowStep>): void {
    const tabId = this.browser.findTabIdByWebContents(wc)
    if (!tabId || tabId !== this.recordingTabId) return
    if (!rawStep.kind) return

    const step: WorkflowStep = {
      id: `rec-${Date.now()}-${this.recordingSteps.length + 1}`,
      kind: rawStep.kind,
      label: rawStep.label || rawStep.kind,
      url: rawStep.url,
      selector: rawStep.selector,
      textHint: rawStep.textHint,
      ariaHint: rawStep.ariaHint,
      value: rawStep.value,
      key: rawStep.key,
      direction: rawStep.direction
    }

    // Coalesce consecutive fills on the exact same selector
    const last = this.recordingSteps[this.recordingSteps.length - 1]
    if (
      last &&
      last.kind === 'fill' &&
      step.kind === 'fill' &&
      last.selector &&
      last.selector === step.selector
    ) {
      last.value = step.value
      last.label = step.label
    } else if (this.recordingSteps.length < 40) {
      this.recordingSteps.push(step)
    }

    this.syncRecordingToWebContents(tabId, wc)
    this.emitRecordStatus()
  }

  recordNavigation(tabId: string, url: string): void {
    if (tabId !== this.recordingTabId || !/^https?:\/\//i.test(url)) return
    const last = this.recordingSteps[this.recordingSteps.length - 1]
    if (last?.kind === 'navigate' && last.url === url) return
    if (this.recordingSteps.length === 0 && url === this.recordingStartUrl) return
    this.recordingSteps.push({
      id: `rec-nav-${Date.now()}`,
      kind: 'navigate',
      label: `打开 ${url.slice(0, 48)}`,
      url
    })
    this.emitRecordStatus()
  }

  stopRecording(opts?: { save?: boolean; name?: string; description?: string }): {
    savedSkill?: WorkflowSkill
    status: WorkflowRecordStatus
  } {
    const prevTabId = this.recordingTabId
    const startUrl = this.recordingStartUrl
    const captured = [...this.recordingSteps]
    let savedSkill: WorkflowSkill | undefined
    if (opts?.save && captured.length > 0) {
      savedSkill = this.saveSkill({
        name: opts.name?.trim() || `网页技能 ${new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}`,
        description: opts.description?.trim() || `共 ${captured.length} 步自动化流程`,
        startUrl,
        steps: captured
      })
    }

    this.recordingTabId = null
    this.recordingStartUrl = ''
    this.recordingSteps = []

    if (prevTabId) {
      const wc = this.browser.getTabWebContents(prevTabId)
      if (wc && !wc.isDestroyed()) {
        wc.send(IPC.PAGE_WORKFLOW_RECORD_STATE, { recording: false, count: 0 })
      }
    }

    this.emitRecordStatus()
    return { savedSkill, status: this.getRecordStatus() }
  }

  saveSkill(input: {
    id?: string
    name: string
    description?: string
    startUrl: string
    steps: WorkflowStep[]
  }): WorkflowSkill {
    const now = Date.now()
    const params = extractParamNames(input.steps, input.startUrl)
    const skills = this.list()
    const existing = skills.find(s => s.id === input.id)
    if (existing) {
      existing.name = input.name.trim() || existing.name
      existing.description = input.description?.trim() || existing.description
      existing.startUrl = input.startUrl
      existing.steps = input.steps
      existing.params = params
      existing.updatedAt = now
      this.replaceAll(skills)
      return existing
    }

    const skill: WorkflowSkill = {
      id: `wf-${now}-${Math.random().toString(36).slice(2, 6)}`,
      name: input.name.trim() || '自定义技能宏',
      description: input.description?.trim() || `包含 ${input.steps.length} 个操作步骤`,
      startUrl: input.startUrl,
      params,
      steps: input.steps,
      createdAt: now,
      updatedAt: now,
      runCount: 0
    }
    this.replaceAll([skill, ...skills])
    this.browser.sendToast(`技能「${skill.name}」已保存（${skill.steps.length} 步）`, 'success')
    return skill
  }

  saveFromLastAutopilot(name?: string): WorkflowSkill | null {
    const trace = this.browser.autopilot.getLastTrace()
    if (!trace || trace.steps.length === 0) return null
    return this.saveSkill({
      name: name?.trim() || trace.goal.slice(0, 28) || 'Autopilot 技能',
      description: `由 Autopilot 目标「${trace.goal.slice(0, 60)}」自动沉淀`,
      startUrl: trace.startUrl,
      steps: trace.steps
    })
  }

  deleteSkill(id: string): WorkflowSkill[] {
    const skills = this.list()
    this.replaceAll(skills.filter(s => s.id !== id), markRemoved(skills.find(s => s.id === id)))
    return this.list()
  }

  stopRun(runId?: string): boolean {
    const ids = runId === undefined ? [...this.activeRunControllers.keys()] : [runId]
    let stopped = false
    for (const id of ids) {
      const controller = this.activeRunControllers.get(id)
      if (!controller) continue
      controller.abort()
      this.activeRunControllers.delete(id)
      this.browser.tasks.progress(id, 'stopped', '任务已停止')
      stopped = true
    }
    return stopped
  }

  async runSkill(
    workflowId: string,
    paramValues: Record<string, string> = {},
    targetTabId?: string
  ): Promise<{ runId: string }> {
    const skill = this.list().find((s) => s.id === workflowId)
    if (!skill) throw new Error('未找到对应的技能宏。')

    const runId = `wfr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
    const ctrl = new AbortController()
    this.activeRunControllers.set(runId, ctrl)
    ctrl.signal.addEventListener('abort', () => {
      this.emitRun({ runId, workflowId, status: 'stopped', stepIndex: 0,
        totalSteps: skill.steps.length, detail: '任务已停止', timestamp: Date.now() })
    }, { once: true })

    void this.executeReplay(runId, skill, paramValues, targetTabId, ctrl.signal).finally(() => {
      this.activeRunControllers.delete(runId)
    })
    return { runId }
  }

  private async tryAiHealTarget(
    wc: WebContents,
    step: WorkflowStep,
    signal: AbortSignal
  ): Promise<string | null> {
    const settings = this.browser.settings.get()
    if (!hasConfiguredLlm(settings)) return null
    const snap = (await wc
      .executeJavaScript(buildSnapshotExecScript({ maxElements: 70 }))
      .catch(() => null)) as SnapshotResult | null
    if (!snap?.text) return null

    try {
      const res = await completeLlmJson<{ target?: string }>(
        settings,
        `你是网页自动化选择器自愈助手。旧选择器已失效，请从最新页面快照中找到与原步骤语义最匹配的交互元素编号（如 "@12"）。
严格输出 JSON：{"target":"@编号"}，找不到则返回 {"target":""}。`,
        `原步骤类型：${step.kind}
原步骤描述：${step.label}
原选择器：${step.selector || '无'}
原文字提示：${step.textHint || '无'}
原 aria 提示：${step.ariaHint || '无'}

最新页面快照：
${snap.text.slice(0, 4200)}`,
        { preferFast: true, temperature: 0.1, signal, timeoutMs: 20_000 }
      )
      return res.target?.trim() || null
    } catch {
      return null
    }
  }

  private async executeReplay(
    runId: string,
    skill: WorkflowSkill,
    paramValues: Record<string, string>,
    targetTabId: string | undefined,
    signal: AbortSignal
  ): Promise<void> {
    let tabId = targetTabId || this.browser.getStateSnapshot().activeTabId
    const startUrl = interpolateParams(skill.startUrl, paramValues)
    if (!tabId) {
      tabId = this.browser.createTab(startUrl || 'lucent://newtab', true)
    }
    const tabInfo = this.browser.getTabInfo(tabId)
    const spaceId = tabInfo?.spaceId || this.browser.getStateSnapshot().activeSpaceId
    if (!this.browser.isIncognito) this.browser.tasks.begin(runId, 'workflow', skill.name, tabInfo)

    this.browser.beginAgentControl(spaceId, {
      source: 'autopilot',
      taskTitle: `技能回放：${skill.name}`,
      statusText: 'Agent 正在极速回放',
      forceResetStopped: true
    })

    const totalSteps = skill.steps.length
    const arm = () => this.browser.agentDownloads.arm({ browser: this.browser, taskId: runId, spaceId,
      tabId, source: 'workflow', valid: () => !signal.aborted && this.activeRunControllers.has(runId) })

    try {
      // Navigate to start URL if current page is on a different origin or internal page
      if (startUrl && /^https?:\/\//i.test(startUrl)) {
        const curUrl = this.browser.getTabInfo(tabId)?.url || ''
        if (!curUrl || curUrl.startsWith('lucent://') || !curUrl.startsWith(startUrl.split('?')[0])) {
          this.emitRun({
            runId,
            workflowId: skill.id,
            status: 'running',
            stepIndex: 0,
            totalSteps,
            detail: `打开起始页面 ${startUrl}`,
            timestamp: Date.now()
          })
          await arm()
          this.browser.navigate(tabId, startUrl)
          await new Promise((r) => setTimeout(r, 1700))
        }
      }

      for (let i = 0; i < skill.steps.length; i++) {
        if (signal.aborted || this.browser.isAgentTaskStopped(spaceId)) {
          this.emitRun({
            runId,
            workflowId: skill.id,
            status: 'stopped',
            stepIndex: i + 1,
            totalSteps,
            detail: '已停止技能回放',
            timestamp: Date.now()
          })
          return
        }

        if (this.browser.getAgentControlState(spaceId)?.mode === 'user-controlling') {
          const resumed = await this.browser.waitForAgentResume(spaceId, 300_000, signal)
          if (resumed !== 'agent-controlling' || signal.aborted) return
        }

        this.browser.controls.check(spaceId)
        const step = skill.steps[i]
        if (step.kind !== 'wait') await arm()
        const wc = this.browser.getTabWebContents(tabId)
        if (!wc || wc.isDestroyed()) throw new Error('目标标签页已关闭')

        this.emitRun({
          runId,
          workflowId: skill.id,
          status: 'running',
          stepIndex: i + 1,
          totalSteps,
          detail: `执行第 ${i + 1}/${totalSteps} 步：${step.label}`,
          timestamp: Date.now()
        })

        if (step.kind === 'navigate' && step.url) {
          const nextUrl = interpolateParams(step.url, paramValues)
          this.browser.emitAgentCursor(tabId, { label: '正在打开页面', kind: 'browse' })
          this.browser.navigate(tabId, nextUrl)
          await new Promise((r) => setTimeout(r, 1600))
          continue
        }

        if (step.kind === 'wait') {
          await new Promise((r) => setTimeout(r, Math.min(8000, Math.max(200, step.waitMs ?? 800))))
          continue
        }

        if (step.kind === 'scroll') {
          const dir = step.direction || 'down'
          this.browser.emitAgentCursor(tabId, { label: '正在滚动页面', kind: 'scroll' })
          await wc.executeJavaScript(buildScrollExecScript({ direction: dir, amount: 620 }))
          await new Promise((r) => setTimeout(r, 450))
          continue
        }

        if (step.kind === 'press_key' && step.key) {
          await this.browser.withAgentShieldBypass(tabId, async () => {
            signal.throwIfAborted()
            wc.sendInputEvent({ type: 'keyDown', keyCode: step.key! })
            wc.sendInputEvent({ type: 'keyUp', keyCode: step.key! })
          })
          await new Promise((r) => setTimeout(r, 550))
          continue
        }

        // Click or Fill: try fast deterministic locators first (0 LLM cost!), then AI self-heal if broken
        const candidates: string[] = []
        if (step.selector) candidates.push(`css=${step.selector}`)
        if (step.ariaHint) candidates.push(`text=${interpolateParams(step.ariaHint, paramValues)}`)
        if (step.textHint) candidates.push(`text=${interpolateParams(step.textHint, paramValues)}`)

        let succeeded = false
        for (const target of candidates) {
          const rect = (await wc
            .executeJavaScript(buildResolveRectExecScript(target))
            .catch(() => null)) as { ok?: boolean; x?: number; y?: number; label?: string } | null
          if (!rect?.ok) continue

          if (typeof rect.x === 'number' && typeof rect.y === 'number') {
            this.browser.emitAgentCursor(tabId, {
              x: rect.x,
              y: rect.y,
              label: step.kind === 'fill' ? `正在填写「${(step.textHint || '输入框').slice(0, 10)}」` : `正在点击「${(step.textHint || '元素').slice(0, 10)}」`,
              kind: step.kind === 'fill' ? 'fill' : 'click'
            })
            await new Promise((r) => setTimeout(r, 200))
          }

          signal.throwIfAborted()
          this.browser.controls.check(spaceId)
          const res = (await wc
            .executeJavaScript(
              step.kind === 'fill'
                ? buildFillExecScript(target, interpolateParams(step.value, paramValues), false)
                : buildClickExecScript(target)
            )
            .catch(() => ({ ok: false }))) as { ok?: boolean }
          if (res.ok) {
            succeeded = true
            break
          }
        }

        // AI Self-Healing fallback if page layout changed
        if (!succeeded) {
          this.emitRun({
            runId,
            workflowId: skill.id,
            status: 'healing',
            stepIndex: i + 1,
            totalSteps,
            detail: `第 ${i + 1} 步页面结构变化，正在启用 AI 智能自愈重定位...`,
            timestamp: Date.now()
          })
          this.browser.setAgentControlStatus(spaceId, 'AI 正在自愈定位元素...')
          const healedTarget = await this.tryAiHealTarget(wc, step, signal)
          this.browser.setAgentControlStatus(spaceId, 'Agent 正在极速回放')
          if (healedTarget) {
            const rect = (await wc
              .executeJavaScript(buildResolveRectExecScript(healedTarget))
              .catch(() => null)) as { ok?: boolean; x?: number; y?: number } | null
            if (rect?.ok && typeof rect.x === 'number' && typeof rect.y === 'number') {
              this.browser.emitAgentCursor(tabId, {
                x: rect.x,
                y: rect.y,
                label: 'AI 自愈命中目标',
                kind: step.kind === 'fill' ? 'fill' : 'click'
              })
              await new Promise((r) => setTimeout(r, 220))
            }
            signal.throwIfAborted()
            this.browser.controls.check(spaceId)
            const res = (await wc
              .executeJavaScript(
                step.kind === 'fill'
                  ? buildFillExecScript(healedTarget, interpolateParams(step.value, paramValues), false)
                  : buildClickExecScript(healedTarget)
              )
              .catch(() => ({ ok: false }))) as { ok?: boolean }
            succeeded = Boolean(res.ok)
          }
        }

        if (!succeeded) {
          throw new Error(`第 ${i + 1} 步「${step.label}」未能在页面中定位到目标元素。`)
        }
        await new Promise((r) => setTimeout(r, 650))
      }

      signal.throwIfAborted()
      const latest = this.list()
      const current = latest.find(row => row.id === skill.id)
      if (current) {
        current.runCount = (current.runCount ?? 0) + 1
        current.lastRunAt = Date.now()
        this.replaceAll(latest)
      }

      this.emitRun({
        runId,
        workflowId: skill.id,
        status: 'done',
        stepIndex: totalSteps,
        totalSteps,
        detail: `技能「${skill.name}」全部 ${totalSteps} 步回放完成！`,
        timestamp: Date.now()
      })
      this.browser.sendToast(`技能「${skill.name}」执行完成`, 'success')
    } catch (err) {
      if (signal.aborted) return
      this.emitRun({
        runId,
        workflowId: skill.id,
        status: 'error',
        stepIndex: 0,
        totalSteps,
        detail: err instanceof Error ? err.message : String(err),
        timestamp: Date.now()
      })
    } finally {
      if (signal.aborted) this.browser.tasks.progress(runId, 'stopped', '任务已停止')
      this.browser.clearAgentControl(spaceId)
    }
  }
}
