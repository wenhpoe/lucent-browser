import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, LayoutGroup, motion } from 'framer-motion'
import {
  Bookmark,
  ChevronRight,
  Command,
  Download,
  FolderPlus,
  Gauge,
  Globe,
  History,
  KeyRound,
  Loader2,
  MoreHorizontal,
  Pin,
  Plus,
  Puzzle,
  Radar,
  Search,
  Settings,
  Sparkles,
  Volume2,
  VolumeX,
  X
} from 'lucide-react'
import { LucentMark } from '@renderer/components/LucentMark'
import { useBrowserStore } from '@renderer/store/use-browser-store'
import { TAB_GROUP_COLORS } from '@renderer/styles/group-colors'
import { SPACE_THEMES } from '@renderer/styles/themes'
import {
  DEFAULT_UI_CUSTOMIZATION,
  type TabGroupInfo,
  type TabInfo,
  type UiCustomizationSettings
} from '@shared/types'

const EASE_OUT_EXPO = [0.22, 1, 0.36, 1] as const
const ACTIVE_PILL_SPRING = {
  type: 'spring' as const,
  stiffness: 500,
  damping: 38,
  mass: 0.78
}

function getShortHost(url: string): string {
  if (url.startsWith('lucent://')) return url.replace('lucent://', '')
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return ''
  }
}

function renderTabIcon(tab: TabInfo): React.ReactNode {
  if (tab.isLoading) {
    return <Loader2 className="w-3.5 h-3.5 text-[var(--tint)] animate-spin" />
  }
  if (tab.isInternal) {
    if (tab.url.startsWith('lucent://settings')) return <Settings className="w-3.5 h-3.5 opacity-75" />
    if (tab.url.startsWith('lucent://history')) return <History className="w-3.5 h-3.5 opacity-75" />
    if (tab.url.startsWith('lucent://bookmarks')) return <Bookmark className="w-3.5 h-3.5 opacity-75" />
    if (tab.url.startsWith('lucent://downloads')) return <Download className="w-3.5 h-3.5 opacity-75" />
    if (tab.url.startsWith('lucent://passwords')) return <KeyRound className="w-3.5 h-3.5 opacity-75" />
    if (tab.url.startsWith('lucent://extensions')) return <Puzzle className="w-3.5 h-3.5 opacity-75" />
    return <Sparkles className="w-3.5 h-3.5 opacity-75" />
  }
  if (tab.favicon) return <img src={tab.favicon} alt="" className="w-3.5 h-3.5 rounded-sm" />
  return <Globe className="w-3.5 h-3.5 opacity-55" />
}

type RailCluster =
  | { type: 'single'; tab: TabInfo }
  | { type: 'group'; group: TabGroupInfo; tabs: TabInfo[] }

function buildRailClusters(tabs: TabInfo[], tabGroups: TabGroupInfo[]): RailCluster[] {
  const groupMap = new Map<string, TabGroupInfo>()
  for (const g of tabGroups) groupMap.set(g.id, g)

  const out: RailCluster[] = []
  for (const tab of tabs) {
    const grp = tab.groupId ? groupMap.get(tab.groupId) : null
    if (!grp) {
      out.push({ type: 'single', tab })
      continue
    }
    const last = out[out.length - 1]
    if (last && last.type === 'group' && last.group.id === grp.id) {
      last.tabs.push(tab)
    } else {
      out.push({ type: 'group', group: grp, tabs: [tab] })
    }
  }
  return out
}

interface RailTabRowProps {
  tab: TabInfo
  isActive: boolean
  canClose: boolean
  groupCollapsed: boolean
  activeSpaceId: string
  rowRadius: string
  rowRadiusPx: number
  rowPadY: string
  isDragging: boolean
  dropSide: 'before' | 'after' | null
  onDragStartTab: (tabId: string, e: React.DragEvent<HTMLDivElement>) => void
  onDragOverTab: (tabId: string, e: React.DragEvent<HTMLDivElement>) => void
  onDragLeaveTab: (tabId: string) => void
  onDropOnTab: (tab: TabInfo, e: React.DragEvent<HTMLDivElement>) => void
  onDragEndTab: () => void
}

