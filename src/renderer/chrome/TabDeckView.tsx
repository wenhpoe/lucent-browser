import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import {
  ArrowLeft,
  Bookmark,
  Check,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  CopyMinus,
  Download,
  FolderInput,
  FolderPlus,
  Globe,
  History,
  Layers,
  LayoutGrid,
  List,
  Maximize2,
  Minimize2,
  Minus,
  Moon,
  Pin,
  Plus,
  Search,
  Settings,
  Sparkles,
  Square,
  Trash2,
  Volume2,
  VolumeX,
  X,
  Zap
} from 'lucide-react'
import type { OverviewMode, SpaceInfo, TabGroupInfo, TabInfo, ThemeId } from '@shared/types'
import { TAB_GROUP_COLORS } from '@renderer/styles/group-colors'
import { SPACE_THEMES } from '@renderer/styles/themes'
import { useBrowserStore } from '@renderer/store/use-browser-store'

interface TabDeckViewProps {
  allTabs: TabInfo[]
  allTabGroups: TabGroupInfo[]
  spaces: SpaceInfo[]
  activeSpaceId: string
  activeTabId: string | null
  theme: ThemeId
  isMaximized: boolean
  onSwitchOverviewMode: (mode: OverviewMode) => void
}

type ViewLayout = 'grid' | 'list'
type ClusterMode = 'group' | 'domain' | 'space' | 'flat'
type StatusFacet = 'all' | 'active' | 'hibernated' | 'audible' | 'duplicates'

function extractDomain(url: string): string {
  if (url.startsWith('lucent://')) return 'Lucent 内置页'
  try {
    return new URL(url).hostname.replace(/^www\./, '').toLowerCase()
  } catch {
    return '其他页面'
  }
}

function friendlyDomainLabel(domain: string): string {
  const map: Record<string, string> = {
    'github.com': 'GitHub',
    'bilibili.com': 'Bilibili',
    'zhihu.com': '知乎',
    'google.com': 'Google',
    'bing.com': 'Bing',
    'baidu.com': '百度',
    'trip.com': '携程 / Trip',
    'hk.trip.com': '携程 / Trip',
    'ctrip.com': '携程',
    'xiaohongshu.com': '小红书',
    'youtube.com': 'YouTube',
    'openai.com': 'OpenAI',
    'deepseek.com': 'DeepSeek'
  }
  return map[domain] ?? domain
}

function formatRelativeTime(ts?: number, now = Date.now()): string {
  if (!ts) return '刚刚'
  const diffSec = Math.max(0, Math.floor((now - ts) / 1000))
  if (diffSec < 60) return '刚刚'
  const diffMin = Math.floor(diffSec / 60)
  if (diffMin < 60) return `${diffMin} 分钟前`
  const diffHr = Math.floor(diffMin / 60)
  if (diffHr < 24) return `${diffHr} 小时前`
  return `${Math.floor(diffHr / 24)} 天前`
}

const TabMiniPreview = memo(function TabMiniPreview({
  tab,
  thumbnail,
  theme
}: {
  tab: TabInfo
  thumbnail?: string
  theme: ThemeId
}): React.JSX.Element {
  if (thumbnail) {
    return (
      <img
        src={thumbnail}
        alt={tab.title}
        draggable={false}
        className={`w-full h-full object-cover object-top ${
          tab.isHibernated ? 'opacity-78 saturate-[0.85]' : ''
        }`}
      />
    )
  }

  const palette = SPACE_THEMES[theme] ?? SPACE_THEMES.alabaster
  if (tab.isInternal && (!tab.url || tab.url === 'lucent://newtab')) {
    return (
      <div
        className="w-full h-full flex flex-col items-center justify-center relative overflow-hidden"
        style={{
          background: `radial-gradient(circle at 72% 30%, ${palette.swatch[2]}dd, transparent 60%), linear-gradient(145deg, ${palette.swatch[0]}, ${palette.swatch[1]})`
        }}
      >
        <Sparkles className="w-5 h-5 text-white/85 mb-1.5" />
        <div className="w-[52%] h-4 rounded-full bg-white/70 border border-white/60" />
      </div>
    )
  }

  if (tab.isInternal) {
    let icon = <Sparkles className="w-5 h-5 text-sky-300" />
    if (tab.url.startsWith('lucent://settings')) icon = <Settings className="w-5 h-5 text-sky-300" />
    else if (tab.url.startsWith('lucent://bookmarks')) icon = <Bookmark className="w-5 h-5 text-amber-300" />
    else if (tab.url.startsWith('lucent://history')) icon = <History className="w-5 h-5 text-indigo-300" />
    else if (tab.url.startsWith('lucent://downloads')) icon = <Download className="w-5 h-5 text-emerald-300" />

    return (
      <div className="w-full h-full bg-gradient-to-br from-[#1b2434] to-[#111722] flex flex-col items-center justify-center gap-1.5 p-3">
        <div className="w-9 h-9 rounded-xl bg-white/[0.08] border border-white/10 flex items-center justify-center">
          {icon}
        </div>
        <span className="text-[11px] font-medium text-white/75 truncate max-w-[90%]">
          {tab.title}
        </span>
      </div>
    )
  }

  return (
    <div className="w-full h-full bg-gradient-to-br from-[#1a2230] to-[#111722] flex flex-col items-center justify-center gap-1.5 p-3">
      <div className="w-9 h-9 rounded-xl bg-white/[0.08] border border-white/10 flex items-center justify-center">
        {tab.favicon ? (
          <img src={tab.favicon} alt="" className="w-5 h-5 rounded" />
        ) : (
          <Globe className="w-4 h-4 text-white/55" />
        )}
      </div>
      <span className="text-[10.5px] text-white/60 truncate max-w-[90%]">
        {extractDomain(tab.url)}
      </span>
    </div>
  )
})

interface TabCardProps {
  tab: TabInfo
  index: number
  thumbnail?: string
  group?: TabGroupInfo
  spaceName?: string
  showSpaceBadge: boolean
  showGroupInFooter: boolean
  isActive: boolean
  isDuplicate: boolean
  isSelected: boolean
  selectMode: boolean
  theme: ThemeId
  now: number
  onActivate: (tabId: string) => void
  onToggleSelect: (tabId: string) => void
  onDragStartTab: (tabId: string) => void
  onDragEndTab: () => void
}

