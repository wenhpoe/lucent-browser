import React, { useEffect, useRef, useState } from 'react'
import { motion } from 'framer-motion'
import {
  Check,
  Copy,
  ExternalLink,
  KeyRound,
  Lock,
  ShieldCheck,
  ShieldOff,
  Sparkles,
  User,
  Wand2,
  X
} from 'lucide-react'
import type {
  PasswordEntrySummary,
  PasswordVaultStatus,
  PendingPasswordSave
} from '@shared/types'
import { ModalBackdrop } from '@renderer/overlay/OverlayPopovers'

function getSiteMonogram(host: string, title: string): string {
  const src = (title || host || 'L').replace(/^https?:\/\//i, '').replace(/^www\./i, '').trim()
  return (src[0] || 'L').toUpperCase()
}

function formatOriginLabel(origin: string, host: string): string {
  try {
    const u = new URL(origin)
    const cleanHost = u.hostname.replace(/^www\./, '')
    return u.port ? `${cleanHost}:${u.port}` : cleanHost || host
  } catch {
    return host
  }
}

/**
 * Floating Liquid Glass Passwords Popover anchored beneath the TopBar Key icon
 * or beside an active login input field.
 */
export function PasswordsPopoverView({
  anchorX,
  anchorY,
  anchorAlign = 'right',
  viewportWidth,
  host,
  spaceId,
  spaceName,
  isWeb,
  vaultStatus,
  matches,
  pendingSave,
  unlockError
}: {
  anchorX: number
  anchorY: number
  anchorAlign?: 'left' | 'right'
  viewportWidth: number
  host: string
  origin: string
  spaceId: string
  spaceName: string
  isWeb: boolean
  vaultStatus: PasswordVaultStatus
  matches: PasswordEntrySummary[]
  pendingSave: PendingPasswordSave | null
  unlockError?: string
}): React.JSX.Element {
  const width = 356
  const vw = viewportWidth || window.innerWidth || 1440
  const rawLeft = anchorAlign === 'left' ? anchorX : anchorX - width + 36
  const left = Math.max(12, Math.min(vw - width - 12, rawLeft))
  const top = Math.max(54, Math.min((window.innerHeight || 900) - 420, anchorY + 6))

  const [masterInput, setMasterInput] = useState('')
  const [saveUser, setSaveUser] = useState(pendingSave?.username ?? '')
  const [spaceOnly, setSpaceOnly] = useState(false)
  const unlockRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    setSaveUser(pendingSave?.username ?? '')
  }, [pendingSave?.promptId, pendingSave?.username])

  useEffect(() => {
    if (vaultStatus.isLocked) {
      requestAnimationFrame(() => unlockRef.current?.focus())
    }
  }, [vaultStatus.isLocked])

  return (
    <ModalBackdrop>
      <motion.div
        initial={{ opacity: 0, scale: 0.94, y: -8 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ type: 'spring', stiffness: 520, damping: 34 }}
        style={{ left, top, width }}
        className="fixed rounded-[18px] liquid-glass-strong overflow-hidden flex flex-col max-h-[500px]"
      >
        {/* Header */}
        <div className="px-3.5 py-2.5 border-b border-[var(--border-hairline)] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-6 h-6 rounded-lg bg-[var(--tint-soft)] text-[var(--tint)] flex items-center justify-center shrink-0">
              <KeyRound className="w-3.5 h-3.5" />
            </div>
            <span className="text-[12.5px] font-semibold text-[var(--text-primary)] whitespace-nowrap">
              Lucent 密码库
            </span>
            {host && (
              <span className="text-[11px] text-[var(--text-muted)] truncate">· {host}</span>
            )}
          </div>
          <div className="flex items-center gap-1 shrink-0">
            {vaultStatus.hasMasterPassword && !vaultStatus.isLocked && (
              <button
                type="button"
                onClick={() => window.lucentOverlay.triggerPopoverAction({ type: 'password-lock' })}
                title="立即锁定密码库"
                className="w-6 h-6 rounded-full hover:bg-[var(--bg-hover)] flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer transition"
              >
                <Lock className="w-3 h-3" />
              </button>
            )}
            <button
              type="button"
              onClick={() => window.lucentOverlay.dismiss()}
              className="w-6 h-6 rounded-full hover:bg-[var(--bg-hover)] flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer transition"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Body */}
        {vaultStatus.isLocked ? (
          <form
            onSubmit={(e) => {
              e.preventDefault()
              if (!masterInput.trim()) return
              window.lucentOverlay.triggerPopoverAction({
                type: 'password-unlock',
                masterPassword: masterInput
              })
              setMasterInput('')
            }}
            className="p-4 space-y-3"
          >
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-amber-500/15 text-amber-500 flex items-center justify-center shrink-0">
                <Lock className="w-4.5 h-4.5" />
              </div>
              <div>
                <div className="text-[13px] font-semibold text-[var(--text-primary)]">
                  密码库已锁定
                </div>
                <div className="text-[11px] text-[var(--text-muted)]">
                  输入自定义保护密码以解锁自动填充与查看
                </div>
              </div>
            </div>

            <input
              ref={unlockRef}
              type="password"
              value={masterInput}
              onChange={(e) => setMasterInput(e.target.value)}
              placeholder="输入自定义保护密码..."
              className="w-full h-9 px-3 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] text-[12.5px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--tint)] select-text"
            />
            {unlockError && (
              <div className="text-[11px] text-rose-500 font-medium">{unlockError}</div>
            )}

            <button
              type="submit"
              className="w-full h-8 rounded-xl lucent-cta text-[12px] font-medium cursor-pointer"
            >
              解锁密码库
            </button>
          </form>
        ) : (
          <div className="flex-1 overflow-y-auto p-2.5 space-y-2.5">
            {/* Pending Save / Update Prompt Card */}
            {pendingSave && (
              <div className="p-3 rounded-2xl bg-[var(--tint-soft)] border border-[var(--tint-border)] space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[12px] font-semibold text-[var(--tint)] flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5" />
                    {pendingSave.isUpdate ? '检测到密码变更，是否更新？' : '是否保存此站点账号密码？'}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      window.lucentOverlay.triggerPopoverAction({
                        type: 'password-dismiss-pending',
                        promptId: pendingSave.promptId
                      })
                    }
                    className="w-5 h-5 rounded-full hover:bg-black/10 flex items-center justify-center text-[var(--text-muted)] cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>

                <input
                  type="text"
                  value={saveUser}
                  onChange={(e) => setSaveUser(e.target.value)}
                  placeholder="账号 / 邮箱（可修改）"
                  className="w-full h-8 px-2.5 rounded-lg bg-[var(--bg-active)] border border-[var(--border-hairline)] text-[12px] text-[var(--text-primary)] focus:outline-none select-text"
                />

                <label className="flex items-center gap-1.5 text-[11px] text-[var(--text-secondary)] cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={spaceOnly}
                    onChange={(e) => setSpaceOnly(e.target.checked)}
                    className="accent-[var(--tint)] rounded"
                  />
                  <span>仅限当前空间「{spaceName}」使用（隔离不同账号）</span>
                </label>

                <div className="flex items-center gap-1.5 pt-0.5">
                  <button
                    type="button"
                    onClick={() =>
                      window.lucentOverlay.triggerPopoverAction({
                        type: 'password-save-pending',
                        promptId: pendingSave.promptId,
                        username: saveUser,
                        spaceOnly
                      })
                    }
                    className="flex-1 h-7 rounded-lg lucent-cta text-[11.5px] font-medium flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <Check className="w-3 h-3" />
                    <span>{pendingSave.isUpdate ? '更新密码' : '加密保存'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      window.lucentOverlay.triggerPopoverAction({
                        type: 'password-never-save',
                        promptId: pendingSave.promptId
                      })
                    }
                    className="h-7 px-2.5 rounded-lg bg-[var(--bg-subtle)] hover:bg-[var(--bg-hover)] text-[11px] text-[var(--text-secondary)] cursor-pointer transition"
                  >
                    永不保存
                  </button>
                </div>
              </div>
            )}

            {/* Matched Credentials for Current Site */}
            {isWeb && matches.length > 0 ? (
              <div className="space-y-1.5">
                <div className="px-1 text-[10.5px] font-medium text-[var(--text-muted)]">
                  当前站点已保存 {matches.length} 个账号 · 点击一键安全填充
                </div>
                {matches.map((entry) => (
                  <div
                    key={entry.id}
                    className="group p-2.5 rounded-2xl bg-[var(--bg-subtle)] hover:bg-[var(--bg-active)] border border-[var(--border-hairline)] transition"
                  >
                    <div className="flex items-center gap-2.5">
                      <div className="w-8 h-8 rounded-xl bg-[var(--tint-soft)] text-[var(--tint)] text-[12px] font-bold flex items-center justify-center shrink-0">
                        {getSiteMonogram(entry.host, entry.title)}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="text-[12.5px] font-semibold text-[var(--text-primary)] truncate">
                            {entry.username || '（无用户名）'}
                          </span>
                          {entry.hasTotp && (
                            <span className="px-1.5 py-0.2 rounded-full bg-emerald-500/15 text-emerald-600 text-[9.5px] font-semibold shrink-0">
                              2FA
                            </span>
                          )}
                          {entry.spaceId === spaceId && (
                            <span className="px-1.5 py-0.2 rounded-full bg-[var(--tint-soft)] text-[var(--tint)] text-[9.5px] font-medium shrink-0">
                              本空间
                            </span>
                          )}
                        </div>
                        <div className="text-[10.5px] text-[var(--text-muted)] truncate">
                          {(() => {
                            const originLabel = formatOriginLabel(entry.origin, entry.host)
                            return entry.title && entry.title !== entry.host && entry.title !== originLabel
                              ? `${entry.title} · ${originLabel}`
                              : originLabel
                          })()}
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() =>
                          window.lucentOverlay.triggerPopoverAction({
                            type: 'password-fill',
                            id: entry.id,
                            includeTotp: entry.hasTotp
                          })
                        }
                        className="h-7 px-2.5 rounded-full lucent-cta text-[11px] font-medium shrink-0 cursor-pointer"
                      >
                        填充
                      </button>
                    </div>

                    <div className="mt-2 pt-1.5 border-t border-[var(--border-hairline)] flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() =>
                          window.lucentOverlay.triggerPopoverAction({
                            type: 'password-copy-username',
                            id: entry.id
                          })
                        }
                        className="h-6 px-2 rounded-lg hover:bg-[var(--bg-hover)] text-[10.5px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] flex items-center gap-1 cursor-pointer transition"
                      >
                        <User className="w-3 h-3" />
                        <span>复制账号</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          window.lucentOverlay.triggerPopoverAction({
                            type: 'password-copy-password',
                            id: entry.id
                          })
                        }
                        className="h-6 px-2 rounded-lg hover:bg-[var(--bg-hover)] text-[10.5px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] flex items-center gap-1 cursor-pointer transition"
                      >
                        <Copy className="w-3 h-3" />
                        <span>复制密码</span>
                      </button>
                      {entry.hasTotp && (
                        <button
                          type="button"
                          onClick={() =>
                            window.lucentOverlay.triggerPopoverAction({
                              type: 'password-copy-totp',
                              id: entry.id
                            })
                          }
                          className="h-6 px-2 rounded-lg bg-emerald-500/10 hover:bg-emerald-500/20 text-[10.5px] text-emerald-600 font-medium flex items-center gap-1 cursor-pointer transition"
                        >
                          <ShieldCheck className="w-3 h-3" />
                          <span>复制 2FA</span>
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="py-5 px-3 text-center space-y-1.5">
                <KeyRound className="w-7 h-7 mx-auto text-[var(--text-muted)] opacity-35" />
                <div className="text-[12.5px] font-medium text-[var(--text-secondary)]">
                  {isWeb ? '当前站点暂无已保存账号' : '打开任意登录页即可一键填充'}
                </div>
                <div className="text-[11px] text-[var(--text-muted)] leading-relaxed">
                  登录网页后会自动提示加密保存，数据由{' '}
                  {vaultStatus.encryptionBackend === 'custom-password-aes256'
                    ? '自定义保护密码 AES-256'
                    : vaultStatus.encryptionBackend === 'dpapi'
                      ? 'Windows DPAPI'
                      : 'AES-256'}{' '}
                  本地加密
                </div>
              </div>
            )}

            {/* Quick Strong Password Generator Action */}
            <button
              type="button"
              onClick={() =>
                window.lucentOverlay.triggerPopoverAction({
                  type: 'password-fill-generated',
                  length: 16
                })
              }
              className="w-full h-9 px-3 rounded-xl bg-[var(--bg-subtle)] hover:bg-[var(--bg-active)] border border-[var(--border-hairline)] flex items-center justify-between text-[12px] text-[var(--text-primary)] cursor-pointer transition"
            >
              <span className="flex items-center gap-2 font-medium">
                <Wand2 className="w-3.5 h-3.5 text-[var(--tint)]" />
                <span>生成 16 位强密码并填入</span>
              </span>
              <span className="text-[10.5px] text-[var(--text-muted)]">同时复制</span>
            </button>
          </div>
        )}

        {/* Footer */}
        <div className="px-3.5 py-2 border-t border-[var(--border-hairline)] flex items-center justify-between text-[11px]">
          <span className="flex items-center gap-1 text-[var(--text-muted)]">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
            <span>共 {vaultStatus.totalCount} 条加密记录</span>
          </span>
          <button
            type="button"
            onClick={() =>
              window.lucentOverlay.triggerPopoverAction({ type: 'passwords-open-page' })
            }
            className="text-[var(--tint)] hover:underline font-medium flex items-center gap-1 cursor-pointer"
          >
            <span>管理密码库</span>
            <ExternalLink className="w-3 h-3" />
          </button>
        </div>
      </motion.div>
    </ModalBackdrop>
  )
}