const RailTabRow = memo(function RailTabRow({
  tab,
  isActive,
  canClose,
  groupCollapsed,
  activeSpaceId,
  rowRadius,
  rowRadiusPx,
  rowPadY,
  isDragging,
  dropSide,
  onDragStartTab,
  onDragOverTab,
  onDragLeaveTab,
  onDropOnTab,
  onDragEndTab
}: RailTabRowProps): React.JSX.Element {
  const isDropBefore = dropSide === 'before'
  const isDropAfter = dropSide === 'after'

  return (
    <motion.div
      initial={{ height: 0, opacity: 0, overflow: 'hidden' }}
      animate={{
        height: 'auto',
        opacity: 1,
        transitionEnd: { overflow: 'visible' }
      }}
      exit={{ height: 0, opacity: 0, overflow: 'hidden' }}
      transition={{
        height: { duration: 0.21, ease: EASE_OUT_EXPO },
        opacity: { duration: 0.16, ease: 'easeOut' }
      }}
      className="pb-[2px]"
    >
      {/* Plain HTML5 draggable element inside motion wrapper to avoid DragEvent conflicts */}
      <div
        data-rail-tab-id={tab.id}
        draggable={!groupCollapsed}
        onDragStart={(e) => onDragStartTab(tab.id, e)}
        onDragOver={(e) => onDragOverTab(tab.id, e)}
        onDragLeave={() => onDragLeaveTab(tab.id)}
        onDrop={(e) => onDropOnTab(tab, e)}
        onDragEnd={onDragEndTab}
        onClick={() => void window.lucent.switchTab(tab.id)}
        onContextMenu={(e) => {
          e.preventDefault()
          void window.lucent.showTabContextMenu(tab.id, e.clientX, e.clientY)
        }}
        onAuxClick={(e) => {
          if (e.button === 1) {
            e.preventDefault()
            void window.lucent.closeTab(tab.id)
          }
        }}
        title={
          tab.isHibernated
            ? `${tab.title || '新标签页'}（已休眠省内存 · 点击秒开 · 拖动排序）`
            : `${tab.title || tab.url} — 拖动排序 · 右键菜单`
        }
        className={`group relative ${rowRadius} cursor-pointer transition-opacity duration-150 ${
          isDragging ? 'opacity-40' : ''
        }`}
      >
        {isDropBefore && (
          <span className="pointer-events-none absolute left-2 right-2 -top-[2px] h-[2.5px] rounded-full bg-[var(--tint)] shadow-[0_0_8px_var(--tint)] z-30" />
        )}
        {isDropAfter && (
          <span className="pointer-events-none absolute left-2 right-2 -bottom-[2px] h-[2.5px] rounded-full bg-[var(--tint)] shadow-[0_0_8px_var(--tint)] z-30" />
        )}
        {isActive && !groupCollapsed && (
          <motion.div
            layoutId={`verticalLiquidActiveTab-${activeSpaceId}`}
            transition={ACTIVE_PILL_SPRING}
            style={{ borderRadius: rowRadiusPx }}
            className={`absolute inset-0 ${rowRadius} lucent-glass-active-tab`}
          />
        )}
        <div
          className={`relative z-10 flex items-center gap-2 px-2.5 ${rowPadY} ${rowRadius} transition-[color,background-color,transform] duration-150 ease-out active:scale-[0.985] ${
            isActive
              ? 'text-[var(--text-primary)] font-semibold'
              : 'text-[var(--text-primary)]/82 font-medium hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
          }`}
        >
          <div
            className={`w-4 h-4 flex items-center justify-center shrink-0 transition-opacity duration-150 ${
              tab.isHibernated && !isActive ? 'opacity-65' : ''
            }`}
          >
            {renderTabIcon(tab)}
          </div>

          <div className="flex-1 min-w-0">
            <div className="text-[12px] truncate leading-tight flex items-center gap-1">
              {tab.isPinned && <Pin className="w-2.5 h-2.5 text-[var(--tint)] shrink-0" />}
              <span className="truncate">{tab.title || '新标签页'}</span>
            </div>
            {isActive && !tab.isInternal && (
              <motion.div
                initial={{ opacity: 0, y: -2 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.16, ease: EASE_OUT_EXPO }}
                className="text-[10px] text-[var(--text-primary)]/60 truncate mt-0.5"
              >
                {getShortHost(tab.url)}
              </motion.div>
            )}
          </div>

          {(tab.isAudible || tab.isMuted) && !tab.isInternal && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                void window.lucent.toggleMuteTab(tab.id)
              }}
              className="p-0.5 rounded-full hover:bg-[var(--bg-hover)] shrink-0 cursor-pointer transition-transform duration-150 active:scale-90"
            >
              {tab.isMuted ? (
                <VolumeX className="w-3 h-3 text-rose-500" />
              ) : (
                <Volume2 className="w-3 h-3 text-[var(--tint)]" />
              )}
            </button>
          )}

          {tab.xRayEnabled && <Radar className="w-3 h-3 text-[var(--tint)] shrink-0" />}

          {!tab.isPinned && canClose && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                void window.lucent.closeTab(tab.id)
              }}
              className={`p-0.5 rounded-full hover:bg-[var(--bg-hover)] text-[var(--text-primary)]/70 hover:text-[var(--text-primary)] transition-all duration-150 ease-out cursor-pointer shrink-0 active:scale-90 ${
                isActive
                  ? 'opacity-75 hover:opacity-100 scale-100'
                  : 'opacity-0 scale-90 group-hover:opacity-100 group-hover:scale-100'
              }`}
              aria-label="关闭标签页"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>
    </motion.div>
  )
})

interface RailGroupSectionProps {
  group: TabGroupInfo
  tabs: TabInfo[]
  activeTabId: string | null
  activeSpaceId: string
  totalTabCount: number
  groupStyle: UiCustomizationSettings['groupStyle']
  rowRadius: string
  rowRadiusPx: number
  rowPadY: string
  dragTabId: string | null
  dropTarget: { tabId: string; side: 'before' | 'after' } | null
  scrollContainerRef: React.RefObject<HTMLDivElement | null>
  onToggleGroup: (groupId: string) => void
  onDragStartTab: (tabId: string, e: React.DragEvent<HTMLDivElement>) => void
  onDragOverTab: (tabId: string, e: React.DragEvent<HTMLDivElement>) => void
  onDragLeaveTab: (tabId: string) => void
  onDropOnTab: (tab: TabInfo, e: React.DragEvent<HTMLDivElement>) => void
  onDragEndTab: () => void
}