const TabGridCard = memo(function TabGridCard({
  tab,
  index,
  thumbnail,
  group,
  spaceName,
  showSpaceBadge,
  showGroupInFooter,
  isActive,
  isDuplicate,
  isSelected,
  selectMode,
  theme,
  now,
  onActivate,
  onToggleSelect,
  onDragStartTab,
  onDragEndTab
}: TabCardProps): React.JSX.Element {
  const grpPal = group ? TAB_GROUP_COLORS[group.color] ?? TAB_GROUP_COLORS.blue : null

  return (
    <motion.div
      initial={{ opacity: 0, y: 10, scale: 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, scale: 0.95 }}
      transition={{
        duration: 0.22,
        delay: Math.min(index * 0.015, 0.12),
        ease: [0.22, 1, 0.36, 1]
      }}
      draggable
      onDragStart={(e) => {
        const de = e as unknown as React.DragEvent<HTMLDivElement>
        de.dataTransfer?.setData('text/lucent-tab-id', tab.id)
        if (de.dataTransfer) de.dataTransfer.effectAllowed = 'move'
        onDragStartTab(tab.id)
      }}
      onDragEnd={onDragEndTab}
      onClick={(e) => {
        e.stopPropagation()
        if (selectMode || e.ctrlKey || e.metaKey) {
          onToggleSelect(tab.id)
        } else {
          onActivate(tab.id)
        }
      }}
      className={`group flex flex-col min-w-0 rounded-[14px] p-1.5 transition-colors cursor-pointer ${
        isSelected
          ? 'bg-sky-500/18 ring-[1.5px] ring-sky-400/85'
          : 'hover:bg-white/[0.045]'
      }`}
      style={{ willChange: 'transform, opacity' }}
    >
      {/* 16:10 Visual Thumbnail Surface */}
      <motion.div
        whileHover={{ y: -2, scale: 1.014 }}
        whileTap={{ scale: 0.988 }}
        transition={{ type: 'spring', stiffness: 460, damping: 34, mass: 0.68 }}
        className={`relative aspect-[16/10] w-full rounded-[10px] overflow-hidden bg-[#151c27] shadow-[0_10px_26px_rgba(0,0,0,0.38)] ${
          isActive
            ? 'ring-[2px] ring-white/95 shadow-[0_0_20px_rgba(255,255,255,0.18)]'
            : 'ring-1 ring-white/[0.09] group-hover:ring-white/[0.22]'
        }`}
        style={{ willChange: 'transform' }}
      >
        {/* Top Colored Group Accent Strip */}
        {grpPal && (
          <div
            style={{ backgroundColor: grpPal.dot }}
            className="absolute top-0 left-0 right-0 h-[3px] z-20"
          />
        )}

        <TabMiniPreview tab={tab} thumbnail={thumbnail} theme={theme} />

        {/* Top-Left: Multi-select Checkbox (clean hover reveal, zero gap) */}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation()
            onToggleSelect(tab.id)
          }}
          title={isSelected ? '取消选中' : '勾选此标签以便批量操作'}
          className={`absolute top-2 left-2 z-20 w-5 h-5 rounded-md flex items-center justify-center border transition cursor-pointer ${
            isSelected
              ? 'bg-sky-500 border-sky-300 text-white opacity-100'
              : selectMode
                ? 'bg-slate-950/75 border-white/35 text-white/75 opacity-100 hover:border-white/80'
                : 'bg-slate-950/70 border-white/25 text-white/70 opacity-0 group-hover:opacity-100 hover:border-white/80'
          }`}
        >
          {isSelected && <Check className="w-3 h-3 stroke-[2.5]" />}
        </button>

        {/* Bottom-Left: Crisp Status Pills (never obscure top webpage header!) */}
        <div className="absolute bottom-2 left-2 z-20 flex items-center gap-1">
          {isActive && (
            <span className="px-1.5 py-0.5 rounded-md bg-white text-slate-950 text-[9.5px] font-bold leading-none shadow-md">
              当前
            </span>
          )}
          {tab.isPinned && (
            <span className="w-5 h-5 rounded-md bg-slate-950/80 border border-white/15 flex items-center justify-center text-sky-300">
              <Pin className="w-2.5 h-2.5" />
            </span>
          )}
          {tab.isAudible && !tab.isMuted && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                void window.lucent.toggleMuteTab(tab.id)
              }}
              title="正在播放声音（点击静音）"
              className="px-1.5 py-0.5 rounded-md bg-amber-400 text-slate-950 text-[9.5px] font-bold leading-none flex items-center gap-0.5 cursor-pointer shadow-md"
            >
              <Volume2 className="w-2.5 h-2.5" />
              <span>发声</span>
            </button>
          )}
          {tab.isHibernated && (
            <span className="px-1.5 py-0.5 rounded-md bg-slate-950/85 border border-emerald-400/35 text-emerald-300 text-[9.5px] font-semibold leading-none flex items-center gap-0.5 shadow-md">
              <Moon className="w-2.5 h-2.5" />
              <span>休眠 · 0M</span>
            </span>
          )}
          {isDuplicate && (
            <span className="px-1.5 py-0.5 rounded-md bg-rose-500/95 text-white text-[9.5px] font-bold leading-none shadow-md">
              重复
            </span>
          )}
        </div>

        {/* Top-Right Hover Quick Actions */}
        <div
          onClick={(e) => e.stopPropagation()}
          className="absolute top-2 right-2 z-20 flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity duration-150"
        >
          <button
            type="button"
            onClick={() => void window.lucent.togglePinTab(tab.id)}
            title={tab.isPinned ? '取消固定' : '固定标签页'}
            className={`w-6 h-6 rounded-full border flex items-center justify-center transition cursor-pointer ${
              tab.isPinned
                ? 'bg-sky-500/85 border-sky-300 text-white'
                : 'bg-slate-950/75 hover:bg-slate-900 border-white/15 text-white/80 hover:text-white'
            }`}
          >
            <Pin className="w-3 h-3" />
          </button>

          {!tab.isInternal && !tab.isHibernated && (
            <button
              type="button"
              onClick={() => void window.lucent.batchHibernateTabs([tab.id])}
              title="休眠释放内存（保留预览）"
              className="w-6 h-6 rounded-full bg-slate-950/75 hover:bg-slate-900 border border-white/15 text-white/80 hover:text-emerald-300 flex items-center justify-center transition cursor-pointer"
            >
              <Moon className="w-3 h-3" />
            </button>
          )}

          <button
            type="button"
            onClick={() => void window.lucent.closeTab(tab.id)}
            title="关闭标签页"
            className="w-6 h-6 rounded-full bg-slate-950/75 hover:bg-rose-500 border border-white/15 text-white/80 hover:text-white flex items-center justify-center transition cursor-pointer"
          >
            <X className="w-3 h-3" />
          </button>
        </div>
      </motion.div>

      {/* Card Footer */}
      <div className="mt-2 px-1 flex items-start gap-2 min-w-0">
        <div className="w-4 h-4 rounded-sm mt-0.5 shrink-0 flex items-center justify-center overflow-hidden">
          {tab.favicon ? (
            <img src={tab.favicon} alt="" className="w-4 h-4 rounded-sm" />
          ) : tab.isInternal ? (
            <Sparkles className="w-3.5 h-3.5 text-sky-300" />
          ) : (
            <Globe className="w-3.5 h-3.5 text-white/45" />
          )}
        </div>
        <div className="flex-1 min-w-0">
          <div className="text-[12px] font-medium text-white/92 leading-snug line-clamp-1">
            {tab.title || tab.url}
          </div>
          <div className="mt-0.5 flex items-center justify-between gap-1.5 text-[10.5px] text-white/42">
            <div className="flex items-center gap-1.5 min-w-0">
              {showGroupInFooter && grpPal && group && (
                <span className="inline-flex items-center gap-1 shrink-0 text-white/70">
                  <span
                    style={{ backgroundColor: grpPal.dot }}
                    className="w-1.5 h-1.5 rounded-full"
                  />
                  <span className="max-w-[64px] truncate">{group.name}</span>
                </span>
              )}
              <span className="truncate">{extractDomain(tab.url)}</span>
              {showSpaceBadge && spaceName && (
                <span className="px-1.5 py-[0.5px] rounded bg-white/[0.08] text-white/60 text-[9.5px] max-w-[78px] truncate shrink-0">
                  {spaceName}
                </span>
              )}
            </div>
            <span className="shrink-0 tabular-nums">{formatRelativeTime(tab.lastActiveAt, now)}</span>
          </div>
        </div>
      </div>
    </motion.div>
  )
})

