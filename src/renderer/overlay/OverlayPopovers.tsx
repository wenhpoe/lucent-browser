import React, { useEffect, useMemo, useRef, useState } from 'react'
import { motion } from 'framer-motion'
import { BookmarkEditor } from './BookmarkEditor'
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  BookOpen,
  Check,
  CheckCircle2,
  Clipboard,
  Cloud,
  Pencil,
  Code2,
  Columns2,
  Command,
  Copy,
  Download,
  ExternalLink,
  FileDown,
  Folder,
  FolderOpen,
  FolderPlus,
  Gauge,
  Globe,
  History,
  Image,
  KeyRound,
  Languages,
  Layers,
  Link2,
  Maximize,
  Minus,
  Moon,
  MousePointerClick,
  Pause,
  Pin,
  Play,
  Plus,
  Power,
  Printer,
  Puzzle,
  Radar,
  Redo2,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Scissors,
  Search,
  Settings,
  SlidersHorizontal,
  Sparkles,
  SquareCheck,
  Star,
  Trash2,
  Undo2,
  Ungroup,
  Volume2,
  VolumeX,
  X,
  XCircle,
  Zap
} from 'lucide-react'
import type {
  BookmarkItem,
  ContextMenuIconId,
  ContextMenuItem,
  DevToolsDockMode,
  DownloadItemInfo,
  HistoryItem,
  MemoryMetricsSnapshot
} from '@shared/types'

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB']
  let val = bytes
  let idx = 0
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024
    idx++
  }
  return `${val.toFixed(idx === 0 ? 0 : 1)} ${units[idx]}`
}

function formatRelativeTime(ts: number): string {
  const diff = Math.max(0, Date.now() - ts)
  const mins = Math.floor(diff / 60000)
  if (mins < 1) return '刚刚'
  if (mins < 60) return `${mins} 分钟前`
  const hours = Math.floor(mins / 60)
  if (hours < 24) return `${hours} 小时前`
  const days = Math.floor(hours / 24)
  return `${days} 天前`
}

function getShortHost(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return url
  }
}

function renderContextIcon(icon?: ContextMenuIconId): React.ReactNode {
  const cls = 'w-3.5 h-3.5 shrink-0'
  switch (icon) {
    case 'plus':
      return <Plus className={cls} />
    case 'reload':
      return <RotateCw className={cls} />
    case 'copy':
      return <Copy className={cls} />
    case 'pin':
      return <Pin className={cls} />
    case 'mute':
      return <VolumeX className={cls} />
    case 'unmute':
      return <Volume2 className={cls} />
    case 'link':
      return <Link2 className={cls} />
    case 'radar':
      return <Radar className={cls} />
    case 'code':
      return <Code2 className={cls} />
    case 'close':
      return <X className={cls} />
    case 'close-others':
      return <Layers className={cls} />
    case 'close-right':
      return <ArrowRight className={cls} />
    case 'reopen':
      return <RotateCcw className={cls} />
    case 'external':
      return <ExternalLink className={cls} />
    case 'image':
      return <Image className={cls} />
    case 'download':
      return <Download className={cls} />
    case 'sparkles':
      return <Sparkles className={cls} />
    case 'search':
      return <Search className={cls} />
    case 'undo':
      return <Undo2 className={cls} />
    case 'redo':
      return <Redo2 className={cls} />
    case 'scissors':
      return <Scissors className={cls} />
    case 'clipboard':
      return <Clipboard className={cls} />
    case 'select-all':
      return <SquareCheck className={cls} />
    case 'back':
      return <ArrowLeft className={cls} />
    case 'forward':
      return <ArrowRight className={cls} />
    case 'printer':
      return <Printer className={cls} />
    case 'inspect':
      return <MousePointerClick className={cls} />
    case 'star':
      return <Star className={cls} />
    case 'moon':
      return <Moon className={cls} />
    case 'zap':
      return <Zap className={cls} />
    case 'folder-plus':
      return <FolderPlus className={cls} />
    case 'folder':
      return <Folder className={cls} />
    case 'ungroup':
      return <Ungroup className={cls} />
    default:
      return null
  }
}

export function ModalBackdrop({
  dim = false,
  children
}: {
  dim?: boolean
  children: React.ReactNode
}): React.JSX.Element {
  const panel = useRef<HTMLDivElement>(null)
  const dismiss = React.useCallback(() => {
    const root = panel.current
    if (!root || root.inert) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches ||
        document.documentElement.dataset.graphicsTier === 'software') return window.lucentOverlay.dismiss()
    root.inert = true
    const animation = root.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 115, fill: 'forwards' })
    animation.onfinish = () => {
      if (panel.current === root) window.lucentOverlay.dismiss()
    }
  }, [])
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        dismiss()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  return (
    <div ref={panel}
      onMouseDown={e => {
        if (e.target === e.currentTarget) dismiss()
      }}
      onContextMenu={e => {
        e.preventDefault()
        if (e.target === e.currentTarget) dismiss()
      }}
      className={`fixed inset-0 overflow-hidden select-none ${dim ? 'bg-black/15' : 'bg-transparent'}`}
    >
      {children}
    </div>
  )
}

/**
 * Built-in Liquid Glass Context Menu replacing OS-native Win32 gray menus.
 */
