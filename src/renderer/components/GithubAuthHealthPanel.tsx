import React, { useEffect, useState } from 'react'
import { Loader2, Lock, RefreshCw, ShieldCheck } from 'lucide-react'
import type { GithubAuthHealth } from '@shared/types'

function date(time?: number): string {
  if (!time) return '暂无记录'
  return new Date(time).toLocaleString('zh-CN', {
    month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false
  })
}

function description(health: GithubAuthHealth, now: number): string {
  const seconds = Math.max(0, Math.ceil(((health.retryAt ?? now) - now) / 1000))
  switch (health.status) {
    case 'valid': return health.incident ? '授权有效，已恢复同步' : '授权有效'
    case 'checking': return '正在检查授权，已暂停同步'
    case 'retry': return `暂时无法验证 GitHub 授权，${seconds} 秒后重试（${health.retryCount}/3）`
    case 'offline': return '未能验证授权，已停止重试。请检查网络后手动检查授权。'
    case 'expired': return 'GitHub 授权无效，请用原账号重新授权。'
    case 'missing': return '本机没有可验证的凭证，请用原账号重新授权。'
  }
}

function Details({ health }: { health: GithubAuthHealth }) {
  const issue = health.incident
  return (
    <div className="bg-[var(--bg-active)] rounded-xl border border-[var(--border-hairline)] p-3 space-y-2 text-[var(--text-secondary)]">
      <div className="flex gap-3 justify-between flex-wrap">
        <span>本机首次授权　{date(health.firstAuthorizedAt)}</span>
        <span>最近检查　{date(health.checkedAt)}</span>
      </div>
      <div className="pt-2 border-t border-[var(--border-hairline)] space-y-1">
        <div className="flex justify-between flex-wrap gap-2">
          <strong className="text-[var(--text-primary)] font-medium">最近异常 · 本机记录</strong>
          {issue && <span className="text-[var(--text-muted)]">{date(issue.at)} · v{issue.version}</span>}
        </div>
        <p>{issue ? `${issue.operation}。${issue.reason}` : '暂无异常记录'}</p>
      </div>
    </div>
  )
}

export function GithubAuthHealthPanel({ health }: { health: GithubAuthHealth }) {
  const checking = health.status === 'checking'
  const valid = health.status === 'valid'
  const [expanded, setExpanded] = useState(health.status === 'expired')
  const [failed, setFailed] = useState(false)
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    if (!valid && !health.retryAt) return
    setNow(Date.now())
    const timer = setInterval(() => setNow(Date.now()), valid ? 60_000 : 1000)
    return () => clearInterval(timer)
  }, [health.retryAt, health.checkedAt, valid])
  const color = valid ? 'text-emerald-700 [[data-theme-mode=dark]_&]:text-emerald-300'
    : checking ? 'text-[var(--text-primary)]' : 'text-amber-800 [[data-theme-mode=dark]_&]:text-amber-300'
  const Icon = checking ? Loader2 : valid ? ShieldCheck : Lock
  const check = async (): Promise<void> => {
    setFailed(false)
    try {
      await window.lucent.syncGithubAuthCheck()
    } catch {
      setFailed(true)
    }
  }
  return (
    <div className="space-y-2 text-[11.5px]">
      <div className="flex flex-wrap gap-x-3 gap-y-2 items-center">
        <span className={`${color} flex items-center gap-1.5 font-medium`}>
          <Icon className={`size-3.5 shrink-0 ${checking ? 'animate-spin' : ''}`} />{description(health, now)}
        </span>
        {valid && health.checkedAt && (
          <span className="text-[var(--text-muted)]">
            {now - health.checkedAt < 60000 ? '刚刚验证' : `${date(health.checkedAt)} 验证`}
          </span>
        )}
        <button type="button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}
          className="text-[var(--tint)] ml-auto cursor-pointer hover:underline">
          {expanded ? '收起详情' : '查看详情'}
        </button>
        {health.status !== 'missing' && (
          <button type="button" disabled={checking} onClick={() => void check()}
            className="flex items-center gap-1.5 h-8 px-3 rounded-full font-medium cursor-pointer bg-[var(--bg-active)] border border-[var(--border-hairline)] hover:bg-[var(--bg-hover)] disabled:opacity-50">
            <RefreshCw className="size-3.5" />{checking ? '检查中' : '检查授权'}
          </button>
        )}
      </div>
      {failed && <p role="alert">未能启动授权检查，请重试。</p>}
      {expanded && <Details health={health} />}
    </div>
  )
}