const TabListRow = memo(function TabListRow({
  tab,
  thumbnail,
  group,
  spaceName,
  showSpaceBadge,
  showGroupInFooter,
  isActive,
  isDuplicate,
  isSelected,
  selectMode,
  theme,
  now,
  onActivate,
  onToggleSelect,
  onDragStartTab,
  onDragEndTab
}: Omit<TabCardProps, 'index'>): React.JSX.Element {
  const grpPal = group ? TAB_GROUP_COLORS[group.color] ?? TAB_GROUP_COLORS.blue : null

  return (
    <div
      draggable
      onDragStart={(e) => {
        e.dataTransfer?.setData('text/lucent-tab-id', tab.id)
        if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move'
        onDragStartTab(tab.id)
      }}
      onDragEnd={onDragEndTab}
      onClick={(e) => {
        e.stopPropagation()
        if (selectMode || e.ctrlKey || e.metaKey) {
          onToggleSelect(tab.id)
        } else {
          onActivate(tab.id)
        }
      }}
      className={`group h-[48px] px-2.5 rounded-xl flex items-center gap-2.5 transition cursor-pointer ${
        isSelected
          ? 'bg-sky-500/20 ring-1 ring-sky-400/70'
          : isActive
            ? 'bg-white/[0.11] ring-1 ring-white/25'
            : 'bg-white/[0.03] hover:bg-white/[0.075] border border-white/[0.05]'
      }`}
    >
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation()
          onToggleSelect(tab.id)
        }}
        className={`w-4.5 h-4.5 rounded flex items-center justify-center border shrink-0 transition cursor-pointer ${
          isSelected
            ? 'bg-sky-500 border-sky-300 text-white'
            : 'border-white/20 text-transparent group-hover:border-white/45'
        }`}
      >
        <Check className="w-3 h-3 stroke-[2.5]" />
      </button>

      {/* Crisp Mini Live Thumbnail */}
      <div className="w-[52px] h-[32px] rounded-md overflow-hidden bg-[#151c27] ring-1 ring-white/10 shrink-0">
        <TabMiniPreview tab={tab} thumbnail={thumbnail} theme={theme} />
      </div>

      {/* Favicon + Title + Domain */}
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-1.5 min-w-0">
          {tab.favicon ? (
            <img src={tab.favicon} alt="" className="w-3.5 h-3.5 rounded-sm shrink-0" />
          ) : (
            <Globe className="w-3.5 h-3.5 text-white/45 shrink-0" />
          )}
          <span className="text-[12.5px] font-medium text-white/92 truncate">
            {tab.title || tab.url}
          </span>
          {isActive && (
            <span className="px-1.5 py-0.5 rounded bg-white text-slate-950 text-[9px] font-bold shrink-0">
              当前
            </span>
          )}
          {isDuplicate && (
            <span className="px-1.5 py-0.5 rounded bg-rose-500/90 text-white text-[9px] font-bold shrink-0">
              重复
            </span>
          )}
          {tab.isHibernated && (
            <span className="px-1.5 py-0.5 rounded bg-emerald-500/18 text-emerald-300 text-[9.5px] font-medium shrink-0">
              已休眠
            </span>
          )}
          {tab.isAudible && !tab.isMuted && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                void window.lucent.toggleMuteTab(tab.id)
              }}
              className="px-1.5 py-0.5 rounded bg-amber-400 text-slate-950 text-[9.5px] font-bold flex items-center gap-0.5 shrink-0 cursor-pointer"
            >
              <Volume2 className="w-2.5 h-2.5" />
              发声
            </button>
          )}
        </div>
        <div className="text-[10.5px] text-white/40 truncate mt-0.5">{tab.url}</div>
      </div>

      {/* Group & Space Badges */}
      <div className="flex items-center gap-1.5 shrink-0">
        {showGroupInFooter && grpPal && group && (
          <span
            style={{ backgroundColor: grpPal.softBg, color: grpPal.text, borderColor: grpPal.border }}
            className="px-2 py-0.5 rounded-full border text-[10.5px] font-medium flex items-center gap-1"
          >
            <span style={{ backgroundColor: grpPal.dot }} className="w-1.5 h-1.5 rounded-full" />
            {group.name}
          </span>
        )}
        {showSpaceBadge && spaceName && (
          <span className="px-2 py-0.5 rounded-full bg-white/[0.08] text-white/65 text-[10px]">
            {spaceName}
          </span>
        )}
        <span className="text-[10.5px] text-white/35 tabular-nums w-14 text-right">
          {formatRelativeTime(tab.lastActiveAt, now)}
        </span>
      </div>

      {/* Row Quick Actions */}
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition shrink-0"
      >
        {!tab.isInternal && (
          <button
            type="button"
            onClick={() => void window.lucent.toggleMuteTab(tab.id)}
            title={tab.isMuted ? '取消静音' : '静音'}
            className="w-6 h-6 rounded-full hover:bg-white/12 text-white/65 hover:text-white flex items-center justify-center cursor-pointer"
          >
            {tab.isMuted ? <VolumeX className="w-3.5 h-3.5 text-rose-400" /> : <Volume2 className="w-3.5 h-3.5" />}
          </button>
        )}
        {!tab.isInternal && !tab.isHibernated && (
          <button
            type="button"
            onClick={() => void window.lucent.batchHibernateTabs([tab.id])}
            title="休眠释放内存"
            className="w-6 h-6 rounded-full hover:bg-white/12 text-white/65 hover:text-emerald-300 flex items-center justify-center cursor-pointer"
          >
            <Moon className="w-3.5 h-3.5" />
          </button>
        )}
        <button
          type="button"
          onClick={() => void window.lucent.closeTab(tab.id)}
          title="关闭标签"
          className="w-6 h-6 rounded-full hover:bg-rose-500/85 text-white/65 hover:text-white flex items-center justify-center cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  )
})