export function ContextMenuView({
  menuId,
  x,
  y,
  viewportWidth,
  viewportHeight,
  title,
  items
}: {
  menuId: string
  x: number
  y: number
  viewportWidth: number
  viewportHeight: number
  title?: string
  items: ContextMenuItem[]
}): React.JSX.Element {
  const menuRef = useRef<HTMLDivElement>(null)
  const vw = viewportWidth || window.innerWidth || 1440
  const vh = viewportHeight || window.innerHeight || 900
  const [pos, setPos] = useState(() => ({
    left: Math.max(12, Math.min(vw - 296 - 12, x)),
    top: Math.max(12, Math.min(vh - Math.min(480, items.length * 32 + 24) - 12, y))
  }))
  const [hoveredId, setHoveredId] = useState<string | null>(null)

  const enabledItems = useMemo(
    () => items.filter((i) => i.type !== 'separator' && !i.disabled),
    [items]
  )

  useEffect(() => {
    setHoveredId(null)
    const measure = (): void => {
      const rect = menuRef.current?.getBoundingClientRect()
      const w = rect?.width || 296
      const h = rect?.height || Math.min(480, items.length * 32 + 24)
      const margin = 12
      const left = Math.max(margin, Math.min(vw - w - margin, x))
      const top = Math.max(margin, Math.min(vh - h - margin, y))
      setPos({ left, top })
    }
    measure()
    const raf = requestAnimationFrame(measure)
    return () => cancelAnimationFrame(raf)
  }, [menuId, x, y, vw, vh, items.length])

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (enabledItems.length === 0) return
      if (e.key === 'ArrowDown') {
        e.preventDefault()
        const idx = enabledItems.findIndex((i) => i.id === hoveredId)
        setHoveredId(enabledItems[(idx + 1) % enabledItems.length].id)
      } else if (e.key === 'ArrowUp') {
        e.preventDefault()
        const idx = enabledItems.findIndex((i) => i.id === hoveredId)
        const nextIdx = idx <= 0 ? enabledItems.length - 1 : idx - 1
        setHoveredId(enabledItems[nextIdx].id)
      } else if (e.key === 'Enter' && hoveredId) {
        e.preventDefault()
        window.lucentOverlay.selectContextMenuItem(menuId, hoveredId)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [enabledItems, hoveredId, menuId])

  return (
    <ModalBackdrop>
      <motion.div
        ref={menuRef}
        key={menuId}
        initial={{ opacity: 0, scale: 0.94, y: -4 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ type: 'spring', stiffness: 560, damping: 36 }}
        style={{ left: pos.left, top: pos.top }}
        className="fixed w-[296px] max-h-[calc(100vh-24px)] overflow-y-auto rounded-[16px] liquid-glass-strong p-1.5"
      >
        {title && (
          <div className="px-2.5 pt-1 pb-1.5 mb-1 border-b border-[var(--border-hairline)] text-[10.5px] font-medium text-[var(--text-muted)] truncate">
            {title}
          </div>
        )}

        <div className="space-y-0.5">
          {items.map((item) => {
            if (item.type === 'separator') {
              return <div key={item.id} className="my-1 mx-2 h-[1px] bg-[var(--border-hairline)]" />
            }
            const isHovered = hoveredId === item.id && !item.disabled
            return (
              <button
                key={item.id}
                type="button"
                disabled={item.disabled}
                onMouseEnter={() => {
                  if (!item.disabled) setHoveredId(item.id)
                }}
                onMouseLeave={() => {
                  if (hoveredId === item.id) setHoveredId(null)
                }}
                onClick={() => {
                  if (!item.disabled) {
                    window.lucentOverlay.selectContextMenuItem(menuId, item.id)
                  }
                }}
                className={`menu-item relative w-full h-[31px] px-2.5 rounded-[10px] flex items-center justify-between gap-2 text-left transition ${
                  item.disabled
                    ? 'opacity-35 cursor-default'
                    : 'cursor-pointer'
                }`}
              >
                {isHovered && (
                  <motion.span
                    layoutId="ctxHoverPill"
                    transition={{ type: 'spring', stiffness: 560, damping: 38 }}
                    style={{ boxShadow: 'var(--shadow-tab)' }}
                    className={`absolute inset-0 rounded-[10px] ${
                      item.danger
                        ? 'bg-rose-500/15'
                        : item.accent
                          ? 'bg-[var(--tint-soft)]'
                          : 'bg-[var(--bg-active)]'
                    }`}
                  />
                )}

                <span
                  className={`relative z-10 flex items-center gap-2 min-w-0 text-[12.5px] ${
                    item.danger && isHovered
                      ? 'text-rose-500 font-medium'
                      : item.accent
                        ? 'text-[var(--tint)] font-medium'
                        : 'text-[var(--text-primary)]'
                  }`}
                >
                  <span className="opacity-80">{renderContextIcon(item.icon)}</span>
                  <span className="truncate">{item.label}</span>
                </span>

                <span className="relative z-10 flex items-center gap-1 shrink-0">
                  {item.checked && <Check className="w-3 h-3 text-[var(--tint)]" />}
                  {item.shortcut && (
                    <span className="text-[10px] text-[var(--text-muted)] font-mono">
                      {item.shortcut}
                    </span>
                  )}
                </span>
              </button>
            )
          })}
        </div>
      </motion.div>
    </ModalBackdrop>
  )
}

/**
 * Built-in Liquid Glass Browser App Menu (replaces native Win32 '···' menu).
 */
