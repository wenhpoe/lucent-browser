import React from 'react'
import { category } from '@shared/address'
import { motion } from 'framer-motion'
import {
  Bell,
  Calculator,
  Camera,
  Clipboard,
  Cookie,
  CornerDownLeft,
  ExternalLink,
  Globe,
  History,
  Layers,
  Lock,
  MapPin,
  Mic,
  Music2,
  PictureInPicture2,
  Play,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Star,
  Trash2,
  Volume2,
  VolumeX,
  X
} from 'lucide-react'
import type {
  MediaTabItem,
  OmniboxSuggestion,
  PendingPermissionRequest,
  SiteInfoSnapshot,
  SitePermissionDecision,
  SitePermissionType
} from '@shared/types'
import { ModalBackdrop } from '@renderer/overlay/OverlayPopovers'

function renderSuggestionIcon(item: OmniboxSuggestion): React.ReactNode {
  if (item.favicon) {
    return <img src={item.favicon} alt="" className="w-4 h-4 rounded-sm shrink-0" />
  }
  switch (item.kind) {
    case 'calculation': return <Calculator size={16} />
    case 'ask': return <Sparkles size={16} />
    case 'tab':
      return <Layers className="w-3.5 h-3.5 text-[var(--tint)] shrink-0" />
    case 'bookmark':
      return <Star className="w-3.5 h-3.5 text-amber-400 fill-amber-400 shrink-0" />
    case 'history':
      return <History className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" />
    case 'internal':
      return <Sparkles className="w-3.5 h-3.5 text-[var(--tint)] shrink-0" />
    case 'url':
      return <Globe className="w-3.5 h-3.5 text-[var(--tint)] shrink-0" />
    default:
      return <Search className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" />
  }
}

/**
 * #1 Non-Modal Liquid Glass Omnibox Autocomplete Dropdown
 * (Never steals focus from the TopBar URL input!)
 */
export function OmniboxSuggestView({
  query,
  items,
  selectedIndex
}: {
  query: string
  items: OmniboxSuggestion[]
  selectedIndex: number
}): React.JSX.Element {
  return (
    <motion.div
      initial={{ opacity: 0, y: -6, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 0.14, ease: [0.22, 1, 0.36, 1] }}
      className="w-full h-full rounded-[18px] liquid-glass-strong p-1.5 overflow-y-auto select-none"
    >
      <div>
        {items.map((item, idx) => {
          const active = idx === selectedIndex
          const offset = item.title.toLowerCase().indexOf(query.trim().toLowerCase())
          const end = offset + query.trim().length
          return (
            <React.Fragment key={item.id}>
            {(!idx || category(items[idx - 1]) !== category(item)) && (
              <div className="h-6 flex items-center px-3 text-xs text-[var(--text-muted)]">{category(item)}</div>
            )}
            <button
              ref={node => { if (active) node?.scrollIntoView({ block: 'nearest' }) }}
              type="button"
              onMouseDown={(e) => {
                e.preventDefault()
                window.lucentOverlay.triggerPopoverAction({ type: 'omnibox-select', item })
              }}
              className={`w-full h-[44px] px-2.5 rounded-xl flex items-center gap-2.5 text-left transition cursor-pointer ${
                active
                  ? 'bg-[var(--bg-active)] shadow-sm'
                  : 'hover:bg-[var(--bg-hover)]'
              }`}
            >
              <div className="w-7 h-7 rounded-lg bg-[var(--bg-subtle)] flex items-center justify-center shrink-0">
                {renderSuggestionIcon(item)}
              </div>
              <div className="flex-1 min-w-0">
                <div className="text-[12.5px] font-medium text-[var(--text-primary)] truncate">
                  {item.kind === 'calculation' ? <b className="text-lg tabular-nums">{item.title}</b> :
                    offset < 0 || !query.trim() ? item.title : <>{item.title.slice(0, offset)}
                      <b className="text-[var(--tint)]">{item.title.slice(offset, end)}</b>{item.title.slice(end)}</>}
                </div>
                {item.subtitle && item.kind !== 'calculation' && (
                  <div className="text-[10.5px] text-[var(--text-muted)] truncate">
                    {item.subtitle}
                  </div>
                )}
              </div>
              {item.kind === 'calculation' ? <span className="text-xs text-[var(--text-secondary)]">复制结果 ↵</span> :
                item.kind === 'tab' ? (
                <span className="px-2 py-0.5 rounded-full bg-[var(--tint-soft)] text-[var(--tint)] text-[10px] font-semibold shrink-0">
                  切换标签
                </span>
              ) : active ? (
                <CornerDownLeft className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" />
              ) : null}
            </button>
            </React.Fragment>
          )
        })}
      </div>
    </motion.div>
  )
}