const RailGroupSection = memo(function RailGroupSection({
  group,
  tabs: grpTabs,
  activeTabId,
  activeSpaceId,
  totalTabCount,
  groupStyle,
  rowRadius,
  rowRadiusPx,
  rowPadY,
  dragTabId,
  dropTarget,
  scrollContainerRef,
  onToggleGroup,
  onDragStartTab,
  onDragOverTab,
  onDragLeaveTab,
  onDropOnTab,
  onDragEndTab
}: RailGroupSectionProps): React.JSX.Element {
  const pal = TAB_GROUP_COLORS[group.color] ?? TAB_GROUP_COLORS.blue
  const isCollapsed = group.collapsed
  const groupRef = useRef<HTMLDivElement>(null)
  const pendingRevealRef = useRef(false)

  // Scale duration subtly with tab count for natural physical inertia (220ms for 2 tabs -> 306ms for 18 tabs)
  const openMs = Math.min(310, 210 + Math.min(grpTabs.length, 16) * 6)
  const closeMs = Math.min(260, 175 + Math.min(grpTabs.length, 16) * 5)

  const hasActiveTab = useMemo(
    () => Boolean(activeTabId && grpTabs.some((t) => t.id === activeTabId)),
    [activeTabId, grpTabs]
  )

  const handleHeaderClick = (): void => {
    if (isCollapsed) {
      pendingRevealRef.current = true
    } else {
      pendingRevealRef.current = false
    }
    onToggleGroup(group.id)
  }

  const handleAccordionTransitionEnd = (e: React.TransitionEvent<HTMLDivElement>): void => {
    if (e.target !== e.currentTarget || e.propertyName !== 'grid-template-rows') return
    if (!pendingRevealRef.current || isCollapsed) return
    pendingRevealRef.current = false

    const el = groupRef.current
    const scroller = scrollContainerRef.current
    if (!el || !scroller) return

    const elRect = el.getBoundingClientRect()
    const scrollerRect = scroller.getBoundingClientRect()
    if (elRect.bottom > scrollerRect.bottom) {
      const overflow = elRect.bottom - scrollerRect.bottom + 10
      // Never push the group's own header above the visible top edge
      const maxScrollDown = Math.max(0, elRect.top - scrollerRect.top - 8)
      const delta = Math.min(overflow, maxScrollDown)
      if (delta > 4) {
        scroller.scrollBy({ top: delta, behavior: 'smooth' })
      }
    }
  }

  const chevron = (
    <span
      style={{
        transform: isCollapsed ? 'rotate(0deg)' : 'rotate(90deg)',
        transition: 'transform 260ms cubic-bezier(0.34, 1.4, 0.64, 1)'
      }}
      className="inline-flex items-center justify-center shrink-0 opacity-75 group-hover/hdr:opacity-100"
    >
      <ChevronRight className="w-3 h-3" />
    </span>
  )

  const groupActions = (
    <div className="flex items-center gap-0.5 opacity-0 translate-x-1 group-hover/hdr:opacity-100 group-hover/hdr:translate-x-0 transition-all duration-150 ease-out shrink-0">
      <button
        type="button"
        title="在分组内新建标签"
        onClick={(e) => {
          e.stopPropagation()
          void window.lucent.createTabInGroup(group.id)
        }}
        className="w-5 h-5 rounded-md hover:bg-[var(--bg-hover)] flex items-center justify-center text-[var(--text-primary)] cursor-pointer transition-transform duration-150 active:scale-90"
      >
        <Plus className="w-3 h-3" />
      </button>
      <button
        type="button"
        title="编辑分组（重命名 / 换色 / 整组休眠）"
        onClick={(e) => {
          e.stopPropagation()
          const r = e.currentTarget.getBoundingClientRect()
          void window.lucent.openGroupEditor(group.id, r.right + 12, r.top)
        }}
        className="w-5 h-5 rounded-md hover:bg-[var(--bg-hover)] flex items-center justify-center text-[var(--text-primary)] cursor-pointer transition-transform duration-150 active:scale-90"
      >
        <MoreHorizontal className="w-3 h-3" />
      </button>
    </div>
  )

  // Silky native CSS Grid-Row accordion (zero JS per-frame ticks, 100% mid-flight interruptible)
  const renderAccordionBody = (showAccentRail: boolean, innerPaddingClass: string): React.JSX.Element => (
    <div
      aria-hidden={isCollapsed}
      inert={isCollapsed}
      onTransitionEnd={handleAccordionTransitionEnd}
      style={{
        display: 'grid',
        gridTemplateRows: isCollapsed ? '0fr' : '1fr',
        opacity: isCollapsed ? 0 : 1,
        transition: isCollapsed
          ? `grid-template-rows ${closeMs}ms cubic-bezier(0.32, 0.72, 0, 1), opacity ${Math.round(closeMs * 0.62)}ms ease-out`
          : `grid-template-rows ${openMs}ms cubic-bezier(0.22, 1, 0.36, 1), opacity ${Math.round(openMs * 0.85)}ms cubic-bezier(0.22, 1, 0.36, 1)`
      }}
      className={`-mx-1 ${isCollapsed ? 'pointer-events-none' : ''}`}
    >
      <div className="min-h-0 overflow-hidden px-1">
        <div
          style={{
            transform: isCollapsed ? 'translateY(-7px)' : 'translateY(0px)',
            transition: isCollapsed
              ? `transform ${closeMs}ms cubic-bezier(0.32, 0.72, 0, 1)`
              : `transform ${openMs}ms cubic-bezier(0.22, 1, 0.36, 1)`
          }}
          className={`relative pt-1 ${innerPaddingClass}`}
        >
          {showAccentRail && (
            <span
              style={{
                backgroundColor: pal.dot,
                transform: isCollapsed ? 'scaleY(0.12)' : 'scaleY(1)',
                opacity: isCollapsed ? 0 : 0.88,
                transformOrigin: 'top center',
                transition: isCollapsed
                  ? `transform ${closeMs}ms cubic-bezier(0.32, 0.72, 0, 1), opacity ${Math.round(closeMs * 0.55)}ms ease-out`
                  : `transform ${openMs}ms cubic-bezier(0.22, 1, 0.36, 1), opacity ${Math.round(openMs * 0.75)}ms ease-out`
              }}
              className="pointer-events-none absolute left-[11px] top-1.5 bottom-1.5 w-[2px] rounded-full"
            />
          )}
          <AnimatePresence initial={false}>
            {grpTabs.map((t) => (
              <RailTabRow
                key={t.id}
                tab={t}
                isActive={t.id === activeTabId}
                canClose={totalTabCount > 1}
                groupCollapsed={isCollapsed}
                activeSpaceId={activeSpaceId}
                rowRadius={rowRadius}
                rowRadiusPx={rowRadiusPx}
                rowPadY={rowPadY}
                isDragging={dragTabId === t.id}
                dropSide={dropTarget?.tabId === t.id ? dropTarget.side : null}
                onDragStartTab={onDragStartTab}
                onDragOverTab={onDragOverTab}
                onDragLeaveTab={onDragLeaveTab}
                onDropOnTab={onDropOnTab}
                onDragEndTab={onDragEndTab}
              />
            ))}
          </AnimatePresence>
        </div>
      </div>
    </div>
  )

  const colorDot = (
    <span
      style={{
        backgroundColor: pal.dot,
        transform: isCollapsed ? 'scale(1)' : 'scale(1.14)',
        boxShadow: isCollapsed ? 'none' : `0 0 8px ${pal.dot}70`,
        transition: 'transform 240ms cubic-bezier(0.22, 1, 0.36, 1), box-shadow 240ms ease'
      }}
      className="w-[7px] h-[7px] rounded-full shrink-0"
    />
  )

  // 1. 'soft-pill' group style — soft tinted container with crisp text-[var(--text-primary)] contrast
  if (groupStyle === 'soft-pill') {
    return (
      <motion.div
        ref={groupRef}
        initial={{ opacity: 0, y: -4 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ height: 0, opacity: 0, overflow: 'hidden', marginBottom: 0 }}
        transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
        style={{
          backgroundColor: pal.softBg,
          borderColor: pal.border
        }}
        className={`mb-1.5 ${rowRadius} border p-1 transition-[background-color,border-color,box-shadow] duration-200`}
      >
        <div
          onClick={handleHeaderClick}
          onContextMenu={(e) => {
            e.preventDefault()
            const r = e.currentTarget.getBoundingClientRect()
            void window.lucent.openGroupEditor(group.id, r.right + 12, r.top)
          }}
          className={`group/hdr px-2 py-1.5 ${rowRadius} hover:bg-[var(--bg-hover)] flex items-center justify-between gap-1 cursor-pointer transition-[background-color,transform] duration-150 ease-out active:scale-[0.985] ${
            isCollapsed && hasActiveTab ? 'ring-1 ring-[var(--border-strong)]' : ''
          }`}
        >
          <div className="flex items-center gap-1.5 min-w-0 text-[var(--text-primary)]">
            {chevron}
            {colorDot}
            <span className="text-[11.5px] font-semibold truncate">{group.name}</span>
            <span className="text-[10.5px] font-semibold opacity-70 tabular-nums shrink-0">
              {grpTabs.length}
            </span>
          </div>
          {groupActions}
        </div>

        {renderAccordionBody(false, 'pl-1')}
      </motion.div>
    )
  }

  // 2. 'enamel-badge' group style — glossy colored pill header + animated left accent rail
  if (groupStyle === 'enamel-badge') {
    return (
      <motion.div
        ref={groupRef}
        initial={{ opacity: 0, y: -4 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ height: 0, opacity: 0, overflow: 'hidden', marginBottom: 0 }}
        transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
        className="mb-1 py-0.5"
      >
        <div
          onClick={handleHeaderClick}
          onContextMenu={(e) => {
            e.preventDefault()
            const r = e.currentTarget.getBoundingClientRect()
            void window.lucent.openGroupEditor(group.id, r.right + 12, r.top)
          }}
          className={`group/hdr px-1.5 py-1 ${rowRadius} hover:bg-[var(--bg-hover)] flex items-center justify-between gap-1 cursor-pointer transition-[background-color,transform] duration-150 ease-out active:scale-[0.985]`}
        >
          <div className="flex items-center gap-1.5 min-w-0 text-[var(--text-primary)]">
            {chevron}
            <span
              style={{ backgroundColor: pal.dot }}
              className="h-[21px] px-2 rounded-full lucent-enamel-badge text-white flex items-center gap-1 text-[11px] font-semibold max-w-[140px] transition-transform duration-200 group-hover/hdr:brightness-105"
            >
              <span className="truncate">{group.name}</span>
              <span className="text-[10px] font-bold opacity-85 tabular-nums shrink-0">
                {grpTabs.length}
              </span>
            </span>
          </div>
          {groupActions}
        </div>

        {renderAccordionBody(true, 'pl-[18px]')}
      </motion.div>
    )
  }

  // 3. Default 'minimal-rail' — matches TopBar Proposal A 1:1 (crisp color dot + high-contrast text + smooth drawing 2px rail)
  return (
    <motion.div
      ref={groupRef}
      initial={{ opacity: 0, y: -4 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ height: 0, opacity: 0, overflow: 'hidden', marginBottom: 0 }}
      transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
      className="mb-1 py-0.5"
    >
      <div
        onClick={handleHeaderClick}
        onContextMenu={(e) => {
          e.preventDefault()
          const r = e.currentTarget.getBoundingClientRect()
          void window.lucent.openGroupEditor(group.id, r.right + 12, r.top)
        }}
        style={{
          backgroundColor: isCollapsed ? pal.softBg : 'transparent'
        }}
        className={`group/hdr px-2 py-1.5 ${rowRadius} hover:bg-[var(--bg-hover)] flex items-center justify-between gap-1 cursor-pointer transition-[background-color,transform,box-shadow] duration-200 ease-out active:scale-[0.985] ${
          isCollapsed && hasActiveTab ? 'ring-1 ring-[var(--border-strong)]' : ''
        }`}
      >
        <div className="flex items-center gap-1.5 min-w-0 text-[var(--text-primary)]">
          {chevron}
          {colorDot}
          <span className="text-[11.5px] font-semibold truncate">{group.name}</span>
          <span className="text-[10.5px] font-semibold opacity-70 tabular-nums shrink-0">
            {grpTabs.length}
          </span>
        </div>
        {groupActions}
      </div>

      {renderAccordionBody(true, 'pl-3')}
    </motion.div>
  )
})