export function AppMenuView({
  anchorX,
  anchorY,
  viewportWidth,
  isWeb,
  readingHost,
  readingEnabled,
  zoomPct,
  isBookmarked,
  isFullScreen,
  xRayEnabled,
  canReopenClosedTab,
  devtoolsOpen,
  devtoolsDock,
  activeDownloadsCount
}: {
  anchorX: number
  anchorY: number
  viewportWidth: number
  isWeb: boolean
  readingHost?: string
  readingEnabled?: boolean
  zoomPct: number
  isBookmarked: boolean
  isFullScreen: boolean
  xRayEnabled: boolean
  canReopenClosedTab: boolean
  devtoolsOpen: boolean
  devtoolsDock: DevToolsDockMode
  activeDownloadsCount: number
}): React.JSX.Element {
  const width = 292
  const vw = viewportWidth || window.innerWidth || 1440
  const left = Math.max(12, Math.min(vw - width - 12, anchorX - width + 22))
  const top = Math.max(54, anchorY + 6)

  const rowCls =
    'w-full h-[32px] px-2.5 rounded-[10px] flex items-center justify-between gap-2 text-[12.5px] text-[var(--text-primary)] hover:bg-[var(--bg-active)] disabled:opacity-35 disabled:hover:bg-transparent transition cursor-pointer disabled:cursor-default'

  return (
    <ModalBackdrop>
      <motion.div
        initial={{ opacity: 0, scale: 0.94, y: -8 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ type: 'spring', stiffness: 520, damping: 34 }}
        style={{ left, top, width }}
        className="fixed rounded-[18px] liquid-glass-strong p-2.5 space-y-2 max-h-[calc(100vh-76px)] overflow-y-auto"
      >
        {readingHost && <>
          <button className={rowCls} onClick={() => window.lucentOverlay.triggerPopoverAction({ type: 'copy-current-url' })}>
            <span className="flex items-center gap-2"><Link2 size={14} />复制网址</span>
          </button>
          <button className={rowCls} role="switch" aria-checked={!!readingEnabled}
            onClick={() => window.lucentOverlay.triggerPopoverAction({ type: 'toggle-immersive', host: readingHost })}>
            <span className="flex items-center gap-2"><BookOpen size={14} />本站沉浸阅读</span>
            <span className="text-[var(--tint)]">{readingEnabled ? '已开启' : '关闭'}</span>
          </button>
          <p className="text-xs text-[var(--text-secondary)] px-2.5 pb-1 leading-relaxed break-all">
            {readingHost} · 下滚收起工具栏，上滚或移到顶部唤回。
          </p>
        </>}
        <button type="button" className={rowCls} onClick={() => window.lucentOverlay.executeCommand({ type: 'toggle-sidebar' })}>
          <span>AI 侧栏与任务</span><kbd>Ctrl+B</kbd>
        </button>
        <button type="button" className={rowCls}
          onClick={() => window.lucentOverlay.executeCommand({ type: 'new-tab', url: 'lucent://settings#mcp' })}>
          MCP 连接诊断中心
        </button>
        <div className="grid grid-cols-4 gap-1.5">
          <button
            type="button"
            onClick={() => window.lucentOverlay.triggerPopoverAction({ type: 'history-open-page' })}
            className="flex flex-col items-center justify-center gap-1 py-2.5 rounded-xl bg-[var(--bg-subtle)] hover:bg-[var(--bg-active)] border border-[var(--border-hairline)] transition cursor-pointer"
          >
            <History className="w-4 h-4 text-[var(--text-primary)]" />
            <span className="text-[10.5px] font-medium text-[var(--text-primary)]">历史</span>
          </button>
          <button
            type="button"
            onClick={() =>
              window.lucentOverlay.triggerPopoverAction({ type: 'bookmark-open-page' })
            }
            className="flex flex-col items-center justify-center gap-1 py-2.5 rounded-xl bg-[var(--bg-subtle)] hover:bg-[var(--bg-active)] border border-[var(--border-hairline)] transition cursor-pointer"
          >
            <Bookmark className="w-4 h-4 text-[var(--text-primary)]" />
            <span className="text-[10.5px] font-medium text-[var(--text-primary)]">书签</span>
          </button>
          <button
            type="button"
            onClick={() =>
              window.lucentOverlay.triggerPopoverAction({ type: 'download-open-page' })
            }
            className="relative flex flex-col items-center justify-center gap-1 py-2.5 rounded-xl bg-[var(--bg-subtle)] hover:bg-[var(--bg-active)] border border-[var(--border-hairline)] transition cursor-pointer"
          >
            <Download className="w-4 h-4 text-[var(--text-primary)]" />
            <span className="text-[10.5px] font-medium text-[var(--text-primary)]">下载</span>
            {activeDownloadsCount > 0 && (
              <span className="absolute top-1 right-1 px-1 rounded-full bg-[var(--tint)] text-white text-[9px] font-semibold">
                {activeDownloadsCount}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() =>
              window.lucentOverlay.triggerPopoverAction({ type: 'passwords-open-page' })
            }
            className="flex flex-col items-center justify-center gap-1 py-2.5 rounded-xl bg-[var(--bg-subtle)] hover:bg-[var(--bg-active)] border border-[var(--border-hairline)] transition cursor-pointer"
          >
            <KeyRound className="w-4 h-4 text-[var(--text-primary)]" />
            <span className="text-[10.5px] font-medium text-[var(--text-primary)]">密码库</span>
          </button>
        </div>

        {/* Inline Zoom Stepper */}
        <div className="px-2.5 py-1.5 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] flex items-center justify-between">
          <span className="text-[12px] text-[var(--text-secondary)]">页面缩放</span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={!isWeb}
              onClick={() =>
                window.lucentOverlay.triggerPopoverAction({ type: 'zoom', direction: 'out' })
              }
              className="w-6 h-6 rounded-lg bg-[var(--bg-active)] hover:opacity-85 disabled:opacity-35 flex items-center justify-center text-[var(--text-primary)] cursor-pointer"
            >
              <Minus className="w-3 h-3" />
            </button>
            <button
              type="button"
              disabled={!isWeb}
              onClick={() =>
                window.lucentOverlay.triggerPopoverAction({ type: 'zoom', direction: 'reset' })
              }
              title="重置缩放"
              className="min-w-[46px] h-6 px-1.5 rounded-lg hover:bg-[var(--bg-active)] text-[11.5px] font-semibold tabular-nums text-[var(--text-primary)] cursor-pointer disabled:opacity-40"
            >
              {zoomPct}%
            </button>
            <button
              type="button"
              disabled={!isWeb}
              onClick={() =>
                window.lucentOverlay.triggerPopoverAction({ type: 'zoom', direction: 'in' })
              }
              className="w-6 h-6 rounded-lg bg-[var(--bg-active)] hover:opacity-85 disabled:opacity-35 flex items-center justify-center text-[var(--text-primary)] cursor-pointer"
            >
              <Plus className="w-3 h-3" />
            </button>
          </div>
        </div>

        <div className="space-y-0.5">
          <button
            type="button"
            onClick={() => window.lucentOverlay.executeCommand({ type: 'new-tab' })}
            className={rowCls}
          >
            <span className="flex items-center gap-2">
              <Plus className="w-3.5 h-3.5 opacity-80" />
              新建标签页
            </span>
            <span className="text-[10px] text-[var(--text-muted)] font-mono">Ctrl+T</span>
          </button>
          <button
            type="button"
            onClick={() =>
              window.lucentOverlay.triggerPopoverAction({ type: 'window-new', incognito: false })
            }
            className={rowCls}
          >
            <span className="flex items-center gap-2">
              <ExternalLink className="w-3.5 h-3.5 opacity-80" />
              新建独立窗口
            </span>
            <span className="text-[10px] text-[var(--text-muted)] font-mono">Ctrl+N</span>
          </button>
          <button
            type="button"
            onClick={() =>
              window.lucentOverlay.triggerPopoverAction({ type: 'window-new', incognito: true })
            }
            className={rowCls}
          >
            <span className="flex items-center gap-2 text-violet-500 font-medium">
              <Moon className="w-3.5 h-3.5" />
              新建无痕窗口
            </span>
            <span className="text-[10px] text-[var(--text-muted)] font-mono">Ctrl+Shift+N</span>
          </button>
          <button
            type="button"
            onClick={() =>
              window.lucentOverlay.triggerPopoverAction({ type: 'bookmarks-bar-toggle' })
            }
            className={rowCls}
          >
            <span className="flex items-center gap-2">
              <Bookmark className="w-3.5 h-3.5 opacity-80" />
              显示 / 隐藏书签栏
            </span>
            <span className="text-[10px] text-[var(--text-muted)] font-mono">Ctrl+Shift+B</span>
          </button>
          <button
            type="button"
            onClick={() =>
              window.lucentOverlay.triggerPopoverAction({ type: 'extensions-open-page' })
            }
            className={rowCls}
          >
            <span className="flex items-center gap-2">
              <Puzzle className="w-3.5 h-3.5 opacity-80" />
              Chrome 扩展程序
            </span>
          </button>
          <button
            type="button"
            disabled={!isWeb}
            onClick={() => window.lucentOverlay.triggerPopoverAction({ type: 'page-save-as' })}
            className={rowCls}
          >
            <span className="flex items-center gap-2">
              <FileDown className="w-3.5 h-3.5 opacity-80" />
              网页另存为 / 导出 PDF
            </span>
            <span className="text-[10px] text-[var(--text-muted)] font-mono">Ctrl+S</span>
          </button>
          <button
            type="button"
            disabled={!isWeb}
            onClick={() => window.lucentOverlay.triggerPopoverAction({ type: 'page-view-source' })}
            className={rowCls}
          >
            <span className="flex items-center gap-2">
              <Code2 className="w-3.5 h-3.5 opacity-80" />
              查看网页源代码
            </span>
            <span className="text-[10px] text-[var(--text-muted)] font-mono">Ctrl+U</span>
          </button>
          <button
            type="button"
            disabled={!canReopenClosedTab}
            onClick={() => window.lucentOverlay.executeCommand({ type: 'reopen-closed-tab' })}
            className={rowCls}
          >
            <span className="flex items-center gap-2">
              <RotateCcw className="w-3.5 h-3.5 opacity-80" />
              恢复已关闭标签页
            </span>
            <span className="text-[10px] text-[var(--text-muted)] font-mono">Ctrl+Shift+T</span>
          </button>
          <button
            type="button"
            disabled={!isWeb}
            onClick={() => window.lucentOverlay.executeCommand({ type: 'toggle-bookmark' })}
            className={rowCls}
          >
            <span className="flex items-center gap-2">
              <Star
                className={`w-3.5 h-3.5 ${isBookmarked ? 'fill-amber-400 text-amber-400' : 'opacity-80'}`}
              />
              {isBookmarked ? '取消收藏当前网页' : '收藏当前网页'}
            </span>
            <span className="text-[10px] text-[var(--text-muted)] font-mono">Ctrl+D</span>
          </button>
        </div>

        <div className="h-[1px] bg-[var(--border-hairline)] mx-1" />

        <div className="space-y-0.5">
          <button
            type="button"
            disabled={!isWeb}
            onClick={() => window.lucentOverlay.executeCommand({ type: 'open-find' })}
            className={rowCls}
          >
            <span className="flex items-center gap-2">
              <Search className="w-3.5 h-3.5 opacity-80" />
              在网页中查找...
            </span>
            <span className="text-[10px] text-[var(--text-muted)] font-mono">Ctrl+F</span>
          </button>
          <button
            type="button"
            disabled={!isWeb}
            onClick={() => window.lucentOverlay.triggerPopoverAction({ type: 'print' })}
            className={rowCls}
          >
            <span className="flex items-center gap-2">
              <Printer className="w-3.5 h-3.5 opacity-80" />
              打印当前网页...
            </span>
            <span className="text-[10px] text-[var(--text-muted)] font-mono">Ctrl+P</span>
          </button>
          <button
            type="button"
            onClick={() => window.lucentOverlay.triggerPopoverAction({ type: 'fullscreen' })}
            className={rowCls}
          >
            <span className="flex items-center gap-2">
              <Maximize className="w-3.5 h-3.5 opacity-80" />
              {isFullScreen ? '退出全屏' : '进入全屏'}
            </span>
            <span className="text-[10px] text-[var(--text-muted)] font-mono">F11</span>
          </button>
        </div>

        <div className="h-[1px] bg-[var(--border-hairline)] mx-1" />

        {/* Quick Page Power Tools (Reader / Translate / Split / X-Ray) */}
        {isWeb && (
          <div className="grid grid-cols-4 gap-1 px-1">
            <button
              type="button"
              onClick={() => window.lucentOverlay.triggerPopoverAction({ type: 'toggle-reader' })}
              title="沉浸式护眼阅读模式"
              className="h-11 rounded-xl bg-[var(--bg-subtle)] hover:bg-[var(--bg-hover)] border border-[var(--border-hairline)] flex flex-col items-center justify-center gap-0.5 text-[10.5px] font-medium text-[var(--text-primary)] transition cursor-pointer"
            >
              <BookOpen className="w-3.5 h-3.5 text-[var(--tint)]" />
              <span>阅读</span>
            </button>
            <button
              type="button"
              onClick={() =>
                window.lucentOverlay.triggerPopoverAction({ type: 'toggle-translate' })
              }
              title="沉浸式双语对照翻译"
              className="h-11 rounded-xl bg-[var(--bg-subtle)] hover:bg-[var(--bg-hover)] border border-[var(--border-hairline)] flex flex-col items-center justify-center gap-0.5 text-[10.5px] font-medium text-[var(--text-primary)] transition cursor-pointer"
            >
              <Languages className="w-3.5 h-3.5 text-[var(--tint)]" />
              <span>双语</span>
            </button>
            <button
              type="button"
              onClick={() => window.lucentOverlay.triggerPopoverAction({ type: 'toggle-split' })}
              title="同屏双栏分屏浏览"
              className="h-11 rounded-xl bg-[var(--bg-subtle)] hover:bg-[var(--bg-hover)] border border-[var(--border-hairline)] flex flex-col items-center justify-center gap-0.5 text-[10.5px] font-medium text-[var(--text-primary)] transition cursor-pointer"
            >
              <Columns2 className="w-3.5 h-3.5 text-[var(--tint)]" />
              <span>分屏</span>
            </button>
            <button
              type="button"
              onClick={() => window.lucentOverlay.executeCommand({ type: 'toggle-xray' })}
              title="Network X-Ray 底层 JSON 透视"
              className={`h-11 rounded-xl border flex flex-col items-center justify-center gap-0.5 text-[10.5px] font-medium transition cursor-pointer ${
                xRayEnabled
                  ? 'bg-[var(--tint-soft)] border-[var(--tint-border)] text-[var(--tint)]'
                  : 'bg-[var(--bg-subtle)] hover:bg-[var(--bg-hover)] border-[var(--border-hairline)] text-[var(--text-primary)]'
              }`}
            >
              <Radar className="w-3.5 h-3.5 text-[var(--tint)]" />
              <span>X-Ray</span>
            </button>
          </div>
        )}

        <button type="button" className={rowCls}
          onClick={() => window.lucentOverlay.executeCommand({ type: 'open-power-hub', section: 'tiles' })}>
          <span className="flex items-center gap-2"><SlidersHorizontal size={14} />工具箱与分屏平铺</span>
        </button>
        {/* Chrome Native DevTools Toggle */}
        <button
          type="button"
          onClick={() => window.lucentOverlay.triggerPopoverAction({ type: 'open-devtools' })}
          className={rowCls}
        >
          <span className="flex items-center gap-2">
            <Code2 className={`w-3.5 h-3.5 ${devtoolsOpen ? 'text-[var(--tint)]' : 'opacity-80'}`} />
            {devtoolsOpen ? '关闭开发者工具' : '开发者工具'}
          </span>
          <span className="text-[10px] text-[var(--text-muted)] font-mono">F12</span>
        </button>

        <div className="space-y-0.5">
          <button
            type="button"
            disabled={!isWeb}
            onClick={() => window.lucentOverlay.executeCommand({ type: 'toggle-xray' })}
            className={rowCls}
          >
            <span className="flex items-center gap-2">
              <Radar className={`w-3.5 h-3.5 ${xRayEnabled ? 'text-[var(--tint)]' : 'opacity-80'}`} />
              {xRayEnabled ? '关闭 X-Ray 网络透视' : '开启 X-Ray 网络透视'}
            </span>
          </button>
          <button
            type="button"
            onClick={() => window.lucentOverlay.triggerPopoverAction({ type: 'open-command' })}
            className={rowCls}
          >
            <span className="flex items-center gap-2">
              <Command className="w-3.5 h-3.5 opacity-80" />
              命令面板
            </span>
            <span className="text-[10px] text-[var(--text-muted)] font-mono">Ctrl+K</span>
          </button>
          <button
            type="button"
            onClick={() => window.lucentOverlay.triggerPopoverAction({ type: 'open-memory' })}
            className={rowCls}
          >
            <span className="flex items-center gap-2">
              <Gauge className="w-3.5 h-3.5 opacity-80" />
              性能与内存监控
            </span>
          </button>
          <button
            type="button"
            onClick={() => window.lucentOverlay.triggerPopoverAction({ type: 'open-studio' })}
            className={rowCls}
          >
            <span className="flex items-center gap-2 font-medium">
              <SlidersHorizontal className="w-3.5 h-3.5 text-[var(--tint)]" />
              界面自由拼装工作室
            </span>
            <span className="text-[10px] text-[var(--tint)] font-mono">Ctrl+Shift+U</span>
          </button>
          <button
            type="button"
            onClick={() =>
              window.lucentOverlay.triggerPopoverAction({
                type: 'bookmark-open',
                url: 'lucent://settings?tab=account',
                newTab: true
              })
            }
            className={rowCls}
          >
            <span className="flex items-center gap-2 font-medium">
              <Cloud className="w-3.5 h-3.5 text-[var(--tint)]" />
              GitHub 账号与跨设备同步
            </span>
          </button>
          <button
            type="button"
            onClick={() => window.lucentOverlay.executeCommand({ type: 'open-settings' })}
            className={rowCls}
          >
            <span className="flex items-center gap-2">
              <Settings className="w-3.5 h-3.5 opacity-80" />
              浏览器与模型设置
            </span>
            <span className="text-[10px] text-[var(--text-muted)] font-mono">Ctrl+,</span>
          </button>
        </div>

        <div className="h-[1px] bg-[var(--border-hairline)] mx-1" />

        <button
          type="button"
          onClick={() => window.lucentOverlay.triggerPopoverAction({ type: 'quit-app' })}
          className="w-full h-8 px-2.5 rounded-lg flex items-center justify-between text-[12px] text-rose-500 hover:bg-rose-500/10 transition cursor-pointer"
        >
          <span className="flex items-center gap-2 font-medium">
            <Power className="w-3.5 h-3.5" />
            彻底退出 Lucent
          </span>
        </button>
      </motion.div>
    </ModalBackdrop>
  )
}

/**
 * Floating Liquid Glass Bookmarks Popover.
 */
export function BookmarksPopoverView({
  anchorX,
  anchorY,
  viewportWidth,
  bookmarks,
  currentTab
}: {
  anchorX: number
  anchorY: number
  viewportWidth: number
  bookmarks: BookmarkItem[]
  currentTab: { url: string; title: string; favicon?: string; isWeb: boolean } | null
}): React.JSX.Element {
  const [query, setQuery] = useState('')
  const [editingId, setEditingId] = useState<string>()
  const width = 360
  const vw = viewportWidth || window.innerWidth || 1440
  const left = Math.max(12, Math.min(vw - width - 12, anchorX - width + 36))
  const top = Math.max(54, anchorY + 6)

  const currentBookmarked = Boolean(
    currentTab?.isWeb && bookmarks.some((b) => b.url === currentTab.url)
  )

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    const matched = !q
      ? bookmarks
      : bookmarks.filter(
          (b) =>
            b.title.toLowerCase().includes(q) ||
            b.url.toLowerCase().includes(q) ||
            (b.folder || '').toLowerCase().includes(q)
        )
    return matched.slice(0, 80)
  }, [bookmarks, query])

  const editing = editingId && bookmarks.find(item => item.id === editingId)
  if (editing) {
    return <BookmarkEditor key={editing.id} bookmarks={bookmarks} tab={editing} bookmarkId={editing.id} />
  }

  return (
    <ModalBackdrop>
      <motion.div
        initial={{ opacity: 0, scale: 0.94, y: -8 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ type: 'spring', stiffness: 500, damping: 34 }}
        style={{ left, top, width }}
        className="fixed rounded-[18px] liquid-glass-strong flex flex-col max-h-[480px] overflow-hidden"
      >
        <div className="px-3.5 pt-3 pb-2.5 border-b border-[var(--border-hairline)] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Bookmark className="w-4 h-4 text-[var(--tint)]" />
            <span className="text-[13.5px] font-semibold text-[var(--text-primary)]">收藏夹</span>
            <span className="px-1.5 py-0.5 rounded-full bg-[var(--bg-subtle)] text-[10px] text-[var(--text-muted)] tabular-nums">
              {bookmarks.length}
            </span>
          </div>
          <button
            type="button"
            onClick={() => window.lucentOverlay.dismiss()}
            className="w-6 h-6 rounded-full hover:bg-[var(--bg-hover)] flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Quick Current Page Bookmark Banner */}
        {currentTab?.isWeb && (
          <div className="mx-3 mt-2.5 p-2.5 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              {currentTab.favicon ? (
                <img src={currentTab.favicon} alt="" className="w-4 h-4 rounded-sm shrink-0" />
              ) : (
                <Globe className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
              )}
              <div className="min-w-0">
                <div className="text-[12px] font-medium text-[var(--text-primary)] truncate">
                  {currentTab.title}
                </div>
                <div className="text-[10px] text-[var(--text-muted)] truncate">
                  {getShortHost(currentTab.url)}
                </div>
              </div>
            </div>
            <motion.button
              type="button"
              whileTap={{ scale: 0.92 }}
              onClick={() =>
                window.lucentOverlay.triggerPopoverAction({ type: 'bookmark-toggle-current' })
              }
              className={`h-7 px-2.5 rounded-full text-[11px] font-medium flex items-center gap-1 shrink-0 transition cursor-pointer ${
                currentBookmarked
                  ? 'bg-amber-400/20 text-amber-600 border border-amber-400/40'
                  : 'lucent-cta'
              }`}
            >
              <Star className={`w-3 h-3 ${currentBookmarked ? 'fill-amber-400 text-amber-500' : ''}`} />
              <span>{currentBookmarked ? '已收藏' : '收藏'}</span>
            </motion.button>
          </div>
        )}

        {/* Search */}
        <div className="px-3 pt-2.5 pb-1.5">
          <div className="h-8 px-2.5 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] flex items-center gap-2">
            <Search className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="搜索已收藏的网页..."
              className="flex-1 bg-transparent text-[12px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none select-text"
            />
          </div>
        </div>

        {/* List */}
        <div className="flex-1 overflow-y-auto px-2 py-1 space-y-0.5 min-h-[120px]">
          {filtered.length === 0 ? (
            <div className="py-10 text-center space-y-1">
              <Star className="w-6 h-6 mx-auto text-[var(--text-muted)] opacity-45" />
              <div className="text-[12px] text-[var(--text-secondary)]">
                {query ? '未找到匹配的书签' : '还没有收藏任何网页'}
              </div>
              <div className="text-[10.5px] text-[var(--text-muted)]">
                按 Ctrl+D 或点击地址栏星标即可一键收藏
              </div>
            </div>
          ) : (
            filtered.map((item) => (
              <div
                key={item.id}
                data-warm-url={item.url}
                onClick={() =>
                  window.lucentOverlay.triggerPopoverAction({
                    type: 'bookmark-open',
                    url: item.url
                  })
                }
                className="group px-2.5 py-2 rounded-xl hover:bg-[var(--bg-active)] flex items-center gap-2.5 transition cursor-pointer"
              >
                {item.favicon ? (
                  <img src={item.favicon} alt="" className="w-4 h-4 rounded-sm shrink-0" />
                ) : (
                  <Globe className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
                )}
                <div className="flex-1 min-w-0">
                  <div className="text-[12.5px] font-medium text-[var(--text-primary)] truncate">
                    {item.title}
                  </div>
                  <div className="text-[10.5px] text-[var(--text-muted)] truncate">
                    {getShortHost(item.url)}
                  </div>
                </div>
                <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition shrink-0">
                  <button
                    type="button" title="编辑收藏"
                    onClick={e => {
                      e.stopPropagation()
                      setEditingId(item.id)
                    }}
                    className="tool-key text-[var(--text-secondary)]"
                  >
                    <Pencil size={13} />
                  </button>
                  <button
                    type="button"
                    title="在新标签页打开"
                    onClick={(e) => {
                      e.stopPropagation()
                      window.lucentOverlay.triggerPopoverAction({
                        type: 'bookmark-open',
                        url: item.url,
                        newTab: true
                      })
                    }}
                    className="w-6 h-6 rounded-lg hover:bg-[var(--bg-hover)] flex items-center justify-center text-[var(--text-secondary)] cursor-pointer"
                  >
                    <ExternalLink className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    title="删除书签"
                    onClick={(e) => {
                      e.stopPropagation()
                      window.lucentOverlay.triggerPopoverAction({
                        type: 'bookmark-remove',
                        id: item.id
                      })
                    }}
                    className="w-6 h-6 rounded-lg hover:bg-rose-500/15 hover:text-rose-500 flex items-center justify-center text-[var(--text-muted)] cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Footer */}
        <div className="px-3 py-2 border-t border-[var(--border-hairline)] bg-[var(--bg-subtle)] flex items-center justify-between">
          <span className="text-[10.5px] text-[var(--text-muted)]">Ctrl+Shift+O</span>
          <button
            type="button"
            onClick={() =>
              window.lucentOverlay.triggerPopoverAction({ type: 'bookmark-open-page' })
            }
            className="text-[11.5px] font-medium text-[var(--tint)] hover:underline cursor-pointer"
          >
            管理全部书签 →
          </button>
        </div>
      </motion.div>
    </ModalBackdrop>
  )
}

/**
 * Floating Liquid Glass Downloads Popover with live progress syncing.
 */
export function DownloadsPopoverView({
  anchorX,
  anchorY,
  viewportWidth,
  downloads
}: {
  anchorX: number
  anchorY: number
  viewportWidth: number
  downloads: DownloadItemInfo[]
}): React.JSX.Element {
  const width = 376
  const vw = viewportWidth || window.innerWidth || 1440
  const left = Math.max(12, Math.min(vw - width - 12, anchorX - width + 36))
  const top = Math.max(54, anchorY + 6)
  const activeCount = downloads.filter((d) => d.state === 'progressing').length

  return (
    <ModalBackdrop>
      <motion.div
        initial={{ opacity: 0, scale: 0.94, y: -8 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ type: 'spring', stiffness: 500, damping: 34 }}
        style={{ left, top, width }}
        className="fixed rounded-[18px] liquid-glass-strong flex flex-col max-h-[480px] overflow-hidden"
      >
        <div className="px-3.5 pt-3 pb-2.5 border-b border-[var(--border-hairline)] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Download className="w-4 h-4 text-[var(--tint)]" />
            <span className="text-[13.5px] font-semibold text-[var(--text-primary)]">下载内容</span>
            {activeCount > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-[var(--tint-soft)] text-[var(--tint)] text-[10px] font-semibold">
                {activeCount} 项进行中
              </span>
            )}
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              title="打开系统下载目录"
              onClick={() =>
                window.lucentOverlay.triggerPopoverAction({ type: 'download-open-dir' })
              }
              className="w-6 h-6 rounded-full hover:bg-[var(--bg-hover)] flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <FolderOpen className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => window.lucentOverlay.dismiss()}
              className="w-6 h-6 rounded-full hover:bg-[var(--bg-hover)] flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-2 space-y-1.5 min-h-[130px]">
          {downloads.length === 0 ? (
            <div className="py-10 text-center space-y-1">
              <FileDown className="w-6 h-6 mx-auto text-[var(--text-muted)] opacity-45" />
              <div className="text-[12px] text-[var(--text-secondary)]">暂无下载任务</div>
              <div className="text-[10.5px] text-[var(--text-muted)]">
                网页中的文件或图片下载会实时显示在此浮窗
              </div>
            </div>
          ) : (
            downloads.slice(0, 15).map((item) => {
              const pct =
                item.totalBytes > 0
                  ? Math.min(100, Math.round((item.receivedBytes / item.totalBytes) * 100))
                  : item.state === 'completed'
                    ? 100
                    : 0
              return (
                <div
                  key={item.id}
                  className="p-2.5 rounded-xl bg-[var(--bg-subtle)] hover:bg-[var(--bg-active)] border border-[var(--border-hairline)] transition space-y-1.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="text-[12.5px] font-medium text-[var(--text-primary)] truncate">
                        {item.filename}
                      </div>
                      <div className="text-[10.5px] text-[var(--text-muted)] flex items-center gap-1.5 mt-0.5">
                        {item.state === 'completed' && (
                          <CheckCircle2 className="w-3 h-3 text-emerald-500 shrink-0" />
                        )}
                        {(item.state === 'cancelled' || item.state === 'interrupted') && (
                          <XCircle className="w-3 h-3 text-rose-500 shrink-0" />
                        )}
                        <span>
                          {item.state === 'progressing'
                            ? `${item.isPaused ? '已暂停 · ' : ''}${formatBytes(item.receivedBytes)}${item.totalBytes ? ` / ${formatBytes(item.totalBytes)} (${pct}%)` : ''}`
                            : item.state === 'completed'
                              ? `已完成 · ${formatBytes(item.totalBytes || item.receivedBytes)}`
                              : item.state === 'cancelled'
                                ? '已取消'
                                : '已中断'}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      {item.state === 'progressing' && (
                        <>
                          <button
                            type="button"
                            title={item.isPaused ? '继续下载' : '暂停'}
                            onClick={() =>
                              window.lucentOverlay.triggerPopoverAction({
                                type: 'download-pause-toggle',
                                id: item.id
                              })
                            }
                            className="w-6 h-6 rounded-lg bg-[var(--bg-active)] hover:opacity-80 flex items-center justify-center text-[var(--text-primary)] cursor-pointer"
                          >
                            {item.isPaused ? (
                              <Play className="w-3 h-3" />
                            ) : (
                              <Pause className="w-3 h-3" />
                            )}
                          </button>
                          <button
                            type="button"
                            title="取消"
                            onClick={() =>
                              window.lucentOverlay.triggerPopoverAction({
                                type: 'download-cancel',
                                id: item.id
                              })
                            }
                            className="w-6 h-6 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 flex items-center justify-center text-rose-500 cursor-pointer"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </>
                      )}
                      {item.state === 'completed' && item.savePath && (
                        <>
                          <button
                            type="button"
                            title="打开文件"
                            onClick={() =>
                              window.lucentOverlay.triggerPopoverAction({
                                type: 'download-open-file',
                                savePath: item.savePath
                              })
                            }
                            className="w-6 h-6 rounded-lg bg-[var(--bg-active)] hover:opacity-80 flex items-center justify-center text-[var(--text-primary)] cursor-pointer"
                          >
                            <ExternalLink className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            title="在文件夹中显示"
                            onClick={() =>
                              window.lucentOverlay.triggerPopoverAction({
                                type: 'download-show-folder',
                                savePath: item.savePath
                              })
                            }
                            className="w-6 h-6 rounded-lg bg-[var(--bg-active)] hover:opacity-80 flex items-center justify-center text-[var(--text-secondary)] cursor-pointer"
                          >
                            <FolderOpen className="w-3 h-3" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  {item.state === 'progressing' && (
                    <div className="h-1.5 rounded-full bg-black/10 overflow-hidden">
                      <motion.div
                        initial={{ width: 0 }}
                        animate={{ width: `${Math.max(4, pct)}%` }}
                        transition={{ ease: 'easeOut', duration: 0.25 }}
                        style={{
                          background: 'linear-gradient(90deg, var(--irid-1), var(--irid-2))'
                        }}
                        className="h-full rounded-full"
                      />
                    </div>
                  )}
                </div>
              )
            })
          )}
        </div>

        <div className="px-3 py-2 border-t border-[var(--border-hairline)] bg-[var(--bg-subtle)] flex items-center justify-between">
          <button
            type="button"
            onClick={() =>
              window.lucentOverlay.triggerPopoverAction({ type: 'download-clear-finished' })
            }
            className="text-[11px] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            清除已完成
          </button>
          <button
            type="button"
            onClick={() =>
              window.lucentOverlay.triggerPopoverAction({ type: 'download-open-page' })
            }
            className="text-[11.5px] font-medium text-[var(--tint)] hover:underline cursor-pointer"
          >
            全部下载记录 →
          </button>
        </div>
      </motion.div>
    </ModalBackdrop>
  )
}

/**
 * Floating Liquid Glass Recent History Popover.
 */
export function HistoryPopoverView({
  anchorX,
  anchorY,
  viewportWidth,
  history
}: {
  anchorX: number
  anchorY: number
  viewportWidth: number
  history: HistoryItem[]
}): React.JSX.Element {
  const [query, setQuery] = useState('')
  const width = 368
  const vw = viewportWidth || window.innerWidth || 1440
  const left = Math.max(12, Math.min(vw - width - 12, anchorX - width + 36))
  const top = Math.max(54, anchorY + 6)

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return history
    return history.filter(
      (h) => h.title.toLowerCase().includes(q) || h.url.toLowerCase().includes(q)
    )
  }, [history, query])

  return (
    <ModalBackdrop>
      <motion.div
        initial={{ opacity: 0, scale: 0.94, y: -8 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ type: 'spring', stiffness: 500, damping: 34 }}
        style={{ left, top, width }}
        className="fixed rounded-[18px] liquid-glass-strong flex flex-col max-h-[480px] overflow-hidden"
      >
        <div className="px-3.5 pt-3 pb-2.5 border-b border-[var(--border-hairline)] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <History className="w-4 h-4 text-[var(--tint)]" />
            <span className="text-[13.5px] font-semibold text-[var(--text-primary)]">最近浏览</span>
          </div>
          <button
            type="button"
            onClick={() => window.lucentOverlay.dismiss()}
            className="w-6 h-6 rounded-full hover:bg-[var(--bg-hover)] flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="px-3 pt-2.5 pb-1.5">
          <div className="h-8 px-2.5 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] flex items-center gap-2">
            <Search className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="快速检索浏览历史..."
              className="flex-1 bg-transparent text-[12px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none select-text"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-2 py-1 space-y-0.5 min-h-[120px]">
          {filtered.length === 0 ? (
            <div className="py-10 text-center text-[12px] text-[var(--text-muted)]">
              {query ? '无匹配历史记录' : '暂无最近浏览记录'}
            </div>
          ) : (
            filtered.slice(0, 30).map((item) => (
              <div
                key={item.id}
                data-warm-url={item.url}
                onClick={() =>
                  window.lucentOverlay.triggerPopoverAction({ type: 'history-open', url: item.url })
                }
                className="group px-2.5 py-2 rounded-xl hover:bg-[var(--bg-active)] flex items-center gap-2.5 transition cursor-pointer"
              >
                {item.favicon ? (
                  <img src={item.favicon} alt="" className="w-4 h-4 rounded-sm shrink-0" />
                ) : (
                  <Globe className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
                )}
                <div className="flex-1 min-w-0">
                  <div className="text-[12.5px] font-medium text-[var(--text-primary)] truncate">
                    {item.title}
                  </div>
                  <div className="text-[10.5px] text-[var(--text-muted)] flex items-center gap-1.5 truncate">
                    <span className="truncate">{getShortHost(item.url)}</span>
                    <span>·</span>
                    <span className="shrink-0">{formatRelativeTime(item.visitedAt)}</span>
                  </div>
                </div>
                <button
                  type="button"
                  title="移除记录"
                  onClick={(e) => {
                    e.stopPropagation()
                    window.lucentOverlay.triggerPopoverAction({
                      type: 'history-remove',
                      id: item.id
                    })
                  }}
                  className="w-6 h-6 rounded-lg opacity-0 group-hover:opacity-100 hover:bg-rose-500/15 hover:text-rose-500 flex items-center justify-center text-[var(--text-muted)] transition cursor-pointer shrink-0"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            ))
          )}
        </div>

        <div className="px-3 py-2 border-t border-[var(--border-hairline)] bg-[var(--bg-subtle)] flex items-center justify-between">
          <span className="text-[10.5px] text-[var(--text-muted)]">Ctrl+H</span>
          <button
            type="button"
            onClick={() => window.lucentOverlay.triggerPopoverAction({ type: 'history-open-page' })}
            className="text-[11.5px] font-medium text-[var(--tint)] hover:underline cursor-pointer"
          >
            打开完整历史记录 →
          </button>
        </div>
      </motion.div>
    </ModalBackdrop>
  )
}

/**
 * Floating Liquid Glass Performance & Multi-Tab Memory Monitor Popover.
 */
export function MemoryPopoverView({
  anchorX,
  anchorY,
  viewportWidth,
  metrics,
  memorySaverEnabled,
  maxActiveTabs
}: {
  anchorX: number
  anchorY: number
  viewportWidth: number
  metrics: MemoryMetricsSnapshot
  memorySaverEnabled: boolean
  maxActiveTabs: number
}): React.JSX.Element {
  const width = 382
  const vw = viewportWidth || window.innerWidth || 1440
  const left = Math.max(12, Math.min(vw - width - 12, anchorX - width + 36))
  const top = Math.max(54, anchorY + 6)

  const ramColor =
    metrics.totalMB >= 900
      ? 'text-rose-500'
      : metrics.totalMB >= 500
        ? 'text-amber-600'
        : 'text-emerald-600'

  const webTabs = metrics.tabs.filter((t) => !t.isInternal)

  return (
    <ModalBackdrop>
      <motion.div
        initial={{ opacity: 0, scale: 0.94, y: -8 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ type: 'spring', stiffness: 500, damping: 34 }}
        style={{ left, top, width }}
        className="fixed rounded-[18px] liquid-glass-strong flex flex-col max-h-[500px] overflow-hidden"
      >
        {/* Header */}
        <div className="px-3.5 pt-3 pb-2.5 border-b border-[var(--border-hairline)] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Gauge className="w-4 h-4 text-[var(--tint)]" />
            <span className="text-[13.5px] font-semibold text-[var(--text-primary)]">
              性能与内存监控
            </span>
            {memorySaverEnabled && (
              <span className="px-1.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600 text-[9.5px] font-semibold">
                智能省内存已开启
              </span>
            )}
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              title="刷新实时内存数据"
              onClick={() =>
                window.lucentOverlay.triggerPopoverAction({ type: 'memory-refresh' })
              }
              className="w-6 h-6 rounded-full hover:bg-[var(--bg-hover)] flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => window.lucentOverlay.dismiss()}
              className="w-6 h-6 rounded-full hover:bg-[var(--bg-hover)] flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Live Telemetry Summary Cards */}
        <div className="p-3 space-y-2.5 border-b border-[var(--border-hairline)]">
          <div className="grid grid-cols-3 gap-1.5">
            <div
              className="p-2.5 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)]"
              title="真实独占私有内存总计（与任务管理器一致，已扣除跨进程共享系统 DLL 重复统计）"
            >
              <div className="text-[10px] text-[var(--text-muted)]">应用私有内存</div>
              <div className={`text-[15px] font-bold tabular-nums mt-0.5 ${ramColor}`}>
                {metrics.totalMB} <span className="text-[10.5px] font-medium">MB</span>
              </div>
            </div>
            <div className="p-2.5 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)]">
              <div className="text-[10px] text-[var(--text-muted)]">网页标签态</div>
              <div className="text-[13px] font-semibold text-[var(--text-primary)] tabular-nums mt-1">
                {metrics.liveWebTabs} 活跃 ·{' '}
                <span className="text-emerald-600">{metrics.hibernatedTabs} 休眠</span>
              </div>
            </div>
            <div className="p-2.5 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)]">
              <div className="text-[10px] text-[var(--text-muted)]">GPU / CPU</div>
              <div className="text-[12.5px] font-semibold text-[var(--text-primary)] tabular-nums mt-1">
                {metrics.gpuMB}M · {metrics.cpuPercent}%
              </div>
            </div>
          </div>

          <motion.button
            type="button"
            whileTap={{ scale: 0.97 }}
            onClick={() =>
              window.lucentOverlay.triggerPopoverAction({ type: 'memory-boost-all' })
            }
            className="w-full h-8.5 rounded-xl lucent-cta text-[12px] font-medium flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Zap className="w-3.5 h-3.5" />
            <span>一键释放内存（休眠全部后台标签 + 清理缓存）</span>
          </motion.button>
        </div>

        {/* Per-Tab RAM Breakdown */}
        <div className="flex-1 overflow-y-auto p-2 space-y-1 min-h-[110px]">
          {webTabs.length === 0 ? (
            <div className="py-8 text-center text-[12px] text-[var(--text-muted)]">
              当前仅打开内置页面（主进程 {metrics.mainMB} MB · 零网页渲染开销）
            </div>
          ) : (
            webTabs.map((tab) => (
              <div
                key={tab.tabId}
                className="px-2.5 py-2 rounded-xl bg-[var(--bg-subtle)] hover:bg-[var(--bg-active)] border border-[var(--border-hairline)] flex items-center gap-2 transition"
              >
                {tab.favicon ? (
                  <img
                    src={tab.favicon}
                    alt=""
                    className={`w-4 h-4 rounded-sm shrink-0 ${tab.isHibernated ? 'opacity-45 grayscale' : ''}`}
                  />
                ) : (
                  <Globe className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
                )}

                <div className="flex-1 min-w-0">
                  <div className="text-[12px] font-medium text-[var(--text-primary)] truncate">
                    {tab.title}
                  </div>
                  <div className="text-[10px] text-[var(--text-muted)] flex items-center gap-1.5 mt-0.5">
                    {tab.isActive && <span className="text-[var(--tint)] font-medium">当前页</span>}
                    {tab.isHibernated && (
                      <span className="text-emerald-600 font-medium">已休眠 · 0 MB</span>
                    )}
                    {tab.isPinned && <span>已固定</span>}
                    {tab.isAudible && <span className="text-amber-600">音频播放中</span>}
                    {!tab.isActive && !tab.isHibernated && !tab.isPinned && !tab.isAudible && (
                      <span className="truncate">{getShortHost(tab.url)}</span>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {!tab.isHibernated && (
                    <span className="text-[11px] font-mono font-semibold text-[var(--text-secondary)] tabular-nums">
                      {tab.memoryMB} MB
                    </span>
                  )}

                  {tab.isHibernated ? (
                    <button
                      type="button"
                      onClick={() =>
                        window.lucentOverlay.triggerPopoverAction({
                          type: 'memory-wake-tab',
                          tabId: tab.tabId
                        })
                      }
                      className="h-6 px-2 rounded-lg bg-[var(--tint-soft)] text-[var(--tint)] text-[10.5px] font-medium flex items-center gap-1 hover:opacity-85 cursor-pointer"
                    >
                      <Zap className="w-2.5 h-2.5" />
                      <span>唤醒</span>
                    </button>
                  ) : !tab.isActive ? (
                    <button
                      type="button"
                      title="立即休眠此标签释放内存"
                      onClick={() =>
                        window.lucentOverlay.triggerPopoverAction({
                          type: 'memory-hibernate-tab',
                          tabId: tab.tabId
                        })
                      }
                      className="h-6 px-2 rounded-lg bg-[var(--bg-active)] hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] text-[10.5px] font-medium flex items-center gap-1 cursor-pointer"
                    >
                      <Moon className="w-2.5 h-2.5" />
                      <span>休眠</span>
                    </button>
                  ) : null}
                </div>
              </div>
            ))
          )}
        </div>

        {/* Footer */}
        <div className="px-3 py-2 border-t border-[var(--border-hairline)] bg-[var(--bg-subtle)] flex items-center justify-between text-[10.5px]">
          <span className="text-[var(--text-muted)]">
            {memorySaverEnabled
              ? `上限 ${maxActiveTabs > 0 ? `${maxActiveTabs} 活跃页` : '不限'} · 超出自动休眠`
              : '自动休眠已关闭'}
          </span>
          <button
            type="button"
            onClick={() =>
              window.lucentOverlay.triggerPopoverAction({ type: 'memory-open-settings' })
            }
            className="text-[11.5px] font-medium text-[var(--tint)] hover:underline cursor-pointer"
          >
            性能设置 →
          </button>
        </div>
      </motion.div>
    </ModalBackdrop>
  )
}
