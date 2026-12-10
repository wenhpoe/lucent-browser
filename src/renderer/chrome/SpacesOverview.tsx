import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import {
  ArrowLeft,
  ArrowUpRight,
  Bell,
  BellRing,
  Bookmark,
  Download,
  FolderArchive,
  Globe,
  History,
  Keyboard,
  LayoutGrid,
  Lock,
  Maximize2,
  Minimize2,
  Minus,
  Moon,
  Pencil,
  Plus,
  Save,
  Settings,
  Sparkles,
  Trash2,
  X
} from 'lucide-react'
import type { OverviewMode, SessionTemplateSummary, SpaceInfo, ThemeId } from '@shared/types'
import { SPACE_THEMES } from '@renderer/styles/themes'

interface SpacesOverviewProps {
  spaces: SpaceInfo[]
  allTabsCount: number
  activeSpaceId: string
  theme: ThemeId
  isMaximized: boolean
  altCycleTick: number
  altReleaseTick: number
  onSwitchOverviewMode: (mode: OverviewMode) => void
}

function formatRelativeTime(timestamp: number, now: number): string {
  const diffSec = Math.max(0, Math.floor((now - timestamp) / 1000))
  if (diffSec < 60) return '刚刚'
  const diffMin = Math.floor(diffSec / 60)
  if (diffMin < 60) return `${diffMin} 分钟前`
  const diffHr = Math.floor(diffMin / 60)
  if (diffHr < 24) return `${diffHr} 小时前`
  const diffDay = Math.floor(diffHr / 24)
  return `${diffDay} 天前`
}

function formatHost(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return url
  }
}

/**
 * Crisp zero-bitmap miniature preview for Lucent internal pages & loading web tabs,
 * so brand-new Spaces look razor-sharp at any DPI without capturing screenshots.
 */
const SpaceMiniFallback = memo(function SpaceMiniFallback({
  space,
  theme
}: {
  space: SpaceInfo
  theme: ThemeId
}): React.JSX.Element {
  const palette = SPACE_THEMES[theme] ?? SPACE_THEMES.alabaster
  const isNewTab = space.isActiveTabInternal && (!space.activeTabUrl || space.activeTabUrl === 'lucent://newtab')

  if (isNewTab) {
    const now = new Date()
    const hh = String(now.getHours()).padStart(2, '0')
    const mm = String(now.getMinutes()).padStart(2, '0')
    return (
      <div
        className="w-full h-full relative flex flex-col items-center justify-center overflow-hidden"
        style={{
          background: `radial-gradient(circle at 72% 32%, ${palette.swatch[2]}dd, transparent 60%), radial-gradient(circle at 24% 78%, ${palette.swatch[1]}ee, transparent 65%), linear-gradient(145deg, ${palette.swatch[0]}, ${palette.swatch[1]})`
        }}
      >
        <div className="text-[26px] font-extralight tracking-tight text-white/90 leading-none drop-shadow-sm">
          {hh}:{mm}
        </div>
        <div className="mt-2.5 w-[56%] h-5 rounded-full bg-white/75 backdrop-blur-sm border border-white/60 shadow-sm flex items-center px-2 gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-slate-900/75" />
          <span className="h-1.5 w-14 rounded-full bg-slate-500/35" />
        </div>
        <div className="absolute bottom-3 flex items-center gap-1 px-2 py-1 rounded-full bg-white/55 border border-white/50">
          <span className="w-2 h-2 rounded-full bg-slate-700/60" />
          <span className="w-2 h-2 rounded-full bg-slate-700/60" />
          <span className="w-2 h-2 rounded-full bg-slate-700/60" />
          <span className="w-2 h-2 rounded-full bg-sky-600/70" />
        </div>
      </div>
    )
  }

  if (space.isActiveTabInternal) {
    let icon = <Sparkles className="w-6 h-6 text-sky-300" />
    let label = 'Lucent 页面'
    if (space.activeTabUrl.startsWith('lucent://settings')) {
      icon = <Settings className="w-6 h-6 text-sky-300" />
      label = '偏好设置'
    } else if (space.activeTabUrl.startsWith('lucent://bookmarks')) {
      icon = <Bookmark className="w-6 h-6 text-amber-300" />
      label = '书签管理'
    } else if (space.activeTabUrl.startsWith('lucent://history')) {
      icon = <History className="w-6 h-6 text-indigo-300" />
      label = '历史记录'
    } else if (space.activeTabUrl.startsWith('lucent://downloads')) {
      icon = <Download className="w-6 h-6 text-emerald-300" />
      label = '下载内容'
    }
    return (
      <div className="w-full h-full bg-gradient-to-br from-[#1b2434] via-[#17202e] to-[#111722] flex flex-col items-center justify-center gap-2 p-4">
        <div className="w-11 h-11 rounded-2xl bg-white/[0.07] border border-white/10 flex items-center justify-center">
          {icon}
        </div>
        <span className="text-[12px] font-medium text-white/80">{label}</span>
      </div>
    )
  }

  return (
    <div className="w-full h-full bg-gradient-to-br from-[#1b2230] to-[#121824] flex flex-col items-center justify-center gap-2 p-4">
      <div className="w-10 h-10 rounded-xl bg-white/[0.08] border border-white/10 flex items-center justify-center overflow-hidden">
        {space.activeTabFavicon ? (
          <img src={space.activeTabFavicon} alt="" className="w-6 h-6 rounded" />
        ) : (
          <Globe className="w-5 h-5 text-white/55" />
        )}
      </div>
      <div className="text-[11.5px] font-medium text-white/80 max-w-[85%] truncate">
        {space.activeTabTitle || formatHost(space.activeTabUrl)}
      </div>
      <div className="text-[10px] text-white/40 max-w-[85%] truncate">
        {formatHost(space.activeTabUrl)}
      </div>
    </div>
  )
})