const PERM_META: Array<{
  id: SitePermissionType
  label: string
  icon: React.ReactNode
}> = [
  { id: 'camera', label: '摄像头', icon: <Camera className="w-3.5 h-3.5" /> },
  { id: 'microphone', label: '麦克风', icon: <Mic className="w-3.5 h-3.5" /> },
  { id: 'notifications', label: '桌面通知', icon: <Bell className="w-3.5 h-3.5" /> },
  { id: 'geolocation', label: '地理位置', icon: <MapPin className="w-3.5 h-3.5" /> },
  { id: 'clipboard', label: '剪贴板读取', icon: <Clipboard className="w-3.5 h-3.5" /> },
  { id: 'popups', label: '弹出窗口', icon: <ExternalLink className="w-3.5 h-3.5" /> }
]

/**
 * #6 Site Info & Per-Origin Permissions Popover (anchored to URL bar Lock icon)
 */
export function SiteInfoPopoverView({
  anchorX,
  anchorY,
  viewportWidth,
  site
}: {
  anchorX: number
  anchorY: number
  viewportWidth: number
  site: SiteInfoSnapshot
}): React.JSX.Element {
  const width = 342
  const vw = viewportWidth || window.innerWidth || 1440
  const left = Math.max(12, Math.min(vw - width - 12, anchorX - 24))
  const top = Math.max(54, anchorY + 6)

  const decisions: Array<{ id: SitePermissionDecision; label: string }> = [
    { id: 'ask', label: '询问' },
    { id: 'allow', label: '允许' },
    { id: 'block', label: '禁止' }
  ]

  return (
    <ModalBackdrop>
      <motion.div
        initial={{ opacity: 0, scale: 0.94, y: -8 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ type: 'spring', stiffness: 520, damping: 34 }}
        style={{ left, top, width }}
        className="fixed rounded-[18px] liquid-glass-strong overflow-hidden flex flex-col"
      >
        {/* Connection Security Header */}
        <div className="px-3.5 py-3 border-b border-[var(--border-hairline)] flex items-start justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                site.isSecure
                  ? 'bg-emerald-500/15 text-emerald-600'
                  : 'bg-amber-500/15 text-amber-600'
              }`}
            >
              {site.isInternal ? (
                <ShieldCheck className="w-4 h-4" />
              ) : site.isSecure ? (
                <Lock className="w-4 h-4" />
              ) : (
                <ShieldAlert className="w-4 h-4" />
              )}
            </div>
            <div className="min-w-0">
              <div className="text-[13px] font-semibold text-[var(--text-primary)] truncate">
                {site.isInternal
                  ? 'Lucent 安全内置页面'
                  : site.isSecure
                    ? 'HTTPS 安全加密连接'
                    : 'HTTP 不安全连接'}
              </div>
              <div className="text-[11px] text-[var(--text-muted)] truncate">{site.host}</div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => window.lucentOverlay.dismiss()}
            className="w-6 h-6 rounded-full hover:bg-[var(--bg-hover)] flex items-center justify-center text-[var(--text-muted)] cursor-pointer shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        {!site.isInternal && site.origin ? (
          <div className="p-3 space-y-3 max-h-[420px] overflow-y-auto">
            {/* Cookie & Storage Control */}
            <div className="px-3 py-2.5 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-[12px] text-[var(--text-primary)]">
                <Cookie className="w-3.5 h-3.5 text-[var(--tint)]" />
                <span>
                  Cookie 与站点数据{' '}
                  <span className="text-[var(--text-muted)] tabular-nums">
                    ({site.cookieCount} 项)
                  </span>
                </span>
              </div>
              <button
                type="button"
                onClick={() =>
                  window.lucentOverlay.triggerPopoverAction({
                    type: 'site-clear-data',
                    origin: site.origin
                  })
                }
                className="h-6 px-2.5 rounded-full bg-rose-500/12 hover:bg-rose-500/20 text-rose-500 text-[11px] font-medium flex items-center gap-1 cursor-pointer transition"
              >
                <Trash2 className="w-3 h-3" />
                <span>清除</span>
              </button>
            </div>

            {/* Per-Site Permissions Matrix */}
            <div className="space-y-1.5">
              <div className="px-1 text-[10.5px] font-semibold text-[var(--text-muted)]">
                站点权限控制
              </div>
              {PERM_META.map((perm) => {
                const cur = site.permissions[perm.id] ?? 'ask'
                return (
                  <div
                    key={perm.id}
                    className="px-2.5 py-2 rounded-xl bg-[var(--bg-subtle)]/75 flex items-center justify-between gap-2"
                  >
                    <span className="flex items-center gap-2 text-[12px] text-[var(--text-primary)]">
                      <span className="text-[var(--text-secondary)]">{perm.icon}</span>
                      <span>{perm.label}</span>
                    </span>
                    <div className="flex items-center gap-0.5 p-0.5 rounded-lg bg-[var(--bg-hover)]">
                      {decisions.map((d) => (
                        <button
                          key={d.id}
                          type="button"
                          onClick={() =>
                            window.lucentOverlay.triggerPopoverAction({
                              type: 'site-permission-set',
                              origin: site.origin,
                              permission: perm.id,
                              decision: d.id
                            })
                          }
                          className={`h-5 px-2 rounded-md text-[10.5px] font-medium cursor-pointer transition ${
                            cur === d.id
                              ? d.id === 'allow'
                                ? 'bg-emerald-500 text-white'
                                : d.id === 'block'
                                  ? 'bg-rose-500 text-white'
                                  : 'bg-[var(--bg-active)] text-[var(--text-primary)] shadow-xs'
                              : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                          }`}
                        >
                          {d.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        ) : (
          <div className="p-4 text-[12px] text-[var(--text-muted)] leading-relaxed">
            这是 Lucent 浏览器内置界面，全部数据在本地安全运行，不经过外部服务器。
          </div>
        )}
      </motion.div>
    </ModalBackdrop>
  )
}

/**
 * #6 Non-Modal Live Website Permission Request Prompt
 */
export function PermissionPromptView({
  request
}: {
  request: PendingPermissionRequest
}): React.JSX.Element {
  return (
    <motion.div
      initial={{ opacity: 0, y: -10, scale: 0.95 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ type: 'spring', stiffness: 500, damping: 34 }}
      className="w-full h-full rounded-[18px] liquid-glass-strong p-3.5 flex flex-col justify-between gap-2.5 select-none"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-[var(--tint-soft)] text-[var(--tint)] flex items-center justify-center shrink-0">
            <ShieldCheck className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="text-[12.5px] font-semibold text-[var(--text-primary)] truncate">
              {request.host} 请求权限
            </div>
            <div className="text-[11.5px] text-[var(--text-secondary)]">
              该网站想要访问你的「{request.label}」
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={() =>
            window.lucentOverlay.triggerPopoverAction({
              type: 'permission-respond',
              requestId: request.requestId,
              decision: 'block'
            })
          }
          className="w-6 h-6 rounded-full hover:bg-[var(--bg-hover)] flex items-center justify-center text-[var(--text-muted)] cursor-pointer shrink-0"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={() =>
            window.lucentOverlay.triggerPopoverAction({
              type: 'permission-respond',
              requestId: request.requestId,
              decision: 'allow'
            })
          }
          className="flex-1 h-8 rounded-xl lucent-cta text-[11.5px] font-medium cursor-pointer"
        >
          始终允许
        </button>
        <button
          type="button"
          onClick={() =>
            window.lucentOverlay.triggerPopoverAction({
              type: 'permission-respond',
              requestId: request.requestId,
              decision: 'allow-once'
            })
          }
          className="h-8 px-2.5 rounded-xl bg-[var(--bg-subtle)] hover:bg-[var(--bg-hover)] text-[11.5px] text-[var(--text-primary)] cursor-pointer transition"
        >
          仅此次
        </button>
        <button
          type="button"
          onClick={() =>
            window.lucentOverlay.triggerPopoverAction({
              type: 'permission-respond',
              requestId: request.requestId,
              decision: 'block'
            })
          }
          className="h-8 px-2.5 rounded-xl bg-rose-500/12 hover:bg-rose-500/20 text-[11.5px] text-rose-500 font-medium cursor-pointer transition"
        >
          拒绝
        </button>
      </div>
    </motion.div>
  )
}

/**
 * #8 Global Media Control Center & Picture-in-Picture (PiP) Popover
 */
export function MediaPopoverView({
  anchorX,
  anchorY,
  viewportWidth,
  items,
  activeTabIsWeb,
  activeTabId
}: {
  anchorX: number
  anchorY: number
  viewportWidth: number
  items: MediaTabItem[]
  activeTabIsWeb: boolean
  activeTabId: string | null
}): React.JSX.Element {
  const width = 340
  const vw = viewportWidth || window.innerWidth || 1440
  const left = Math.max(12, Math.min(vw - width - 12, anchorX - width + 32))
  const top = Math.max(54, anchorY + 6)

  return (
    <ModalBackdrop>
      <motion.div
        initial={{ opacity: 0, scale: 0.94, y: -8 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ type: 'spring', stiffness: 520, damping: 34 }}
        style={{ left, top, width }}
        className="fixed rounded-[18px] liquid-glass-strong overflow-hidden flex flex-col"
      >
        <div className="px-3.5 py-2.5 border-b border-[var(--border-hairline)] flex items-center justify-between">
          <span className="text-[12.5px] font-semibold text-[var(--text-primary)] flex items-center gap-2">
            <Music2 className="w-3.5 h-3.5 text-[var(--tint)]" />
            <span>全局媒体控制 & 画中画</span>
          </span>
          <button
            type="button"
            onClick={() => window.lucentOverlay.dismiss()}
            className="w-6 h-6 rounded-full hover:bg-[var(--bg-hover)] flex items-center justify-center text-[var(--text-muted)] cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="p-2.5 space-y-2 max-h-[360px] overflow-y-auto">
          {items.length > 0 ? (
            items.map((m) => (
              <div
                key={m.tabId}
                className="p-2.5 rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] space-y-2"
              >
                <div
                  onClick={() =>
                    window.lucentOverlay.triggerPopoverAction({
                      type: 'media-focus-tab',
                      tabId: m.tabId
                    })
                  }
                  className="flex items-center gap-2.5 cursor-pointer"
                >
                  <div className="w-8 h-8 rounded-xl bg-[var(--tint-soft)] text-[var(--tint)] flex items-center justify-center shrink-0">
                    {m.favicon ? (
                      <img src={m.favicon} alt="" className="w-4 h-4 rounded-sm" />
                    ) : (
                      <Music2 className="w-4 h-4" />
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="text-[12.5px] font-semibold text-[var(--text-primary)] truncate">
                      {m.title}
                    </div>
                    <div className="text-[10.5px] text-[var(--text-muted)] truncate">
                      {m.isMuted ? '已静音' : m.isAudible ? '正在播放音频/视频' : '媒体就绪'}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      window.lucentOverlay.triggerPopoverAction({
                        type: 'media-toggle-play',
                        tabId: m.tabId
                      })
                    }
                    className="flex-1 h-7 rounded-lg bg-[var(--bg-active)] hover:opacity-90 text-[11.5px] font-medium text-[var(--text-primary)] flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <Play className="w-3 h-3" />
                    <span>播放/暂停</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      window.lucentOverlay.triggerPopoverAction({
                        type: 'media-toggle-mute',
                        tabId: m.tabId
                      })
                    }
                    className="h-7 px-2.5 rounded-lg bg-[var(--bg-active)] hover:opacity-90 text-[11.5px] text-[var(--text-primary)] flex items-center gap-1 cursor-pointer"
                  >
                    {m.isMuted ? (
                      <VolumeX className="w-3.5 h-3.5 text-rose-500" />
                    ) : (
                      <Volume2 className="w-3.5 h-3.5 text-[var(--tint)]" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      window.lucentOverlay.triggerPopoverAction({
                        type: 'media-toggle-pip',
                        tabId: m.tabId
                      })
                    }
                    title="弹出画中画小窗"
                    className="h-7 px-2.5 rounded-lg lucent-cta text-[11px] font-medium flex items-center gap-1 cursor-pointer"
                  >
                    <PictureInPicture2 className="w-3.5 h-3.5" />
                    <span>画中画</span>
                  </button>
                </div>
              </div>
            ))
          ) : (
            <div className="py-4 px-2 text-center space-y-2">
              <Music2 className="w-7 h-7 mx-auto text-[var(--text-muted)] opacity-35" />
              <div className="text-[12px] text-[var(--text-secondary)]">当前没有正在播放声音的标签</div>
            </div>
          )}

          {activeTabIsWeb && activeTabId && (
            <button
              type="button"
              onClick={() =>
                window.lucentOverlay.triggerPopoverAction({
                  type: 'media-toggle-pip',
                  tabId: activeTabId
                })
              }
              className="w-full h-9 px-3 rounded-xl bg-[var(--bg-subtle)] hover:bg-[var(--bg-active)] border border-[var(--border-hairline)] flex items-center justify-center gap-2 text-[12px] font-medium text-[var(--text-primary)] cursor-pointer transition"
            >
              <PictureInPicture2 className="w-3.5 h-3.5 text-[var(--tint)]" />
              <span>将当前页面视频切换为画中画 (PiP)</span>
            </button>
          )}
        </div>
      </motion.div>
    </ModalBackdrop>
  )
}
