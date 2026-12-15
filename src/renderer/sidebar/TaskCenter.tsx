import React, { useEffect, useLayoutEffect, useState } from 'react'
import { EvidenceRequests, type TaskEvidence } from './task-evidence'
import { ArrowUpRight, CircleStop, Hand, Images, ListChecks, Search, Table2, Workflow } from 'lucide-react'
import type { AiTask } from '@shared/types'
import type { AiToolKind } from './AiToolsHub'
import { useBrowserStore } from '@renderer/store/use-browser-store'

const labels = { running: '运行中', waiting: '等待处理', failed: '执行失败', completed: '已完成', stopped: '已停止', interrupted: '已中断' }
const buttons = 'flex items-center justify-center gap-1.5 rounded-full py-1.5 px-2.5 text-[11.5px] border border-[var(--border-hairline)] bg-[var(--bg-active)] hover:bg-[var(--bg-hover)] disabled:opacity-40 cursor-pointer'
const tools = [ ['research', '深度研究', Search], ['workflow', '工作流', Workflow], ['extract', '表格提取', Table2] ] as const
const active = (row: AiTask) => ['running', 'waiting'].includes(row.state)

export function TaskCenter({ tasks, onTools }: { tasks: AiTask[]; onTools: (tool: AiToolKind) => void }) {
  const [selection, select] = useState('')
  const [requests] = useState(() => new EvidenceRequests())
  const [evidence, setEvidence] = useState<TaskEvidence>()
  const [now, setNow] = useState(Date.now())
  const toast = useBrowserStore(s => s.pushToast)
  const task = tasks.find(t => t.id === selection) ?? tasks.find(active) ?? tasks[0]
  const images = evidence?.taskId === task?.id ? evidence?.images ?? [] : []
  useLayoutEffect(() => {
    setEvidence(undefined)
    return () => requests.invalidate()
  }, [task?.id, requests])
  const toggleEvidence = async () => {
    if (images.length) {
      requests.invalidate()
      setEvidence(undefined)
      return
    }
    try {
      const result = await requests.load(task.id, id => window.lucent.getAiTaskEvidence(id))
      if (result) setEvidence(result)
    } catch {
      toast('截图读取失败', 'warn')
    }
  }
  const [mcp, setMcp] = useState<Awaited<ReturnType<typeof window.lucent.getMcpStatus>>>()
  useEffect(() => {
    void window.lucent.getMcpStatus().then(setMcp)
    return window.lucent.onMcpStatusUpdated(setMcp)
  }, [])
  useEffect(() => {
    const clock = setInterval(() => setNow(Date.now()), 5000)
    return () => clearInterval(clock)
  }, [])
  const done = task?.steps.filter(s => s.state === 'completed').length ?? 0
  const count = task?.steps.length ?? 0
  const waiting = task?.state === 'waiting'
  const visit = async () => {
    try {
      await window.lucent.switchTab(task.tabId)
    } catch {
      if (/^https?:/.test(task.url)) await window.lucent.createTab(task.url, true)
      else toast('该页面已关闭', 'warn')
    }
  }
  const stop = async () => {
    if (task.source === 'research') return window.lucent.deepResearchStop(task.id)
    if (task.source === 'autopilot') return window.lucent.stopAutopilot(task.id)
    if (task.source === 'workflow') return window.lucent.workflowStop(task.id)
    await window.lucent.agentControlAction('stop', task.spaceId)
  }
  return <section className="flex-1 min-h-0 overflow-y-auto p-3.5 space-y-3 text-[var(--text-primary)] text-[12px]">
    <button className="w-full flex justify-between items-center gap-2 text-[11px] cursor-pointer"
      onClick={() => window.lucent.createTab('lucent://settings#mcp', true)}>
      <span className={mcp?.running ? 'text-emerald-500' : 'text-[var(--text-muted)]'}>
        ● MCP {mcp?.running ? '在线' : '离线'} · {mcp?.availableToolCount ?? 0} 项工具
      </span>
      <span className="text-[var(--tint)]">诊断中心 ↗</span>
    </button>
    <div className="flex gap-1.5 flex-wrap">
      {tools.map(([id, label, Icon]) => <button className={buttons} key={id} onClick={() => onTools(id)}>
        <Icon size={13} />{label}
      </button>)}
    </div>
    {!task ? <div className="py-12 text-center text-[var(--text-secondary)]">
      <ListChecks className="mx-auto mb-3" />暂无任务记录
    </div> : <>
      <article className="rounded-[20px] border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-3.5 space-y-3">
        <div className="flex items-center gap-2">
          <strong className="flex-1 text-[14px] truncate" title={task.title}>{task.title}</strong>
          <span className={waiting ? 'text-amber-500' : 'text-[var(--tint)]'}>{labels[task.state]}</span>
        </div>
        <div className="flex justify-between gap-3 text-[11px] text-[var(--text-secondary)]">
          <span className="truncate" title={task.url}>{task.url.split('/')[2] || task.source}</span>
          <span className="shrink-0">{done} / {count} · {Math.max(0, Math.floor((now - task.updatedAt) / 1000))} 秒前</span>
        </div>
        <div className="rounded-full h-1 overflow-hidden bg-[var(--bg-hover)]" role="progressbar"
          aria-label="任务进度" aria-valuenow={done} aria-valuemax={count || 1}>
          <div className="h-full bg-[var(--tint)]" style={{ width: 100 * done / (count || 1) + '%' }} />
        </div>
        <ol className="space-y-1.5 max-h-[190px] overflow-y-auto flex flex-col-reverse">
          {task.steps.slice().reverse().map((step, i) => <li key={i} className="flex items-start gap-2 break-all rounded-xl bg-[var(--bg-active)] px-2 py-1.5">
            <span className={step.state === 'completed' ? 'text-emerald-500' : 'text-amber-500'}>
              {step.state === 'completed' ? '✓' : step.state === 'running' ? '◉' : '⚠'}
            </span>{step.label}
          </li>)}
        </ol>
        <div className="grid grid-cols-2 gap-2">
          <button className={buttons} onClick={visit}><ArrowUpRight size={14} />{task.state === 'interrupted' ? '恢复页面' : '查看页面'}</button>
          <button className={buttons} disabled={!task.evidenceCount} onClick={toggleEvidence}>
            <Images size={14} />{images.length ? '收起截图' : '查看截图'}
          </button>
          {active(task) && task.source !== 'research' && <button className={buttons + ' text-[var(--tint)]'}
            onClick={() => window.lucent.agentControlAction(waiting ? 'handback' : 'takeover', task.spaceId)}>
            <Hand size={14} />{waiting ? '交还给 Agent' : '接管'}
          </button>}
          {active(task) && <button className={buttons + ' text-rose-500'} onClick={stop}><CircleStop size={14} />停止任务</button>}
        </div>
        {images.map((image, i) => <img key={i} className="w-full rounded-xl" alt={i ? '最近截图' : '首次截图'} src={'data:image/jpeg;base64,' + image} />)}
      </article>
      <h3 className="text-[var(--text-muted)]">任务记录 · {tasks.length}</h3>
      {tasks.map(row => <button key={row.id} onClick={() => {
        requests.invalidate()
        setEvidence(undefined)
        select(row.id)
      }} className="w-full flex justify-between gap-2 rounded-xl px-2 py-2 hover:bg-[var(--bg-hover)] cursor-pointer">
        <span className="truncate">{row.title}</span><span className="shrink-0 text-[var(--text-muted)]">{labels[row.state]}</span>
      </button>)}
    </>}
  </section>
}