interface SpaceCardProps {
  space: SpaceInfo
  index: number
  theme: ThemeId
  thumbnail?: string
  isFocused: boolean
  isExitingTarget: boolean
  isAnyExiting: boolean
  canClose: boolean
  now: number
  isEditing: boolean
  editingValue: string
  onHover: (id: string) => void
  onSelect: (id: string) => void
  onStartRename: (space: SpaceInfo) => void
  onChangeRename: (val: string) => void
  onCommitRename: () => void
  onCancelRename: () => void
  onToggleAttention: (space: SpaceInfo) => void
  onHibernate: (spaceId: string) => void
  onClose: (spaceId: string) => void
}

const SpaceCard = memo(function SpaceCard({
  space,
  index,
  theme,
  thumbnail,
  isFocused,
  isExitingTarget,
  isAnyExiting,
  canClose,
  now,
  isEditing,
  editingValue,
  onHover,
  onSelect,
  onStartRename,
  onChangeRename,
  onCommitRename,
  onCancelRename,
  onToggleAttention,
  onHibernate,
  onClose
}: SpaceCardProps): React.JSX.Element {
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (isEditing) {
      requestAnimationFrame(() => {
        inputRef.current?.focus()
        inputRef.current?.select()
      })
    }
  }, [isEditing])

  const allHibernated =
    !space.isActiveTabInternal && space.tabCount > 0 && space.hibernatedCount >= space.tabCount
  const hasLiveWebTabs = !space.isActiveTabInternal && space.hibernatedCount < space.tabCount

  return (
    <motion.div
      initial={{ opacity: 0, y: 14, scale: 0.96 }}
      animate={
        isAnyExiting
          ? isExitingTarget
            ? { opacity: 1, y: 0, scale: 1.04 }
            : { opacity: 0, y: 4, scale: 0.96 }
          : { opacity: 1, y: 0, scale: 1 }
      }
      exit={{ opacity: 0, scale: 0.94 }}
      transition={{
        duration: isAnyExiting ? 0.16 : 0.28,
        delay: isAnyExiting ? 0 : Math.min(index * 0.024, 0.14),
        ease: [0.22, 1, 0.36, 1]
      }}
      onMouseEnter={() => onHover(space.id)}
      className="group flex flex-col min-w-0"
      style={{ willChange: 'transform, opacity' }}
    >
      {/* Card Thumbnail Frame with GPU-composited Focus Ring & Attention Aura */}
      <motion.div
        whileHover={isAnyExiting ? undefined : { y: -3, scale: 1.018 }}
        whileTap={isAnyExiting ? undefined : { scale: 0.985 }}
        transition={{ type: 'spring', stiffness: 460, damping: 32, mass: 0.7 }}
        onClick={(e) => {
          e.stopPropagation()
          if (!isEditing) onSelect(space.id)
        }}
        className="relative rounded-[14px] p-[3px] cursor-pointer"
        style={{ willChange: 'transform' }}
      >
        {/* Sliding 120fps Spring White Focus Ring */}
        {isFocused && (
          <motion.div
            layoutId="lucent-space-focus-ring"
            transition={{ type: 'spring', stiffness: 520, damping: 38, mass: 0.65 }}
            className="pointer-events-none absolute inset-0 rounded-[14px] border-[2px] border-white/95 shadow-[0_0_24px_rgba(255,255,255,0.2)]"
          />
        )}

        {/* Luminous Icy-Blue Attention Outer & Inner Glow (matches reference Card 4) */}
        {space.needsAttention && (
          <motion.div
            animate={{ opacity: [0.78, 1, 0.78] }}
            transition={{ duration: 2.6, repeat: Infinity, ease: 'easeInOut' }}
            className="pointer-events-none absolute inset-[2px] rounded-[12px] z-20"
            style={{
              boxShadow:
                '0 0 0 1.5px rgba(96, 182, 255, 0.92), 0 0 26px rgba(59, 155, 255, 0.45), inset 0 0 26px rgba(84, 174, 255, 0.68)'
            }}
          />
        )}

        {/* 16:10 Rounded Viewport Surface */}
        <div
          className={`relative aspect-[16/10] w-full rounded-[11px] overflow-hidden bg-[#151c27] shadow-[0_14px_34px_rgba(0,0,0,0.44)] ${
            !isFocused && !space.needsAttention
              ? 'ring-1 ring-white/[0.09] group-hover:ring-white/[0.22]'
              : ''
          }`}
        >
          {/* Subtle top miniature window chrome accent strip */}
          <div className="pointer-events-none absolute top-0 left-0 right-0 h-[10px] z-10 bg-gradient-to-b from-black/38 to-transparent flex items-center justify-end px-2">
            <span className="w-3.5 h-[3.5px] rounded-full bg-sky-400/80" />
          </div>

          {thumbnail ? (
            <img
              src={thumbnail}
              alt={space.displayTitle}
              draggable={false}
              className={`w-full h-full object-cover object-top transition-opacity duration-200 ${
                allHibernated ? 'opacity-80' : 'opacity-100'
              }`}
            />
          ) : (
            <SpaceMiniFallback space={space} theme={theme} />
          )}

          {/* Hibernated, AI Task & Isolated Container Badges */}
          <div className="pointer-events-none absolute top-2.5 left-2.5 z-10 flex items-center gap-1">
            {space.isAiTask && (
              <div className="px-2 py-0.5 rounded-full bg-indigo-950/85 border border-sky-400/45 text-[10px] font-semibold text-sky-200 flex items-center gap-1 shadow-[0_0_12px_rgba(56,189,248,0.35)]">
                <Sparkles className="w-2.5 h-2.5 text-sky-300" />
                <span>AI 空间</span>
              </div>
            )}
            {space.isolated && (
              <div className="px-2 py-0.5 rounded-full bg-emerald-950/80 border border-emerald-400/35 text-[10px] font-semibold text-emerald-300 flex items-center gap-1">
                <Lock className="w-2.5 h-2.5" />
                <span>独立账号</span>
              </div>
            )}
            {allHibernated && (
              <div className="px-2 py-0.5 rounded-full bg-slate-950/75 border border-white/12 text-[10px] font-medium text-emerald-300 flex items-center gap-1">
                <Moon className="w-2.5 h-2.5" />
                <span>已休眠 · 0 MB</span>
              </div>
            )}
          </div>

          {/* Hover Quick Actions Overlay (pure opacity + transform) */}
          <div
            onClick={(e) => e.stopPropagation()}
            className="absolute top-2.5 right-2.5 z-30 flex items-center gap-1 opacity-0 translate-y-[-2px] group-hover:opacity-100 group-hover:translate-y-0 transition-all duration-150"
          >
            <button
              type="button"
              onClick={() => onToggleAttention(space)}
              title={space.needsAttention ? '清除「需要你处理」标记' : '标记为「需要你处理」'}
              className={`w-6 h-6 rounded-full flex items-center justify-center border transition cursor-pointer ${
                space.needsAttention
                  ? 'bg-amber-400 text-slate-950 border-amber-300'
                  : 'bg-slate-950/75 text-white/80 hover:text-amber-300 border-white/15 hover:bg-slate-900/90'
              }`}
            >
              {space.needsAttention ? (
                <BellRing className="w-3 h-3" />
              ) : (
                <Bell className="w-3 h-3" />
              )}
            </button>

            {hasLiveWebTabs && (
              <button
                type="button"
                onClick={() => onHibernate(space.id)}
                title="休眠此空间网页释放内存（保留预览）"
                className="w-6 h-6 rounded-full bg-slate-950/75 hover:bg-slate-900/90 text-white/80 hover:text-emerald-300 border border-white/15 flex items-center justify-center transition cursor-pointer"
              >
                <Moon className="w-3 h-3" />
              </button>
            )}

            <button
              type="button"
              onClick={() => onStartRename(space)}
              title="重命名空间"
              className="w-6 h-6 rounded-full bg-slate-950/75 hover:bg-slate-900/90 text-white/80 hover:text-white border border-white/15 flex items-center justify-center transition cursor-pointer"
            >
              <Pencil className="w-3 h-3" />
            </button>

            {canClose && (
              <button
                type="button"
                onClick={() => onClose(space.id)}
                title="关闭此空间"
                className="w-6 h-6 rounded-full bg-slate-950/75 hover:bg-rose-500/90 text-white/80 hover:text-white border border-white/15 flex items-center justify-center transition cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>
        </div>
      </motion.div>

      {/* Card Footer Metadata Row */}
      <div className="mt-2 px-1 flex items-center justify-between gap-2 min-w-0">
        <div className="flex items-center gap-1.5 min-w-0 flex-1">
          {space.needsAttention && (
            <span className="px-1.5 py-[1.5px] rounded-[4px] bg-[#facc15] text-[#111827] text-[10.5px] font-bold leading-tight shrink-0 shadow-[0_2px_10px_rgba(250,204,21,0.32)]">
              {space.attentionLabel || '需要你处理'}
            </span>
          )}

          {isEditing ? (
            <input
              ref={inputRef}
              value={editingValue}
              onClick={(e) => e.stopPropagation()}
              onChange={(e) => onChangeRename(e.target.value)}
              onBlur={onCommitRename}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  onCommitRename()
                } else if (e.key === 'Escape') {
                  e.preventDefault()
                  onCancelRename()
                }
              }}
              placeholder="输入空间名称..."
              className="w-full h-5 px-1.5 rounded bg-white/12 border border-white/25 text-[12px] text-white outline-none"
            />
          ) : (
            <span
              onDoubleClick={(e) => {
                e.stopPropagation()
                onStartRename(space)
              }}
              title="双击重命名空间"
              className="text-[12.5px] font-medium text-white/90 truncate cursor-text"
            >
              {space.displayTitle}
            </span>
          )}

          {!isEditing && space.tabCount > 1 && (
            <span className="text-[10.5px] text-white/38 shrink-0 tabular-nums">
              · {space.tabCount}
            </span>
          )}
        </div>

        <span className="text-[11px] text-white/38 shrink-0 tabular-nums">
          {formatRelativeTime(space.lastActiveAt, now)}
        </span>
      </div>
    </motion.div>
  )
})

