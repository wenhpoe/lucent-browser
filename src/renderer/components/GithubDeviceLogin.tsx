import React, { useEffect, useState } from 'react'
import { Copy, ExternalLink, Eye, EyeOff, Loader2, RefreshCw } from 'lucide-react'
import type { GithubAuthMode, GithubDeviceAuthSession } from '@shared/types'
import GithubDeviceQr from './GithubDeviceQr'

const deviceUrl = 'https://github.com/login/device'
const muted = 'text-[var(--text-muted)] text-[11.5px]'
const link = 'text-[var(--tint)] text-[11.5px] flex items-center gap-1 cursor-pointer hover:underline'
const pill = 'flex items-center justify-center gap-1.5 h-8 px-3 rounded-full text-[11.5px] font-medium cursor-pointer disabled:opacity-50'
const secondary = `${pill} bg-[var(--bg-active)] border border-[var(--border-hairline)] hover:bg-[var(--bg-hover)]`
const primary = `${pill} lucent-cta`

function CopyValue({ value, label }: { value: string; label: string }) {
  const [result, setResult] = useState('')
  useEffect(() => {
    if (!result) return
    const timer = setTimeout(() => setResult(''), 1800)
    return () => clearTimeout(timer)
  }, [result])

  async function copy(): Promise<void> {
    try {
      await navigator.clipboard.writeText(value)
      setResult('已复制')
    } catch {
      setResult('复制失败')
    }
  }

  return (
    <button type="button" className={link} onClick={() => void copy()} aria-live="polite">
      <Copy className="size-3.5" /> {result || label}
    </button>
  )
}

export function GithubClientId({ clientId }: { clientId: string }) {
  const [show, setShow] = useState(false)
  const masked = clientId.length > 8 ? `${clientId.slice(0, 4)}••••••••••••${clientId.slice(-4)}` : '••••••••'
  const Icon = show ? EyeOff : Eye
  return (
    <div className="flex items-center gap-2 flex-wrap border-t border-[var(--border-hairline)] pt-2.5">
      <span className="text-[11.5px] text-[var(--text-secondary)]">Client ID</span>
      <code className="text-xs break-all select-text">{show ? clientId : masked}</code>
      <button type="button" className={link} onClick={() => setShow(!show)} aria-pressed={show}>
        <Icon className="size-3.5" /> {show ? '隐藏' : '显示'}
      </button>
      <CopyValue value={clientId} label="复制" />
      <button
        type="button"
        className={`${secondary} ml-auto`}
        title="仅输入你自己发起登录的设备上显示的授权码"
        onClick={() => void window.lucent.createTab(deviceUrl, true)}
      >
        <ExternalLink className="size-3.5" /> 授权其他设备
      </button>
    </div>
  )
}

interface LoginProps {
  busy: boolean
  start: (mode: GithubAuthMode) => Promise<void>
}

export function GithubLoginButtons({ busy, start }: LoginProps) {
  return (
    <>
      <button type="button" className={primary} disabled={busy} onClick={() => void start('local')}>
        本机授权
      </button>
      <button type="button" className={secondary} disabled={busy} onClick={() => void start('remote')}>
        其他设备授权
      </button>
    </>
  )
}

function useRemainingSeconds(expiresAt?: number): number {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    if (!expiresAt) return
    setNow(Date.now())
    const timer = setInterval(() => {
      const time = Date.now()
      setNow(time)
      if (time >= expiresAt) clearInterval(timer)
    }, 1000)
    return () => clearInterval(timer)
  }, [expiresAt])
  return Math.max(0, Math.ceil(((expiresAt ?? now) - now) / 1000))
}

function cancel(): void {
  void window.lucent.syncGithubAuthCancel()
}

export function GithubDevicePrompt({ auth, start, busy }: LoginProps & { auth: GithubDeviceAuthSession }) {
  const [mode, setMode] = useState(auth.mode ?? 'local')
  const seconds = useRemainingSeconds(auth.expiresAt)
  const time = [Math.floor(seconds / 60), seconds % 60].map(n => String(n).padStart(2, '0')).join(':')
  const uri = auth.verificationUri || deviceUrl
  const remote = mode === 'remote'
  const cancelButton = (
    <button type="button" className={`${muted} ml-auto shrink-0 cursor-pointer`} onClick={cancel}>取消</button>
  )
  if (auth.status === 'expired' || !seconds) {
    return (
      <div className="flex flex-wrap gap-3 items-center bg-[var(--bg-active)] rounded-xl p-4 text-xs">
        <span className="flex-1">授权码已过期，请重新获取后再输入。</span>
        <button type="button" className={primary} disabled={busy} onClick={() => void start(mode)}>
          <RefreshCw className="size-3.5" />重新获取
        </button>
        {cancelButton}
      </div>
    )
  }
  return (
    <div className="flex flex-wrap gap-4 items-center justify-center rounded-2xl border border-[var(--tint-border)] bg-[var(--bg-active)] p-4">
      <div className="flex-1 min-w-[min(100%,260px)] space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <strong className="text-[var(--tint)] text-[11.5px] flex items-center gap-1">
            <Loader2 className="size-3.5 animate-spin" />等待 GitHub 授权
          </strong>
          <span className={`${muted} tabular-nums`}>剩余 {time}</span>
          {cancelButton}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <strong className="font-mono text-xl tracking-[0.2em] rounded-xl px-4 py-2 bg-[var(--bg-subtle)] select-all">
            {auth.userCode}
          </strong>
          <CopyValue value={auth.userCode ?? ''} label="复制授权码" />
        </div>
        {remote ? (
          <p className="text-xs leading-5">
            {uri === deviceUrl ? '用已登录 GitHub 的手机扫码，或在另一台电脑打开 ' : '在另一台设备打开 '}
            <span className="font-mono inline-block max-w-full break-all select-text">{uri.replace(/^https:\/\//, '')}</span>，输入上方授权码并确认。
          </p>
        ) : (
          <button type="button" className={primary} onClick={() => void window.lucent.createTab(uri, true)}>
            <ExternalLink className="size-3.5" />打开 GitHub 授权页
          </button>
        )}
        <button type="button" className={link} onClick={() => setMode(remote ? 'local' : 'remote')}>
          {remote ? '改用本机授权' : '改用其他设备授权'}
        </button>
      </div>
      {remote && uri === deviceUrl && <GithubDeviceQr />}
    </div>
  )
}
