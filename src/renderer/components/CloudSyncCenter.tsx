import React, { useEffect, useState } from 'react'
import {
  Check,
  ChevronDown,
  ChevronRight,
  Cloud,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  Github,
  KeyRound,
  Laptop,
  Layers,
  Loader2,
  Lock,
  LogOut,
  Monitor,
  RefreshCw,
  Send,
  ShieldCheck,
  Smartphone,
  Sparkles,
  X
} from 'lucide-react'
import type {
  CloudSyncConfig,
  GithubDeviceAuthSession,
  SyncedDeviceSnapshot,
  TabGroupColorId,
  TabHandoffScope
} from '@shared/types'
import { useBrowserStore } from '@renderer/store/use-browser-store'

const GROUP_DOT_COLORS: Record<TabGroupColorId, string> = {
  blue: '#3b82f6',
  indigo: '#6366f1',
  violet: '#8b5cf6',
  emerald: '#10b981',
  amber: '#f59e0b',
  rose: '#f43f5e',
  cyan: '#06b6d4',
  slate: '#64748b'
}

function formatRelTime(ts?: number): string {
  if (!ts) return '尚未同步'
  const diff = Math.max(0, Date.now() - ts)
  if (diff < 60_000) return '刚刚'
  if (diff < 3600_000) return `${Math.floor(diff / 60_000)} 分钟前`
  if (diff < 86400_000) return `${Math.floor(diff / 3600_000)} 小时前`
  return new Date(ts).toLocaleString()
}

interface CloudSyncCenterProps {
  onToast?: (msg: string, tone?: 'info' | 'success' | 'warn') => void
  compact?: boolean
}