export function SpacesOverview({
  spaces,
  allTabsCount,
  activeSpaceId,
  theme,
  isMaximized,
  altCycleTick,
  altReleaseTick,
  onSwitchOverviewMode
}: SpacesOverviewProps): React.JSX.Element {
  const [thumbnails, setThumbnails] = useState<Record<string, string>>({})
  const [focusedSpaceId, setFocusedSpaceId] = useState<string>(activeSpaceId)
  const [exitingSpaceId, setExitingSpaceId] = useState<string | null>(null)
  const [editingSpaceId, setEditingSpaceId] = useState<string | null>(null)
  const [editingValue, setEditingValue] = useState('')
  const [now, setNow] = useState(() => Date.now())
  const [altCycling, setAltCycling] = useState(false)
  const [templatesOpen, setTemplatesOpen] = useState(false)
  const [templates, setTemplates] = useState<SessionTemplateSummary[]>([])
  const [tplName, setTplName] = useState('')

  const altStartAtRef = useRef<number>(0)
  const altStepCountRef = useRef<number>(0)
  const prevCycleTickRef = useRef<number>(altCycleTick)
  const prevReleaseTickRef = useRef<number>(altReleaseTick)
  const focusedRef = useRef<string>(focusedSpaceId)
  focusedRef.current = focusedSpaceId

  // Fetch cached JPEG thumbnails once on mount + subscribe to live refreshes
  useEffect(() => {
    void window.lucent.getSpaceThumbnails().then((map) => {
      setThumbnails(map)
    })
    void window.lucent.listSessionTemplates().then(setTemplates)
    const unsub = window.lucent.onSpaceThumbnailUpdated(({ spaceId, dataUrl }) => {
      setThumbnails((prev) => ({ ...prev, [spaceId]: dataUrl }))
    })
    const clock = setInterval(() => setNow(Date.now()), 15_000)
    return () => {
      unsub()
      clearInterval(clock)
    }
  }, [])

  // Keep focusedSpaceId valid if spaces list changes
  useEffect(() => {
    if (!spaces.some((s) => s.id === focusedSpaceId)) {
      setFocusedSpaceId(activeSpaceId || spaces[0]?.id || '')
    }
  }, [spaces, activeSpaceId, focusedSpaceId])

  const commitEnterSpace = useCallback(
    (targetId: string) => {
      if (exitingSpaceId) return
      setExitingSpaceId(targetId)
      setFocusedSpaceId(targetId)
      // Pre-switch Space immediately while Overview is covering so underlying TopBar/NewTab
      // has already settled smoothly before Overview finishes its zoom-in dissolve!
      if (targetId !== activeSpaceId) {
        void window.lucent.switchSpace(targetId, false)
      }
      setTimeout(() => {
        void window.lucent.setSpacesOverview(false)
      }, 155)
    },
    [activeSpaceId, exitingSpaceId]
  )

  const handleCloseOverview = useCallback(() => {
    commitEnterSpace(activeSpaceId)
  }, [activeSpaceId, commitEnterSpace])

  // Handle Alt+S rapid cycle pulses from Main Process
  useEffect(() => {
    if (altCycleTick === prevCycleTickRef.current) return
    prevCycleTickRef.current = altCycleTick
    if (spaces.length === 0) return

    if (!altCycling) {
      altStartAtRef.current = Date.now()
      altStepCountRef.current = 1
      setAltCycling(true)
    } else {
      altStepCountRef.current += 1
    }

    if (spaces.length >= 2) {
      const idx = spaces.findIndex((s) => s.id === focusedRef.current)
      const next = spaces[(idx + 1 + spaces.length) % spaces.length]
      if (next) setFocusedSpaceId(next.id)
    }
  }, [altCycleTick, altCycling, spaces])

  // Handle Alt key release from Main Process (commit rapid switch if user held Alt or tapped S >= 2 times)
  useEffect(() => {
    if (altReleaseTick === prevReleaseTickRef.current) return
    prevReleaseTickRef.current = altReleaseTick
    if (!altCycling) return

    const heldMs = Date.now() - altStartAtRef.current
    const steps = altStepCountRef.current
    setAltCycling(false)

    // Hold Alt + tap S (or >=2 taps) commits immediately; super-fast single tap keeps Overview open to browse
    if (spaces.length >= 2 && (steps >= 2 || heldMs >= 200)) {
      commitEnterSpace(focusedRef.current)
    }
  }, [altReleaseTick, altCycling, spaces.length, commitEnterSpace])

  // Keyboard navigation inside Spaces Overview (Arrows / Enter / Esc / N)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent): void => {
      if (editingSpaceId) return
      if (e.key === 'Escape') {
        e.preventDefault()
        handleCloseOverview()
        return
      }
      if (e.key === 'Enter' && focusedRef.current) {
        e.preventDefault()
        commitEnterSpace(focusedRef.current)
        return
      }
      if (e.key.toLowerCase() === 'n' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault()
        void window.lucent.createSpace({ keepOverviewOpen: true, activate: false }).then((sid) => {
          setFocusedSpaceId(sid)
        })
        return
      }

      const idx = spaces.findIndex((s) => s.id === focusedRef.current)
      if (idx === -1 || spaces.length === 0) return

      const cols = window.innerWidth >= 1280 ? 4 : window.innerWidth >= 1024 ? 3 : 2
      if (e.key === 'ArrowRight') {
        e.preventDefault()
        setFocusedSpaceId(spaces[(idx + 1) % spaces.length].id)
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault()
        setFocusedSpaceId(spaces[(idx - 1 + spaces.length) % spaces.length].id)
      } else if (e.key === 'ArrowDown') {
        e.preventDefault()
        setFocusedSpaceId(spaces[Math.min(spaces.length - 1, idx + cols)].id)
      } else if (e.key === 'ArrowUp') {
        e.preventDefault()
        setFocusedSpaceId(spaces[Math.max(0, idx - cols)].id)
      }
    }

    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [spaces, editingSpaceId, handleCloseOverview, commitEnterSpace])

  const attentionSpaces = useMemo(() => spaces.filter((s) => s.needsAttention), [spaces])

  const handleJumpAttention = useCallback(() => {
    if (attentionSpaces.length === 0) return
    const curIdx = attentionSpaces.findIndex((s) => s.id === focusedRef.current)
    if (curIdx !== -1 && attentionSpaces.length === 1) {
      commitEnterSpace(attentionSpaces[0].id)
      return
    }
    const next = attentionSpaces[(curIdx + 1) % attentionSpaces.length]
    if (next) setFocusedSpaceId(next.id)
  }, [attentionSpaces, commitEnterSpace])

  const handleStartRename = useCallback((space: SpaceInfo) => {
    setEditingSpaceId(space.id)
    setEditingValue(space.displayTitle)
  }, [])

  const handleCommitRename = useCallback(() => {
    if (!editingSpaceId) return
    void window.lucent.renameSpace(editingSpaceId, editingValue)
    setEditingSpaceId(null)
  }, [editingSpaceId, editingValue])

  const handleCancelRename = useCallback(() => {
    setEditingSpaceId(null)
  }, [])

  const handleToggleAttention = useCallback((space: SpaceInfo) => {
    void window.lucent.setSpaceAttention(space.id, !space.needsAttention, '需要你处理')
  }, [])

  const handleHibernateSpace = useCallback((spaceId: string) => {
    void window.lucent.hibernateSpace(spaceId)
  }, [])

  const handleCloseSpace = useCallback((spaceId: string) => {
    void window.lucent.closeSpace(spaceId)
  }, [])

  const handleCreateAndEnter = useCallback(() => {
    if (exitingSpaceId) return
    void window.lucent.createSpace({ activate: false, keepOverviewOpen: true }).then((sid) => {
      commitEnterSpace(sid)
    })
  }, [exitingSpaceId, commitEnterSpace])

  const handleCreateInGrid = useCallback(() => {
    void window.lucent.createSpace({ activate: false, keepOverviewOpen: true }).then((sid) => {
      setFocusedSpaceId(sid)
    })
  }, [])

  const handleCreateIsolatedSpace = useCallback(() => {
    void window.lucent
      .createSpace({ name: '独立账号空间', activate: false, keepOverviewOpen: true, isolated: true })
      .then((sid) => {
        setFocusedSpaceId(sid)
      })
  }, [])

  const handleSaveTemplate = useCallback(async () => {
    const clean = tplName.trim() || `工作现场 ${new Date().toLocaleDateString('zh-CN')}`
    await window.lucent.saveSessionTemplate(clean)
    setTplName('')
    const list = await window.lucent.listSessionTemplates()
    setTemplates(list)
  }, [tplName])

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: exitingSpaceId ? 0 : 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: exitingSpaceId ? 0.16 : 0.22, ease: [0.22, 1, 0.36, 1] }}
      onClick={handleCloseOverview}
      className="fixed inset-0 z-50 flex flex-col select-none overflow-hidden text-white"
      style={{
        background:
          'radial-gradient(ellipse 85% 60% at 50% -10%, rgba(44, 72, 114, 0.42), transparent 68%), radial-gradient(ellipse 65% 55% at 88% 92%, rgba(28, 56, 86, 0.32), transparent 64%), linear-gradient(180deg, #0d131d 0%, #111926 48%, #0c121b 100%)',
        willChange: 'opacity'
      }}
    >
      {/* Top Minimalist Mission Control Bar */}
      <header
        className={`h-[52px] ${window.lucent.platform === 'darwin' ? 'pl-[84px] pr-5' : 'px-5'} flex items-center justify-between app-drag shrink-0 relative z-20`}
      >
        {/* Left Subtle Return Pill + Workspace Templates & Isolated Space Triggers */}
        <div
          onClick={(e) => e.stopPropagation()}
          className="relative flex items-center gap-1.5 app-no-drag min-w-[200px]"
        >
          <button
            type="button"
            onClick={handleCloseOverview}
            title="返回当前空间 (Esc)"
            className="h-7 px-2.5 rounded-full text-[11.5px] font-medium text-white/50 hover:text-white/90 hover:bg-white/[0.08] flex items-center gap-1.5 transition cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>返回</span>
          </button>

          <button
            type="button"
            onClick={handleCreateIsolatedSpace}
            title="新建独立账号隔离空间（独立 Cookie / 登录态互不串号）"
            className="h-7 px-2.5 rounded-full bg-emerald-500/12 hover:bg-emerald-500/22 border border-emerald-400/25 text-[11px] font-medium text-emerald-200 flex items-center gap-1 transition cursor-pointer"
          >
            <Lock className="w-3 h-3" />
            <span>+ 独立账号</span>
          </button>

          <button
            type="button"
            onClick={() => setTemplatesOpen((v) => !v)}
            title="保存当前工作现场为模板，或一键还原常用工作台"
            className={`h-7 px-2.5 rounded-full border text-[11px] font-medium flex items-center gap-1 transition cursor-pointer ${
              templatesOpen
                ? 'bg-white/18 border-white/25 text-white'
                : 'bg-white/[0.05] hover:bg-white/[0.11] border-white/[0.09] text-white/70 hover:text-white'
            }`}
          >
            <FolderArchive className="w-3 h-3" />
            <span>工作模板{templates.length > 0 ? ` (${templates.length})` : ''}</span>
          </button>

          <AnimatePresence>
            {templatesOpen && (
              <motion.div
                initial={{ opacity: 0, y: -6, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -4, scale: 0.96 }}
                className="absolute left-0 top-10 z-50 w-[308px] rounded-2xl bg-[#151e2c]/95 border border-white/14 shadow-2xl p-3 space-y-2.5 backdrop-blur-xl"
              >
                <div className="text-[11.5px] font-semibold text-white/85 flex items-center justify-between">
                  <span>工作场景模板（一键保存与休眠恢复）</span>
                  <button
                    type="button"
                    onClick={() => setTemplatesOpen(false)}
                    className="text-white/45 hover:text-white cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="flex items-center gap-1.5">
                  <input
                    value={tplName}
                    onChange={(e) => setTplName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') void handleSaveTemplate()
                    }}
                    placeholder="输入模板名称（如：研发环境）..."
                    className="flex-1 h-7.5 px-2.5 rounded-lg bg-white/[0.08] border border-white/12 text-[11.5px] text-white placeholder:text-white/40 outline-none select-text"
                  />
                  <button
                    type="button"
                    onClick={() => void handleSaveTemplate()}
                    className="h-7.5 px-2.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 text-[11.5px] font-semibold flex items-center gap-1 cursor-pointer shrink-0 transition"
                  >
                    <Save className="w-3 h-3" />
                    <span>保存</span>
                  </button>
                </div>

                <div className="max-h-[210px] overflow-y-auto space-y-1">
                  {templates.length === 0 ? (
                    <div className="py-5 text-center text-[11px] text-white/40">
                      暂无模板，点击上方保存当前全部空间与标签
                    </div>
                  ) : (
                    templates.map((tpl) => (
                      <div
                        key={tpl.id}
                        className="px-2.5 py-2 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.07] flex items-center justify-between gap-2 transition"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setTemplatesOpen(false)
                            void window.lucent.applySessionTemplate(tpl.id)
                          }}
                          className="flex-1 text-left min-w-0 cursor-pointer"
                        >
                          <div className="text-[12px] font-medium text-white/90 truncate">
                            {tpl.name}
                          </div>
                          <div className="text-[10px] text-white/45">
                            {tpl.spaceCount} 空间 · {tpl.tabCount} 标签 · 点击恢复
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            void window.lucent.deleteSessionTemplate(tpl.id).then(setTemplates)
                          }
                          title="删除模板"
                          className="w-6 h-6 rounded-full hover:bg-rose-500/25 text-white/45 hover:text-rose-300 flex items-center justify-center cursor-pointer shrink-0"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Center: "N Spaces ↗" + Seamless Tab Deck Toggle */}
        <div
          onClick={(e) => e.stopPropagation()}
          className="flex items-center gap-2 app-no-drag"
        >
          <div className="flex items-center gap-1.5">
            <span className="text-[13px] font-medium text-white/80 tracking-[0.01em] tabular-nums">
              {spaces.length} {spaces.length === 1 ? 'Space' : 'Spaces'}
            </span>
            <button
              type="button"
              onClick={handleCreateInGrid}
              title="在网格中新建空间 (快捷键 N)"
              className="w-5 h-5 rounded-md text-white/45 hover:text-white/90 hover:bg-white/[0.1] flex items-center justify-center transition cursor-pointer"
            >
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <span className="w-[1px] h-3.5 bg-white/14" />

          <button
            type="button"
            onClick={() => onSwitchOverviewMode('tabs')}
            title="切换至全景标签指挥台（可视化卡片墙 / 按网站归类 / 批量整理）"
            className="h-6 px-2.5 rounded-full bg-white/[0.06] hover:bg-white/[0.13] border border-white/[0.08] text-[11.5px] font-medium text-white/65 hover:text-white flex items-center gap-1.5 transition cursor-pointer tabular-nums"
          >
            <LayoutGrid className="w-3 h-3" />
            <span>全部标签 · {allTabsCount}</span>
          </button>
        </div>

        {/* Right: Attention Badge + Minimal Window Controls */}
        <div
          onClick={(e) => e.stopPropagation()}
          className="flex items-center justify-end gap-1.5 app-no-drag min-w-[120px]"
        >
          <AnimatePresence>
            {attentionSpaces.length > 0 && (
              <motion.button
                type="button"
                initial={{ opacity: 0, scale: 0.7 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.7 }}
                whileTap={{ scale: 0.92 }}
                onClick={handleJumpAttention}
                title={`有 ${attentionSpaces.length} 个空间需要你处理（点击定位）`}
                className="relative w-7 h-7 mr-1.5 rounded-full bg-white/[0.11] hover:bg-white/[0.18] border border-white/[0.12] text-[11.5px] font-semibold text-white/90 flex items-center justify-center tabular-nums transition cursor-pointer"
              >
                {attentionSpaces.length}
                <span className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.95)]" />
              </motion.button>
            )}
          </AnimatePresence>

          {window.lucent.platform !== 'darwin' && (
            <>
              <button
                type="button"
                onClick={() => void window.lucent.minimizeWindow()}
                title="最小化"
                className="w-7 h-7 rounded-full flex items-center justify-center text-white/55 hover:text-white hover:bg-white/10 transition cursor-pointer"
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => void window.lucent.toggleMaximizeWindow()}
                title={isMaximized ? '还原' : '最大化'}
                className="w-7 h-7 rounded-full flex items-center justify-center text-white/55 hover:text-white hover:bg-white/10 transition cursor-pointer"
              >
                {isMaximized ? <Minimize2 className="w-3 h-3" /> : <Maximize2 className="w-3 h-3" />}
              </button>
              <button
                type="button"
                onClick={() => void window.lucent.closeWindow()}
                title="关闭窗口"
                className="w-7 h-7 rounded-full flex items-center justify-center text-white/55 hover:text-white hover:bg-rose-500/85 transition cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </>
          )}
        </div>
      </header>

      {/* Main 4-Column Responsive Space Cards Grid */}
      <motion.div
        initial={{ scale: 1.045 }}
        animate={{ scale: exitingSpaceId ? 1.03 : 1 }}
        transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
        className="flex-1 overflow-y-auto px-8 xl:px-11 pt-3 pb-24"
        style={{ willChange: 'transform' }}
      >
        <div className="max-w-[1440px] mx-auto grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-x-6 gap-y-7">
          {spaces.map((space, idx) => (
            <SpaceCard
              key={space.id}
              space={space}
              index={idx}
              theme={theme}
              thumbnail={thumbnails[space.id]}
              isFocused={space.id === focusedSpaceId}
              isExitingTarget={space.id === exitingSpaceId}
              isAnyExiting={Boolean(exitingSpaceId)}
              canClose={spaces.length > 1}
              now={now}
              isEditing={editingSpaceId === space.id}
              editingValue={editingValue}
              onHover={setFocusedSpaceId}
              onSelect={commitEnterSpace}
              onStartRename={handleStartRename}
              onChangeRename={setEditingValue}
              onCommitRename={handleCommitRename}
              onCancelRename={handleCancelRename}
              onToggleAttention={handleToggleAttention}
              onHibernate={handleHibernateSpace}
              onClose={handleCloseSpace}
            />
          ))}

          {/* "+" New Space Card (exact 16:10 grid alignment) */}
          <motion.div
            initial={{ opacity: 0, y: 14, scale: 0.96 }}
            animate={
              exitingSpaceId
                ? { opacity: 0, scale: 0.96 }
                : { opacity: 1, y: 0, scale: 1 }
            }
            transition={{
              duration: exitingSpaceId ? 0.14 : 0.28,
              delay: exitingSpaceId ? 0 : Math.min(spaces.length * 0.024, 0.15),
              ease: [0.22, 1, 0.36, 1]
            }}
            className="flex flex-col min-w-0"
            style={{ willChange: 'transform, opacity' }}
          >
            <div className="p-[3px]">
              <motion.button
                type="button"
                whileHover={exitingSpaceId ? undefined : { y: -3, scale: 1.018 }}
                whileTap={exitingSpaceId ? undefined : { scale: 0.98 }}
                transition={{ type: 'spring', stiffness: 460, damping: 32, mass: 0.7 }}
                onClick={(e) => {
                  e.stopPropagation()
                  if (e.shiftKey) {
                    handleCreateInGrid()
                  } else {
                    handleCreateAndEnter()
                  }
                }}
                title="新建空间（点击进入 · Shift+点击留在总览）"
                className="group w-full aspect-[16/10] rounded-[11px] bg-white/[0.038] hover:bg-white/[0.075] border border-white/[0.07] hover:border-white/[0.17] flex items-center justify-center transition-colors duration-200 cursor-pointer"
                style={{ willChange: 'transform' }}
              >
                <Plus className="w-7 h-7 stroke-[1.75] text-white/32 group-hover:text-white/75 group-hover:scale-110 transition-all duration-200" />
              </motion.button>
            </div>
          </motion.div>
        </div>
      </motion.div>

      {/* Bottom Floating Keyboard Hint Capsule */}
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: exitingSpaceId ? 0 : 1, y: exitingSpaceId ? 8 : 0 }}
        transition={{ duration: 0.24, delay: exitingSpaceId ? 0 : 0.08, ease: [0.22, 1, 0.36, 1] }}
        className="pointer-events-none fixed bottom-5 left-1/2 -translate-x-1/2 z-20"
      >
        <div className="px-4 py-2 rounded-[12px] bg-[#161e2b]/88 border border-white/[0.09] shadow-[0_12px_32px_rgba(0,0,0,0.45)] flex items-center gap-2 text-[12px] text-white/58">
          <Keyboard className="w-3.5 h-3.5 text-white/42 shrink-0" />
          <span className="flex items-center gap-1.5">
            <span>按住</span>
            <kbd
              className={`px-1.5 py-0.5 rounded-[5px] border font-mono text-[11px] leading-none transition-colors ${
                altCycling
                  ? 'bg-sky-400/25 border-sky-300/45 text-sky-200'
                  : 'bg-white/[0.09] border-white/[0.14] text-white/85'
              }`}
            >
              Alt
            </kbd>
            <span>后连按</span>
            <kbd
              className={`px-1.5 py-0.5 rounded-[5px] border font-mono text-[11px] leading-none transition-colors ${
                altCycling
                  ? 'bg-sky-400/25 border-sky-300/45 text-sky-200'
                  : 'bg-white/[0.09] border-white/[0.14] text-white/85'
              }`}
            >
              S
            </kbd>
            <span>，可快速切换空间。</span>
          </span>
        </div>
      </motion.div>
    </motion.div>
  )
}