export function TabDeckView({
  allTabs,
  allTabGroups,
  spaces,
  activeSpaceId,
  activeTabId,
  theme,
  isMaximized,
  onSwitchOverviewMode
}: TabDeckViewProps): React.JSX.Element {
  const [thumbnails, setThumbnails] = useState<Record<string, string>>({})
  const [query, setQuery] = useState('')
  const [scopeAllSpaces, setScopeAllSpaces] = useState(true)
  const [viewLayout, setViewLayout] = useState<ViewLayout>('grid')
  const [clusterMode, setClusterMode] = useState<ClusterMode>(() =>
    allTabGroups.length > 0 ? 'group' : 'domain'
  )
  const [statusFacet, setStatusFacet] = useState<StatusFacet>('all')
  const [selectedGroupFilter, setSelectedGroupFilter] = useState<string | null>(null)
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set())
  const [selectMode, setSelectMode] = useState(false)
  const [collapsedSections, setCollapsedSections] = useState<Set<string>>(() => new Set())
  const [draggingTabId, setDraggingTabId] = useState<string | null>(null)
  const [dropTargetId, setDropTargetId] = useState<string | null>(null)
  const [spacePickerOpen, setSpacePickerOpen] = useState(false)
  const [now, setNow] = useState(() => Date.now())

  const searchRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    void window.lucent.getTabThumbnails().then(setThumbnails)
    const unsub = window.lucent.onTabThumbnailUpdated(({ tabId, dataUrl }) => {
      setThumbnails((prev) => ({ ...prev, [tabId]: dataUrl }))
    })
    requestAnimationFrame(() => searchRef.current?.focus())
    const timer = setInterval(() => setNow(Date.now()), 15_000)
    return () => {
      unsub()
      clearInterval(timer)
    }
  }, [])

  // Keyboard shortcuts: Esc to clear selection / close Deck, Tab to flip Spaces <-> Deck when not typing
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        e.preventDefault()
        if (query) {
          setQuery('')
        } else if (selectedIds.size > 0 || selectMode) {
          setSelectedIds(new Set())
          setSelectMode(false)
        } else {
          onSwitchOverviewMode('closed')
        }
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [query, selectedIds.size, selectMode, onSwitchOverviewMode])

  const groupMap = useMemo(() => {
    const m = new Map<string, TabGroupInfo>()
    for (const g of allTabGroups) m.set(g.id, g)
    return m
  }, [allTabGroups])

  const spaceMap = useMemo(() => {
    const m = new Map<string, SpaceInfo>()
    for (const s of spaces) m.set(s.id, s)
    return m
  }, [spaces])

  const scopedTabs = useMemo(
    () => (scopeAllSpaces ? allTabs : allTabs.filter((t) => t.spaceId === activeSpaceId)),
    [allTabs, scopeAllSpaces, activeSpaceId]
  )

  // Detect duplicate external URLs for instant cleanup badge
  const duplicateTabIds = useMemo(() => {
    const counts = new Map<string, number>()
    for (const t of scopedTabs) {
      if (t.isInternal) continue
      const key = t.url.replace(/#.*$/, '')
      counts.set(key, (counts.get(key) ?? 0) + 1)
    }
    const dups = new Set<string>()
    for (const t of scopedTabs) {
      if (t.isInternal) continue
      const key = t.url.replace(/#.*$/, '')
      if ((counts.get(key) ?? 0) > 1) dups.add(t.id)
    }
    return dups
  }, [scopedTabs])

  const facetCounts = useMemo(() => {
    let active = 0
    let hibernated = 0
    let audible = 0
    for (const t of scopedTabs) {
      if (t.isHibernated) hibernated++
      else active++
      if (t.isAudible && !t.isMuted) audible++
    }
    return {
      all: scopedTabs.length,
      active,
      hibernated,
      audible,
      duplicates: duplicateTabIds.size
    }
  }, [scopedTabs, duplicateTabIds])

  const filteredTabs = useMemo(() => {
    const q = query.trim().toLowerCase()
    return scopedTabs.filter((t) => {
      if (statusFacet === 'active' && t.isHibernated) return false
      if (statusFacet === 'hibernated' && !t.isHibernated) return false
      if (statusFacet === 'audible' && !(t.isAudible && !t.isMuted)) return false
      if (statusFacet === 'duplicates' && !duplicateTabIds.has(t.id)) return false
      if (selectedGroupFilter === '__ungrouped__' && t.groupId) return false
      if (
        selectedGroupFilter &&
        selectedGroupFilter !== '__ungrouped__' &&
        t.groupId !== selectedGroupFilter
      ) {
        return false
      }
      if (!q) return true
      const grpName = t.groupId ? groupMap.get(t.groupId)?.name ?? '' : ''
      const spName = spaceMap.get(t.spaceId)?.displayTitle ?? ''
      return (
        t.title.toLowerCase().includes(q) ||
        t.url.toLowerCase().includes(q) ||
        grpName.toLowerCase().includes(q) ||
        spName.toLowerCase().includes(q)
      )
    })
  }, [scopedTabs, statusFacet, selectedGroupFilter, duplicateTabIds, query, groupMap, spaceMap])

  // Build visual sections according to ClusterMode
  interface TabSection {
    key: string
    title: string
    dotColor?: string
    groupId?: string
    isDomainBucket?: boolean
    tabs: TabInfo[]
  }

  const sections = useMemo<TabSection[]>(() => {
    if (clusterMode === 'flat' || query.trim()) {
      return [{ key: 'flat', title: '匹配结果', tabs: filteredTabs }]
    }

    if (clusterMode === 'group') {
      const buckets = new Map<string, TabInfo[]>()
      const ungrouped: TabInfo[] = []
      for (const t of filteredTabs) {
        if (t.groupId && groupMap.has(t.groupId)) {
          const arr = buckets.get(t.groupId) ?? []
          arr.push(t)
          buckets.set(t.groupId, arr)
        } else {
          ungrouped.push(t)
        }
      }
      const list: TabSection[] = []
      for (const g of allTabGroups) {
        const arr = buckets.get(g.id)
        if (!arr || arr.length === 0) continue
        const pal = TAB_GROUP_COLORS[g.color] ?? TAB_GROUP_COLORS.blue
        list.push({
          key: `grp:${g.id}`,
          title: g.name,
          dotColor: pal.dot,
          groupId: g.id,
          tabs: arr
        })
      }
      if (ungrouped.length > 0) {
        list.push({ key: 'grp:ungrouped', title: '未分组标签', tabs: ungrouped })
      }
      return list
    }

    if (clusterMode === 'domain') {
      const buckets = new Map<string, TabInfo[]>()
      for (const t of filteredTabs) {
        const d = extractDomain(t.url)
        const arr = buckets.get(d) ?? []
        arr.push(t)
        buckets.set(d, arr)
      }
      return [...buckets.entries()]
        .sort((a, b) => b[1].length - a[1].length)
        .map(([domain, arr]) => ({
          key: `dom:${domain}`,
          title: friendlyDomainLabel(domain),
          isDomainBucket: domain !== 'Lucent 内置页',
          tabs: arr
        }))
    }

    // clusterMode === 'space'
    const buckets = new Map<string, TabInfo[]>()
    for (const t of filteredTabs) {
      const arr = buckets.get(t.spaceId) ?? []
      arr.push(t)
      buckets.set(t.spaceId, arr)
    }
    return spaces
      .map((s) => ({
        key: `spc:${s.id}`,
        title: s.displayTitle,
        dotColor: s.id === activeSpaceId ? '#38bdf8' : undefined,
        tabs: buckets.get(s.id) ?? []
      }))
      .filter((sec) => sec.tabs.length > 0)
  }, [clusterMode, query, filteredTabs, groupMap, allTabGroups, spaces, activeSpaceId])

  const handleActivateTab = useCallback((tabId: string) => {
    void window.lucent.switchTab(tabId)
  }, [])

  const handleToggleSelect = useCallback((tabId: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (next.has(tabId)) next.delete(tabId)
      else next.add(tabId)
      if (next.size > 0) setSelectMode(true)
      return next
    })
  }, [])

  const handleDropOnGroup = useCallback(
    (e: React.DragEvent, targetGroupId: string | '__new__') => {
      e.preventDefault()
      setDropTargetId(null)
      const tabId = e.dataTransfer.getData('text/lucent-tab-id') || draggingTabId
      setDraggingTabId(null)
      if (!tabId) return
      if (targetGroupId === '__new__') {
        void window.lucent.batchGroupTabs([tabId])
      } else {
        void window.lucent.assignTabToGroup(tabId, targetGroupId)
      }
    },
    [draggingTabId]
  )

  const toggleSectionCollapse = (key: string): void => {
    setCollapsedSections((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }

  const selectedArray = useMemo(() => [...selectedIds], [selectedIds])

  const visibleGroups = useMemo(() => {
    const used = new Set(scopedTabs.map((t) => t.groupId).filter(Boolean))
    return allTabGroups.filter((g) => used.has(g.id))
  }, [scopedTabs, allTabGroups])

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
      className="fixed inset-0 z-50 flex flex-col select-none overflow-hidden text-white"
      style={{
        background:
          'radial-gradient(ellipse 85% 60% at 50% -10%, rgba(44, 72, 114, 0.44), transparent 68%), radial-gradient(ellipse 65% 55% at 88% 92%, rgba(28, 56, 86, 0.32), transparent 64%), linear-gradient(180deg, #0d131d 0%, #111926 48%, #0c121b 100%)',
        willChange: 'opacity'
      }}
    >
      {/* Top Unified Mission Control Header */}
      <header
        className={`h-[54px] ${window.lucent.platform === 'darwin' ? 'pl-[84px] pr-5' : 'px-5'} flex items-center justify-between app-drag shrink-0 relative z-20`}
      >
        <div className="flex items-center gap-2 app-no-drag min-w-[140px]">
          <button
            type="button"
            onClick={() => onSwitchOverviewMode('closed')}
            title="返回浏览 (Esc)"
            className="h-7 px-2.5 rounded-full text-[11.5px] font-medium text-white/55 hover:text-white hover:bg-white/[0.08] flex items-center gap-1.5 transition cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>返回</span>
          </button>
        </div>

        {/* Center Mode Switcher: Spaces <-> All Tabs Deck */}
        <div className="p-0.5 rounded-full bg-white/[0.07] border border-white/[0.1] flex items-center gap-0.5 app-no-drag">
          <button
            type="button"
            onClick={() => onSwitchOverviewMode('spaces')}
            className="relative h-7 px-3.5 rounded-full text-[12px] font-medium text-white/60 hover:text-white/90 transition cursor-pointer flex items-center gap-1.5"
          >
            <Layers className="w-3.5 h-3.5" />
            <span>空间 · {spaces.length}</span>
          </button>
          <button
            type="button"
            onClick={() => onSwitchOverviewMode('tabs')}
            className="relative h-7 px-3.5 rounded-full text-[12px] font-semibold text-white transition cursor-pointer flex items-center gap-1.5"
          >
            <motion.span
              layoutId="mission-mode-switcher"
              transition={{ type: 'spring', stiffness: 500, damping: 36 }}
              className="absolute inset-0 rounded-full bg-white/[0.16] border border-white/[0.16]"
            />
            <LayoutGrid className="w-3.5 h-3.5 relative z-10" />
            <span className="relative z-10">全部标签 · {allTabs.length}</span>
          </button>
        </div>

        {/* Right Window Controls */}
        <div className="flex items-center justify-end gap-1 app-no-drag min-w-[140px]">
          <button
            type="button"
            onClick={() => void window.lucent.createTab('lucent://newtab', true)}
            title="新建标签页 (Ctrl+T)"
            className="h-7 px-2.5 mr-1 rounded-full bg-white/[0.09] hover:bg-white/[0.16] border border-white/[0.1] text-[11.5px] font-medium text-white/85 flex items-center gap-1 transition cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>新建页</span>
          </button>
          {window.lucent.platform !== 'darwin' && (
            <>
              <button
                type="button"
                onClick={() => void window.lucent.minimizeWindow()}
                className="w-7 h-7 rounded-full flex items-center justify-center text-white/55 hover:text-white hover:bg-white/10 transition cursor-pointer"
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => void window.lucent.toggleMaximizeWindow()}
                className="w-7 h-7 rounded-full flex items-center justify-center text-white/55 hover:text-white hover:bg-white/10 transition cursor-pointer"
              >
                {isMaximized ? <Minimize2 className="w-3 h-3" /> : <Maximize2 className="w-3 h-3" />}
              </button>
              <button
                type="button"
                onClick={() => void window.lucent.closeWindow()}
                className="w-7 h-7 rounded-full flex items-center justify-center text-white/55 hover:text-white hover:bg-rose-500/85 transition cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </>
          )}
        </div>
      </header>

      {/* Spotlight Search + View Controls + Smart Facet Ribbon */}
      <div className="px-7 xl:px-10 pt-2 pb-3 shrink-0 space-y-2.5 max-w-[1520px] w-full mx-auto">
        {/* Row 1: Search Capsule + Cluster Mode + Power Actions */}
        <div className="flex flex-wrap items-center gap-2.5">
          {/* Spotlight Search Input */}
          <div className="flex-1 min-w-[260px] max-w-[460px] h-9 px-3.5 rounded-full bg-white/[0.075] focus-within:bg-white/[0.11] border border-white/[0.11] focus-within:border-sky-400/55 flex items-center gap-2 transition">
            <Search className="w-3.5 h-3.5 text-white/45 shrink-0" />
            <input
              ref={searchRef}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="秒搜标题、网址、网站域名、分组或空间..."
              className="flex-1 bg-transparent text-[12.5px] text-white placeholder:text-white/40 outline-none select-text"
            />
            {query ? (
              <button
                type="button"
                onClick={() => setQuery('')}
                className="w-4 h-4 rounded-full hover:bg-white/15 flex items-center justify-center text-white/60 cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            ) : (
              <span className="text-[10.5px] text-white/35 tabular-nums shrink-0">
                {filteredTabs.length} / {scopedTabs.length}
              </span>
            )}
          </div>

          {/* Cluster Organization Segmented Switch */}
          <div className="h-9 p-1 rounded-full bg-white/[0.055] border border-white/[0.08] flex items-center gap-0.5 text-[11.5px]">
            {(
              [
                ['group', '按分组'],
                ['domain', '按网站自动归类'],
                ['space', '按空间'],
                ['flat', '平铺']
              ] as const
            ).map(([mode, label]) => (
              <button
                key={mode}
                type="button"
                onClick={() => setClusterMode(mode)}
                className={`h-7 px-2.5 rounded-full font-medium transition cursor-pointer ${
                  clusterMode === mode
                    ? 'bg-white/[0.16] text-white'
                    : 'text-white/55 hover:text-white/90'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {/* Grid vs Compact List Toggle */}
          <div className="h-9 p-1 rounded-full bg-white/[0.055] border border-white/[0.08] flex items-center gap-0.5">
            <button
              type="button"
              onClick={() => setViewLayout('grid')}
              title="可视化缩略图卡片墙"
              className={`h-7 px-2.5 rounded-full text-[11.5px] flex items-center gap-1 transition cursor-pointer ${
                viewLayout === 'grid'
                  ? 'bg-white/[0.16] text-white font-medium'
                  : 'text-white/55 hover:text-white/90'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span>卡片墙</span>
            </button>
            <button
              type="button"
              onClick={() => setViewLayout('list')}
              title="高密度分组清单（适合 40+ 标签）"
              className={`h-7 px-2.5 rounded-full text-[11.5px] flex items-center gap-1 transition cursor-pointer ${
                viewLayout === 'list'
                  ? 'bg-white/[0.16] text-white font-medium'
                  : 'text-white/55 hover:text-white/90'
              }`}
            >
              <List className="w-3.5 h-3.5" />
              <span>清单</span>
            </button>
          </div>

          {/* One-Click Cleanup & Batch Select Tools */}
          <div className="flex items-center gap-1.5 ml-auto">
            <button
              type="button"
              onClick={() => void window.lucent.autoGroupTabsByDomain()}
              title="自动将当前空间同站点未分组标签合并为彩色分组"
              className="h-8 px-2.5 rounded-full bg-white/[0.06] hover:bg-sky-500/25 border border-white/[0.09] hover:border-sky-400/40 text-[11.5px] text-white/80 hover:text-sky-200 flex items-center gap-1.5 transition cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5 text-sky-300" />
              <span>智能分组</span>
            </button>

            <button
              type="button"
              onClick={() => void window.lucent.deduplicateTabs()}
              title="一键清理重复打开的相同网址"
              className={`h-8 px-2.5 rounded-full border text-[11.5px] flex items-center gap-1.5 transition cursor-pointer ${
                facetCounts.duplicates > 0
                  ? 'bg-rose-500/20 border-rose-400/40 text-rose-200 hover:bg-rose-500/30'
                  : 'bg-white/[0.06] hover:bg-white/[0.11] border-white/[0.09] text-white/75'
              }`}
            >
              <CopyMinus className="w-3.5 h-3.5" />
              <span>去重{facetCounts.duplicates > 0 ? ` (${facetCounts.duplicates})` : ''}</span>
            </button>

            <button
              type="button"
              onClick={() => void window.lucent.hibernateBackgroundTabs()}
              title="一键休眠全部后台标签释放内存（保留预览图）"
              className="h-8 px-2.5 rounded-full bg-white/[0.06] hover:bg-emerald-500/22 border border-white/[0.09] hover:border-emerald-400/40 text-[11.5px] text-white/80 hover:text-emerald-200 flex items-center gap-1.5 transition cursor-pointer"
            >
              <Moon className="w-3.5 h-3.5 text-emerald-300" />
              <span>休眠后台</span>
            </button>

            <button
              type="button"
              onClick={() => {
                if (selectMode) {
                  setSelectMode(false)
                  setSelectedIds(new Set())
                } else {
                  setSelectMode(true)
                }
              }}
              className={`h-8 px-2.5 rounded-full border text-[11.5px] flex items-center gap-1.5 transition cursor-pointer ${
                selectMode
                  ? 'bg-sky-500/25 border-sky-400/55 text-sky-200'
                  : 'bg-white/[0.06] hover:bg-white/[0.11] border-white/[0.09] text-white/75'
              }`}
            >
              {selectMode ? <CheckSquare className="w-3.5 h-3.5" /> : <Square className="w-3.5 h-3.5" />}
              <span>批量管理</span>
            </button>
          </div>
        </div>

        {/* Row 2: Scope + Status Facets + Interactive Color Group Filter / Drop Zone Ribbon */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
          {/* Space Scope Pill */}
          {spaces.length > 1 && (
            <>
              <button
                type="button"
                onClick={() => setScopeAllSpaces((v) => !v)}
                className="h-7 px-2.5 rounded-full bg-white/[0.08] hover:bg-white/[0.14] border border-white/[0.11] text-[11px] font-medium text-white/85 shrink-0 flex items-center gap-1.5 transition cursor-pointer"
              >
                <Layers className="w-3 h-3 text-sky-300" />
                <span>{scopeAllSpaces ? `跨空间全部 (${allTabs.length})` : `仅当前空间`}</span>
              </button>
              <div className="w-[1px] h-4 bg-white/12 mx-0.5 shrink-0" />
            </>
          )}

          {/* Smart Status Facets (Crisp Vector Icons) */}
          {(
            [
              { id: 'all' as const, label: `全部 ${facetCounts.all}`, icon: null },
              {
                id: 'active' as const,
                label: `活跃 ${facetCounts.active}`,
                icon: <Zap className="w-3 h-3 text-amber-400" />
              },
              {
                id: 'hibernated' as const,
                label: `休眠 ${facetCounts.hibernated}`,
                icon: <Moon className="w-3 h-3 text-emerald-400" />
              },
              ...(facetCounts.audible > 0
                ? [
                    {
                      id: 'audible' as const,
                      label: `发声 ${facetCounts.audible}`,
                      icon: <Volume2 className="w-3 h-3 text-amber-400" />
                    }
                  ]
                : []),
              ...(facetCounts.duplicates > 0
                ? [
                    {
                      id: 'duplicates' as const,
                      label: `重复 ${facetCounts.duplicates}`,
                      icon: <CopyMinus className="w-3 h-3 text-rose-400" />
                    }
                  ]
                : [])
            ]
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setStatusFacet(f.id)}
              className={`h-7 px-2.5 rounded-full text-[11px] font-medium shrink-0 flex items-center gap-1 transition cursor-pointer ${
                statusFacet === f.id
                  ? 'bg-white text-slate-950 font-semibold'
                  : 'bg-white/[0.055] hover:bg-white/[0.11] text-white/75'
              }`}
            >
              {statusFacet !== f.id && f.icon}
              <span>{f.label}</span>
            </button>
          ))}

          <div className="w-[1px] h-4 bg-white/12 mx-0.5 shrink-0" />

          {/* Existing Color Groups (Click to Filter · Drag Any Card Here to Assign!) */}
          {visibleGroups.map((g) => {
            const pal = TAB_GROUP_COLORS[g.color] ?? TAB_GROUP_COLORS.blue
            const count = scopedTabs.filter((t) => t.groupId === g.id).length
            const isFilterActive = selectedGroupFilter === g.id
            const isDropHover = dropTargetId === g.id
            return (
              <button
                key={g.id}
                type="button"
                onClick={() => setSelectedGroupFilter((cur) => (cur === g.id ? null : g.id))}
                onDragOver={(e) => {
                  e.preventDefault()
                  setDropTargetId(g.id)
                }}
                onDragLeave={() => setDropTargetId((cur) => (cur === g.id ? null : cur))}
                onDrop={(e) => handleDropOnGroup(e, g.id)}
                title="点击筛选此分组 · 拖拽标签卡片到此处即可入组"
                style={{
                  borderColor: isDropHover || isFilterActive ? pal.dot : 'rgba(255,255,255,0.12)',
                  backgroundColor: isDropHover || isFilterActive ? pal.softBg : 'rgba(255,255,255,0.05)'
                }}
                className={`h-7 px-2.5 rounded-full border text-[11px] font-medium shrink-0 flex items-center gap-1.5 transition cursor-pointer ${
                  isDropHover ? 'scale-105 ring-2 ring-sky-300/60' : ''
                }`}
              >
                <span style={{ backgroundColor: pal.dot }} className="w-2 h-2 rounded-full" />
                <span className="text-white/90">{g.name}</span>
                <span className="text-white/50 tabular-nums">{count}</span>
              </button>
            )
          })}

          {/* Drag-to-Create-New-Group Drop Target Pill */}
          <button
            type="button"
            onClick={() => void window.lucent.createTabGroup(activeTabId ?? undefined)}
            onDragOver={(e) => {
              e.preventDefault()
              setDropTargetId('__new__')
            }}
            onDragLeave={() => setDropTargetId((cur) => (cur === '__new__' ? null : cur))}
            onDrop={(e) => handleDropOnGroup(e, '__new__')}
            title="点击或把任意标签拖到此处新建分组"
            className={`h-7 px-2.5 rounded-full border border-dashed text-[11px] shrink-0 flex items-center gap-1 transition cursor-pointer ${
              dropTargetId === '__new__'
                ? 'bg-sky-500/25 border-sky-300 text-sky-200 scale-105'
                : draggingTabId
                  ? 'bg-sky-500/12 border-sky-400/55 text-sky-200'
                  : 'bg-white/[0.03] hover:bg-white/[0.08] border-white/18 text-white/55 hover:text-white/85'
            }`}
          >
            <FolderPlus className="w-3 h-3" />
            <span>{draggingTabId ? '松手新建分组' : '新建分组'}</span>
          </button>
        </div>
      </div>

      {/* Main Scrollable Visual Tab Deck Canvas */}
      <motion.div
        initial={{ scale: 1.03 }}
        animate={{ scale: 1 }}
        transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
        className="flex-1 overflow-y-auto px-7 xl:px-10 pt-1 pb-24"
        style={{ willChange: 'transform' }}
      >
        <div className="max-w-[1520px] mx-auto space-y-6">
          {filteredTabs.length === 0 ? (
            <div className="py-24 text-center space-y-2">
              <Search className="w-8 h-8 text-white/25 mx-auto" />
              <div className="text-[14px] font-medium text-white/70">没有匹配的标签页</div>
              <button
                type="button"
                onClick={() => {
                  setQuery('')
                  setStatusFacet('all')
                  setSelectedGroupFilter(null)
                }}
                className="mt-2 px-3.5 py-1.5 rounded-full bg-white/10 hover:bg-white/16 text-[12px] text-white/85 cursor-pointer transition"
              >
                清除全部筛选条件
              </button>
            </div>
          ) : (
            sections.map((sec) => {
              const isCollapsed = collapsedSections.has(sec.key)
              const secTabIds = sec.tabs.map((t) => t.id)
              const showHeader = sections.length > 1 || clusterMode !== 'flat'

              return (
                <section key={sec.key} className="space-y-3">
                  {showHeader && (
                    <div className="flex items-center justify-between gap-2 px-1">
                      <button
                        type="button"
                        onClick={() => toggleSectionCollapse(sec.key)}
                        className="flex items-center gap-2 text-left group cursor-pointer"
                      >
                        {isCollapsed ? (
                          <ChevronRight className="w-3.5 h-3.5 text-white/45 group-hover:text-white" />
                        ) : (
                          <ChevronDown className="w-3.5 h-3.5 text-white/45 group-hover:text-white" />
                        )}
                        {sec.dotColor && (
                          <span
                            style={{ backgroundColor: sec.dotColor }}
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                          />
                        )}
                        <span className="text-[13px] font-semibold text-white/88">{sec.title}</span>
                        <span className="px-1.5 py-0.5 rounded-full bg-white/[0.08] text-[10.5px] text-white/55 tabular-nums">
                          {sec.tabs.length}
                        </span>
                      </button>

                      {/* Section-Level Instant Batch Actions */}
                      <div className="flex items-center gap-1.5">
                        {sec.isDomainBucket && sec.tabs.length >= 2 && (
                          <button
                            type="button"
                            onClick={() =>
                              void window.lucent.batchGroupTabs(secTabIds, {
                                newGroupName: sec.title
                              })
                            }
                            className="h-6 px-2 rounded-full bg-white/[0.06] hover:bg-sky-500/25 text-[10.5px] text-white/70 hover:text-sky-200 flex items-center gap-1 transition cursor-pointer"
                          >
                            <FolderPlus className="w-3 h-3" />
                            <span>转为分组</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => void window.lucent.batchHibernateTabs(secTabIds)}
                          className="h-6 px-2 rounded-full bg-white/[0.06] hover:bg-emerald-500/22 text-[10.5px] text-white/65 hover:text-emerald-200 flex items-center gap-1 transition cursor-pointer"
                        >
                          <Moon className="w-3 h-3" />
                          <span>休眠本组</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void window.lucent.batchCloseTabs(secTabIds)}
                          className="h-6 px-2 rounded-full bg-white/[0.06] hover:bg-rose-500/30 text-[10.5px] text-white/65 hover:text-rose-200 flex items-center gap-1 transition cursor-pointer"
                        >
                          <X className="w-3 h-3" />
                          <span>关闭本组</span>
                        </button>
                      </div>
                    </div>
                  )}

                  {!isCollapsed &&
                    (viewLayout === 'grid' ? (
                      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-3.5">
                        {sec.tabs.map((tab, idx) => (
                          <TabGridCard
                            key={tab.id}
                            tab={tab}
                            index={idx}
                            thumbnail={thumbnails[tab.id]}
                            group={tab.groupId ? groupMap.get(tab.groupId) : undefined}
                            spaceName={spaceMap.get(tab.spaceId)?.displayTitle}
                            showSpaceBadge={scopeAllSpaces && spaces.length > 1 && clusterMode !== 'space'}
                            showGroupInFooter={clusterMode !== 'group'}
                            isActive={tab.id === activeTabId}
                            isDuplicate={duplicateTabIds.has(tab.id)}
                            isSelected={selectedIds.has(tab.id)}
                            selectMode={selectMode}
                            theme={theme}
                            now={now}
                            onActivate={handleActivateTab}
                            onToggleSelect={handleToggleSelect}
                            onDragStartTab={setDraggingTabId}
                            onDragEndTab={() => {
                              setDraggingTabId(null)
                              setDropTargetId(null)
                            }}
                          />
                        ))}
                      </div>
                    ) : (
                      <div className="space-y-1.5">
                        {sec.tabs.map((tab) => (
                          <TabListRow
                            key={tab.id}
                            tab={tab}
                            thumbnail={thumbnails[tab.id]}
                            group={tab.groupId ? groupMap.get(tab.groupId) : undefined}
                            spaceName={spaceMap.get(tab.spaceId)?.displayTitle}
                            showSpaceBadge={scopeAllSpaces && spaces.length > 1 && clusterMode !== 'space'}
                            showGroupInFooter={clusterMode !== 'group'}
                            isActive={tab.id === activeTabId}
                            isDuplicate={duplicateTabIds.has(tab.id)}
                            isSelected={selectedIds.has(tab.id)}
                            selectMode={selectMode}
                            theme={theme}
                            now={now}
                            onActivate={handleActivateTab}
                            onToggleSelect={handleToggleSelect}
                            onDragStartTab={setDraggingTabId}
                            onDragEndTab={() => {
                              setDraggingTabId(null)
                              setDropTargetId(null)
                            }}
                          />
                        ))}
                      </div>
                    ))}
                </section>
              )
            })
          )}
        </div>
      </motion.div>

      {/* Bottom Floating Bulk Action Bar OR Shortcut Hint */}
      <AnimatePresence mode="wait">
        {selectedIds.size > 0 ? (
          <motion.div
            key="bulk-bar"
            initial={{ opacity: 0, y: 16, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 14, scale: 0.95 }}
            transition={{ type: 'spring', stiffness: 460, damping: 32 }}
            className="fixed bottom-5 left-1/2 -translate-x-1/2 z-30"
          >
            <div className="relative px-3.5 py-2 rounded-2xl bg-[#151e2c]/95 border border-white/15 shadow-[0_18px_48px_rgba(0,0,0,0.58)] flex items-center gap-2 text-[12px]">
              <span className="font-semibold text-sky-300 tabular-nums px-1">
                已选 {selectedIds.size} 页
              </span>

              <button
                type="button"
                onClick={() => setSelectedIds(new Set(filteredTabs.map((t) => t.id)))}
                className="h-7 px-2 rounded-lg bg-white/[0.07] hover:bg-white/[0.14] text-white/80 cursor-pointer transition"
              >
                全选
              </button>

              <div className="w-[1px] h-4 bg-white/12" />

              {selectedArray.length >= 2 && (
                <button
                  type="button"
                  onClick={() => {
                    const chosen = allTabs.filter((t) => selectedIds.has(t.id))
                    setSelectedIds(new Set())
                    setSelectMode(false)
                    void useBrowserStore.getState().compareTabsWithAi(chosen)
                  }}
                  title="并行抓取所选网页正文与 X-Ray 数据，由 AI 生成横向对比表格"
                  className="h-7 px-2.5 rounded-lg bg-indigo-500/30 hover:bg-indigo-500/45 border border-indigo-300/45 text-indigo-100 font-medium flex items-center gap-1 cursor-pointer transition shadow-sm"
                >
                  <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                  <span>AI 横向对比</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  void window.lucent.batchGroupTabs(selectedArray)
                  setSelectedIds(new Set())
                  setSelectMode(false)
                }}
                className="h-7 px-2.5 rounded-lg bg-sky-500/22 hover:bg-sky-500/35 border border-sky-400/35 text-sky-200 flex items-center gap-1 cursor-pointer transition"
              >
                <FolderPlus className="w-3.5 h-3.5" />
                <span>新建分组</span>
              </button>

              {spaces.length > 1 && (
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setSpacePickerOpen((v) => !v)}
                    className="h-7 px-2.5 rounded-lg bg-white/[0.08] hover:bg-white/[0.15] text-white/88 flex items-center gap-1 cursor-pointer transition"
                  >
                    <FolderInput className="w-3.5 h-3.5" />
                    <span>移至空间</span>
                  </button>
                  {spacePickerOpen && (
                    <div className="absolute bottom-10 left-0 min-w-[160px] p-1.5 rounded-xl bg-[#182233] border border-white/15 shadow-2xl space-y-0.5">
                      {spaces.map((s) => (
                        <button
                          key={s.id}
                          type="button"
                          onClick={() => {
                            void window.lucent.batchMoveTabsToSpace(selectedArray, s.id)
                            setSpacePickerOpen(false)
                            setSelectedIds(new Set())
                            setSelectMode(false)
                          }}
                          className="w-full px-2.5 py-1.5 rounded-lg text-left text-[11.5px] text-white/85 hover:bg-white/12 truncate cursor-pointer"
                        >
                          {s.displayTitle}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <button
                type="button"
                onClick={() => {
                  void window.lucent.batchHibernateTabs(selectedArray)
                  setSelectedIds(new Set())
                  setSelectMode(false)
                }}
                className="h-7 px-2.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/32 border border-emerald-400/30 text-emerald-200 flex items-center gap-1 cursor-pointer transition"
              >
                <Moon className="w-3.5 h-3.5" />
                <span>休眠</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  void window.lucent.batchCloseTabs(selectedArray)
                  setSelectedIds(new Set())
                  setSelectMode(false)
                }}
                className="h-7 px-2.5 rounded-lg bg-rose-500/25 hover:bg-rose-500/45 border border-rose-400/35 text-rose-200 flex items-center gap-1 cursor-pointer transition"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>批量关闭</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setSelectedIds(new Set())
                  setSelectMode(false)
                  setSpacePickerOpen(false)
                }}
                title="取消多选"
                className="w-7 h-7 rounded-lg hover:bg-white/12 text-white/55 hover:text-white flex items-center justify-center cursor-pointer transition"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </motion.div>
        ) : (
          <motion.div
            key="hint-bar"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 8 }}
            transition={{ duration: 0.2 }}
            className="pointer-events-none fixed bottom-5 left-1/2 -translate-x-1/2 z-20"
          >
            <div className="px-4 py-2 rounded-[12px] bg-[#161e2b]/88 border border-white/[0.09] shadow-[0_12px_32px_rgba(0,0,0,0.45)] flex items-center gap-2 text-[11.5px] text-white/55">
              <Zap className="w-3.5 h-3.5 text-sky-300/80 shrink-0" />
              <span>
                直接拖拽任意卡片到上方分组胶囊即可归类 · 按住 Ctrl 点击可多选批量整理 ·{' '}
                <kbd className="px-1.5 py-0.5 rounded bg-white/[0.09] border border-white/[0.14] text-white/80 font-mono text-[10.5px]">
                  Ctrl+Shift+A
                </kbd>{' '}
                随时呼出
              </span>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  )
}
