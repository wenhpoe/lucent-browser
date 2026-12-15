import React, { useState } from 'react'
import { Activity, CheckCircle2, Circle, Copy, RefreshCw, XCircle } from 'lucide-react'
import type { McpServerStatus } from '@shared/types'
import { useBrowserStore } from '@renderer/store/use-browser-store'

const button = 'inline-flex items-center justify-center gap-1.5 rounded-full border border-[var(--border-hairline)] px-3 py-1.5 hover:bg-[var(--bg-hover)] cursor-pointer disabled:opacity-50'
const labels = ['浏览器服务运行', '自动发现成功', '工具目录可读取', '后台任务空间与焦点', '网页交互与单次提交', '无 HUD 截图', '图片解码与像素']

export function McpDiagnosticsPanel({ status }: { status: McpServerStatus | null }) {
  const [busy, setBusy] = useState(false)
  const notify = useBrowserStore(s => s.pushToast)
  const report = status?.lastDiagnostics
  const client = status?.clientState === 'recent' ? '最近有调用' : status?.clientState === 'connected' ? '已连接' : '等待连接'
  const stats = [
    ['客户端状态', client], ['已定义工具', status?.definedToolCount ?? '—'],
    ['当前可用', status?.availableToolCount ?? '—'],
    ['最近调用', status?.lastCallAt ? new Date(status.lastCallAt).toLocaleTimeString() : '暂无']
  ]
  const run = async () => {
    setBusy(true)
    try {
      const result = await window.lucent.runMcpDiagnostics()
      notify(result.ok ? '连接检测通过' : '连接检测未通过，请查看失败项', result.ok ? 'success' : 'warn')
    } catch (error) {
      notify(String(error), 'warn')
    } finally {
      setBusy(false)
    }
  }
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(JSON.stringify({ running: status?.running, stats, report }, null, 2))
      notify('已复制诊断报告', 'success')
    } catch {
      notify('无法写入剪贴板', 'warn')
    }
  }
  return <section className="space-y-3 text-[12px] text-[var(--text-primary)]">
    <dl className="grid grid-cols-2 xl:grid-cols-4 gap-3 rounded-2xl p-3.5 bg-[var(--bg-subtle)]">
      {stats.map(([label, value]) => <div key={label}>
        <dt className="text-[var(--text-muted)] text-[11px]">{label}</dt>
        <dd className="font-semibold text-[14px] mt-1 tabular-nums">{value}</dd>
      </div>)}
    </dl>
    <p className="text-[var(--text-secondary)] break-all">最近错误　{status?.lastError || '无'}</p>
    <div className="flex items-center gap-2 flex-wrap">
      <strong className="mr-auto">连接检测 {report && ' · ' + report.checks.filter(c => c.ok).length + ' / 7'}</strong>
      <button className={button + ' text-[var(--tint)]'} disabled={busy} onClick={run}>
        <RefreshCw size={13} className={busy ? 'animate-spin' : ''} />{busy ? '检测中' : '重新检测'}
      </button>
      <button className={button} onClick={() => document.getElementById('mcp-activity')?.scrollIntoView({ block: 'center' })}>
        <Activity size={13} />查看调用记录
      </button>
      <button className={button} onClick={copy}><Copy size={13} />复制诊断报告</button>
    </div>
    <ol aria-live="polite" className="grid gap-2.5 lg:grid-cols-2 rounded-2xl border border-[var(--border-hairline)] p-3.5">
      {labels.map((label, index) => {
        const item = busy ? undefined : report?.checks[index]
        return <li key={label} className="flex items-center gap-2 min-w-0">
          {!item ? <Circle size={14} className="text-[var(--text-muted)]" /> : item.ok ?
            <CheckCircle2 size={14} className="text-emerald-500" /> : <XCircle size={14} className="text-rose-500" />}
          <span>{label}</span>{item?.error && <span className="text-rose-500 break-all">{item.error}</span>}
        </li>
      })}
    </ol>
  </section>
}