/**
 * Non-modal floating Liquid Glass Save/Update Password Banner (appears top-right
 * below address bar right after submitting a login form, without blocking the webpage).
 */
export function PasswordSaveBannerView({
  pendingSave,
  spaceName
}: {
  pendingSave: PendingPasswordSave
  spaceName: string
}): React.JSX.Element {
  const [username, setUsername] = useState(pendingSave.username)
  const [spaceOnly, setSpaceOnly] = useState(false)

  useEffect(() => {
    setUsername(pendingSave.username)
  }, [pendingSave.promptId, pendingSave.username])

  return (
    <motion.div
      initial={{ opacity: 0, y: -12, scale: 0.95 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ type: 'spring', stiffness: 500, damping: 34 }}
      className="w-full h-full rounded-[18px] liquid-glass-strong p-3.5 flex flex-col justify-between gap-2.5 select-none"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-[var(--tint-soft)] text-[var(--tint)] flex items-center justify-center shrink-0">
            <KeyRound className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="text-[13px] font-semibold text-[var(--text-primary)] truncate">
              {pendingSave.isUpdate ? '更新已保存的密码？' : '保存此站点账号密码？'}
            </div>
            <div className="text-[11px] text-[var(--text-muted)] truncate">{pendingSave.host}</div>
          </div>
        </div>
        <button
          type="button"
          onClick={() =>
            window.lucentOverlay.triggerPopoverAction({
              type: 'password-dismiss-pending',
              promptId: pendingSave.promptId
            })
          }
          title="暂不保存"
          className="w-6 h-6 rounded-full hover:bg-[var(--bg-hover)] flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer shrink-0"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="space-y-1.5">
        <div className="flex items-center gap-2 h-8 px-2.5 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)]">
          <User className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" />
          <input
            type="text"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="用户名 / 邮箱"
            className="flex-1 bg-transparent text-[12px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none min-w-0 select-text"
          />
          <span className="text-[10.5px] text-[var(--text-muted)] font-mono shrink-0">••••••••</span>
        </div>

        <label className="flex items-center gap-1.5 text-[11px] text-[var(--text-secondary)] cursor-pointer px-0.5">
          <input
            type="checkbox"
            checked={spaceOnly}
            onChange={(e) => setSpaceOnly(e.target.checked)}
            className="accent-[var(--tint)]"
          />
          <span className="truncate">仅限当前空间「{spaceName}」使用</span>
        </label>
      </div>

      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() =>
            window.lucentOverlay.triggerPopoverAction({
              type: 'password-save-pending',
              promptId: pendingSave.promptId,
              username,
              spaceOnly
            })
          }
          className="flex-1 h-8 rounded-xl lucent-cta text-[12px] font-medium flex items-center justify-center gap-1.5 cursor-pointer"
        >
          <Check className="w-3.5 h-3.5" />
          <span>{pendingSave.isUpdate ? '更新密码' : '加密保存'}</span>
        </button>
        <button
          type="button"
          onClick={() =>
            window.lucentOverlay.triggerPopoverAction({
              type: 'password-never-save',
              promptId: pendingSave.promptId
            })
          }
          title="以后不再提示保存该网站密码"
          className="h-8 px-3 rounded-xl bg-[var(--bg-subtle)] hover:bg-[var(--bg-hover)] text-[11.5px] text-[var(--text-secondary)] flex items-center gap-1 cursor-pointer transition shrink-0"
        >
          <ShieldOff className="w-3 h-3" />
          <span>永不保存</span>
        </button>
      </div>
    </motion.div>
  )
}