export function VerticalTabRail(): React.JSX.Element {
  // Granular Zustand selectors so unrelated browser updates never re-render the sidebar
  const tabs = useBrowserStore((s) => s.browser.tabs)
  const tabGroups = useBrowserStore((s) => s.browser.tabGroups)
  const allTabsLength = useBrowserStore((s) => s.browser.allTabs.length)
  const activeSpaceId = useBrowserStore((s) => s.browser.activeSpaceId)
  const activeTabId = useBrowserStore((s) => s.browser.activeTabId)
  const leftRailCollapsed = useBrowserStore((s) => s.browser.leftRailCollapsed)
  const toggleTabGroupCollapsedOptimistic = useBrowserStore(
    (s) => s.toggleTabGroupCollapsedOptimistic
  )
  const theme = useBrowserStore((s) => s.settings.theme)
  const ui = useBrowserStore((s) => s.settings.ui) ?? DEFAULT_UI_CUSTOMIZATION
  const isAiThinking = useBrowserStore((s) => Boolean(s.activeRequestId))

  const activeTheme = SPACE_THEMES[theme] ?? SPACE_THEMES.alabaster
  const isSoft = ui.cornerStyle === 'soft'
  const panelRadius = isSoft ? 'rounded-[14px]' : 'rounded-[20px]'
  const rowRadius = isSoft ? 'rounded-[9px]' : 'rounded-[12px]'
  const rowRadiusPx = isSoft ? 9 : 12
  const rowPadY =
    ui.tabDensity === 'compact'
      ? 'py-[5px]'
      : ui.tabDensity === 'spacious'
        ? 'py-[9px]'
        : 'py-[7px]'

  const [dragTabId, setDragTabId] = useState<string | null>(null)
  const [dropTarget, setDropTarget] = useState<{ tabId: string; side: 'before' | 'after' } | null>(
    null
  )

  const dragTabIdRef = useRef<string | null>(null)
  const dropTargetRef = useRef<{ tabId: string; side: 'before' | 'after' } | null>(null)
  const scrollContainerRef = useRef<HTMLDivElement | null>(null)

  dragTabIdRef.current = dragTabId
  dropTargetRef.current = dropTarget

  const groupMap = useMemo(() => {
    const m = new Map<string, TabGroupInfo>()
    for (const g of tabGroups) m.set(g.id, g)
    return m
  }, [tabGroups])

  const clusters = useMemo(() => buildRailClusters(tabs, tabGroups), [tabs, tabGroups])

  // Smoothly scroll newly focused active tab into view when it lies outside the viewport
  useEffect(() => {
    if (!activeTabId) return
    const scroller = scrollContainerRef.current
    if (!scroller) return
    const activeEl = scroller.querySelector<HTMLElement>(`[data-rail-tab-id="${activeTabId}"]`)
    if (!activeEl) return
    const scrollerRect = scroller.getBoundingClientRect()
    const elRect = activeEl.getBoundingClientRect()
    if (elRect.height <= 0) return
    if (elRect.top < scrollerRect.top + 4 || elRect.bottom > scrollerRect.bottom - 4) {
      activeEl.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
    }
  }, [activeTabId, leftRailCollapsed])

  const openInternal = useCallback(
    (url: string): void => {
      const existing = tabs.find((t) => t.url === url)
      if (existing) void window.lucent.switchTab(existing.id)
      else void window.lucent.createTab(url, true)
    },
    [tabs]
  )

  const handleToggleGroup = useCallback(
    (groupId: string): void => {
      toggleTabGroupCollapsedOptimistic(groupId)
    },
    [toggleTabGroupCollapsedOptimistic]
  )

  const handleDragStartTab = useCallback((tabId: string, e: React.DragEvent<HTMLDivElement>) => {
    setDragTabId(tabId)
    e.dataTransfer.effectAllowed = 'move'
    e.dataTransfer.setData('text/plain', tabId)
  }, [])

  const handleDragOverTab = useCallback((tabId: string, e: React.DragEvent<HTMLDivElement>) => {
    const currentDrag = dragTabIdRef.current
    if (!currentDrag || currentDrag === tabId) return
    e.preventDefault()
    const r = e.currentTarget.getBoundingClientRect()
    const nextSide: 'before' | 'after' = e.clientY < r.top + r.height / 2 ? 'before' : 'after'
    const cur = dropTargetRef.current
    if (cur?.tabId === tabId && cur.side === nextSide) return
    setDropTarget({ tabId, side: nextSide })
  }, [])

  const handleDragLeaveTab = useCallback((tabId: string) => {
    if (dropTargetRef.current?.tabId === tabId) setDropTarget(null)
  }, [])

  const handleDropOnTab = useCallback((tab: TabInfo, e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault()
    const srcId = dragTabIdRef.current || e.dataTransfer.getData('text/plain')
    const side = dropTargetRef.current?.side ?? 'before'
    setDragTabId(null)
    setDropTarget(null)
    if (srcId && srcId !== tab.id) {
      void window.lucent.reorderTab(srcId, tab.id, side, tab.groupId ?? null)
    }
  }, [])

  const handleDragEndTab = useCallback(() => {
    setDragTabId(null)
    setDropTarget(null)
  }, [])

  // Compact Icon Rail (68px exact)
  if (leftRailCollapsed) {
    return (
      <aside className="w-[68px] h-full px-[12px] shrink-0 flex flex-col relative z-20">
        <motion.div
          key="rail-compact"
          initial={{ opacity: 0.72 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.16, ease: EASE_OUT_EXPO }}
          className={`flex-1 w-full ${panelRadius} lucent-glass-vessel flex flex-col items-center py-2.5 gap-2 overflow-hidden`}
        >
          <LucentMark size={20} thinking={isAiThinking} />
          <motion.button
            whileHover={{ scale: 1.08 }}
            whileTap={{ scale: 0.9 }}
            onClick={() => void window.lucent.createTab('lucent://newtab', true)}
            title="新建标签页 (Ctrl+T)"
            className="w-8 h-8 rounded-full lucent-cta flex items-center justify-center cursor-pointer shrink-0"
          >
            <Plus className="w-4 h-4" />
          </motion.button>

          <button
            onClick={() => void window.lucent.setOverviewMode('tabs')}
            title="全景标签指挥台 (Ctrl+Shift+A)"
            className="w-8 h-8 rounded-full lucent-glass-recessed hover:bg-[var(--bg-hover)] text-[var(--text-primary)]/85 hover:text-[var(--text-primary)] flex items-center justify-center transition cursor-pointer shrink-0 active:scale-90"
          >
            <Search className="w-3.5 h-3.5" />
          </button>

          <div className="w-5 h-[1px] bg-[var(--glass-divider)]" />

          <LayoutGroup id={`lucent-vertical-compact-${activeSpaceId}`}>
            <div
              ref={scrollContainerRef}
              className="flex-1 w-full flex flex-col items-center gap-1.5 overflow-y-auto overflow-x-hidden no-scrollbar px-1"
            >
              {tabs.map((tab) => {
                const isActive = tab.id === activeTabId
                const grp = tab.groupId ? groupMap.get(tab.groupId) : null
                const pal = grp ? TAB_GROUP_COLORS[grp.color] : null
                return (
                  <button
                    key={tab.id}
                    data-rail-tab-id={tab.id}
                    onClick={() => void window.lucent.switchTab(tab.id)}
                    onContextMenu={(e) => {
                      e.preventDefault()
                      void window.lucent.showTabContextMenu(tab.id, e.clientX, e.clientY)
                    }}
                    onAuxClick={(e) => {
                      if (e.button === 1) void window.lucent.closeTab(tab.id)
                    }}
                    title={`${tab.title || tab.url}${grp ? ` [${grp.name}]` : ''} — 右键打开菜单`}
                    className={`relative w-8 h-8 rounded-full flex items-center justify-center transition-all duration-150 ease-out cursor-pointer shrink-0 active:scale-90 ${
                      isActive
                        ? 'text-[var(--text-primary)]'
                        : 'hover:bg-[var(--bg-hover)] text-[var(--text-primary)]/82 hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {isActive && (
                      <motion.span
                        layoutId={`verticalCompactActiveTab-${activeSpaceId}`}
                        transition={ACTIVE_PILL_SPRING}
                        className="absolute inset-0 rounded-full lucent-glass-active-tab"
                      />
                    )}
                    {pal && (
                      <span
                        style={{ backgroundColor: pal.dot }}
                        className="absolute left-0 top-1.5 bottom-1.5 z-10 w-[2.5px] rounded-full"
                      />
                    )}
                    <span
                      className={`relative z-10 ${tab.isHibernated && !isActive ? 'opacity-70' : ''}`}
                    >
                      {renderTabIcon(tab)}
                    </span>
                    {tab.isPinned && (
                      <span className="absolute -top-0.5 -right-0.5 z-10 w-2 h-2 rounded-full bg-[var(--tint)]" />
                    )}
                  </button>
                )
              })}
            </div>
          </LayoutGroup>

          <button
            onClick={() => openInternal('lucent://settings')}
            title="偏好设置"
            className="w-8 h-8 rounded-full hover:bg-[var(--bg-hover)] flex items-center justify-center text-[var(--text-primary)]/80 hover:text-[var(--text-primary)] transition cursor-pointer shrink-0 active:scale-90"
          >
            <Settings className="w-3.5 h-3.5" />
          </button>
        </motion.div>
      </aside>
    )
  }

  // Expanded Floating Liquid Glass Vertical Rail (240px exact — Optical Glass matched 1:1 with TopBar)
  return (
    <aside className="w-[240px] h-full px-[12px] shrink-0 flex flex-col relative z-20">
      <motion.div
        key="rail-expanded"
        initial={{ opacity: 0.78 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.16, ease: EASE_OUT_EXPO }}
        className={`flex-1 w-full ${panelRadius} lucent-glass-vessel flex flex-col overflow-hidden`}
      >
        {/* Header */}
        <div className="px-3.5 pt-3.5 pb-2.5 border-b border-[var(--glass-divider)] space-y-2.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <LucentMark size={20} thinking={isAiThinking} />
              <div>
                <div className="text-[12.5px] font-semibold text-[var(--text-primary)] leading-none">
                  Lucent
                </div>
                <div className="text-[10px] text-[var(--text-primary)]/60 mt-0.5">
                  {activeTheme.name}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1">
              <motion.button
                whileTap={{ scale: 0.9 }}
                onClick={() => void window.lucent.autoGroupTabsByDomain()}
                title="按域名一键智能分组"
                className="w-6.5 h-6.5 rounded-full hover:bg-[var(--bg-hover)] flex items-center justify-center text-[var(--text-primary)]/80 hover:text-[var(--tint)] cursor-pointer transition"
              >
                <Sparkles className="w-3.5 h-3.5" />
              </motion.button>
              <motion.button
                whileTap={{ scale: 0.9 }}
                onClick={(e) => {
                  const r = e.currentTarget.getBoundingClientRect()
                  void window.lucent.createTabGroup(activeTabId ?? undefined, undefined, undefined, {
                    x: r.right + 12,
                    y: r.top
                  })
                }}
                title="新建标签分组"
                className="w-6.5 h-6.5 rounded-full hover:bg-[var(--bg-hover)] flex items-center justify-center text-[var(--text-primary)]/80 hover:text-[var(--text-primary)] cursor-pointer transition"
              >
                <FolderPlus className="w-3.5 h-3.5" />
              </motion.button>
              <motion.button
                whileHover={{ scale: 1.08 }}
                whileTap={{ scale: 0.9 }}
                onClick={() => void window.lucent.createTab('lucent://newtab', true)}
                title="新建标签页 (Ctrl+T)"
                className="w-6.5 h-6.5 rounded-full lucent-glass-active-tab flex items-center justify-center text-[var(--text-primary)] cursor-pointer transition"
              >
                <Plus className="w-3.5 h-3.5" />
              </motion.button>
            </div>
          </div>

          {/* Instant Visual Tab Deck Trigger Pill */}
          <button
            type="button"
            onClick={() => void window.lucent.setOverviewMode('tabs')}
            className={`w-full h-7.5 px-2.5 ${rowRadius} lucent-glass-recessed flex items-center justify-between gap-2 text-[11.5px] text-[var(--text-primary)]/78 hover:text-[var(--text-primary)] transition duration-150 active:scale-[0.985] cursor-pointer`}
          >
            <span className="flex items-center gap-1.5 truncate">
              <Search className="w-3 h-3 shrink-0 opacity-75" />
              <span className="truncate font-medium">
                全景管理 {allTabsLength || tabs.length} 个标签...
              </span>
            </span>
            <span className="text-[9.5px] font-mono opacity-70 shrink-0">⇧A</span>
          </button>
        </div>

        {/* Grouped & Ungrouped Tabs List */}
        <div
          ref={scrollContainerRef}
          onDoubleClick={(e) => {
            if (e.target === e.currentTarget) {
              void window.lucent.createTab('lucent://newtab', true)
            }
          }}
          className="flex-1 overflow-y-auto overflow-x-hidden px-2 py-2 min-h-0"
        >
          <LayoutGroup id={`lucent-vertical-tabs-${activeSpaceId}`}>
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={activeSpaceId}
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.14, ease: EASE_OUT_EXPO }}
              >
                <AnimatePresence initial={false}>
                  {clusters.map((cluster) => {
                    if (cluster.type === 'single') {
                      const t = cluster.tab
                      return (
                        <RailTabRow
                          key={t.id}
                          tab={t}
                          isActive={t.id === activeTabId}
                          canClose={tabs.length > 1}
                          groupCollapsed={false}
                          activeSpaceId={activeSpaceId}
                          rowRadius={rowRadius}
                          rowRadiusPx={rowRadiusPx}
                          rowPadY={rowPadY}
                          isDragging={dragTabId === t.id}
                          dropSide={dropTarget?.tabId === t.id ? dropTarget.side : null}
                          onDragStartTab={handleDragStartTab}
                          onDragOverTab={handleDragOverTab}
                          onDragLeaveTab={handleDragLeaveTab}
                          onDropOnTab={handleDropOnTab}
                          onDragEndTab={handleDragEndTab}
                        />
                      )
                    }

                    const groupActiveTabId =
                      activeTabId && cluster.tabs.some((t) => t.id === activeTabId)
                        ? activeTabId
                        : null
                    const groupDragTabId =
                      dragTabId && cluster.tabs.some((t) => t.id === dragTabId) ? dragTabId : null
                    const groupDropTarget =
                      dropTarget && cluster.tabs.some((t) => t.id === dropTarget.tabId)
                        ? dropTarget
                        : null

                    return (
                      <RailGroupSection
                        key={cluster.group.id}
                        group={cluster.group}
                        tabs={cluster.tabs}
                        activeTabId={groupActiveTabId}
                        activeSpaceId={activeSpaceId}
                        totalTabCount={tabs.length}
                        groupStyle={ui.groupStyle}
                        rowRadius={rowRadius}
                        rowRadiusPx={rowRadiusPx}
                        rowPadY={rowPadY}
                        dragTabId={groupDragTabId}
                        dropTarget={groupDropTarget}
                        scrollContainerRef={scrollContainerRef}
                        onToggleGroup={handleToggleGroup}
                        onDragStartTab={handleDragStartTab}
                        onDragOverTab={handleDragOverTab}
                        onDragLeaveTab={handleDragLeaveTab}
                        onDropOnTab={handleDropOnTab}
                        onDragEndTab={handleDragEndTab}
                      />
                    )
                  })}
                </AnimatePresence>
              </motion.div>
            </AnimatePresence>
          </LayoutGroup>
        </div>

        {/* Clean Browser Tools Footer (Floating Popovers + Settings) */}
        <div className="px-2 py-2 border-t border-[var(--glass-divider)] flex items-center justify-between">
          <div className="flex items-center gap-0.5">
            <button
              onClick={() => void window.lucent.openHistoryPopover(400, 58)}
              title="最近浏览悬浮框 (Ctrl+H)"
              className="w-7 h-7 rounded-full hover:bg-[var(--bg-hover)] text-[var(--text-primary)]/80 hover:text-[var(--text-primary)] flex items-center justify-center transition active:scale-90 cursor-pointer"
            >
              <History className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => void window.lucent.openBookmarksPopover(400, 58)}
              title="收藏夹悬浮框 (Ctrl+Shift+O)"
              className="w-7 h-7 rounded-full hover:bg-[var(--bg-hover)] text-[var(--text-primary)]/80 hover:text-[var(--text-primary)] flex items-center justify-center transition active:scale-90 cursor-pointer"
            >
              <Bookmark className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => void window.lucent.openDownloadsPopover(400, 58)}
              title="下载内容悬浮框 (Ctrl+J)"
              className="w-7 h-7 rounded-full hover:bg-[var(--bg-hover)] text-[var(--text-primary)]/80 hover:text-[var(--text-primary)] flex items-center justify-center transition active:scale-90 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => void window.lucent.openMemoryPopover(400, 58)}
              title="性能与内存监控"
              className="w-7 h-7 rounded-full hover:bg-[var(--bg-hover)] text-[var(--text-primary)]/80 hover:text-[var(--text-primary)] flex items-center justify-center transition active:scale-90 cursor-pointer"
            >
              <Gauge className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="flex items-center gap-0.5">
            <button
              onClick={() => void window.lucent.openCommandPalette()}
              title="命令面板 (Ctrl+K)"
              className="w-7 h-7 rounded-full hover:bg-[var(--bg-hover)] text-[var(--text-primary)]/80 hover:text-[var(--text-primary)] flex items-center justify-center transition active:scale-90 cursor-pointer"
            >
              <Command className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => openInternal('lucent://settings')}
              title="设置 (Ctrl+,)"
              className="w-7 h-7 rounded-full hover:bg-[var(--bg-hover)] text-[var(--text-primary)]/80 hover:text-[var(--text-primary)] flex items-center justify-center transition active:scale-90 cursor-pointer"
            >
              <Settings className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </motion.div>
    </aside>
  )
}
