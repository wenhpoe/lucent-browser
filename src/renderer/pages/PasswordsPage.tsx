import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import {
  AlertTriangle,
  Check,
  Copy,
  Download,
  Edit3,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Plus,
  RefreshCw,
  Search,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Unlock,
  Upload,
  Wand2,
  X
} from 'lucide-react'
import type {
  PasswordEntrySummary,
  PasswordTotpCode,
  PasswordVaultStatus
} from '@shared/types'
import { GlassCard } from '@renderer/components/GlassCard'
import { useBrowserStore } from '@renderer/store/use-browser-store'
import { useShallow } from 'zustand/react/shallow'

type FilterTab = 'all' | 'space' | 'totp' | 'issues' | 'never'

const EMPTY_STATUS: PasswordVaultStatus = {
  hasMasterPassword: false,
  isLocked: false,
  autoLockMinutes: 15,
  encryptionBackend: 'dpapi',
  totalCount: 0,
  weakCount: 0,
  reusedCount: 0,
  totpCount: 0,
  neverSaveHosts: []
}

function getMonogram(host: string, title: string): string {
  const s = (title || host || 'L').replace(/^https?:\/\//i, '').replace(/^www\./i, '').trim()
  return (s[0] || 'L').toUpperCase()
}

function formatTotpDisplay(code: string): string {
  if (code.length === 6) return `${code.slice(0, 3)} ${code.slice(3)}`
  if (code.length === 8) return `${code.slice(0, 4)} ${code.slice(4)}`
  return code
}

function LiveTotpBadge({
  entryId,
  onCopy
}: {
  entryId: string
  onCopy: (code: string) => void
}): React.JSX.Element | null {
  const [totp, setTotp] = useState<PasswordTotpCode | null>(null)

  useEffect(() => {
    let active = true
    const refresh = (): void => {
      void window.lucent.vaultGetTotpCode(entryId).then((res) => {
        if (active) setTotp(res)
      })
    }
    refresh()
    const timer = setInterval(refresh, 1000)
    return () => {
      active = false
      clearInterval(timer)
    }
  }, [entryId])

  if (!totp) return null
  const ratio = Math.max(0, Math.min(1, totp.remainingSeconds / Math.max(1, totp.period)))
  const radius = 8
  const circumference = 2 * Math.PI * radius
  const dashOffset = circumference * (1 - ratio)
  const urgent = totp.remainingSeconds <= 5

  return (
    <button
      type="button"
      onClick={() => onCopy(totp.code)}
      title="点击复制 2FA 一次性动态验证码"
      className={`h-8 px-2.5 rounded-xl border flex items-center gap-2 transition cursor-pointer ${
        urgent
          ? 'bg-amber-500/12 border-amber-500/35 text-amber-600'
          : 'bg-emerald-500/10 border-emerald-500/25 text-emerald-600 hover:bg-emerald-500/16'
      }`}
    >
      <svg width="20" height="20" viewBox="0 0 20 20" className="-rotate-90 shrink-0">
        <circle
          cx="10"
          cy="10"
          r={radius}
          fill="none"
          stroke="currentColor"
          strokeOpacity="0.2"
          strokeWidth="2.2"
        />
        <circle
          cx="10"
          cy="10"
          r={radius}
          fill="none"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          strokeLinecap="round"
        />
      </svg>
      <span className="font-mono text-[13px] font-bold tracking-wider tabular-nums">
        {formatTotpDisplay(totp.code)}
      </span>
      <span className="text-[10.5px] opacity-75 tabular-nums">{totp.remainingSeconds}s</span>
      <Copy className="w-3 h-3 opacity-75" />
    </button>
  )
}

export function PasswordsPage(): React.JSX.Element {
  const browser = useBrowserStore(useShallow(({ browser: b }) => ({
    spaces: b.spaces,
    activeSpaceId: b.activeSpaceId
  })))
  const pushToast = useBrowserStore((s) => s.pushToast)
  const [status, setStatus] = useState<PasswordVaultStatus>(EMPTY_STATUS)
  const [entries, setEntries] = useState<PasswordEntrySummary[]>([])
  const [query, setQuery] = useState('')
  const [filterTab, setFilterTab] = useState<FilterTab>('all')
  const [revealedMap, setRevealedMap] = useState<Record<string, string>>({})

  // Unlock state
  const [unlockInput, setUnlockInput] = useState('')
  const [unlockError, setUnlockError] = useState('')

  // Add / Edit modal state
  const [editorOpen, setEditorOpen] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [formOrigin, setFormOrigin] = useState('')
  const [formTitle, setFormTitle] = useState('')
  const [formUsername, setFormUsername] = useState('')
  const [formPassword, setFormPassword] = useState('')
  const [formShowPw, setFormShowPw] = useState(false)
  const [formSpaceId, setFormSpaceId] = useState('')
  const [formTotp, setFormTotp] = useState('')
  const [formNotes, setFormNotes] = useState('')
  const [totpPreview, setTotpPreview] = useState<PasswordTotpCode | null>(null)
  const [genLength, setGenLength] = useState(16)

  // Security / Custom Protection Password Modal state
  const [securityModalOpen, setSecurityModalOpen] = useState(false)
  const [setupBannerDismissed, setSetupBannerDismissed] = useState(false)
  const [showTotpField, setShowTotpField] = useState(false)
  const [curMaster, setCurMaster] = useState('')
  const [newMaster, setNewMaster] = useState('')
  const [confirmMaster, setConfirmMaster] = useState('')
  const [securityMsg, setSecurityMsg] = useState('')

  const csvInputRef = useRef<HTMLInputElement>(null)

  const refreshVault = useCallback(async () => {
    const [st, list] = await Promise.all([
      window.lucent.vaultGetStatus(),
      window.lucent.vaultList()
    ])
    setStatus(st)
    setEntries(list)
    if (st.isLocked) {
      setRevealedMap({})
    }
  }, [])

  useEffect(() => {
    void refreshVault()
    const unsub = window.lucent.onVaultUpdated(() => {
      void refreshVault()
    })
    return unsub
  }, [refreshVault])

  useEffect(() => {
    if (!editorOpen || !formTotp.trim()) {
      setTotpPreview(null)
      return
    }
    const tick = (): void => {
      void window.lucent.vaultPreviewTotp(formTotp).then(setTotpPreview)
    }
    tick()
    const timer = setInterval(tick, 1000)
    return () => clearInterval(timer)
  }, [editorOpen, formTotp])

  const spaceNameMap = useMemo(() => {
    const map = new Map<string, string>()
    for (const s of browser.spaces) {
      map.set(s.id, s.name)
    }
    return map
  }, [browser.spaces])

  const filteredEntries = useMemo(() => {
    const q = query.trim().toLowerCase()
    return entries.filter((item) => {
      if (filterTab === 'space' && item.spaceId !== browser.activeSpaceId) return false
      if (filterTab === 'totp' && !item.hasTotp) return false
      if (filterTab === 'issues' && item.strength !== 'weak' && item.reusedCount <= 1) return false
      if (!q) return true
      return (
        item.title.toLowerCase().includes(q) ||
        item.host.toLowerCase().includes(q) ||
        item.username.toLowerCase().includes(q) ||
        (item.notes?.toLowerCase().includes(q) ?? false)
      )
    })
  }, [entries, filterTab, query, browser.activeSpaceId])

  const openAddModal = (): void => {
    setEditingId(null)
    setFormOrigin('')
    setFormTitle('')
    setFormUsername('')
    setFormPassword('')
    setFormShowPw(false)
    setFormSpaceId('')
    setFormTotp('')
    setFormNotes('')
    setShowTotpField(false)
    setEditorOpen(true)
  }

  const openEditModal = async (item: PasswordEntrySummary): Promise<void> => {
    const secret = await window.lucent.vaultReveal(item.id)
    if (!secret) {
      pushToast('请先输入保护密码解锁', 'warn')
      return
    }
    setEditingId(item.id)
    setFormOrigin(item.origin)
    setFormTitle(item.title)
    setFormUsername(item.username)
    setFormPassword(secret.password)
    setFormShowPw(false)
    setFormSpaceId(item.spaceId || '')
    setFormTotp(secret.totpSecret || '')
    setFormNotes(item.notes || '')
    setShowTotpField(Boolean(secret.totpSecret))
    setEditorOpen(true)
  }

  const handleSaveEntry = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault()
    if (!formOrigin.trim() || !formPassword) {
      pushToast('请填写网站地址和密码', 'warn')
      return
    }
    const saved = await window.lucent.vaultUpsert({
      id: editingId ?? undefined,
      origin: formOrigin.trim(),
      title: formTitle.trim() || undefined,
      username: formUsername.trim(),
      password: formPassword,
      totpSecret: formTotp.trim(),
      notes: formNotes.trim() || undefined,
      spaceId: formSpaceId || undefined
    })
    if (saved) {
      setEditorOpen(false)
      pushToast(editingId ? '账号信息已更新' : '账号密码已加密保存', 'success')
      void refreshVault()
    } else {
      pushToast('保存失败，请检查网址格式或先解锁密码库', 'warn')
    }
  }

  const handleGenerateInForm = async (): Promise<void> => {
    const pwd = await window.lucent.vaultGeneratePassword({ length: genLength })
    setFormPassword(pwd)
    setFormShowPw(true)
    void navigator.clipboard.writeText(pwd)
    pushToast(`已生成 ${genLength} 位强密码并复制`, 'success')
  }

  const handleToggleReveal = async (id: string): Promise<void> => {
    if (revealedMap[id]) {
      setRevealedMap((prev) => {
        const next = { ...prev }
        delete next[id]
        return next
      })
      return
    }
    const secret = await window.lucent.vaultReveal(id)
    if (!secret) {
      pushToast('密码库已锁定', 'warn')
      return
    }
    setRevealedMap((prev) => ({ ...prev, [id]: secret.password }))
  }

  const handleCopyPassword = async (id: string): Promise<void> => {
    const secret = await window.lucent.vaultReveal(id)
    if (!secret) {
      pushToast('请先解锁密码库', 'warn')
      return
    }
    await navigator.clipboard.writeText(secret.password)
    pushToast('密码已复制到剪贴板', 'success')
  }

  const handleImportCsv = async (e: React.ChangeEvent<HTMLInputElement>): Promise<void> => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    const text = await file.text()
    const res = await window.lucent.vaultImportCsv(text)
    if (res.imported + res.updated > 0) {
      pushToast(
        `导入成功：新增 ${res.imported} 条，更新 ${res.updated} 条${res.skipped > 0 ? `，跳过 ${res.skipped} 条` : ''}`,
        'success'
      )
      void refreshVault()
    } else {
      pushToast('未识别到可导入的账号记录（支持 Chrome / Edge / Bitwarden CSV）', 'warn')
    }
  }

  const handleExportCsv = async (): Promise<void> => {
    const csv = await window.lucent.vaultExportCsv()
    if (!csv) {
      pushToast('导出失败，请先解锁密码库', 'warn')
      return
    }
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `lucent-passwords-${new Date().toISOString().slice(0, 10)}.csv`
    a.click()
    URL.revokeObjectURL(url)
    pushToast('已导出密码 CSV 文件，请妥善保管', 'info')
  }

  const handleUnlockSubmit = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault()
    const res = await window.lucent.vaultUnlock(unlockInput)
    if (res.ok) {
      setUnlockInput('')
      setUnlockError('')
      pushToast('密码库已解锁', 'success')
      void refreshVault()
    } else {
      setUnlockError(res.error || '主密码错误')
    }
  }

  const handleMasterPasswordSave = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault()
    setSecurityMsg('')
    if (newMaster && newMaster !== confirmMaster) {
      setSecurityMsg('两次输入的新主密码不一致')
      return
    }
    const res = await window.lucent.vaultSetMasterPassword(newMaster, curMaster || undefined)
    if (res.ok) {
      setCurMaster('')
      setNewMaster('')
      setConfirmMaster('')
      setSecurityModalOpen(false)
      pushToast(
        newMaster
          ? '自定义保护密码已生效，所有账号已升级为 AES-256 专属加密'
          : '已取消自定义保护密码（仍保留本地系统加密）',
        'success'
      )
      void refreshVault()
    } else {
      setSecurityMsg(res.error || '设置失败')
    }
  }

  // ==================== Master Password Lock Screen ====================
  if (status.isLocked) {
    return (
      <div className="w-full h-full flex items-center justify-center p-8 select-text">
        <motion.div
          initial={{ opacity: 0, scale: 0.94, y: 12 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          transition={{ type: 'spring', stiffness: 420, damping: 32 }}
          className="w-full max-w-[400px] rounded-[24px] liquid-glass-strong p-7 text-center space-y-5"
        >
          <div className="w-14 h-14 mx-auto rounded-2xl bg-[var(--tint-soft)] text-[var(--tint)] flex items-center justify-center shadow-inner">
            <Lock className="w-7 h-7" />
          </div>
          <div>
            <h1 className="text-[18px] font-semibold text-[var(--text-primary)]">
              Lucent 加密密码库已锁定
            </h1>
            <p className="text-[12px] text-[var(--text-muted)] mt-1">
              共保护 {status.totalCount} 组账号凭据 · 自定义密码 AES-256 加密保护中
            </p>
          </div>

          <form onSubmit={(e) => void handleUnlockSubmit(e)} className="space-y-3">
            <input
              type="password"
              autoFocus
              value={unlockInput}
              onChange={(e) => setUnlockInput(e.target.value)}
              placeholder="输入自定义保护密码以解锁..."
              className="w-full h-10 px-4 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] text-[13px] text-[var(--text-primary)] focus:outline-none focus:border-[var(--tint)]"
            />
            {unlockError && <div className="text-[12px] text-rose-500 font-medium">{unlockError}</div>}
            <button
              type="submit"
              className="w-full h-10 rounded-xl lucent-cta text-[13px] font-medium flex items-center justify-center gap-2 cursor-pointer"
            >
              <Unlock className="w-4 h-4" />
              <span>解锁密码库</span>
            </button>
          </form>
        </motion.div>
      </div>
    )
  }

  return (
    <div className="w-full h-full flex flex-col overflow-hidden select-text">
      {/* Hidden CSV file input */}
      <input
        ref={csvInputRef}
        type="file"
        accept=".csv,text/csv"
        onChange={(e) => void handleImportCsv(e)}
        className="hidden"
      />

      {/* Top Header */}
      <div className="px-8 py-5 border-b border-[var(--border-hairline)] flex flex-wrap items-center justify-between gap-4 shrink-0">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-[var(--tint-soft)] text-[var(--tint)] flex items-center justify-center">
            <KeyRound className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-[17px] font-semibold text-[var(--text-primary)]">加密密码库</h1>
              <span className="px-2 py-0.5 rounded-full bg-emerald-500/12 text-emerald-600 text-[10.5px] font-medium flex items-center gap-1">
                <ShieldCheck className="w-3 h-3" />
                {status.encryptionBackend === 'custom-password-aes256'
                  ? '自定义密码 AES-256 加密'
                  : status.encryptionBackend === 'dpapi'
                    ? 'DPAPI 本地加密'
                    : 'AES-256 本地加密'}
              </span>
            </div>
            <p className="text-[11.5px] text-[var(--text-muted)] mt-0.5">
              支持登录自动记录、一键安全填充、按空间隔离账号与自定义保护密码加密
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <div className="h-9 w-[220px] px-3 rounded-full bg-[var(--bg-subtle)] border border-[var(--border-hairline)] flex items-center gap-2">
            <Search className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="搜索网站、账号或备注..."
              className="flex-1 bg-transparent text-[12px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none min-w-0"
            />
          </div>

          <button
            type="button"
            onClick={() => csvInputRef.current?.click()}
            title="从 Chrome / Edge / Bitwarden 导出的 CSV 一键导入"
            className="h-9 px-3 rounded-full bg-[var(--bg-subtle)] hover:bg-[var(--bg-hover)] border border-[var(--border-hairline)] text-[12px] text-[var(--text-primary)] flex items-center gap-1.5 cursor-pointer transition"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>导入 CSV</span>
          </button>

          {status.totalCount > 0 && (
            <button
              type="button"
              onClick={() => void handleExportCsv()}
              title="导出密码 CSV 备份"
              className="h-9 px-3 rounded-full bg-[var(--bg-subtle)] hover:bg-[var(--bg-hover)] border border-[var(--border-hairline)] text-[12px] text-[var(--text-primary)] flex items-center gap-1.5 cursor-pointer transition"
            >
              <Download className="w-3.5 h-3.5" />
              <span>导出</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              setSecurityMsg('')
              setCurMaster('')
              setNewMaster('')
              setConfirmMaster('')
              setSecurityModalOpen(true)
            }}
            className={`h-9 px-3 rounded-full border text-[12px] flex items-center gap-1.5 cursor-pointer transition ${
              status.hasMasterPassword
                ? 'bg-emerald-500/12 border-emerald-500/30 text-emerald-600'
                : 'bg-[var(--bg-subtle)] hover:bg-[var(--bg-hover)] border-[var(--border-hairline)] text-[var(--text-primary)]'
            }`}
          >
            <Shield className="w-3.5 h-3.5" />
            <span>{status.hasMasterPassword ? '保护密码已开启' : '设置保护密码'}</span>
          </button>

          {status.hasMasterPassword && (
            <button
              type="button"
              onClick={() => void window.lucent.vaultLock()}
              title="立即锁定密码库"
              className="h-9 px-3 rounded-full bg-amber-500/12 hover:bg-amber-500/20 border border-amber-500/30 text-[12px] text-amber-600 flex items-center gap-1.5 cursor-pointer transition"
            >
              <Lock className="w-3.5 h-3.5" />
              <span>立即锁库</span>
            </button>
          )}

          <motion.button
            whileTap={{ scale: 0.95 }}
            onClick={openAddModal}
            className="h-9 px-3.5 rounded-full lucent-cta text-[12px] font-medium flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>新增账号</span>
          </motion.button>
        </div>
      </div>

      {/* Security Health Strip + Filter Pills */}
      <div className="px-8 py-3.5 border-b border-[var(--border-hairline)] flex flex-wrap items-center justify-between gap-3 shrink-0 bg-[var(--bg-subtle)]/40">
        <div className="flex items-center gap-1.5 flex-wrap">
          {(
            [
              { id: 'all', label: `全部账号 (${status.totalCount})` },
              { id: 'space', label: '仅当前空间' },
              ...(status.totpCount > 0 ? [{ id: 'totp' as const, label: `2FA 动态码 (${status.totpCount})` }] : []),
              {
                id: 'issues',
                label: `安全隐患 (${status.weakCount + status.reusedCount})`,
                warn: status.weakCount + status.reusedCount > 0
              },
              { id: 'never', label: `永不保存 (${status.neverSaveHosts.length})` }
            ] as Array<{ id: FilterTab; label: string; warn?: boolean }>
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilterTab(tab.id)}
              className={`h-7 px-3 rounded-full text-[11.5px] font-medium transition cursor-pointer ${
                filterTab === tab.id
                  ? 'lucent-cta'
                  : tab.warn
                    ? 'bg-amber-500/12 text-amber-600 hover:bg-amber-500/20'
                    : 'bg-[var(--bg-active)]/70 text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-3 text-[11px] text-[var(--text-muted)]">
          {status.weakCount > 0 && (
            <span className="flex items-center gap-1 text-rose-500 font-medium">
              <ShieldAlert className="w-3.5 h-3.5" />
              {status.weakCount} 个弱密码
            </span>
          )}
          {status.reusedCount > 0 && (
            <span className="flex items-center gap-1 text-amber-600 font-medium">
              <AlertTriangle className="w-3.5 h-3.5" />
              {status.reusedCount} 个重复密码
            </span>
          )}
          {status.weakCount === 0 && status.reusedCount === 0 && status.totalCount > 0 && (
            <span className="flex items-center gap-1 text-emerald-600 font-medium">
              <ShieldCheck className="w-3.5 h-3.5" />
              密码安全状态良好
            </span>
          )}
        </div>
      </div>

      {/* Main Content */}
      <div className="flex-1 overflow-y-auto px-8 py-6">
        {/* Friendly First-Time Custom Protection Password Banner */}
        {!status.hasMasterPassword && !setupBannerDismissed && (
          <div className="max-w-[1040px] mx-auto mb-5 px-4 py-3 rounded-2xl bg-[var(--tint-soft)] border border-[var(--tint-border)] flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-[var(--bg-active)] text-[var(--tint)] flex items-center justify-center shrink-0">
                <Shield className="w-4.5 h-4.5" />
              </div>
              <div className="min-w-0">
                <div className="text-[13px] font-semibold text-[var(--text-primary)]">
                  建议设置自定义保护密码
                </div>
                <div className="text-[11.5px] text-[var(--text-secondary)] truncate">
                  设置后，所有已保存的账号密码将使用你的专属密码做 AES-256 加密，锁定后任何人都无法查看或自动填充
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setSecurityMsg('')
                  setCurMaster('')
                  setNewMaster('')
                  setConfirmMaster('')
                  setSecurityModalOpen(true)
                }}
                className="h-8 px-3.5 rounded-full lucent-cta text-[12px] font-medium cursor-pointer"
              >
                立即设置
              </button>
              <button
                type="button"
                onClick={() => setSetupBannerDismissed(true)}
                title="暂不提醒"
                className="w-7 h-7 rounded-full hover:bg-black/10 flex items-center justify-center text-[var(--text-muted)] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {filterTab === 'never' ? (
          <div className="max-w-[760px] mx-auto space-y-2.5">
            {status.neverSaveHosts.length === 0 ? (
              <div className="py-16 text-center text-[var(--text-muted)] text-[13px]">
                暂无设置为「永不保存」的站点
              </div>
            ) : (
              status.neverSaveHosts.map((host) => (
                <GlassCard key={host} className="px-4 py-3 flex items-center justify-between">
                  <span className="text-[13px] font-medium text-[var(--text-primary)]">{host}</span>
                  <button
                    type="button"
                    onClick={() => void window.lucent.vaultRemoveNeverSave(host)}
                    className="h-7 px-3 rounded-full bg-[var(--bg-subtle)] hover:bg-[var(--bg-hover)] text-[11.5px] text-[var(--text-secondary)] cursor-pointer transition"
                  >
                    恢复提示保存
                  </button>
                </GlassCard>
              ))
            )}
          </div>
        ) : filteredEntries.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center text-[var(--text-muted)] py-12">
            <KeyRound className="w-11 h-11 opacity-25 mb-3" />
            <div className="text-[14.5px] font-medium text-[var(--text-secondary)]">
              {query ? '未找到匹配的账号记录' : '密码库还是空的'}
            </div>
            <div className="text-[12px] mt-1 max-w-[420px] leading-relaxed">
              登录任意网站时 Lucent 会自动弹窗提示保存，你也可以点击右上角「新增账号」或「导入 CSV」一键从 Chrome / Edge 迁移。
            </div>
          </div>
        ) : (
          <div className="max-w-[1040px] mx-auto grid grid-cols-1 lg:grid-cols-2 gap-3.5">
            {filteredEntries.map((item, idx) => {
              const revealed = revealedMap[item.id]
              const spaceLabel = item.spaceId ? spaceNameMap.get(item.spaceId) || '专属空间' : null
              return (
                <GlassCard key={item.id} delay={Math.min(idx * 0.02, 0.18)} className="p-4 space-y-3">
                  {/* Card Top Row */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-10 h-10 rounded-xl bg-[var(--tint-soft)] text-[var(--tint)] font-bold text-[15px] flex items-center justify-center shrink-0">
                        {getMonogram(item.host, item.title)}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-[14px] font-semibold text-[var(--text-primary)] truncate">
                            {item.title}
                          </span>
                          {spaceLabel && (
                            <span className="px-1.5 py-0.5 rounded-full bg-[var(--tint-soft)] text-[var(--tint)] text-[10px] font-medium">
                              空间：{spaceLabel}
                            </span>
                          )}
                          {item.strength === 'weak' && (
                            <span className="px-1.5 py-0.5 rounded-full bg-rose-500/12 text-rose-500 text-[10px] font-semibold">
                              弱密码
                            </span>
                          )}
                          {item.reusedCount > 1 && (
                            <span className="px-1.5 py-0.5 rounded-full bg-amber-500/15 text-amber-600 text-[10px] font-semibold">
                              重复 {item.reusedCount} 处
                            </span>
                          )}
                        </div>
                        <div className="text-[11.5px] text-[var(--text-muted)] truncate mt-0.5">
                          {item.host}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => void window.lucent.createTab(item.origin, true)}
                        title="打开登录网站"
                        className="w-7 h-7 rounded-full hover:bg-[var(--bg-hover)] flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer transition"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void openEditModal(item)}
                        title="编辑账号与 2FA"
                        className="w-7 h-7 rounded-full hover:bg-[var(--bg-hover)] flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer transition"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          void window.lucent.vaultDelete(item.id).then((ok) => {
                            if (ok) pushToast('已删除该账号记录', 'info')
                          })
                        }}
                        title="删除记录"
                        className="w-7 h-7 rounded-full hover:bg-rose-500/15 flex items-center justify-center text-[var(--text-muted)] hover:text-rose-500 cursor-pointer transition"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Credentials Rows */}
                  <div className="space-y-1.5">
                    <div className="h-8 px-3 rounded-xl bg-[var(--bg-subtle)] flex items-center justify-between gap-2">
                      <span className="text-[11px] text-[var(--text-muted)] shrink-0">账号</span>
                      <span className="flex-1 text-[12.5px] font-medium text-[var(--text-primary)] truncate text-right">
                        {item.username || '（未填写）'}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard.writeText(item.username)
                          pushToast('账号已复制', 'success')
                        }}
                        title="复制账号"
                        className="p-1 rounded-md hover:bg-[var(--bg-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="h-8 px-3 rounded-xl bg-[var(--bg-subtle)] flex items-center justify-between gap-2">
                      <span className="text-[11px] text-[var(--text-muted)] shrink-0">密码</span>
                      <span className="flex-1 font-mono text-[12.5px] text-[var(--text-primary)] truncate text-right">
                        {revealed ? revealed : '••••••••••••'}
                      </span>
                      <button
                        type="button"
                        onClick={() => void handleToggleReveal(item.id)}
                        title={revealed ? '隐藏密码' : '查看密码'}
                        className="p-1 rounded-md hover:bg-[var(--bg-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                      >
                        {revealed ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleCopyPassword(item.id)}
                        title="复制密码"
                        className="p-1 rounded-md hover:bg-[var(--bg-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Live 2FA TOTP & Notes */}
                  {(item.hasTotp || item.notes) && (
                    <div className="flex items-center justify-between gap-2 pt-0.5 flex-wrap">
                      {item.hasTotp && (
                        <LiveTotpBadge
                          entryId={item.id}
                          onCopy={(code) => {
                            void navigator.clipboard.writeText(code)
                            pushToast(`2FA 动态码 ${code} 已复制`, 'success')
                          }}
                        />
                      )}
                      {item.notes && (
                        <span className="text-[11px] text-[var(--text-muted)] truncate flex-1 text-right">
                          {item.notes}
                        </span>
                      )}
                    </div>
                  )}
                </GlassCard>
              )
            })}
          </div>
        )}
      </div>

      {/* Add / Edit Credential Modal */}
      <AnimatePresence>
        {editorOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setEditorOpen(false)}
            className="fixed inset-0 z-50 bg-slate-950/40 backdrop-blur-[6px] flex items-center justify-center p-6"
          >
            <motion.form
              initial={{ opacity: 0, scale: 0.94, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 8 }}
              onClick={(e) => e.stopPropagation()}
              onSubmit={(e) => void handleSaveEntry(e)}
              className="w-full max-w-[460px] rounded-[22px] liquid-glass-strong p-5 space-y-3.5 max-h-[88vh] overflow-y-auto"
            >
              <div className="flex items-center justify-between">
                <h2 className="text-[15px] font-semibold text-[var(--text-primary)]">
                  {editingId ? '编辑账号凭据' : '新增账号凭据'}
                </h2>
                <button
                  type="button"
                  onClick={() => setEditorOpen(false)}
                  className="w-7 h-7 rounded-full hover:bg-[var(--bg-hover)] flex items-center justify-center text-[var(--text-muted)] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <label className="space-y-1">
                  <span className="text-[11px] text-[var(--text-secondary)]">网站地址 *</span>
                  <input
                    type="text"
                    required
                    value={formOrigin}
                    onChange={(e) => setFormOrigin(e.target.value)}
                    placeholder="https://github.com"
                    className="w-full h-9 px-3 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] text-[12.5px] text-[var(--text-primary)] focus:outline-none focus:border-[var(--tint)]"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[11px] text-[var(--text-secondary)]">站点名称</span>
                  <input
                    type="text"
                    value={formTitle}
                    onChange={(e) => setFormTitle(e.target.value)}
                    placeholder="如 GitHub（留空取域名）"
                    className="w-full h-9 px-3 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] text-[12.5px] text-[var(--text-primary)] focus:outline-none focus:border-[var(--tint)]"
                  />
                </label>
              </div>

              <label className="block space-y-1">
                <span className="text-[11px] text-[var(--text-secondary)]">用户名 / 邮箱 / 手机号</span>
                <input
                  type="text"
                  value={formUsername}
                  onChange={(e) => setFormUsername(e.target.value)}
                  placeholder="name@example.com"
                  className="w-full h-9 px-3 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] text-[12.5px] text-[var(--text-primary)] focus:outline-none focus:border-[var(--tint)]"
                />
              </label>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] text-[var(--text-secondary)]">密码 *</span>
                  <div className="flex items-center gap-2">
                    <span className="text-[10.5px] text-[var(--text-muted)] tabular-nums">
                      长度 {genLength}
                    </span>
                    <input
                      type="range"
                      min={12}
                      max={28}
                      value={genLength}
                      onChange={(e) => setGenLength(Number(e.target.value))}
                      className="w-16 accent-[var(--tint)]"
                    />
                    <button
                      type="button"
                      onClick={() => void handleGenerateInForm()}
                      className="h-6 px-2 rounded-full bg-[var(--tint-soft)] text-[var(--tint)] text-[10.5px] font-medium flex items-center gap-1 cursor-pointer hover:opacity-85"
                    >
                      <Wand2 className="w-3 h-3" />
                      <span>生成强密码</span>
                    </button>
                  </div>
                </div>
                <div className="h-9 px-3 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] flex items-center gap-2">
                  <input
                    type={formShowPw ? 'text' : 'password'}
                    required
                    value={formPassword}
                    onChange={(e) => setFormPassword(e.target.value)}
                    placeholder="输入或自动生成密码"
                    className="flex-1 bg-transparent font-mono text-[12.5px] text-[var(--text-primary)] focus:outline-none min-w-0"
                  />
                  <button
                    type="button"
                    onClick={() => setFormShowPw((v) => !v)}
                    className="text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                  >
                    {formShowPw ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>

              {showTotpField ? (
                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] text-[var(--text-secondary)]">
                      2FA 动态验证码密钥（TOTP，可选）
                    </span>
                    {totpPreview && (
                      <span className="text-[11px] font-mono font-semibold text-emerald-600 tabular-nums">
                        当前验证码：{formatTotpDisplay(totpPreview.code)} ({totpPreview.remainingSeconds}s)
                      </span>
                    )}
                  </div>
                  <input
                    type="text"
                    value={formTotp}
                    onChange={(e) => setFormTotp(e.target.value)}
                    placeholder="粘贴 Base32 密钥（如 JBSWY3DPEHPK3PXP）或 otpauth:// 链接"
                    className="w-full h-9 px-3 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] font-mono text-[12px] text-[var(--text-primary)] focus:outline-none focus:border-[var(--tint)]"
                  />
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowTotpField(true)}
                  className="text-[11.5px] text-[var(--text-muted)] hover:text-[var(--tint)] transition cursor-pointer"
                >
                  + 高级选项：绑定 2FA 动态验证码密钥（可选）
                </button>
              )}

              <div className="grid grid-cols-2 gap-2.5">
                <label className="space-y-1">
                  <span className="text-[11px] text-[var(--text-secondary)]">所属空间作用域</span>
                  <select
                    value={formSpaceId}
                    onChange={(e) => setFormSpaceId(e.target.value)}
                    className="w-full h-9 px-2.5 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] text-[12px] text-[var(--text-primary)] focus:outline-none"
                  >
                    <option value="">所有空间通用</option>
                    {browser.spaces.map((s) => (
                      <option key={s.id} value={s.id}>
                        仅限空间：{s.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="text-[11px] text-[var(--text-secondary)]">备注（可选）</span>
                  <input
                    type="text"
                    value={formNotes}
                    onChange={(e) => setFormNotes(e.target.value)}
                    placeholder="如 公司测试环境"
                    className="w-full h-9 px-3 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] text-[12.5px] text-[var(--text-primary)] focus:outline-none focus:border-[var(--tint)]"
                  />
                </label>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditorOpen(false)}
                  className="h-9 px-4 rounded-xl bg-[var(--bg-subtle)] hover:bg-[var(--bg-hover)] text-[12px] text-[var(--text-secondary)] cursor-pointer"
                >
                  取消
                </button>
                <button
                  type="submit"
                  className="h-9 px-5 rounded-xl lucent-cta text-[12px] font-medium flex items-center gap-1.5 cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>加密保存</span>
                </button>
              </div>
            </motion.form>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Master Password & Auto-Lock Settings Modal */}
      <AnimatePresence>
        {securityModalOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setSecurityModalOpen(false)}
            className="fixed inset-0 z-50 bg-slate-950/40 backdrop-blur-[6px] flex items-center justify-center p-6"
          >
            <motion.form
              initial={{ opacity: 0, scale: 0.94, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 8 }}
              onClick={(e) => e.stopPropagation()}
              onSubmit={(e) => void handleMasterPasswordSave(e)}
              className="w-full max-w-[430px] rounded-[22px] liquid-glass-strong p-5 space-y-4"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Shield className="w-4.5 h-4.5 text-[var(--tint)]" />
                  <h2 className="text-[15px] font-semibold text-[var(--text-primary)]">
                    自定义保护密码设置
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setSecurityModalOpen(false)}
                  className="w-7 h-7 rounded-full hover:bg-[var(--bg-hover)] flex items-center justify-center text-[var(--text-muted)] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <p className="text-[11.5px] text-[var(--text-muted)] leading-relaxed">
                设置自定义保护密码后，你的全部账号密码将使用该密码派生的 AES-256-GCM 密钥进行加密；锁库后内存密钥会立即清空，查看、复制、导出或自动填充前需先验证此密码。留空新密码并保存即可关闭。
              </p>

              {status.hasMasterPassword && (
                <label className="block space-y-1">
                  <span className="text-[11px] text-[var(--text-secondary)]">当前保护密码 *</span>
                  <input
                    type="password"
                    required
                    value={curMaster}
                    onChange={(e) => setCurMaster(e.target.value)}
                    placeholder="输入当前保护密码"
                    className="w-full h-9 px-3 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] text-[12.5px] text-[var(--text-primary)] focus:outline-none"
                  />
                </label>
              )}

              <div className="grid grid-cols-2 gap-2.5">
                <label className="space-y-1">
                  <span className="text-[11px] text-[var(--text-secondary)]">
                    {status.hasMasterPassword ? '新保护密码（留空则关闭）' : '设置保护密码（至少 4 位）'}
                  </span>
                  <input
                    type="password"
                    value={newMaster}
                    onChange={(e) => setNewMaster(e.target.value)}
                    placeholder="输入自定义密码"
                    className="w-full h-9 px-3 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] text-[12.5px] text-[var(--text-primary)] focus:outline-none"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[11px] text-[var(--text-secondary)]">确认保护密码</span>
                  <input
                    type="password"
                    value={confirmMaster}
                    onChange={(e) => setConfirmMaster(e.target.value)}
                    placeholder="再次输入确认"
                    className="w-full h-9 px-3 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] text-[12.5px] text-[var(--text-primary)] focus:outline-none"
                  />
                </label>
              </div>

              {/* Auto-lock duration */}
              <div className="space-y-1.5">
                <span className="text-[11px] text-[var(--text-secondary)] flex items-center gap-1.5">
                  <RefreshCw className="w-3 h-3" />
                  <span>空闲自动锁定时间</span>
                </span>
                <div className="grid grid-cols-5 gap-1.5">
                  {[
                    { m: 0, label: '仅手动' },
                    { m: 5, label: '5 分钟' },
                    { m: 15, label: '15 分钟' },
                    { m: 30, label: '30 分钟' },
                    { m: 60, label: '1 小时' }
                  ].map((opt) => (
                    <button
                      key={opt.m}
                      type="button"
                      onClick={() => void window.lucent.vaultSetAutoLock(opt.m)}
                      className={`h-7 rounded-lg text-[11px] font-medium cursor-pointer transition ${
                        status.autoLockMinutes === opt.m
                          ? 'lucent-cta'
                          : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {securityMsg && <div className="text-[11.5px] text-rose-500 font-medium">{securityMsg}</div>}

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setSecurityModalOpen(false)}
                  className="h-9 px-4 rounded-xl bg-[var(--bg-subtle)] hover:bg-[var(--bg-hover)] text-[12px] text-[var(--text-secondary)] cursor-pointer"
                >
                  取消
                </button>
                <button
                  type="submit"
                  className="h-9 px-5 rounded-xl lucent-cta text-[12px] font-medium cursor-pointer"
                >
                  保存安全设置
                </button>
              </div>
            </motion.form>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