/**
 * Chrome / 1Password-grade Non-Focus-Stealing Floating Account Autofill Dropdown
 * anchored directly below a clicked/focused username or password input inside a webpage.
 */
export function PasswordAutofillDropdownView({
  host,
  fieldType,
  selectedIndex,
  vaultLocked,
  matches
}: {
  host: string
  origin: string
  fieldType: 'username' | 'password'
  query: string
  selectedIndex: number
  vaultLocked: boolean
  matches: PasswordEntrySummary[]
}): React.JSX.Element {
  return (
    <motion.div
      initial={{ opacity: 0, y: -5, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 0.14, ease: [0.22, 1, 0.36, 1] }}
      className="w-full h-full rounded-[16px] liquid-glass-strong bg-[var(--bg-surface-solid)] flex flex-col overflow-hidden select-none"
    >
      {/* Compact Header */}
      <div className="h-[34px] px-3 border-b border-[var(--border-hairline)] flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-1.5 min-w-0">
          <KeyRound className="w-3.5 h-3.5 text-[var(--tint)] shrink-0" />
          <span className="text-[11.5px] font-semibold text-[var(--text-primary)] truncate">
            {vaultLocked
              ? 'Lucent 密码库已锁定'
              : `选择账号一键填充 (${matches.length})`}
          </span>
        </div>
        <button
          type="button"
          onClick={() => window.lucentOverlay.dismiss()}
          title="关闭提示 (Esc)"
          className="w-5 h-5 rounded-full hover:bg-[var(--bg-hover)] flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer transition shrink-0"
        >
          <X className="w-3 h-3" />
        </button>
      </div>

      {/* Body: Locked Prompt or Clickable Account List */}
      {vaultLocked ? (
        <div className="flex-1 p-2.5 flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-amber-500/15 text-amber-500 flex items-center justify-center shrink-0">
              <Lock className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="text-[12px] font-semibold text-[var(--text-primary)] truncate">
                {host || '当前站点'} 存在已保存密码
              </div>
              <div className="text-[10.5px] text-[var(--text-muted)] truncate">
                点击解锁后自动填充账号与密码
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() =>
              window.lucentOverlay.triggerPopoverAction({ type: 'password-open-unlock' })
            }
            className="h-7 px-3 rounded-full lucent-cta text-[11px] font-semibold cursor-pointer shrink-0"
          >
            解锁
          </button>
        </div>
      ) : (
        <div className="flex-1 min-h-0 overflow-y-auto p-1.5 space-y-0.5">
          {matches.map((entry, idx) => {
            const active = idx === selectedIndex
            const originLabel = formatOriginLabel(entry.origin, entry.host)
            return (
              <button
                key={entry.id}
                type="button"
                onClick={() =>
                  window.lucentOverlay.triggerPopoverAction({
                    type: 'password-fill',
                    id: entry.id,
                    includeTotp: entry.hasTotp
                  })
                }
                className={`group w-full h-[48px] px-2.5 rounded-[11px] flex items-center gap-2.5 text-left transition cursor-pointer ${
                  active
                    ? 'bg-[var(--tint-soft)] ring-1 ring-[var(--tint-border)]'
                    : 'hover:bg-[var(--bg-active)]'
                }`}
              >
                <div
                  className={`w-7.5 h-7.5 rounded-lg text-[11.5px] font-bold flex items-center justify-center shrink-0 transition ${
                    active
                      ? 'bg-[var(--tint)] text-white'
                      : 'bg-[var(--tint-soft)] text-[var(--tint)] group-hover:bg-[var(--tint)] group-hover:text-white'
                  }`}
                >
                  {getSiteMonogram(entry.host, entry.title)}
                </div>

                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="text-[12.5px] font-semibold text-[var(--text-primary)] truncate">
                      {entry.username || '（无用户名 · 仅密码）'}
                    </span>
                    {entry.hasTotp && (
                      <span className="px-1.5 py-0.2 rounded-full bg-emerald-500/15 text-emerald-600 text-[9.5px] font-semibold shrink-0">
                        2FA
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 text-[10.5px] text-[var(--text-muted)] truncate">
                    <span className="font-mono tracking-wider opacity-80">••••••••</span>
                    <span>·</span>
                    <span className="truncate">{originLabel}</span>
                  </div>
                </div>

                <span
                  className={`px-2 py-0.5 rounded-full text-[10.5px] font-semibold shrink-0 transition ${
                    active
                      ? 'bg-[var(--tint)] text-white'
                      : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)] group-hover:bg-[var(--tint)] group-hover:text-white'
                  }`}
                >
                  填充
                </span>
              </button>
            )
          })}
        </div>
      )}

      {/* Compact Footer */}
      <div className="h-[34px] px-2.5 border-t border-[var(--border-hairline)] bg-[var(--bg-subtle)]/40 flex items-center justify-between gap-2 shrink-0">
        {!vaultLocked && fieldType === 'password' ? (
          <button
            type="button"
            onClick={() =>
              window.lucentOverlay.triggerPopoverAction({
                type: 'password-fill-generated',
                length: 16
              })
            }
            className="h-6 px-2 rounded-lg hover:bg-[var(--bg-hover)] text-[11px] font-medium text-[var(--tint)] flex items-center gap-1 cursor-pointer transition"
          >
            <Wand2 className="w-3 h-3" />
            <span>生成 16 位强密码</span>
          </button>
        ) : (
          <span className="text-[10.5px] text-[var(--text-muted)] truncate">
            ↑↓ 选择 · Enter 填充
          </span>
        )}
        <button
          type="button"
          onClick={() =>
            window.lucentOverlay.triggerPopoverAction({ type: 'passwords-open-page' })
          }
          className="h-6 px-2 rounded-lg hover:bg-[var(--bg-hover)] text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] flex items-center gap-1 cursor-pointer transition shrink-0"
        >
          <span>管理密码库</span>
          <ExternalLink className="w-3 h-3" />
        </button>
      </div>
    </motion.div>
  )
}