export function CloudSyncCenter({ onToast, compact = false }: CloudSyncCenterProps): React.JSX.Element {
  const browser = useBrowserStore((s) => s.browser)
  const [cfg, setCfg] = useState<CloudSyncConfig | null>(null)
  const [auth, setAuth] = useState<GithubDeviceAuthSession>({ status: 'idle' })
  const [devices, setDevices] = useState<SyncedDeviceSnapshot[]>([])
  const [loginMethod, setLoginMethod] = useState<'device' | 'token' | 'other'>('device')
  const [tokenInput, setTokenInput] = useState('')
  const [customRepoInput, setCustomRepoInput] = useState('')
  const [showPassphrase, setShowPassphrase] = useState(false)
  const [deviceNameDraft, setDeviceNameDraft] = useState('')
  const [expandedDeviceId, setExpandedDeviceId] = useState<string | null>(null)
  const [selectedGroupByDevice, setSelectedGroupByDevice] = useState<Record<string, string>>({})
  const [syncing, setSyncing] = useState(false)
  const [checkingInbox, setCheckingInbox] = useState(false)
  const [loggingIn, setLoggingIn] = useState(false)
  const [sendingTarget, setSendingTarget] = useState<string | null>(null)
  const [copiedCode, setCopiedCode] = useState(false)
  const [inlineMsg, setInlineMsg] = useState<{ text: string; tone: 'info' | 'success' | 'warn' } | null>(null)

  const notify = (text: string, tone: 'info' | 'success' | 'warn' = 'info'): void => {
    setInlineMsg({ text, tone })
    onToast?.(text, tone)
  }

  useEffect(() => {
    let active = true
    void Promise.all([
      window.lucent.syncGetConfig(),
      window.lucent.syncGithubAuthStatus()
    ]).then(async ([loadedCfg, loadedAuth]) => {
      if (!active) return
      setCfg(loadedCfg)
      setDeviceNameDraft(loadedCfg.deviceName || '')
      setCustomRepoInput(loadedCfg.githubRepo || '')
      setAuth(loadedAuth)
      if (loadedCfg.backend === 'webdav' || loadedCfg.backend === 'folder') {
        setLoginMethod('other')
      }
      if (
        (loadedCfg.backend === 'github' || loadedCfg.backend === 'folder') &&
        (loadedCfg.backend !== 'github' || !loadedCfg.githubAuthExpired) &&
        loadedCfg.passphrase.trim().length >= 4
      ) {
        const list = await window.lucent.syncListDevices(true).catch(() => [])
        if (active) setDevices(list)
      }
    })

    const unsub = window.lucent.onSyncStatusUpdated((ev) => {
      if (!active) return
      setCfg(ev.config)
      setAuth(ev.auth)
      if (Array.isArray(ev.devices) && ev.devices.length > 0) {
        setDevices(ev.devices)
      }
    })

    return () => {
      active = false
      unsub()
    }
  }, [])

  const patchConfig = async (patch: Partial<CloudSyncConfig>, silentToast = true): Promise<CloudSyncConfig | null> => {
    if (!cfg) return null
    const merged = { ...cfg, ...patch }
    setCfg(merged)
    const saved = await window.lucent.syncSaveConfig(patch)
    setCfg(saved)
    if (!silentToast) notify('同步配置已保存', 'success')
    return saved
  }

  const handleStartDeviceAuth = async (): Promise<void> => {
    if (!cfg) return
    setLoggingIn(true)
    setInlineMsg(null)
    setCopiedCode(false)
    try {
      setAuth(await window.lucent.syncGithubAuthStart(cfg.githubOAuthClientId))
    } catch {
      notify('未能启动 GitHub 授权，请重试。', 'warn')
    } finally {
      setLoggingIn(false)
    }
  }

  const handleTokenLogin = async (): Promise<void> => {
    if (!tokenInput.trim()) {
      notify('请先粘贴 GitHub Access Token', 'warn')
      return
    }
    setLoggingIn(true)
    const res = await window.lucent.syncGithubLoginToken(tokenInput.trim(), customRepoInput.trim() || undefined)
    setLoggingIn(false)
    if (res.ok) {
      setTokenInput('')
      const nextCfg = await window.lucent.syncGetConfig()
      setCfg(nextCfg)
      setCustomRepoInput(nextCfg.githubRepo || '')
      notify(res.message, 'success')
      if (nextCfg.passphrase.trim().length >= 4) {
        setDevices(await window.lucent.syncListDevices(true).catch(() => []))
      }
    } else {
      notify(res.message, 'warn')
    }
  }

  const handleFullSync = async (): Promise<void> => {
    if (!cfg) return
    setSyncing(true)
    await window.lucent.syncSaveConfig({
      passphrase: cfg.passphrase,
      folderPath: cfg.folderPath,
      webdavUrl: cfg.webdavUrl,
      webdavUsername: cfg.webdavUsername,
      webdavPassword: cfg.webdavPassword,
      deviceName: deviceNameDraft.trim() || cfg.deviceName
    })
    const res = await window.lucent.syncRunNow()
    const nextCfg = await window.lucent.syncGetConfig()
    setCfg(nextCfg)
    if (res.ok) {
      const list = await window.lucent.syncListDevices(false).catch(() => [])
      setDevices(list)
    }
    setSyncing(false)
    if (!nextCfg.githubAuthExpired) notify(res.message, res.ok ? 'success' : 'warn')
  }

  const handleCheckInbox = async (): Promise<void> => {
    setCheckingInbox(true)
    const res = await window.lucent.syncCheckHandoffNow()
    setCheckingInbox(false)
    notify(res.message, res.ok ? (res.receivedCount > 0 ? 'success' : 'info') : 'warn')
  }

  const handleSendTabs = async (
    targetDeviceId: string,
    scope: TabHandoffScope,
    groupId?: string
  ): Promise<void> => {
    setSendingTarget(`${targetDeviceId}:${scope}`)
    const res = await window.lucent.syncSendTabs({
      targetDeviceId,
      scope,
      spaceId: scope === 'space' ? browser.activeSpaceId : undefined,
      groupId: scope === 'group' ? groupId : undefined,
      tabId: scope === 'tab' ? browser.activeTabId ?? undefined : undefined
    })
    setSendingTarget(null)
    notify(res.message, res.ok ? 'success' : 'warn')
  }

  const handlePullDevice = async (
    deviceId: string,
    opts?: { groupId?: string; spaceId?: string; tabUrl?: string; mode?: 'new-spaces' | 'merge-current' }
  ): Promise<void> => {
    const res = await window.lucent.syncPullDeviceTabs({
      deviceId,
      mode: opts?.mode ?? 'new-spaces',
      groupId: opts?.groupId,
      spaceId: opts?.spaceId,
      tabUrl: opts?.tabUrl,
      silent: false
    })
    notify(res.message, res.ok ? 'success' : 'warn')
  }

  if (!cfg) {
    return (
      <div className="py-10 flex items-center justify-center text-[12.5px] text-[var(--text-muted)] gap-2">
        <Loader2 className="w-4 h-4 animate-spin" />
        <span>正在加载账号与同步配置...</span>
      </div>
    )
  }

  const paused = cfg.backend === 'github' && !!cfg.githubAuthExpired
  const canRenew = paused && !!cfg.githubOAuthClientId.trim() && !!cfg.githubUser
  const isSignedInGithub = Boolean(cfg.githubUser && cfg.githubToken) || canRenew
  const pending = auth.status === 'pending' && !!auth.userCode
  const devicePrompt = pending ? (
    <div className="p-4 rounded-2xl bg-[var(--bg-active)] border border-[var(--tint-border)] space-y-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[12px] font-semibold text-[var(--tint)] flex items-center gap-1.5">
          <Loader2 className="w-3.5 h-3.5 animate-spin" />
          等待你在 GitHub 页面输入授权码并点击 Authorize...
        </span>
        <button
          type="button"
          onClick={() => void window.lucent.syncGithubAuthCancel()}
          className="shrink-0 text-[11px] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
        >
          取消
        </button>
      </div>
      <div className="flex items-center gap-2.5 flex-wrap">
        <div className="px-4 py-2 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] font-mono text-[20px] font-bold tracking-[0.2em] text-[var(--text-primary)] select-all">
          {auth.userCode}
        </div>
        <button
          type="button"
          onClick={() => {
            void navigator.clipboard.writeText(auth.userCode || '')
            setCopiedCode(true)
            setTimeout(() => setCopiedCode(false), 1800)
          }}
          className="h-9 px-3 rounded-xl bg-[var(--bg-subtle)] hover:bg-[var(--bg-hover)] border border-[var(--border-hairline)] text-[12px] flex items-center gap-1.5 cursor-pointer"
        >
          {copiedCode ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
          <span>{copiedCode ? '已复制' : '复制授权码'}</span>
        </button>
        {auth.verificationUri && (
          <button
            type="button"
            onClick={() => void window.lucent.createTab(auth.verificationUri!, true)}
            className="h-9 px-3.5 rounded-xl lucent-cta text-[12px] font-medium flex items-center gap-1.5 cursor-pointer"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>打开 GitHub 授权页</span>
          </button>
        )}
      </div>
    </div>
  ) : null
  const localGroups = browser.allTabGroups ?? browser.tabGroups ?? []
  const remoteDevices = devices.filter((d) => d.deviceId !== cfg.deviceId)
  const myRemoteDevice = devices.find((d) => d.deviceId === cfg.deviceId)

  return (
    <div className={compact ? 'space-y-3.5' : 'space-y-5'}>
      {/* Inline status banner */}
      {inlineMsg && (
        <div
          className={`px-3.5 py-2.5 rounded-xl text-[12px] flex items-center justify-between gap-2 border ${
            inlineMsg.tone === 'success'
              ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-600 dark:text-emerald-300'
              : inlineMsg.tone === 'warn'
                ? 'bg-amber-500/10 border-amber-500/25 text-amber-600 dark:text-amber-300'
                : 'bg-[var(--tint-soft)] border-[var(--tint-border)] text-[var(--tint)]'
          }`}
        >
          <span className="truncate">{inlineMsg.text}</span>
          <button
            type="button"
            onClick={() => setInlineMsg(null)}
            className="opacity-70 hover:opacity-100 cursor-pointer shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* ==================== 1. GitHub Account Identity / Login Card ==================== */}
      <div className="p-4 rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] space-y-3.5">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-2.5 min-w-0">
            {isSignedInGithub && cfg.githubUser?.avatarUrl ? (
              <img
                src={cfg.githubUser.avatarUrl}
                alt={cfg.githubUser.login}
                className="w-10 h-10 rounded-full border border-[var(--border-hairline)] object-cover shrink-0"
              />
            ) : (
              <div className="w-10 h-10 rounded-2xl bg-[var(--bg-active)] border border-[var(--border-hairline)] flex items-center justify-center shrink-0">
                <Github className="w-5 h-5 text-[var(--text-primary)]" />
              </div>
            )}
            <div className="min-w-0">
              {isSignedInGithub && cfg.githubUser ? (
                <>
                  <div className="flex items-center gap-2">
                    <span className="text-[14px] font-semibold text-[var(--text-primary)] truncate">
                      {cfg.githubUser.name || cfg.githubUser.login}
                    </span>
                    <span className="px-2 py-0.5 rounded-full text-[10.5px] font-medium bg-emerald-500/12 text-emerald-600 dark:text-emerald-300 border border-emerald-500/25">
                      @{cfg.githubUser.login}
                    </span>
                  </div>
                  <div className="text-[11.5px] text-[var(--text-muted)] flex items-center gap-1.5 mt-0.5">
                    <Lock className="w-3 h-3 shrink-0" />
                    <span className="truncate font-mono">{cfg.githubRepo}</span>
                    <span>·</span>
                    <span>{formatRelTime(cfg.lastSyncedAt)}</span>
                  </div>
                </>
              ) : (
                <>
                  <div className="text-[14px] font-semibold text-[var(--text-primary)]">
                    登录 GitHub 开启跨设备云同步
                  </div>
                  <div className="text-[11.5px] text-[var(--text-muted)]">
                    零第三方服务器 · 自动创建私有同步仓库 · AES-256-GCM 端到端加密
                  </div>
                </>
              )}
            </div>
          </div>

          {isSignedInGithub && (
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                disabled={syncing || loggingIn || pending}
                onClick={() => void (canRenew ? handleStartDeviceAuth() : handleFullSync())}
                className="h-8 px-3.5 rounded-full lucent-cta text-[12px] font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {syncing || loggingIn || pending ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : canRenew ? (
                  <KeyRound className="w-3.5 h-3.5" />
                ) : (
                  <Cloud className="w-3.5 h-3.5" />
                )}
                <span>{pending ? '等待授权' : canRenew ? '重新授权' : '立即全量同步'}</span>
              </button>
              <button
                type="button"
                disabled={paused || checkingInbox}
                onClick={() => void handleCheckInbox()}
                title="立即检查是否有其他电脑发来的标签页"
                className="h-8 px-3 rounded-full bg-[var(--bg-active)] hover:bg-[var(--bg-hover)] border border-[var(--border-hairline)] text-[11.5px] font-medium flex items-center gap-1 cursor-pointer disabled:opacity-50"
              >
                {checkingInbox ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
                <span>接收推送</span>
              </button>
              <button
                type="button"
                onClick={async () => {
                  const next = await window.lucent.syncGithubLogout()
                  setCfg(next)
                  setDevices([])
                }}
                title="退出 GitHub 登录"
                className="h-8 w-8 rounded-full bg-[var(--bg-active)] hover:bg-rose-500/15 hover:text-rose-500 border border-[var(--border-hairline)] flex items-center justify-center cursor-pointer transition"
              >
                <LogOut className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>

        {paused && !pending && (
          <div role="status" className="flex items-center gap-1.5 text-[12px] text-amber-800 [[data-theme-mode=dark]_&]:text-amber-300">
            <Lock className="size-3.5 shrink-0" />
            GitHub 授权已失效，同步已暂停。请用原账号重新授权，仓库和加密口令已保留。
          </div>
        )}
        {canRenew && devicePrompt}
        {!pending && auth.error && (
          <div role="alert" className="text-[12px] text-rose-500">{auth.error}</div>
        )}

        {/* Editable current device name when signed in */}
        {isSignedInGithub && (
          <div className="pt-2 border-t border-[var(--border-hairline)] flex items-center gap-2 flex-wrap">
            <span className="text-[11.5px] text-[var(--text-secondary)] shrink-0">本机设备名称：</span>
            <input
              value={deviceNameDraft}
              onChange={(e) => setDeviceNameDraft(e.target.value)}
              onBlur={() => {
                if (deviceNameDraft.trim() && deviceNameDraft.trim() !== cfg.deviceName) {
                  void patchConfig({ deviceName: deviceNameDraft.trim() }, false)
                }
              }}
              placeholder="如：公司台式机 / MacBook Air"
              className="flex-1 min-w-[180px] h-8 px-3 rounded-xl bg-[var(--bg-active)] border border-[var(--border-hairline)] text-[12px] outline-none focus:border-[var(--tint-border)]"
            />
            <span className="text-[10.5px] font-mono text-[var(--text-muted)]">ID: {cfg.deviceId}</span>
          </div>
        )}

        {/* Signed-out login tabs */}
        {!isSignedInGithub && (
          <div className="space-y-3 pt-1">
            <div className="inline-flex p-1 rounded-xl bg-[var(--bg-active)] border border-[var(--border-hairline)] gap-1">
              {(
                [
                  { id: 'device', label: 'GitHub 设备流登录 (推荐)' },
                  { id: 'token', label: 'Token 快速登录' },
                  { id: 'other', label: 'WebDAV / 云盘目录' }
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setLoginMethod(tab.id)}
                  className={`px-3 py-1.5 rounded-lg text-[11.5px] font-medium transition cursor-pointer ${
                    loginMethod === tab.id
                      ? 'bg-[var(--tint-soft)] text-[var(--tint)] border border-[var(--tint-border)]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {loginMethod === 'device' && (
              <div className="space-y-2.5">
                {devicePrompt ?? (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-[11.5px] font-medium text-[var(--text-secondary)]">
                        GitHub OAuth App Client ID（一次填入永久免粘贴 Token）
                      </label>
                      <button
                        type="button"
                        onClick={() =>
                          void window.lucent.createTab('https://github.com/settings/applications/new', true)
                        }
                        className="text-[11px] text-[var(--tint)] hover:underline flex items-center gap-1 cursor-pointer"
                      >
                        <span>30 秒免费创建 OAuth App</span>
                        <ExternalLink className="w-3 h-3" />
                      </button>
                    </div>
                    <div className="flex gap-2">
                      <input
                        value={cfg.githubOAuthClientId}
                        onChange={(e) => setCfg({ ...cfg, githubOAuthClientId: e.target.value })}
                        placeholder="粘贴你的 GitHub OAuth Client ID（如 Ov23li...）"
                        className="flex-1 h-9 px-3 rounded-xl bg-[var(--bg-active)] border border-[var(--border-hairline)] text-[12px] font-mono outline-none focus:border-[var(--tint-border)]"
                      />
                      <button
                        type="button"
                        disabled={loggingIn}
                        onClick={() => void handleStartDeviceAuth()}
                        className="h-9 px-4 rounded-xl lucent-cta text-[12px] font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0"
                      >
                        {loggingIn ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Github className="w-3.5 h-3.5" />}
                        <span>使用 GitHub 登录</span>
                      </button>
                    </div>
                    <p className="text-[11px] text-[var(--text-muted)] leading-relaxed">
                      创建 OAuth App 时任意填写应用名与回调地址（如 <span className="font-mono">https://wenhpoe.github.io/lucent-browser/</span>），进入应用详情页勾选 <strong>Enable Device Flow</strong> 后复制 Client ID 即可；无需 Secret、无需自建服务器。
                    </p>
                  </div>
                )}
              </div>
            )}

            {loginMethod === 'token' && (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11.5px] text-[var(--text-secondary)]">
                    粘贴 GitHub Token（勾选 <span className="font-mono">repo</span> 与 <span className="font-mono">read:user</span> 权限），自动创建私有同步库
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      void window.lucent.createTab(
                        'https://github.com/settings/tokens/new?description=Lucent+Browser+Sync&scopes=repo,read:user',
                        true
                      )
                    }
                    className="text-[11px] text-[var(--tint)] hover:underline flex items-center gap-1 cursor-pointer shrink-0"
                  >
                    <span>一键去 GitHub 生成 Token</span>
                    <ExternalLink className="w-3 h-3" />
                  </button>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                  <input
                    type="password"
                    value={tokenInput}
                    onChange={(e) => setTokenInput(e.target.value)}
                    placeholder="ghp_... 或 github_pat_..."
                    className="h-9 px-3 rounded-xl bg-[var(--bg-active)] border border-[var(--border-hairline)] text-[12px] font-mono outline-none"
                  />
                  <input
                    value={customRepoInput}
                    onChange={(e) => setCustomRepoInput(e.target.value)}
                    placeholder="私有同步仓库（留空自动创建 用户名/lucent-browser-sync）"
                    className="h-9 px-3 rounded-xl bg-[var(--bg-active)] border border-[var(--border-hairline)] text-[12px] outline-none"
                  />
                </div>
                <button
                  type="button"
                  disabled={loggingIn}
                  onClick={() => void handleTokenLogin()}
                  className="h-8 px-4 rounded-full lucent-cta text-[12px] font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {loggingIn ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Github className="w-3.5 h-3.5" />}
                  <span>验证并登录 GitHub</span>
                </button>
              </div>
            )}

            {loginMethod === 'other' && (
              <div className="space-y-2.5">
                <div className="flex gap-2">
                  {(
                    [
                      { id: 'folder', label: '云盘目录 (iCloud / OneDrive)' },
                      { id: 'webdav', label: 'WebDAV (坚果云 / NAS)' },
                      { id: 'none', label: '暂不启用' }
                    ] as const
                  ).map((b) => (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => void patchConfig({ backend: b.id })}
                      className={`px-3 py-1.5 rounded-xl border text-[11.5px] font-medium cursor-pointer ${
                        cfg.backend === b.id
                          ? 'bg-[var(--tint-soft)] border-[var(--tint-border)] text-[var(--tint)]'
                          : 'bg-[var(--bg-active)] border-[var(--border-hairline)]'
                      }`}
                    >
                      {b.label}
                    </button>
                  ))}
                </div>
                {cfg.backend === 'folder' && (
                  <div className="flex gap-2">
                    <input
                      value={cfg.folderPath}
                      onChange={(e) => setCfg({ ...cfg, folderPath: e.target.value })}
                      placeholder="本机 iCloud Drive / OneDrive / Dropbox 文件夹路径"
                      className="flex-1 h-8 px-3 rounded-xl bg-[var(--bg-active)] border border-[var(--border-hairline)] text-[12px] outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => void handleFullSync()}
                      className="h-8 px-3.5 rounded-xl lucent-cta text-[12px] font-medium cursor-pointer"
                    >
                      保存并同步
                    </button>
                  </div>
                )}
                {cfg.backend === 'webdav' && (
                  <div className="grid grid-cols-3 gap-2">
                    <input
                      value={cfg.webdavUrl}
                      onChange={(e) => setCfg({ ...cfg, webdavUrl: e.target.value })}
                      placeholder="WebDAV URL"
                      className="h-8 px-3 rounded-xl bg-[var(--bg-active)] border border-[var(--border-hairline)] text-[12px] outline-none"
                    />
                    <input
                      value={cfg.webdavUsername}
                      onChange={(e) => setCfg({ ...cfg, webdavUsername: e.target.value })}
                      placeholder="用户名"
                      className="h-8 px-3 rounded-xl bg-[var(--bg-active)] border border-[var(--border-hairline)] text-[12px] outline-none"
                    />
                    <input
                      type="password"
                      value={cfg.webdavPassword}
                      onChange={(e) => setCfg({ ...cfg, webdavPassword: e.target.value })}
                      placeholder="应用密码"
                      className="h-8 px-3 rounded-xl bg-[var(--bg-active)] border border-[var(--border-hairline)] text-[12px] outline-none"
                    />
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* ==================== 2. Mode A End-to-End Encryption & Sync Policies ==================== */}
      <div className="p-4 rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[var(--tint)]" />
            <span className="text-[13px] font-semibold text-[var(--text-primary)]">
              端到端加密口令（模式 A · AES-256-GCM）
            </span>
          </div>
          <span className="text-[10.5px] text-[var(--text-muted)]">
            两台电脑填写同一口令，所有配置/密码/标签页本地加密后上传
          </span>
        </div>

        <div className="flex gap-2">
          <div className="relative flex-1">
            <KeyRound className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type={showPassphrase ? 'text' : 'password'}
              value={cfg.passphrase}
              onChange={(e) => setCfg({ ...cfg, passphrase: e.target.value })}
              placeholder="设置至少 4 位的端到端同步加密口令（私钥绝不离开本机）..."
              className="w-full h-9 pl-9 pr-9 rounded-xl bg-[var(--bg-active)] border border-[var(--border-hairline)] text-[12px] outline-none focus:border-[var(--tint-border)]"
            />
            <button
              type="button"
              onClick={() => setShowPassphrase((v) => !v)}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              {showPassphrase ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            </button>
          </div>
          <button
            type="button"
            onClick={() => void patchConfig({ passphrase: cfg.passphrase }, false)}
            className="h-9 px-4 rounded-xl bg-[var(--bg-active)] hover:bg-[var(--bg-hover)] border border-[var(--border-hairline)] text-[12px] font-medium cursor-pointer shrink-0"
          >
            保存口令
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-2 pt-1">
          {[
            {
              key: 'autoReceiveHandoff' as const,
              title: '自动静默接收跨设备推送并新建空间打开',
              desc: '零配额 ETag 轮询 · 后台休眠打开不卡顿不打断当前工作'
            },
            {
              key: 'syncTabsAndDevices' as const,
              title: '实时同步本机空间、分组与标签页快照',
              desc: '包含所有分组名/颜色/折叠态，另一台电脑可随时拉取'
            },
            {
              key: 'syncSettings' as const,
              title: '同步浏览器外观与功能配置',
              desc: '主题、顶栏/侧栏、UI 预设、快捷键等（自动隔离本机显卡/路径）'
            },
            {
              key: 'autoSync' as const,
              title: '每 10 分钟后台自动全量双向同步',
              desc: '同步书签、密码库、工作流、改网页、容器与 RSS'
            }
          ].map((opt) => (
            <label
              key={opt.key}
              className="p-2.5 rounded-xl bg-[var(--bg-active)]/65 border border-[var(--border-hairline)] flex items-start gap-2.5 cursor-pointer hover:border-[var(--tint-border)] transition"
            >
              <input
                type="checkbox"
                checked={Boolean(cfg[opt.key])}
                onChange={(e) => void patchConfig({ [opt.key]: e.target.checked })}
                className="mt-0.5 accent-[var(--tint)]"
              />
              <div className="min-w-0">
                <div className="text-[12px] font-medium text-[var(--text-primary)]">{opt.title}</div>
                <div className="text-[10.5px] text-[var(--text-muted)] leading-snug mt-0.5">{opt.desc}</div>
              </div>
            </label>
          ))}
        </div>

        {!paused && cfg.lastError && (
          <div className="text-[11.5px] text-rose-500 pt-0.5">最近异常：{cfg.lastError}</div>
        )}
      </div>

      {/* ==================== 3. Synced Devices & Send Tabs / Groups ==================== */}
      {(isSignedInGithub || cfg.backend === 'folder') && (
        <fieldset disabled={paused} className="min-w-0 p-4 rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] space-y-3">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div>
              <div className="text-[13.5px] font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-[var(--tint)]" />
                <span>我的同步设备与一键跨电脑发标签（{devices.length} 台）</span>
              </div>
              <div className="text-[11px] text-[var(--text-muted)] mt-0.5">
                在另一台电脑登录同一个 GitHub 并填写相同加密口令，即可把当前所有空间、分组与标签页一键发过去静默打开
              </div>
            </div>
            <button
              type="button"
              disabled={paused}
              onClick={async () => {
                const list = await window.lucent.syncListDevices(true).catch(() => [])
                setDevices(list)
                notify(`已刷新设备列表（共 ${list.length} 台设备）`, 'info')
              }}
              className="h-7 px-3 rounded-full bg-[var(--bg-active)] hover:bg-[var(--bg-hover)] border border-[var(--border-hairline)] text-[11.5px] flex items-center gap-1 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className="w-3 h-3" />
              <span>刷新设备</span>
            </button>
          </div>

          {devices.length === 0 ? (
            <div className="py-6 text-center text-[12px] text-[var(--text-muted)] bg-[var(--bg-active)]/40 rounded-xl border border-dashed border-[var(--border-hairline)]">
              {paused
                ? '重新授权后即可查看同步设备。'
                : '设置端到端加密口令后点击上方「立即全量同步」，即可注册本机并发现其他已登录设备。'}
            </div>
          ) : (
            <div className="space-y-2.5">
              {/* Current Device Summary */}
              {myRemoteDevice && (
                <div className="p-3 rounded-xl bg-[var(--bg-active)]/55 border border-[var(--border-hairline)] flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    {myRemoteDevice.platform === 'android' ? (
                      <Smartphone className="w-4 h-4 text-[var(--tint)] shrink-0" />
                    ) : myRemoteDevice.platform === 'darwin' ? (
                      <Laptop className="w-4 h-4 text-[var(--tint)] shrink-0" />
                    ) : (
                      <Monitor className="w-4 h-4 text-[var(--tint)] shrink-0" />
                    )}
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-[12.5px] font-semibold truncate">{myRemoteDevice.deviceName}</span>
                        <span className="px-1.5 py-0.5 rounded-full text-[10px] bg-[var(--tint-soft)] text-[var(--tint)] border border-[var(--tint-border)]">
                          当前设备
                        </span>
                      </div>
                      <div className="text-[11px] text-[var(--text-muted)]">
                        {myRemoteDevice.spaceCount} 空间 · {myRemoteDevice.groupCount} 分组 · {myRemoteDevice.tabCount} 标签页 · 更新于 {formatRelTime(myRemoteDevice.updatedAt)}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Other Devices — Send & Pull Controls */}
              {remoteDevices.length === 0 ? (
                <div className="p-3 rounded-xl bg-[var(--bg-active)]/40 border border-[var(--border-hairline)] text-[11.5px] text-[var(--text-muted)]">
                  暂未发现其他设备。请在电脑 2 登录同一个 GitHub 账号并输入相同加密口令同步一次，电脑 2 会立即出现在这里。
                </div>
              ) : (
                remoteDevices.map((dev) => {
                  const isExpanded = expandedDeviceId === dev.deviceId
                  const chosenGroupId =
                    selectedGroupByDevice[dev.deviceId] || localGroups[0]?.id || ''
                  return (
                    <div
                      key={dev.deviceId}
                      className="p-3.5 rounded-xl bg-[var(--bg-active)] border border-[var(--border-hairline)] space-y-2.5"
                    >
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <div className="flex items-center gap-2.5 min-w-0">
                          {dev.platform === 'android' ? (
                            <Smartphone className="w-4 h-4 text-[var(--tint)] shrink-0" />
                          ) : dev.platform === 'darwin' ? (
                            <Laptop className="w-4 h-4 text-[var(--text-primary)] shrink-0" />
                          ) : (
                            <Monitor className="w-4 h-4 text-[var(--text-primary)] shrink-0" />
                          )}
                          <div className="min-w-0">
                            <div className="text-[13px] font-semibold text-[var(--text-primary)] truncate">
                              {dev.deviceName}
                            </div>
                            <div className="text-[11px] text-[var(--text-muted)]">
                              {dev.spaceCount} 空间 · {dev.groupCount} 分组 · {dev.tabCount} 标签页 · {formatRelTime(dev.updatedAt)}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 flex-wrap">
                          <button
                            type="button"
                            disabled={sendingTarget === `${dev.deviceId}:all`}
                            onClick={() => void handleSendTabs(dev.deviceId, 'all')}
                            className="h-8 px-3.5 rounded-full lucent-cta text-[11.5px] font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                          >
                            {sendingTarget === `${dev.deviceId}:all` ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Send className="w-3.5 h-3.5" />
                            )}
                            <span>发送本机全部标签与分组</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => void handlePullDevice(dev.deviceId, { mode: 'new-spaces' })}
                            className="h-8 px-3 rounded-full bg-[var(--bg-subtle)] hover:bg-[var(--bg-hover)] border border-[var(--border-hairline)] text-[11.5px] font-medium flex items-center gap-1 cursor-pointer"
                          >
                            <Download className="w-3.5 h-3.5" />
                            <span>拉取全部（新建空间）</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => setExpandedDeviceId(isExpanded ? null : dev.deviceId)}
                            className="h-8 px-2.5 rounded-full bg-[var(--bg-subtle)] hover:bg-[var(--bg-hover)] border border-[var(--border-hairline)] text-[11.5px] flex items-center gap-1 cursor-pointer"
                          >
                            {isExpanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                            <span>查看标签</span>
                          </button>
                        </div>
                      </div>

                      {/* Granular send row */}
                      <div className="flex items-center gap-1.5 flex-wrap pt-1 border-t border-[var(--border-hairline)]/70">
                        <span className="text-[11px] text-[var(--text-muted)] mr-1">快捷发送：</span>
                        <button
                          type="button"
                          onClick={() => void handleSendTabs(dev.deviceId, 'space')}
                          className="h-6 px-2.5 rounded-full bg-[var(--bg-subtle)] hover:bg-[var(--tint-soft)] hover:text-[var(--tint)] text-[11px] cursor-pointer transition"
                        >
                          仅当前空间
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleSendTabs(dev.deviceId, 'tab')}
                          className="h-6 px-2.5 rounded-full bg-[var(--bg-subtle)] hover:bg-[var(--tint-soft)] hover:text-[var(--tint)] text-[11px] cursor-pointer transition"
                        >
                          仅当前标签
                        </button>
                        {localGroups.length > 0 && (
                          <div className="inline-flex items-center gap-1 ml-1">
                            <select
                              value={chosenGroupId}
                              onChange={(e) =>
                                setSelectedGroupByDevice((prev) => ({ ...prev, [dev.deviceId]: e.target.value }))
                              }
                              className="h-6 px-2 rounded-full bg-[var(--bg-subtle)] border border-[var(--border-hairline)] text-[11px] outline-none"
                            >
                              {localGroups.map((g) => (
                                <option key={g.id} value={g.id}>
                                  分组：{g.name}
                                </option>
                              ))}
                            </select>
                            <button
                              type="button"
                              onClick={() => void handleSendTabs(dev.deviceId, 'group', chosenGroupId)}
                              className="h-6 px-2.5 rounded-full bg-[var(--tint-soft)] text-[var(--tint)] border border-[var(--tint-border)] text-[11px] font-medium cursor-pointer"
                            >
                              发送此分组
                            </button>
                          </div>
                        )}
                      </div>

                      {/* Expanded remote groups & tabs inspector */}
                      {isExpanded && (
                        <div className="pt-2 border-t border-[var(--border-hairline)] space-y-2 max-h-[240px] overflow-y-auto">
                          {dev.session.tabGroups.length > 0 && (
                            <div className="flex flex-wrap gap-1.5">
                              {dev.session.tabGroups.map((g) => {
                                const cnt = dev.session.tabs.filter((t) => t.groupId === g.id).length
                                return (
                                  <button
                                    key={g.id}
                                    type="button"
                                    onClick={() =>
                                      void handlePullDevice(dev.deviceId, { groupId: g.id, mode: 'new-spaces' })
                                    }
                                    className="px-2.5 py-1 rounded-full bg-[var(--bg-subtle)] hover:bg-[var(--tint-soft)] border border-[var(--border-hairline)] text-[11px] flex items-center gap-1.5 cursor-pointer"
                                    title="点击在新空间中整组打开"
                                  >
                                    <span
                                      className="w-2 h-2 rounded-full shrink-0"
                                      style={{ backgroundColor: GROUP_DOT_COLORS[g.color] || '#3b82f6' }}
                                    />
                                    <span>{g.name}</span>
                                    <span className="text-[var(--text-muted)]">({cnt})</span>
                                  </button>
                                )
                              })}
                            </div>
                          )}
                          <div className="space-y-1">
                            {dev.session.tabs.slice(0, 40).map((t) => {
                              const grp = t.groupId
                                ? dev.session.tabGroups.find((g) => g.id === t.groupId)
                                : null
                              return (
                                <button
                                  key={t.id}
                                  type="button"
                                  onClick={() => void handlePullDevice(dev.deviceId, { tabUrl: t.url })}
                                  className="w-full px-2.5 py-1.5 rounded-lg hover:bg-[var(--bg-subtle)] flex items-center justify-between gap-2 text-left text-[11.5px] cursor-pointer"
                                >
                                  <span className="flex items-center gap-2 min-w-0">
                                    {grp && (
                                      <span
                                        className="w-2 h-2 rounded-full shrink-0"
                                        style={{ backgroundColor: GROUP_DOT_COLORS[grp.color] || '#3b82f6' }}
                                        title={grp.name}
                                      />
                                    )}
                                    <span className="truncate text-[var(--text-primary)]">{t.title || t.url}</span>
                                  </span>
                                  <span className="text-[10.5px] text-[var(--text-muted)] truncate max-w-[180px] shrink-0">
                                    {t.url.replace(/^https?:\/\//, '')}
                                  </span>
                                </button>
                              )
                            })}
                            {dev.session.tabs.length > 40 && (
                              <div className="text-[11px] text-[var(--text-muted)] px-2.5 py-1">
                                仅预览前 40 条，点击上方「拉取全部（新建空间）」可完整恢复全部 {dev.session.tabs.length} 个标签页。
                              </div>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  )
                })
              )}
            </div>
          )}
        </fieldset>
      )}

      {/* ==================== 4. Recent Cross-Device Handoff Activity ==================== */}
      {cfg.recentHandoffs && cfg.recentHandoffs.length > 0 && (
        <div className="p-3.5 rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] space-y-2">
          <div className="text-[12px] font-semibold text-[var(--text-secondary)] flex items-center gap-1.5">
            <Layers className="w-3.5 h-3.5" />
            <span>最近跨设备传输记录</span>
          </div>
          <div className="space-y-1.5 max-h-[150px] overflow-y-auto">
            {cfg.recentHandoffs.slice(0, 8).map((item) => (
              <div
                key={item.id}
                className="px-2.5 py-1.5 rounded-lg bg-[var(--bg-active)]/60 flex items-center justify-between gap-2 text-[11.5px]"
              >
                <span className="truncate">
                  <span
                    className={`font-semibold mr-1.5 ${
                      item.direction === 'received' ? 'text-emerald-500' : 'text-[var(--tint)]'
                    }`}
                  >
                    {item.direction === 'received' ? '← 已静默接收' : '→ 已发送'}
                  </span>
                  <span>
                    {item.peerDeviceName} · {item.tabCount} 页 / {item.groupCount} 分组
                  </span>
                </span>
                <span className="text-[10.5px] text-[var(--text-muted)] shrink-0">
                  {formatRelTime(item.timestamp)}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
