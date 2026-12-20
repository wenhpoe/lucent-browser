import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, LayoutGroup, motion } from 'framer-motion'
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  BookOpen,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Code2,
  Columns2,
  Command,
  Copy,
  Download,
  Gauge,
  Globe,
  History,
  KeyRound,
  Languages,
  LayoutGrid,
  Loader2,
  Lock,
  Maximize2,
  Minimize2,
  Minus,
  Moon,
  MoreHorizontal,
  Music2,
  PanelLeftClose,
  PanelLeftOpen,
  Pin,
  Plus,
  Puzzle,
  Radar,
  RotateCw,
  Search,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Star,
  Volume2,
  VolumeX,
  X
} from 'lucide-react'
import { addressCalculation } from '@shared/address'
import { PageLoadProgress } from './PageLoadProgress'
import { TabStripMotion } from './TabStripMotion'
import { SPRING_PILL, TRANSITION_FAST } from '@renderer/styles/motion'
import { BookmarksBar } from '@renderer/chrome/BookmarksBar'
import { LucentMark } from '@renderer/components/LucentMark'
import { useBrowserStore } from '@renderer/store/use-browser-store'
import { useShallow } from 'zustand/react/shallow'
import { TAB_GROUP_COLORS } from '@renderer/styles/group-colors'
import {
  DEFAULT_UI_CUSTOMIZATION,
  type OmniboxControlId,
  type OmniboxSuggestion,
  type TabGroupInfo,
  type TabInfo,
  type ToolbarItemConfig
} from '@shared/types'

function DownloadStatus() {
  const progress = useBrowserStore(s => {
    let total = 0
    let received = 0
    for (const item of s.downloads) {
      if (item.state !== 'progressing') continue
      if (item.totalBytes <= 0) return null
      total += item.totalBytes
      received += item.receivedBytes
    }
    return total ? Math.min(100, Math.max(0, Math.round(received * 100 / total))) : null
  })
  if (progress === null) return <span className="absolute top-1 right-1 w-1.5 h-1.5 rounded-full bg-[var(--tint)]" />
  return <svg className="absolute size-6 -rotate-90 pointer-events-none" viewBox="0 0 24 24" fill="none"
    role="progressbar" aria-label="下载进度" aria-valuenow={progress}>
    <circle cx="12" cy="12" r="11" stroke="currentColor" opacity=".2" />
    <circle cx="12" cy="12" r="11" stroke="currentColor" strokeWidth="1.6" pathLength="100"
      strokeDasharray={progress + ' 100'} />
  </svg>
}

type TopTabCluster =
  | { type: 'single'; tab: TabInfo }
  | { type: 'group'; group: TabGroupInfo; tabs: TabInfo[] }

function buildTabClusters(tabs: TabInfo[], tabGroups: TabGroupInfo[]): TopTabCluster[] {
  const groupMap = new Map<string, TabGroupInfo>()
  for (const g of tabGroups) groupMap.set(g.id, g)

  const clusters: TopTabCluster[] = []
  for (const tab of tabs) {
    const grp = tab.groupId ? groupMap.get(tab.groupId) : null
    if (!grp) {
      clusters.push({ type: 'single', tab })
      continue
    }
    const last = clusters[clusters.length - 1]
    if (last && last.type === 'group' && last.group.id === grp.id) {
      last.tabs.push(tab)
    } else {
      clusters.push({ type: 'group', group: grp, tabs: [tab] })
    }
  }
  return clusters
}

function formatDisplayUrl(url?: string): string {
  if (!url || url === 'lucent://newtab') return ''
  if (url.startsWith('lucent://')) return url
  try {
    const u = new URL(url)
    return u.hostname.replace(/^www\./, '') + (u.pathname === '/' ? '' : u.pathname)
  } catch {
    return url
  }
}

function formatCompactHost(url?: string): string {
  if (!url || url === 'lucent://newtab') return ''
  if (url.startsWith('lucent://')) return url.replace('lucent://', '')
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return url
  }
}

function renderTabIcon(tab: TabInfo): React.ReactNode {
  if (tab.isLoading) {
    return <Loader2 className="w-3.5 h-3.5 text-[var(--tint)] animate-spin shrink-0" />
  }
  if (tab.isInternal) {
    if (tab.url.startsWith('lucent://settings')) return <Settings className="w-3.5 h-3.5 opacity-75 shrink-0" />
    if (tab.url.startsWith('lucent://history')) return <History className="w-3.5 h-3.5 opacity-75 shrink-0" />
    if (tab.url.startsWith('lucent://bookmarks')) return <Bookmark className="w-3.5 h-3.5 opacity-75 shrink-0" />
    if (tab.url.startsWith('lucent://downloads')) return <Download className="w-3.5 h-3.5 opacity-75 shrink-0" />
    if (tab.url.startsWith('lucent://passwords')) return <KeyRound className="w-3.5 h-3.5 opacity-75 shrink-0" />
    if (tab.url.startsWith('lucent://extensions')) return <Puzzle className="w-3.5 h-3.5 opacity-75 shrink-0" />
    return <Sparkles className="w-3 h-3 opacity-75 shrink-0" />
  }
  if (tab.favicon) {
    return <img src={tab.favicon} alt="" className="w-3.5 h-3.5 rounded-xs shrink-0" />
  }
  return <Globe className="w-3.5 h-3.5 opacity-55 shrink-0" />
}

/**
 * Modular, Real-Time Customizable Top Chrome Header:
 * Fully driven by `settings.ui` from the WYSIWYG Lucent UI Studio:
 * - Supports 3 visual skeletons: `single` (56px Proposal A), `vertical` (54px Proposal B), `dual` (84px Proposal C)
 * - Dynamic drag-ordered toolbar modules with 3-state visibility (`pinned` / `auto` / `menu`)
 * - Customizable omnibox style (`elastic` / `always-wide`), omnibox inline controls, group visuals, tab density, and corner geometry
 */
interface TopBarProps {
  showNewTabTools?: boolean
  motionEnabled?: boolean
}

export function TopBar({ showNewTabTools = false, motionEnabled = true }: TopBarProps): React.JSX.Element {
  const browser = useBrowserStore(useShallow(({ browser: b }) => ({
    tabs: b.tabs,
    tabGroups: b.tabGroups,
    spaces: b.spaces,
    activeSpaceId: b.activeSpaceId,
    activeTabId: b.activeTabId,
    layoutMode: b.layoutMode,
    leftRailCollapsed: b.leftRailCollapsed,
    isMaximized: b.isMaximized,
    activeDownloadsCount: b.activeDownloadsCount,
    showBookmarksBar: b.showBookmarksBar,
    allTabs: b.allTabs,
    sidebarOpen: b.sidebarOpen,
    devtoolsOpen: b.devtoolsOpen,
    splitTabId: b.splitTabId,
    extensionsCount: b.extensionsCount,
    vaultLocked: b.vaultLocked,
    isIncognito: b.isIncognito,
    focusActive: b.focusGuard?.active,
    focusEndsAt: b.focusGuard?.endsAt
  })))
  const [narrow, setNarrow] = useState(() => window.innerWidth <= 1080)
  useEffect(() => {
    const media = window.matchMedia('(max-width: 1080px)')
    const update = () => setNarrow(media.matches)
    media.addEventListener('change', update)
    // Electron can size the chrome view between the first render and this subscription.
    update()
    return () => media.removeEventListener('change', update)
  }, [])
  const ui = useBrowserStore((s) => s.settings.ui) ?? DEFAULT_UI_CUSTOMIZATION
  const adBlockEnabled = useBrowserStore((s) => s.settings.browser.adBlockEnabled)
  const adBlockAllowlist = useBrowserStore((s) => s.settings.browser.adBlockAllowlist)
  const bookmarks = useBrowserStore((s) => s.bookmarks)
  const updateState = useBrowserStore((s) => s.updateState)
  const isAiThinking = useBrowserStore((s) => Boolean(s.activeRequestId))
  const omniboxFocusTick = useBrowserStore((s) => s.omniboxFocusTick)
  const setIncludeXRay = useBrowserStore((s) => s.setIncludeXRay)
  const pushToast = useBrowserStore((s) => s.pushToast)

  const {
    tabs,
    tabGroups,
    spaces,
    activeSpaceId,
    activeTabId,
    layoutMode,
    leftRailCollapsed,
    isMaximized,
    activeDownloadsCount,
    showBookmarksBar
  } = browser

  const headerMode = ui.headerMode ?? (layoutMode === 'vertical' ? 'vertical' : 'single')
  const isSoft = ui.cornerStyle === 'soft'
  const vesselRadius = isSoft ? 'rounded-[12px]' : 'rounded-full'
  const tabRadius = isSoft ? 'rounded-[8px]' : 'rounded-full'
  const btnRadius = isSoft ? 'rounded-[8px]' : 'rounded-full'
  const activeTabRadiusPx = isSoft ? 8 : 9999

  const attentionSpacesCount = spaces.filter((s) => s.needsAttention).length
  const activeSpaceObj = spaces.find((s) => s.id === activeSpaceId) ?? null
  const activeTab = tabs.find((t) => t.id === activeTabId) ?? null
  const hibernatedCount = useMemo(
    () => browser.allTabs.filter((t) => t.isHibernated).length,
    [browser.allTabs]
  )
  const activeHost = useMemo(() => {
    if (!activeTab?.url || activeTab.isInternal) return ''
    try {
      return new URL(activeTab.url).hostname.replace(/^www\./, '').toLowerCase()
    } catch {
      return ''
    }
  }, [activeTab?.url, activeTab?.isInternal])
  const isSiteAllowlisted = Boolean(
    activeHost && adBlockAllowlist?.some((h) => h.toLowerCase().replace(/^www\./, '') === activeHost)
  )
  const clusters = useMemo(() => buildTabClusters(tabs, tabGroups), [tabs, tabGroups])
  const tabStripRef = useRef<HTMLDivElement>(null)
  const [canScrollLeft, setCanScrollLeft] = useState(false)
  const [canScrollRight, setCanScrollRight] = useState(false)
  const prevSpaceIdRef = useRef<string>(activeSpaceId)
  const prevSpaceIdxRef = useRef<number>(0)

  const visibleExpandedTabCount = useMemo(() => {
    let n = 0
    for (const c of clusters) {
      if (c.type === 'single') n += 1
      else if (!c.group.collapsed) n += c.tabs.length
    }
    return n
  }, [clusters])

  const scrollRafRef = useRef<number | null>(null)
  const updateTabScrollState = useCallback((): void => {
    const el = tabStripRef.current
    if (!el) return
    const nextLeft = el.scrollLeft > 4
    const nextRight = el.scrollLeft + el.clientWidth < el.scrollWidth - 4
    setCanScrollLeft((prev) => (prev === nextLeft ? prev : nextLeft))
    setCanScrollRight((prev) => (prev === nextRight ? prev : nextRight))
  }, [])

  const scheduleTabScrollState = useCallback((): void => {
    if (scrollRafRef.current !== null) return
    scrollRafRef.current = requestAnimationFrame(() => {
      scrollRafRef.current = null
      updateTabScrollState()
    })
  }, [updateTabScrollState])

  useEffect(() => {
    return () => {
      if (scrollRafRef.current !== null) cancelAnimationFrame(scrollRafRef.current)
    }
  }, [])

  useEffect(() => {
    const el = tabStripRef.current
    if (!el) return
    updateTabScrollState()
    const ro = new ResizeObserver(() => updateTabScrollState())
    ro.observe(el)
    return () => ro.disconnect()
  }, [headerMode, layoutMode, activeSpaceId, tabs.length, tabGroups, ui.tabDensity, ui.groupStyle])

  const currentSpaceIdx = Math.max(
    0,
    spaces.findIndex((s) => s.id === activeSpaceId)
  )
  const spaceDir = currentSpaceIdx >= prevSpaceIdxRef.current ? 1 : -1

  useEffect(() => {
    if (prevSpaceIdRef.current !== activeSpaceId) {
      prevSpaceIdRef.current = activeSpaceId
      prevSpaceIdxRef.current = currentSpaceIdx
      if (tabStripRef.current) tabStripRef.current.scrollLeft = 0
      requestAnimationFrame(updateTabScrollState)
      return
    }
    if (!activeTabId) return
    const el = tabStripRef.current?.querySelector(`[data-tab-id="${activeTabId}"]`)
    el?.scrollIntoView({ behavior: motionEnabled ? 'smooth' : 'instant', inline: 'center', block: 'nearest' })
    const t = setTimeout(updateTabScrollState, 240)
    return () => clearTimeout(t)
  }, [activeSpaceId, currentSpaceIdx, activeTabId, motionEnabled])

  const isNewTab = !activeTab || activeTab.url === 'lucent://newtab'
  const isActiveExternal = Boolean(activeTab && !activeTab.isInternal)
  const bookmarkedUrlSet = useMemo(() => new Set(bookmarks.map((b) => b.url)), [bookmarks])
  const isBookmarked =
    isActiveExternal && activeTab ? bookmarkedUrlSet.has(activeTab.url) : false
  const zoomPct = Math.round((activeTab?.zoomFactor ?? 1) * 100)

  const [inputValue, setInputValue] = useState('')
  const [isFocused, setIsFocused] = useState(false)
  const suggestedFor = useRef('')
  const [suggestions, setSuggestions] = useState<OmniboxSuggestion[]>([])
  const [selectedSugIdx, setSelectedSugIdx] = useState(-1)
  const [dragTabId, setDragTabId] = useState<string | null>(null)
  const [dropTarget, setDropTarget] = useState<{ tabId: string; side: 'before' | 'after' } | null>(
    null
  )
  const dragStartYRef = useRef(0)
  const inputRef = useRef<HTMLInputElement>(null)
  const omniboxBoxRef = useRef<HTMLDivElement>(null)
  const blurSuggestTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const audibleTabsCount = useMemo(
    () => browser.allTabs.filter((t) => !t.isInternal && (t.isAudible || t.isMuted)).length,
    [browser.allTabs]
  )
  const isHttps = Boolean(activeTab?.url?.startsWith('https://'))
  const isHttp = Boolean(activeTab?.url?.startsWith('http://'))
  const hasOmniboxCtrl = (id: OmniboxControlId): boolean => ui.omniboxControls.includes(id)

  useEffect(() => {
    if (!isFocused) {
      setInputValue(isNewTab ? '' : activeTab?.url ?? '')
      setSuggestions([])
      setSelectedSugIdx(-1)
    }
  }, [activeTab?.id, activeTab?.url, isFocused, isNewTab])

  useEffect(() => {
    if (!isFocused) {
      window.lucent.hideOmniboxSuggest()
      return
    }
    let cancelled = false
    const timer = setTimeout(() => {
      void window.lucent.getOmniboxSuggestions(inputValue).then((items) => {
        if (cancelled) return
        suggestedFor.current = inputValue
        setSuggestions(items)
        setSelectedSugIdx(-1)
        const rect = omniboxBoxRef.current?.getBoundingClientRect()
        if (rect && items.length > 0) {
          window.lucent.showOmniboxSuggest({
            query: inputValue,
            anchorRect: {
              x: Math.round(rect.left),
              y: Math.round(rect.bottom),
              width: Math.round(rect.width)
            },
            items,
            selectedIndex: items[0]?.kind === 'calculation' ? 0 : -1
          })
        } else {
          window.lucent.hideOmniboxSuggest()
        }
      })
    }, 85)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [inputValue, isFocused])

  useEffect(() => {
    if (omniboxFocusTick > 0) {
      setIsFocused(true)
      setInputValue(isNewTab ? '' : activeTab?.url ?? '')
      requestAnimationFrame(() => {
        inputRef.current?.focus()
        inputRef.current?.select()
      })
    }
  }, [omniboxFocusTick, isNewTab, activeTab?.url])

  const openExpandedOmnibox = (): void => {
    if (blurSuggestTimerRef.current) clearTimeout(blurSuggestTimerRef.current)
    setIsFocused(true)
    setInputValue(isNewTab ? '' : activeTab?.url ?? '')
    requestAnimationFrame(() => {
      inputRef.current?.focus()
      inputRef.current?.select()
    })
  }

  const handleSubmit = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault()
    window.lucent.hideOmniboxSuggest()
    const chosen = suggestedFor.current === inputValue ? suggestions[selectedSugIdx] : undefined
    const result = chosen ?? addressCalculation(inputValue)
    if (result?.kind === 'calculation') {
      try {
        await navigator.clipboard.writeText(result.title)
        pushToast('已复制计算结果', 'success')
      } catch {
        pushToast('无法写入剪贴板，请检查系统权限', 'warn')
      }
      setIsFocused(false)
      inputRef.current?.blur()
      return
    }
    if (chosen) {
      if (chosen.kind === 'ask') {
        await window.lucent.submitOmnibox('/ask ' + inputValue)
      } else if (chosen.kind === 'tab' && chosen.tabId) {
        await window.lucent.switchTab(chosen.tabId)
      } else if (activeTabId) {
        await window.lucent.navigate(activeTabId, chosen.url)
      } else {
        await window.lucent.createTab(chosen.url, true)
      }
      setIsFocused(false)
      inputRef.current?.blur()
      return
    }
    if (!inputValue.trim()) return
    await window.lucent.submitOmnibox(inputValue)
    setIsFocused(false)
    inputRef.current?.blur()
  }

  const handleOmniboxKeyDown = (e: React.KeyboardEvent<HTMLInputElement>): void => {
    if (e.nativeEvent.isComposing || e.keyCode === 229) return
    if (suggestions.length === 0 || suggestedFor.current !== inputValue) {
      if (e.key === 'Escape') {
        setIsFocused(false)
        inputRef.current?.blur()
      }
      return
    }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      const nextIdx =
        e.key === 'ArrowDown'
          ? (selectedSugIdx + 1) % suggestions.length
          : selectedSugIdx <= 0
            ? suggestions.length - 1
            : selectedSugIdx - 1
      setSelectedSugIdx(nextIdx)
      const rect = omniboxBoxRef.current?.getBoundingClientRect()
      if (rect) {
        window.lucent.showOmniboxSuggest({
          query: inputValue,
          anchorRect: {
            x: Math.round(rect.left),
            y: Math.round(rect.bottom),
            width: Math.round(rect.width)
          },
          items: suggestions,
          selectedIndex: nextIdx
        })
      }
    } else if (e.key === 'Escape') {
      window.lucent.hideOmniboxSuggest()
      setSuggestions([])
      setSelectedSugIdx(-1)
      setIsFocused(false)
      inputRef.current?.blur()
    }
  }

  const handleToggleXRay = async (): Promise<void> => {
    if (!activeTab || activeTab.isInternal) return
    const next = await window.lucent.toggleXRay(activeTab.id)
    if (next) {
      setIncludeXRay(true)
      pushToast('已开启 Network X-Ray 透视，刷新或滚动即可捕获 JSON', 'success')
    } else {
      pushToast('已关闭当前页的 X-Ray 捕获', 'info')
    }
  }

  const isAskMode = /^\/ask(\s|$)/i.test(inputValue.trim())
  const fullDisplayUrl = isFocused ? inputValue : formatDisplayUrl(activeTab?.url)
  const compactHost = formatCompactHost(activeTab?.url)

  const activeTabWidthCls =
    ui.tabDensity === 'compact'
      ? 'min-w-[112px] max-w-[172px]'
      : ui.tabDensity === 'spacious'
        ? 'min-w-[164px] max-w-[248px]'
        : 'min-w-[132px] max-w-[208px]'

  const inactiveTabWidthCls =
    ui.tabDensity === 'compact'
      ? visibleExpandedTabCount <= 6
        ? 'min-w-[92px] max-w-[148px]'
        : 'min-w-[68px] max-w-[116px]'
      : ui.tabDensity === 'spacious'
        ? visibleExpandedTabCount <= 6
          ? 'min-w-[148px] max-w-[232px]'
          : 'min-w-[114px] max-w-[186px]'
        : visibleExpandedTabCount <= 6
          ? 'min-w-[116px] max-w-[196px]'
          : visibleExpandedTabCount <= 14
            ? 'min-w-[96px] max-w-[158px]'
            : 'min-w-[82px] max-w-[140px]'

  // ==================== Dynamic Ordered Toolbar Modules (Driven by settings.ui.toolbarItems) ====================
  const renderToolbarModule = (item: ToolbarItemConfig, compact: boolean): React.ReactNode => {
    if (item.mode === 'menu' || (narrow && !['ai', 'downloads'].includes(item.id))) return null
    const isAuto = item.mode === 'auto'
    const iconBtnCls = compact ? 'w-6 h-6' : 'w-7 h-7'
    const pillHeightCls = compact ? 'h-[22px] px-2 text-[11px]' : 'h-[26px] px-2.5 text-[11.5px]'
    const chipHeightCls = compact ? 'h-[22px] px-1.5 text-[10.5px]' : 'h-6 px-2 text-[11px]'

    switch (item.id) {
      case 'ai': {
        if (isAuto && !browser.sidebarOpen && !isAiThinking) return null
        return (
          <motion.button
            key="tb-ai"
            whileTap={motionEnabled ? { scale: 0.94 } : undefined}
            onClick={() => void window.lucent.setSidebar(!browser.sidebarOpen)}
            title="打开/收起 Lucent AI 侧边栏 (Ctrl+B)"
            className={`${pillHeightCls} ${btnRadius} font-semibold flex items-center gap-1.5 transition cursor-pointer mx-0.5 shrink-0 ${
              browser.sidebarOpen
                ? 'lucent-cta'
                : 'lucent-glass-active-tab text-[var(--text-primary)] hover:brightness-105'
            }`}
          >
            <Sparkles className="w-3 h-3 text-[var(--tint)]" />
            <span>AI</span>
          </motion.button>
        )
      }
      case 'devtools': {
        if (isAuto && !browser.devtoolsOpen) return null
        return (
          <button
            key="tb-devtools"
            type="button"
            onClick={() => void window.lucent.openDevTools()}
            title="Chrome 原生开发者工具 (F12)"
            className={`${iconBtnCls} ${btnRadius} flex items-center justify-center transition cursor-pointer shrink-0 ${
              browser.devtoolsOpen
                ? 'bg-[var(--tint-soft)] text-[var(--tint)]'
                : 'text-[var(--text-primary)]/80 hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
            }`}
          >
            <Code2 className="w-3.5 h-3.5" />
          </button>
        )
      }
      case 'bookmarks': {
        if (isAuto && !isBookmarked) return null
        return (
          <button
            key="tb-bookmarks"
            type="button"
            onClick={(e) => {
              const r = e.currentTarget.getBoundingClientRect()
              void window.lucent.openBookmarksPopover(r.right, r.bottom)
            }}
            title="收藏夹悬浮面板 (Ctrl+Shift+O)"
            className={`${iconBtnCls} ${btnRadius} flex items-center justify-center text-[var(--text-primary)]/80 hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition cursor-pointer shrink-0`}
          >
            <Bookmark className="w-3.5 h-3.5" />
          </button>
        )
      }
      case 'downloads': {
        if (isAuto && activeDownloadsCount === 0) return null
        return (
          <button
            key="tb-downloads"
            type="button"
            onClick={(e) => {
              const r = e.currentTarget.getBoundingClientRect()
              void window.lucent.openDownloadsPopover(r.right, r.bottom)
            }}
            title={activeDownloadsCount > 0 ? '下载进行中 · 点击查看' : '下载悬浮面板 (Ctrl+J)'}
            className={`relative ${iconBtnCls} ${btnRadius} flex items-center justify-center transition cursor-pointer shrink-0 ${
              activeDownloadsCount > 0
                ? 'text-[var(--tint)] hover:bg-[var(--bg-hover)]'
                : 'text-[var(--text-primary)]/80 hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
            }`}
          >
            <Download className="w-3.5 h-3.5" />
            {activeDownloadsCount > 0 && (
              <DownloadStatus />
            )}
          </button>
        )
      }
      case 'memory': {
        if (isAuto && hibernatedCount === 0) return null
        return (
          <button
            key="tb-memory"
            type="button"
            onClick={(e) => {
              const r = e.currentTarget.getBoundingClientRect()
              void window.lucent.openMemoryPopover(r.right, r.bottom)
            }}
            title={`性能与内存监控（已休眠省内存 ${hibernatedCount} 页）`}
            className={`relative ${iconBtnCls} ${btnRadius} flex items-center justify-center text-[var(--text-primary)]/80 hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition cursor-pointer shrink-0`}
          >
            <Gauge className="w-3.5 h-3.5" />
            {hibernatedCount > 0 && (
              <span className="absolute top-1 right-1 w-1.5 h-1.5 rounded-full bg-emerald-500" />
            )}
          </button>
        )
      }
      case 'xray': {
        const active = Boolean(isActiveExternal && activeTab?.xRayEnabled)
        if (isAuto && !active) return null
        if (active) {
          return (
            <button
              key="tb-xray"
              type="button"
              onClick={() => void handleToggleXRay()}
              title="关闭 Network X-Ray 透视"
              className={`${chipHeightCls} ${btnRadius} bg-[var(--tint-soft)] text-[var(--tint)] font-medium flex items-center gap-1 cursor-pointer transition shrink-0`}
            >
              <Radar className="w-3 h-3 animate-pulse" />
              <span>X-Ray</span>
              {(activeTab?.xRayCount ?? 0) > 0 && (
                <span className="tabular-nums">{activeTab?.xRayCount}</span>
              )}
            </button>
          )
        }
        return (
          <button
            key="tb-xray"
            type="button"
            disabled={!isActiveExternal}
            onClick={() => void handleToggleXRay()}
            title="Network X-Ray 协议透视捕获"
            className={`${iconBtnCls} ${btnRadius} flex items-center justify-center text-[var(--text-primary)]/80 hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] disabled:opacity-35 transition cursor-pointer shrink-0`}
          >
            <Radar className="w-3.5 h-3.5" />
          </button>
        )
      }
      case 'reader': {
        const active = Boolean(isActiveExternal && activeTab?.readerActive)
        if (isAuto && !active) return null
        if (active) {
          return (
            <button
              key="tb-reader"
              type="button"
              onClick={() => void window.lucent.toggleReaderMode()}
              title="退出护眼阅读模式"
              className={`${chipHeightCls} ${btnRadius} bg-[var(--tint-soft)] text-[var(--tint)] font-medium flex items-center gap-1 cursor-pointer transition shrink-0`}
            >
              <BookOpen className="w-3 h-3" />
              <span>阅读</span>
            </button>
          )
        }
        return (
          <button
            key="tb-reader"
            type="button"
            disabled={!isActiveExternal}
            onClick={() => void window.lucent.toggleReaderMode()}
            title="护眼沉浸阅读模式"
            className={`${iconBtnCls} ${btnRadius} flex items-center justify-center text-[var(--text-primary)]/80 hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] disabled:opacity-35 transition cursor-pointer shrink-0`}
          >
            <BookOpen className="w-3.5 h-3.5" />
          </button>
        )
      }
      case 'translate': {
        const active = Boolean(isActiveExternal && activeTab?.translateActive)
        if (isAuto && !active) return null
        if (active) {
          return (
            <button
              key="tb-translate"
              type="button"
              onClick={(e) =>
                void window.lucent.toggleBilingualTranslate(undefined, {
                  forceRefresh: e.shiftKey
                })
              }
              title="点击隐藏双语对照（译文已缓存，再点秒开 · Shift+点击强制重译）"
              className={`${chipHeightCls} ${btnRadius} bg-[var(--tint-soft)] text-[var(--tint)] font-medium flex items-center gap-1 cursor-pointer transition shrink-0`}
            >
              <Languages className="w-3 h-3" />
              <span>双语</span>
            </button>
          )
        }
        return (
          <button
            key="tb-translate"
            type="button"
            disabled={!isActiveExternal}
            onClick={(e) =>
              void window.lucent.toggleBilingualTranslate(undefined, {
                forceRefresh: e.shiftKey
              })
            }
            title="AI 沉浸双语对照翻译（已启用本地缓存 · Shift+点击强制重译）"
            className={`${iconBtnCls} ${btnRadius} flex items-center justify-center text-[var(--text-primary)]/80 hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] disabled:opacity-35 transition cursor-pointer shrink-0`}
          >
            <Languages className="w-3.5 h-3.5" />
          </button>
        )
      }
      case 'split': {
        const active = Boolean(browser.splitTabId)
        if (isAuto && !active) return null
        if (active) {
          return (
            <button
              key="tb-split"
              type="button"
              onClick={() => void window.lucent.closeSplitView()}
              title="退出双栏分屏"
              className={`${chipHeightCls} ${btnRadius} bg-[var(--tint-soft)] text-[var(--tint)] font-medium flex items-center gap-1 cursor-pointer transition shrink-0`}
            >
              <Columns2 className="w-3 h-3" />
              <span>分屏</span>
            </button>
          )
        }
        return (
          <button
            key="tb-split"
            type="button"
            onClick={() => void window.lucent.setSplitView({})}
            title="双栏同屏对比"
            className={`${iconBtnCls} ${btnRadius} flex items-center justify-center text-[var(--text-primary)]/80 hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition cursor-pointer shrink-0`}
          >
            <Columns2 className="w-3.5 h-3.5" />
          </button>
        )
      }
      case 'extensions': {
        if (isAuto && (browser.extensionsCount ?? 0) === 0) return null
        return (
          <button
            key="tb-extensions"
            type="button"
            onClick={() => void window.lucent.createTab('lucent://extensions', true)}
            title={`Chrome 扩展程序 (${browser.extensionsCount ?? 0})`}
            className={`relative ${iconBtnCls} ${btnRadius} flex items-center justify-center text-[var(--text-primary)]/80 hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition cursor-pointer shrink-0`}
          >
            <Puzzle className="w-3.5 h-3.5" />
            {(browser.extensionsCount ?? 0) > 0 && (
              <span className="absolute -top-0.5 -right-0.5 min-w-[13px] h-[13px] px-0.5 rounded-full bg-[var(--tint)] text-white text-[9px] font-bold flex items-center justify-center">
                {browser.extensionsCount}
              </span>
            )}
          </button>
        )
      }
      case 'theme': {
        if (isAuto) return null
        return (
          <button
            key="tb-theme"
            type="button"
            onClick={(e) => {
              const r = e.currentTarget.getBoundingClientRect()
              void window.lucent.openStudioPopover(r.right)
            }}
            title="打开界面自由拼装工作室 (Ctrl+Shift+U)"
            className={`${iconBtnCls} ${btnRadius} flex items-center justify-center hover:bg-[var(--bg-hover)] transition cursor-pointer shrink-0`}
          >
            <span
              className="w-3.5 h-3.5 rounded-full border border-white/70 shadow-sm"
              style={{
                background:
                  'conic-gradient(from 40deg, var(--irid-1), var(--irid-2), var(--irid-3), var(--irid-4), var(--irid-1))'
              }}
            />
          </button>
        )
      }
      case 'vertical-toggle': {
        if (isAuto) return null
        return (
          <button
            key="tb-vertical"
            type="button"
            onClick={() =>
              void window.lucent.setLayoutMode(layoutMode === 'vertical' ? 'top' : 'vertical')
            }
            title={layoutMode === 'vertical' ? '切回顶部标签栏' : '切换左侧垂直标签栏'}
            className={`${iconBtnCls} ${btnRadius} flex items-center justify-center text-[var(--text-primary)]/80 hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition cursor-pointer shrink-0`}
          >
            {layoutMode === 'vertical' ? (
              <PanelLeftClose className="w-3.5 h-3.5" />
            ) : (
              <PanelLeftOpen className="w-3.5 h-3.5" />
            )}
          </button>
        )
      }
      default:
        return null
    }
  }

  const isMac = window.lucent.platform === 'darwin'

  const renderWindowControls = (compact: boolean): React.ReactNode => {
    if (isMac) return null
    const cls = compact ? 'w-6 h-6' : 'w-7 h-7'
    return (
      <>
        <button
          type="button"
          onClick={() => void window.lucent.minimizeWindow()}
          title="最小化"
          className={`${cls} ${btnRadius} flex items-center justify-center text-[var(--text-primary)]/80 hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition cursor-pointer shrink-0`}
        >
          <Minus className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => void window.lucent.toggleMaximizeWindow()}
          title={isMaximized ? '还原' : '最大化'}
          className={`${cls} ${btnRadius} flex items-center justify-center text-[var(--text-primary)]/80 hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition cursor-pointer shrink-0`}
        >
          {isMaximized ? <Minimize2 className="w-3 h-3" /> : <Maximize2 className="w-3 h-3" />}
        </button>
        <button
          type="button"
          onClick={() => void window.lucent.closeWindow()}
          title="关闭"
          className={`${cls} ${btnRadius} flex items-center justify-center text-[var(--text-primary)]/80 hover:text-white hover:bg-rose-500 transition cursor-pointer shrink-0`}
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </>
    )
  }

  const renderAudioBadge = (compact: boolean): React.ReactNode =>
    audibleTabsCount > 0 ? (
      <button
        type="button"
        onClick={(e) => {
          const r = e.currentTarget.getBoundingClientRect()
          void window.lucent.openMediaPopover(r.right, r.bottom)
        }}
        title={`全局媒体控制与画中画（${audibleTabsCount} 页播放中）`}
        className={`${compact ? 'w-6 h-6' : 'w-7 h-7'} ${btnRadius} flex items-center justify-center bg-[var(--tint-soft)] text-[var(--tint)] transition cursor-pointer shrink-0`}
      >
        <Music2 className="w-3.5 h-3.5 animate-pulse" />
      </button>
    ) : null

  const hasReadyUpdate =
    updateState?.status === 'available' || updateState?.status === 'downloaded'
  const { taskCount, waiting, taskTitle } = useBrowserStore(useShallow(({ browser }) => {
    const tasks = browser.aiTasks?.filter(row => row.state === 'running' || row.state === 'waiting') ?? []
    return {
      taskCount: tasks.length,
      waiting: tasks.filter(row => row.state === 'waiting').length,
      taskTitle: tasks.map(task => task.title + ' · ' + task.url).join('\n')
    }
  }))
  const renderAgentControlPill = (compact: boolean): React.ReactNode => (
    <button
      type="button"
      aria-label={`AI 任务 ${taskCount}，等待处理 ${waiting}`}
      title={taskTitle || '打开 AI 任务中心'}
      onClick={() => {
        useBrowserStore.getState().setSidebarTab('tasks')
        void window.lucent.setSidebar(true)
      }}
      className={`flex items-center gap-1.5 rounded-full shrink-0 px-2.5 font-semibold cursor-pointer border
        ${compact ? 'h-6 text-[10.5px]' : 'h-7 text-[11.5px]'}
        ${waiting ? 'text-amber-600 dark:text-amber-300 bg-amber-400/15 border-amber-400/40'
          : 'text-[var(--tint)] bg-[var(--tint-soft)] border-[var(--tint-border)] hover:bg-[var(--bg-hover)]'}`}
    >
      <span className="w-1.5 h-1.5 rounded-full bg-current" />
      AI 任务 {taskCount}{waiting > 0 && !narrow && ' · 待处理 ' + waiting}
    </button>
  )

  const renderUpdatePill = (compact: boolean): React.ReactNode =>
    hasReadyUpdate ? (
      <button
        type="button"
        onClick={() => void window.lucent.createTab('lucent://settings#updates', true)}
        title={
          updateState?.status === 'downloaded'
            ? `Lucent v${updateState.latestVersion} 已下载就绪 · 点击立即重启更新`
            : `发现新版本 Lucent v${updateState?.latestVersion} · 点击查看并更新`
        }
        className={`${compact ? 'h-6 px-2 text-[10.5px]' : 'h-7 px-2.5 text-[11px]'} ${btnRadius} flex items-center gap-1.5 font-semibold bg-emerald-500/18 border border-emerald-400/40 text-emerald-500 dark:text-emerald-300 hover:bg-emerald-500/28 transition cursor-pointer shrink-0`}
      >
        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
        <span>{updateState?.status === 'downloaded' ? '重启更新' : '新版本'}</span>
      </button>
    ) : null

  const renderFocusPill = (compact: boolean): React.ReactNode => {
    if (!browser.focusActive || !browser.focusEndsAt) return null
    const remainMin = Math.max(1, Math.ceil((browser.focusEndsAt - Date.now()) / 60_000))
    return (
      <button
        type="button"
        onClick={() => window.dispatchEvent(new CustomEvent('lucent:open-power-hub', { detail: 'focus' }))}
        title="深度专注守护运行中 · 点击管理或结束"
        className={`${compact ? 'h-6 px-2 text-[10.5px]' : 'h-7 px-2.5 text-[11px]'} ${btnRadius} flex items-center gap-1 font-semibold bg-amber-500/18 border border-amber-400/45 text-amber-500 dark:text-amber-300 cursor-pointer shrink-0`}
      >
        <span>🧘</span>
        <span>专注 {remainMin}m</span>
      </button>
    )
  }

  const renderPowerHubButton = (compact: boolean): React.ReactNode => (
    <button
      type="button"
      onClick={() =>
        window.dispatchEvent(new CustomEvent('lucent:open-power-hub', { detail: 'tiles' }))
      }
      title="Lucent 百宝箱工作台 (Alt+Shift+P · 截屏批注 · 多宫格 · 多账号 · 代理 · 同步 · RSS · 接口Mock)"
      className={`${compact ? 'w-6 h-6' : 'w-7 h-7'} ${btnRadius} flex items-center justify-center text-[var(--text-primary)]/80 hover:text-[var(--tint)] hover:bg-[var(--bg-hover)] transition cursor-pointer shrink-0`}
    >
      <LayoutGrid className="w-3.5 h-3.5" />
    </button>
  )

  const renderAppMenuButton = (compact: boolean): React.ReactNode => (
    <button
      type="button"
      onClick={(e) => {
        const r = e.currentTarget.getBoundingClientRect()
        void window.lucent.showBrowserAppMenu(r.right, r.bottom)
      }}
      title={
        hasReadyUpdate
          ? `全部功能菜单 · 发现新版本 v${updateState?.latestVersion}`
          : '全部功能菜单 · 界面自由定制工作室 (Ctrl+Shift+U)'
      }
      className={`relative ${compact ? 'w-6 h-6' : 'w-7 h-7'} ${btnRadius} flex items-center justify-center text-[var(--text-primary)]/80 hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition cursor-pointer shrink-0`}
    >
      <MoreHorizontal className="w-4 h-4" />
      {hasReadyUpdate && (
        <span className="absolute top-1 right-1 w-1.5 h-1.5 rounded-full bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.9)]" />
      )}
    </button>
  )

  const renderRightGlassPill = (heightCls: string): React.JSX.Element => (
    <div
      className={`${heightCls} px-1.5 ${vesselRadius} lucent-glass-vessel flex items-center gap-0.5 shrink-0 app-no-drag`}
    >
      {renderAgentControlPill(false)}
      {renderFocusPill(false)}
      {renderUpdatePill(false)}
      {renderAudioBadge(false)}
      {ui.toolbarItems.map((item) => renderToolbarModule(item, false))}
      {!narrow && renderPowerHubButton(false)}
      {renderAppMenuButton(false)}
      {!isMac && <div className="w-[1px] h-4 bg-[var(--glass-divider)] mx-0.5" />}
      {renderWindowControls(false)}
    </div>
  )

  const renderOmniboxInlineControls = (expanded: boolean): React.ReactNode => (
    <>
      {isActiveExternal && hasOmniboxCtrl('zoom') && zoomPct !== 100 && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation()
            void window.lucent.zoomTab('reset')
          }}
          title="点击重置缩放至 100%"
          className="px-1.5 py-0.5 rounded-full bg-[var(--bg-subtle)] text-[10px] font-semibold text-[var(--text-secondary)] cursor-pointer shrink-0"
        >
          {zoomPct}%
        </button>
      )}

      {expanded && isActiveExternal && hasOmniboxCtrl('adblock') && (
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={(e) => {
            e.stopPropagation()
            if (activeHost) void window.lucent.toggleAdBlockForSite(activeHost)
          }}
          title={
            !adBlockEnabled
              ? '去广告已关闭'
              : isSiteAllowlisted
                ? `${activeHost} 已暂停拦截（点击恢复）`
                : `广告护盾已开启 · 本页已拦截 ${activeTab?.blockedCount ?? 0} 次`
          }
          className={`h-5.5 px-1 ${btnRadius} hover:bg-[var(--bg-hover)] flex items-center gap-0.5 cursor-pointer shrink-0 ${
            adBlockEnabled && !isSiteAllowlisted
              ? 'text-emerald-600'
              : 'text-[var(--text-muted)] opacity-60'
          }`}
        >
          <ShieldCheck className="w-3.5 h-3.5" />
          {(activeTab?.blockedCount ?? 0) > 0 && (
            <span className="text-[9.5px] font-semibold tabular-nums">
              {activeTab?.blockedCount}
            </span>
          )}
        </button>
      )}

      {isActiveExternal ? (
        <div className="flex items-center gap-0.5 shrink-0">
          {hasOmniboxCtrl('passwords') && (
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={(e) => {
                e.stopPropagation()
                const r = e.currentTarget.getBoundingClientRect()
                void window.lucent.openPasswordsPopover(r.right, r.bottom)
              }}
              title={
                activeTab?.hasPendingPasswordSave
                  ? '检测到登录密码 · 点击保存'
                  : browser.vaultLocked
                    ? '密码库已锁定 · 点击解锁'
                    : (activeTab?.savedPasswordCount ?? 0) > 0
                      ? `已保存 ${activeTab?.savedPasswordCount} 个账号 · 点击一键填充`
                      : 'Lucent 密码库'
              }
              className={`h-5.5 px-1 ${btnRadius} hover:bg-[var(--bg-hover)] flex items-center gap-0.5 transition cursor-pointer ${
                activeTab?.hasPendingPasswordSave || browser.vaultLocked
                  ? 'text-amber-500'
                  : (activeTab?.savedPasswordCount ?? 0) > 0
                    ? 'text-[var(--tint)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              <KeyRound className="w-3 h-3" />
              {(activeTab?.savedPasswordCount ?? 0) > 0 && !activeTab?.hasPendingPasswordSave && (
                <span className="text-[10px] font-semibold tabular-nums">
                  {activeTab?.savedPasswordCount}
                </span>
              )}
              {activeTab?.hasPendingPasswordSave && (
                <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse" />
              )}
            </button>
          )}

          {!narrow && <button type="button" title="复制网址" className="w-5 h-5 grid place-items-center cursor-pointer"
            onMouseDown={event => event.preventDefault()} onClick={event => {
              event.stopPropagation()
              if (activeTab) void navigator.clipboard.writeText(activeTab.url).then(
                () => pushToast('网址已复制', 'success'), () => pushToast('无法写入剪贴板', 'warn'))
            }}><Copy size={13} /></button>}
          {hasOmniboxCtrl('bookmark') && (
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={(e) => {
                e.stopPropagation()
                const rect = e.currentTarget.getBoundingClientRect()
                void window.lucent.openBookmarksPopover(rect.right, rect.bottom, true)
              }}
              title={isBookmarked ? '编辑收藏 · Ctrl+D 取消收藏' : '收藏此网页 (Ctrl+D)'}
              className={`w-5.5 h-5.5 ${btnRadius} hover:bg-[var(--bg-hover)] flex items-center justify-center transition cursor-pointer`}
            >
              <Star
                className={`w-3 h-3 ${
                  isBookmarked
                    ? 'bookmark-saved fill-amber-400 text-amber-400'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              />
            </button>
          )}
        </div>
      ) : (
        <>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={(e) => {
              e.stopPropagation()
              void window.lucent.openCommandPalette()
            }}
            title="命令面板 (Ctrl+K)"
            className="flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-[var(--bg-subtle)] text-[10px] text-[var(--text-muted)] cursor-pointer shrink-0"
          >
            <Command className="w-2.5 h-2.5" />
            <span>K</span>
          </button>
          {showNewTabTools && isNewTab && hasOmniboxCtrl('bookmark') && (
            <button type="button" title="查看和编辑收藏" className="bookmark-star"
              onMouseDown={e => e.preventDefault()}
              onClick={e => {
                e.stopPropagation()
                const rect = e.currentTarget.getBoundingClientRect()
                void window.lucent.openBookmarksPopover(rect.right, rect.bottom)
              }}>
              <Star size={16} />
            </button>
          )}
        </>
      )}
    </>
  )

  const renderTabStripContent = (tabHeightCls: string): React.JSX.Element => (
    <>
      {canScrollLeft && (
        <button
          type="button"
          onClick={() => tabStripRef.current?.scrollBy({ left: -340, behavior: motionEnabled ? 'smooth' : 'instant' })}
          title="向左滚动标签栏"
          className={`w-6 h-6 ${btnRadius} lucent-glass-active-tab text-[var(--text-primary)] flex items-center justify-center shrink-0 cursor-pointer transition`}
        >
          <ChevronLeft className="w-3.5 h-3.5" />
        </button>
      )}

      <div
        ref={tabStripRef}
        onScroll={scheduleTabScrollState}
        onWheel={(e) => {
          if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
            e.currentTarget.scrollLeft += e.deltaY
          }
        }}
        onDoubleClick={(e) => {
          if (e.target === e.currentTarget) {
            void window.lucent.createTab('lucent://newtab', true)
          }
        }}
        className="relative flex-1 flex items-center overflow-x-auto no-scrollbar min-w-0 h-full"
      >
        <TabStripMotion
          strip={tabStripRef}
          space={activeSpaceId}
          count={tabs.length}
          enabled={motionEnabled && !dragTabId}
        >
          <motion.div
            key={activeSpaceId}
            initial={{ opacity: 0, x: spaceDir * 10 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -spaceDir * 8 }}
            transition={motionEnabled ? TRANSITION_FAST : { duration: 0 }}
            className="flex items-center gap-0.5 min-w-0 h-full"
          >
            {clusters.map((cluster, clusterIdx) => {
              const renderTabItem = (tab: TabInfo, showTrailingDivider: boolean): React.JSX.Element => {
                const isActive = tab.id === activeTabId
                const isDropBefore = dropTarget?.tabId === tab.id && dropTarget.side === 'before'
                const isDropAfter = dropTarget?.tabId === tab.id && dropTarget.side === 'after'
                return (
                  <div
                    key={tab.id}
                    data-tab-id={tab.id}
                    draggable
                    onDragStart={(e) => {
                      setDragTabId(tab.id)
                      dragStartYRef.current = e.clientY
                      e.dataTransfer.effectAllowed = 'move'
                      e.dataTransfer.setData('text/plain', tab.id)
                    }}
                    onDragOver={(e) => {
                      if (!dragTabId || dragTabId === tab.id) return
                      e.preventDefault()
                      const rect = e.currentTarget.getBoundingClientRect()
                      const side = e.clientX < rect.left + rect.width / 2 ? 'before' : 'after'
                      setDropTarget({ tabId: tab.id, side })
                    }}
                    onDragLeave={() => {
                      if (dropTarget?.tabId === tab.id) setDropTarget(null)
                    }}
                    onDrop={(e) => {
                      e.preventDefault()
                      const srcId = dragTabId || e.dataTransfer.getData('text/plain')
                      const side = dropTarget?.side ?? 'before'
                      setDropTarget(null)
                      setDragTabId(null)
                      if (srcId && srcId !== tab.id) {
                        void window.lucent.reorderTab(srcId, tab.id, side, tab.groupId ?? null)
                      }
                    }}
                    onDragEnd={(e) => {
                      const draggedOut =
                        dragTabId === tab.id &&
                        e.clientY - dragStartYRef.current > 68 &&
                        tabs.length > 1
                      setDropTarget(null)
                      setDragTabId(null)
                      if (draggedOut) {
                        void window.lucent.detachTabToNewWindow(tab.id)
                      }
                    }}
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
                        : `${tab.title || '新标签页'} — 拖动可排序 · 向下拖出建新窗 · 右键菜单`
                    }
                    className={`group relative ${tabHeightCls} ${tabRadius} cursor-pointer shrink-0 transition-opacity ${
                      tab.isPinned ? 'w-[30px]' : isActive ? activeTabWidthCls : inactiveTabWidthCls
                    } ${dragTabId === tab.id ? 'opacity-45' : ''}`}
                  >
                    {isDropBefore && (
                      <span className="pointer-events-none absolute -left-0.5 top-1 bottom-1 w-[2px] rounded-full bg-[var(--tint)] z-30" />
                    )}
                    {isDropAfter && (
                      <span className="pointer-events-none absolute -right-0.5 top-1 bottom-1 w-[2px] rounded-full bg-[var(--tint)] z-30" />
                    )}
                    {isActive && (
                      <motion.div
                        layoutId={`liquidActiveTab-${activeSpaceId}`}
                        transition={motionEnabled ? SPRING_PILL : { duration: 0 }}
                        style={{ borderRadius: activeTabRadiusPx }}
                        className="absolute inset-0 lucent-glass-active-tab"
                      />
                    )}
                    <div
                      data-tab-face=""
                      className={`relative z-10 h-full flex items-center text-[12px] ${tabRadius} transition ${
                        tab.isPinned ? 'justify-center px-0' : 'px-2.5 gap-1.5'
                      } ${
                        isActive
                          ? 'text-[var(--text-primary)] font-semibold'
                          : 'text-[var(--text-primary)]/82 font-medium hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
                      }`}
                    >
                      <div className={`shrink-0 ${tab.isHibernated && !isActive ? 'opacity-65' : ''}`}>
                        {renderTabIcon(tab)}
                      </div>

                      {tab.containerColor && (
                        <span
                          title={`多账号隔离容器：${tab.containerName || ''}`}
                          style={{ backgroundColor: tab.containerColor }}
                          className="pointer-events-none absolute left-2 right-2 bottom-[1.5px] h-[2px] rounded-full opacity-90"
                        />
                      )}
                      {tab.isPinned ? (
                        <Pin className="absolute -top-0.5 right-0.5 w-2.5 h-2.5 text-[var(--tint)]" />
                      ) : (
                        <>
                          <span className="truncate flex-1">{tab.title || '新标签页'}</span>

                          {(tab.isAudible || tab.isMuted) && !tab.isInternal && (
                            <button
                              onClick={(e) => {
                                e.stopPropagation()
                                void window.lucent.toggleMuteTab(tab.id)
                              }}
                              title={tab.isMuted ? '取消静音' : '静音标签页'}
                              className="p-0.5 rounded-full hover:bg-[var(--bg-hover)] shrink-0 cursor-pointer"
                            >
                              {tab.isMuted ? (
                                <VolumeX className="w-3 h-3 text-rose-500" />
                              ) : (
                                <Volume2 className="w-3 h-3 text-[var(--tint)]" />
                              )}
                            </button>
                          )}

                          {tabs.length > 1 && (
                            <button
                              onClick={(e) => {
                                e.stopPropagation()
                                void window.lucent.closeTab(tab.id)
                              }}
                              className={`p-0.5 rounded-full hover:bg-[var(--bg-hover)] transition cursor-pointer shrink-0 ${
                                isActive
                                  ? 'flex opacity-60 hover:opacity-100'
                                  : 'hidden group-hover:flex opacity-75 hover:opacity-100'
                              }`}
                              aria-label="关闭标签页"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          )}
                        </>
                      )}
                    </div>
                    <PageLoadProgress tab={tab} />
                    {showTrailingDivider && !isActive && (
                      <span className="pointer-events-none absolute right-0 top-2 bottom-2 w-[1px] bg-[var(--glass-divider)]/55 group-hover:opacity-0 transition" />
                    )}
                  </div>
                )
              }

              if (cluster.type === 'single') {
                const next = clusters[clusterIdx + 1]
                const nextIsActive = next?.type === 'single' && next.tab.id === activeTabId
                return renderTabItem(cluster.tab, Boolean(next && !nextIsActive))
              }

              const { group, tabs: grpTabs } = cluster
              const pal = TAB_GROUP_COLORS[group.color] ?? TAB_GROUP_COLORS.blue

              // 3 customizable tab-group visual styles from UI Studio
              if (ui.groupStyle === 'soft-pill') {
                return (
                  <div
                    key={group.id}
                    style={{
                      backgroundColor: pal.softBg,
                      borderColor: pal.border
                    }}
                    className={`relative h-[28px] px-1 ${tabRadius} border flex items-center gap-0.5 shrink-0 mr-1`}
                  >
                    <button
                      type="button"
                      onClick={() => void window.lucent.toggleTabGroupCollapsed(group.id)}
                      onContextMenu={(e) => {
                        e.preventDefault()
                        const r = e.currentTarget.getBoundingClientRect()
                        void window.lucent.openGroupEditor(group.id, r.left, r.bottom)
                      }}
                      title={`分组「${group.name}」(${grpTabs.length} 页) · 左键折叠/展开 · 右键编辑`}
                      data-part="tabs"
                      className={`h-[22px] px-1.5 ${btnRadius} flex items-center gap-1 text-[11px] font-semibold text-[var(--text-primary)] hover:bg-white/35 transition cursor-pointer shrink-0`}
                    >
                      <span
                        style={{ backgroundColor: pal.dot }}
                        className="w-[6.5px] h-[6.5px] rounded-full shrink-0"
                      />
                      <span className="max-w-[74px] truncate">{group.name}</span>
                      {group.collapsed && (
                        <span className="text-[10px] font-semibold opacity-70 tabular-nums">
                          {grpTabs.length}
                        </span>
                      )}
                    </button>
                    {!group.collapsed &&
                      grpTabs.map((t, idx) =>
                        renderTabItem(
                          t,
                          idx < grpTabs.length - 1 && grpTabs[idx + 1]?.id !== activeTabId
                        )
                      )}
                  </div>
                )
              }

              if (ui.groupStyle === 'enamel-badge') {
                return (
                  <div
                    key={group.id}
                    className="relative h-[30px] flex items-center gap-0.5 shrink-0 mr-1"
                  >
                    {!group.collapsed && (
                      <span
                        style={{ backgroundColor: pal.dot }}
                        className="pointer-events-none absolute left-2 right-2 bottom-0 h-[2px] rounded-full opacity-90"
                      />
                    )}
                    <button
                      type="button"
                      onClick={() => void window.lucent.toggleTabGroupCollapsed(group.id)}
                      onContextMenu={(e) => {
                        e.preventDefault()
                        const r = e.currentTarget.getBoundingClientRect()
                        void window.lucent.openGroupEditor(group.id, r.left, r.bottom)
                      }}
                      title={`分组「${group.name}」(${grpTabs.length} 页) · 左键折叠/展开 · 右键编辑`}
                      style={{ backgroundColor: pal.dot }}
                      data-part="tabs"
                      className={`h-[22px] px-2.5 ${btnRadius} lucent-enamel-badge text-white flex items-center gap-1 text-[11px] font-semibold transition hover:brightness-110 cursor-pointer shrink-0`}
                    >
                      <span className="max-w-[76px] truncate">{group.name}</span>
                      {group.collapsed && (
                        <span className="text-[10px] font-bold opacity-85 tabular-nums">
                          {grpTabs.length}
                        </span>
                      )}
                    </button>
                    {!group.collapsed &&
                      grpTabs.map((t, idx) =>
                        renderTabItem(
                          t,
                          idx < grpTabs.length - 1 && grpTabs[idx + 1]?.id !== activeTabId
                        )
                      )}
                  </div>
                )
              }

              // Default: 'minimal-rail' — crisp color dot + bold label + razor-thin 2px bottom rail
              return (
                <div
                  key={group.id}
                  className="relative h-[30px] flex items-center gap-0.5 shrink-0 mr-1"
                >
                  {!group.collapsed && (
                    <span
                      style={{ backgroundColor: pal.dot }}
                      className="pointer-events-none absolute left-2 right-2 bottom-0 h-[2px] rounded-full opacity-85"
                    />
                  )}
                  <button
                    type="button"
                    data-part="tabs"
                    onClick={() => void window.lucent.toggleTabGroupCollapsed(group.id)}
                    onContextMenu={(e) => {
                      e.preventDefault()
                      const r = e.currentTarget.getBoundingClientRect()
                      void window.lucent.openGroupEditor(group.id, r.left, r.bottom)
                    }}
                    title={`分组「${group.name}」(${grpTabs.length} 页) · 左键折叠/展开 · 右键编辑`}
                    style={group.collapsed ? { backgroundColor: pal.softBg } : undefined}
                    className={`h-[24px] px-2 ${btnRadius} hover:bg-white/35 flex items-center gap-1.5 text-[11.5px] font-semibold text-[var(--text-primary)] transition cursor-pointer shrink-0`}
                  >
                    <span
                      style={{ backgroundColor: pal.dot }}
                      className="w-[7px] h-[7px] rounded-full shrink-0"
                    />
                    <span className="max-w-[78px] truncate">{group.name}</span>
                    {group.collapsed && (
                      <span className="text-[10.5px] font-semibold opacity-70 tabular-nums">
                        {grpTabs.length}
                      </span>
                    )}
                  </button>
                  {!group.collapsed &&
                    grpTabs.map((t, idx) =>
                      renderTabItem(
                        t,
                        idx < grpTabs.length - 1 && grpTabs[idx + 1]?.id !== activeTabId
                      )
                    )}
                </div>
              )
            })}
          </motion.div>
        </TabStripMotion>
      </div>

      {canScrollRight && (
        <button
          type="button"
          onClick={() => tabStripRef.current?.scrollBy({ left: 340, behavior: motionEnabled ? 'smooth' : 'instant' })}
          title="向右滚动标签栏"
          className={`w-6 h-6 ${btnRadius} lucent-glass-active-tab text-[var(--text-primary)] flex items-center justify-center shrink-0 cursor-pointer transition`}
        >
          <ChevronRight className="w-3.5 h-3.5" />
        </button>
      )}

      <div className="w-[1px] h-4 bg-[var(--glass-divider)] mx-0.5 shrink-0" />

      <button
        type="button"
        onClick={() => void window.lucent.createTab('lucent://newtab', true)}
        title="新建标签页 (Ctrl+T)"
        data-new-tab=""
        className={`w-6.5 h-6.5 ${btnRadius} flex items-center justify-center text-[var(--text-primary)]/85 hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition cursor-pointer shrink-0`}
      >
        <Plus className="w-3.5 h-3.5" />
      </button>

      {ui.showTabCountBadge && (
        <button
          type="button"
          onClick={() => void window.lucent.setOverviewMode('tabs')}
          title={`全景标签指挥台（共 ${browser.allTabs.length || tabs.length} 页 · Ctrl+Shift+A）`}
          className={`h-6.5 px-1.5 ${btnRadius} flex items-center gap-0.5 text-[var(--text-primary)]/85 hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition cursor-pointer shrink-0`}
        >
          {(browser.allTabs.length || tabs.length) >= 2 && (
            <span className="text-[11px] font-semibold tabular-nums">
              {browser.allTabs.length || tabs.length}
            </span>
          )}
          <ChevronDown className="w-3.5 h-3.5" />
        </button>
      )}
    </>
  )

  // ==================== Skeleton 1: Vertical Layout (Proposal B · 54px / 86px) ====================
  if (headerMode === 'vertical') {
    return (
      <header
        className={`workspace-header ${showBookmarksBar ? 'h-[86px]' : 'h-[54px]'} w-full px-3 pt-[9px] pb-[9px] flex flex-col gap-[6px] shrink-0 relative z-20 select-none`}
      >
        <div
          className={`h-[36px] w-full flex items-center justify-between gap-3 app-drag ${
            isMac ? 'pl-[76px]' : ''
          }`}
        >
          <div
            className={`h-[36px] px-1.5 ${vesselRadius} lucent-glass-vessel flex items-center gap-0.5 shrink-0 app-no-drag`}
          >
            <button
              type="button"
              onClick={() => void window.lucent.setLeftRailCollapsed(!leftRailCollapsed)}
              title={leftRailCollapsed ? '展开左侧栏 (Ctrl+\\)' : '收起左侧栏 (Ctrl+\\)'}
              className={`w-7 h-7 ${btnRadius} flex items-center justify-center text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition cursor-pointer`}
            >
              {leftRailCollapsed ? (
                <PanelLeftOpen className="w-3.5 h-3.5" />
              ) : (
                <PanelLeftClose className="w-3.5 h-3.5" />
              )}
            </button>
            {ui.showSpacesButton && (
              <button
                type="button"
                onClick={() => void window.lucent.setSpacesOverview(true)}
                title={`空间总览 · ${spaces.length || 1} Spaces（Alt + S）`}
                className={`relative h-7 px-1.5 ${btnRadius} flex items-center gap-1 text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition cursor-pointer`}
              >
                <LayoutGrid className="w-3.5 h-3.5" />
                {spaces.length > 1 && (
                  <span className="text-[11px] font-semibold tabular-nums">{spaces.length}</span>
                )}
                {attentionSpacesCount > 0 && (
                  <span className="absolute top-1 right-1 w-1.5 h-1.5 rounded-full bg-amber-400" />
                )}
              </button>
            )}
            <div className="w-[1px] h-3.5 bg-[var(--glass-divider)] mx-0.5" />
            <button
              type="button"
              onClick={() => void window.lucent.goBack()}
              disabled={!activeTab?.canGoBack}
              title="后退 (Alt+←)"
              className={`w-7 h-7 ${btnRadius} flex items-center justify-center text-[var(--text-primary)] hover:bg-[var(--bg-hover)] disabled:opacity-30 transition cursor-pointer`}
            >
              <ArrowLeft className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => void window.lucent.goForward()}
              disabled={!activeTab?.canGoForward}
              title="前进 (Alt+→)"
              className={`w-7 h-7 ${btnRadius} flex items-center justify-center text-[var(--text-primary)] hover:bg-[var(--bg-hover)] disabled:opacity-30 transition cursor-pointer`}
            >
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
            {ui.showReloadButton && !isNewTab && (
              <button
                type="button"
                onClick={() =>
                  activeTab?.isLoading ? void window.lucent.stop() : void window.lucent.reload()
                }
                title={activeTab?.isLoading ? '停止' : '刷新 (Ctrl+R)'}
                className={`w-7 h-7 ${btnRadius} flex items-center justify-center text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition cursor-pointer`}
              >
                {activeTab?.isLoading ? (
                  <X className="w-3.5 h-3.5" />
                ) : (
                  <RotateCw className="w-3.5 h-3.5" />
                )}
              </button>
            )}
          </div>

          <AnimatePresence>
            {(!isNewTab || showNewTabTools || isFocused || ui.omniboxStyle === 'always-wide') && (
              <motion.form
                initial={{ opacity: 0, scale: 0.96 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.96 }}
                onSubmit={(e) => void handleSubmit(e)}
                className="flex-1 max-w-[560px] min-w-[260px] app-no-drag"
              >
                <div
                  data-part="address"
                  ref={omniboxBoxRef}
                  className={`h-[36px] flex items-center gap-2 px-3.5 ${vesselRadius} transition-[background-color,border-color,box-shadow] duration-200 ${
                    isFocused || isAskMode
                      ? 'lucent-iridescent-ring bg-[var(--bg-surface-solid)]'
                      : 'lucent-glass-vessel'
                  }`}
                >
                  {isAskMode ? (
                    <Sparkles className="w-3.5 h-3.5 text-[var(--tint)] shrink-0" />
                  ) : !isFocused && isActiveExternal ? (
                    <button
                      type="button"
                      onClick={(e) => {
                        const r = e.currentTarget.getBoundingClientRect()
                        void window.lucent.openSiteInfoPopover(r.left, r.bottom)
                      }}
                      title="站点安全与权限控制"
                      className={`w-5 h-5 -ml-1 ${btnRadius} hover:bg-[var(--bg-hover)] flex items-center justify-center cursor-pointer shrink-0 ${
                        isHttps
                          ? 'text-emerald-600'
                          : isHttp
                            ? 'text-amber-500'
                            : 'text-[var(--text-muted)]'
                      }`}
                    >
                      {isHttps ? <Lock className="w-3 h-3" /> : <ShieldAlert className="w-3 h-3" />}
                    </button>
                  ) : (
                    <Search className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" />
                  )}

                  <input
                    ref={inputRef}
                    type="text"
                    value={fullDisplayUrl}
                    onFocus={openExpandedOmnibox}
                    onBlur={() => {
                      blurSuggestTimerRef.current = setTimeout(() => {
                        setIsFocused(false)
                        window.lucent.hideOmniboxSuggest()
                      }, 140)
                    }}
                    onKeyDown={handleOmniboxKeyDown}
                    onChange={(e) => setInputValue(e.target.value)}
                    placeholder="输入网址、搜索或 /ask 提问..."
                    className="flex-1 bg-transparent text-[12.5px] font-medium text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none min-w-0 select-text"
                  />

                  {renderOmniboxInlineControls(true)}
                </div>
              </motion.form>
            )}
          </AnimatePresence>

          {renderRightGlassPill('h-[36px]')}
        </div>

        {showBookmarksBar && <BookmarksBar />}
      </header>
    )
  }

  // ==================== Skeleton 2: Dual Unified Glass Bands (Proposal C · 84px / 116px) ====================
  if (headerMode === 'dual') {
    return (
      <header
        className={`workspace-header ${showBookmarksBar ? 'h-[116px]' : 'h-[84px]'} w-full px-3 pt-[6px] pb-[4px] flex flex-col gap-[6px] shrink-0 relative z-20 select-none`}
      >
        {/* Band 1 (36px): Full-Width Unified Liquid Glass Tab Band + Brand + Spaces + Window Controls */}
        <LayoutGroup id="lucent-topbar-tabs">
          <div
            data-part="rail"
            className={`h-[36px] w-full ${isMac ? 'pl-[78px] pr-2' : 'px-2'} ${vesselRadius} lucent-glass-vessel flex items-center gap-1.5 min-w-0 app-drag`}
          >
            <div className="flex items-center gap-0.5 shrink-0 app-no-drag">
              {ui.showBrandMark && (
                <div className="pl-0.5 pr-1 flex items-center">
                  <LucentMark size={17} thinking={Boolean(isAiThinking || activeTab?.isLoading)} />
                </div>
              )}
              {browser.isIncognito && (
                <span
                  title="无痕浏览窗口"
                  className="h-5 px-2 rounded-full bg-violet-600/20 text-violet-500 text-[10px] font-semibold flex items-center gap-1 shrink-0"
                >
                  <Moon className="w-2.5 h-2.5" />
                  <span>无痕</span>
                </span>
              )}
              {ui.showSpacesButton && (
                <button
                  type="button"
                  onClick={() => void window.lucent.setSpacesOverview(true)}
                  title={`空间总览 · ${spaces.length || 1} Spaces（Alt + S）`}
                  className={`relative h-6.5 px-1.5 ${btnRadius} flex items-center gap-1 text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition cursor-pointer`}
                >
                  <LayoutGrid className="w-3.5 h-3.5" />
                  {spaces.length > 1 && (
                    <span className="text-[11px] font-semibold tabular-nums">{spaces.length}</span>
                  )}
                  {activeSpaceObj?.isolated && <Lock className="w-2.5 h-2.5 text-emerald-500" />}
                  {attentionSpacesCount > 0 && (
                    <span className="absolute top-0.5 right-0.5 w-1.5 h-1.5 rounded-full bg-amber-400" />
                  )}
                </button>
              )}
            </div>

            <div className="flex-1 min-w-0 h-full flex items-center gap-1 app-no-drag">
              {renderTabStripContent('h-[26px]')}
            </div>

            {!isMac && (
              <>
                <div className="w-[1px] h-4 bg-[var(--glass-divider)] mx-0.5 shrink-0" />
                <div className="flex items-center gap-0.5 shrink-0 app-no-drag">
                  {renderWindowControls(true)}
                </div>
              </>
            )}
          </div>
        </LayoutGroup>

        {/* Band 2 (32px): Full-Width Unified Navigation + Wide Recessed Omnibox + Dynamic Modules */}
        <div
          className={`h-[32px] w-full px-2 ${vesselRadius} lucent-glass-vessel flex items-center gap-2 min-w-0 app-no-drag`}
        >
          <div className="flex items-center gap-0.5 shrink-0">
            <button
              type="button"
              onClick={() => void window.lucent.goBack()}
              disabled={!activeTab?.canGoBack}
              title="后退 (Alt+←)"
              className={`w-6 h-6 ${btnRadius} flex items-center justify-center text-[var(--text-primary)] hover:bg-[var(--bg-hover)] disabled:opacity-30 transition cursor-pointer`}
            >
              <ArrowLeft className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => void window.lucent.goForward()}
              disabled={!activeTab?.canGoForward}
              title="前进 (Alt+→)"
              className={`w-6 h-6 ${btnRadius} flex items-center justify-center text-[var(--text-primary)] hover:bg-[var(--bg-hover)] disabled:opacity-30 transition cursor-pointer`}
            >
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
            {ui.showReloadButton && (
              <button
                type="button"
                onClick={() =>
                  activeTab?.isLoading ? void window.lucent.stop() : void window.lucent.reload()
                }
                title={activeTab?.isLoading ? '停止' : '刷新 (Ctrl+R)'}
                className={`w-6 h-6 ${btnRadius} flex items-center justify-center text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition cursor-pointer`}
              >
                {activeTab?.isLoading ? (
                  <X className="w-3.5 h-3.5" />
                ) : (
                  <RotateCw className="w-3 h-3" />
                )}
              </button>
            )}
          </div>

          <form onSubmit={(e) => void handleSubmit(e)} className="flex-1 min-w-[200px]">
            <div
              data-part="address"
              ref={omniboxBoxRef}
              onClick={() => {
                if (!isFocused) openExpandedOmnibox()
              }}
              className={`h-[24px] px-2.5 ${tabRadius} flex items-center gap-1.5 transition-[background-color,border-color,box-shadow] duration-200 ${
                isFocused || isAskMode
                  ? 'lucent-iridescent-ring bg-[var(--bg-surface-solid)]'
                  : 'lucent-glass-recessed cursor-text'
              }`}
            >
              {isAskMode ? (
                <Sparkles className="w-3 h-3 text-[var(--tint)] shrink-0" />
              ) : !isFocused && isActiveExternal ? (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation()
                    const r = e.currentTarget.getBoundingClientRect()
                    void window.lucent.openSiteInfoPopover(r.left, r.bottom)
                  }}
                  title={isHttps ? 'HTTPS 安全连接 · 点击查看站点信息与权限' : '站点信息与权限'}
                  className={`w-4.5 h-4.5 -ml-0.5 ${btnRadius} hover:bg-[var(--bg-hover)] flex items-center justify-center cursor-pointer shrink-0 ${
                    isHttps
                      ? 'text-emerald-600'
                      : isHttp
                        ? 'text-amber-500'
                        : 'text-[var(--text-muted)]'
                  }`}
                >
                  {isHttps ? <Lock className="w-2.5 h-2.5" /> : <ShieldAlert className="w-2.5 h-2.5" />}
                </button>
              ) : (
                <Search className="w-3 h-3 text-[var(--text-muted)] shrink-0" />
              )}

              <input
                ref={inputRef}
                type="text"
                value={fullDisplayUrl}
                onFocus={openExpandedOmnibox}
                onBlur={() => {
                  blurSuggestTimerRef.current = setTimeout(() => {
                    setIsFocused(false)
                    window.lucent.hideOmniboxSuggest()
                  }, 150)
                }}
                onKeyDown={handleOmniboxKeyDown}
                onChange={(e) => setInputValue(e.target.value)}
                placeholder="输入网址、搜索或 /ask 问 Lucent AI..."
                className="flex-1 bg-transparent text-[12px] font-medium text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none min-w-0 select-text"
              />

              {renderOmniboxInlineControls(true)}
            </div>
          </form>

          <div className="flex items-center gap-0.5 shrink-0">
            {renderAgentControlPill(true)}
            {renderFocusPill(true)}
            {renderUpdatePill(true)}
            {renderAudioBadge(true)}
            {ui.toolbarItems.map((item) => renderToolbarModule(item, true))}
            {!narrow && renderPowerHubButton(true)}
            {renderAppMenuButton(true)}
          </div>
        </div>

        {showBookmarksBar && <BookmarksBar />}
      </header>
    )
  }

  // ==================== Skeleton 3 (Default): Single-Row Elastic Liquid Glass (Proposal A · 56px / 88px) ====================
  const alwaysWideOmnibox = ui.omniboxStyle === 'always-wide'
  const showSingleOmnibox = !isNewTab || isFocused || alwaysWideOmnibox

  return (
    <header
      className={`workspace-header ${showBookmarksBar ? 'h-[88px]' : 'h-[56px]'} w-full px-3 pt-[9px] pb-[9px] flex flex-col gap-[6px] shrink-0 relative z-20 select-none`}
    >
      <div
        className={`h-[38px] w-full flex items-center gap-2 min-w-0 app-drag ${
          isMac ? 'pl-[76px]' : ''
        }`}
      >
        {/* 1. Left Minimal Brand + Spaces + Navigation Crystal Pill */}
        <div
          className={`h-[38px] px-1.5 ${vesselRadius} lucent-glass-vessel flex items-center gap-0.5 shrink-0 app-no-drag`}
        >
          {ui.showBrandMark && (
            <div className="pl-1 pr-0.5 flex items-center">
              <LucentMark size={18} thinking={Boolean(isAiThinking || activeTab?.isLoading)} />
            </div>
          )}

          {browser.isIncognito && (
            <span
              title="无痕浏览窗口"
              className="h-5.5 px-2 rounded-full bg-violet-600/20 text-violet-500 text-[10px] font-semibold flex items-center gap-1 shrink-0"
            >
              <Moon className="w-2.5 h-2.5" />
              <span>无痕</span>
            </span>
          )}

          {ui.showSpacesButton && (
            <button
              type="button"
              onClick={() => void window.lucent.setSpacesOverview(true)}
              title={`空间总览 · ${spaces.length || 1} Spaces（按住 Alt + S 快速切换）`}
              className={`relative h-7 px-1.5 ${btnRadius} flex items-center gap-1 text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition cursor-pointer`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              {spaces.length > 1 && (
                <span className="text-[11px] font-semibold tabular-nums">{spaces.length}</span>
              )}
              {activeSpaceObj?.isolated && <Lock className="w-2.5 h-2.5 text-emerald-500" />}
              {attentionSpacesCount > 0 && (
                <span className="absolute top-0.5 right-0.5 w-1.5 h-1.5 rounded-full bg-amber-400" />
              )}
            </button>
          )}

          <button
            type="button"
            onClick={() => void window.lucent.goBack()}
            disabled={!activeTab?.canGoBack}
            title="后退 (Alt+←)"
            className={`w-7 h-7 ${btnRadius} flex items-center justify-center text-[var(--text-primary)] hover:bg-[var(--bg-hover)] disabled:opacity-30 disabled:hover:bg-transparent transition cursor-pointer`}
          >
            <ArrowLeft className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => void window.lucent.goForward()}
            disabled={!activeTab?.canGoForward}
            title="前进 (Alt+→)"
            className={`w-7 h-7 ${btnRadius} flex items-center justify-center text-[var(--text-primary)] hover:bg-[var(--bg-hover)] disabled:opacity-30 disabled:hover:bg-transparent transition cursor-pointer`}
          >
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
          {ui.showReloadButton && !isNewTab && (
            <button
              type="button"
              onClick={() =>
                activeTab?.isLoading ? void window.lucent.stop() : void window.lucent.reload()
              }
              title={activeTab?.isLoading ? '停止' : '刷新 (Ctrl+R)'}
              className={`w-7 h-7 ${btnRadius} flex items-center justify-center text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition cursor-pointer`}
            >
              {activeTab?.isLoading ? (
                <X className="w-3.5 h-3.5" />
              ) : (
                <RotateCw className="w-3.5 h-3.5" />
              )}
            </button>
          )}
        </div>

        {/* 2. Expansive Single-Row Floating Liquid Glass Tab Vessel */}
        <LayoutGroup id="lucent-topbar-tabs">
          <div
            data-part="rail"
            className={`flex-1 min-w-[200px] h-[38px] px-1.5 ${vesselRadius} lucent-glass-vessel flex items-center gap-1 overflow-hidden app-no-drag`}
          >
            {renderTabStripContent('h-[28px]')}
          </div>
        </LayoutGroup>

        {/* 3. Elastic or Always-Wide Omnibox Liquid Glass Capsule */}
        <AnimatePresence>
          {showSingleOmnibox && (
            <motion.form
              key="elastic-omnibox"
              layout
              initial={{ opacity: 0, scale: 0.92 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.92 }}
              transition={{ type: 'spring', stiffness: 420, damping: 34 }}
              onSubmit={(e) => void handleSubmit(e)}
              style={{
                width: isFocused ? 420 : alwaysWideOmnibox ? 310 : 'auto',
                maxWidth: isFocused ? 460 : alwaysWideOmnibox ? 340 : 230
              }}
              className="shrink-0 app-no-drag"
            >
              <div
                data-part="address"
                ref={omniboxBoxRef}
                onClick={() => {
                  if (!isFocused) openExpandedOmnibox()
                }}
                className={`h-[38px] px-3 ${vesselRadius} flex items-center gap-1.5 transition-[background-color,border-color,box-shadow] duration-200 ${
                  isFocused || isAskMode
                    ? 'lucent-iridescent-ring bg-[var(--bg-surface-solid)]'
                    : 'lucent-glass-vessel cursor-text hover:brightness-105'
                }`}
              >
                {isAskMode ? (
                  <Sparkles className="w-3.5 h-3.5 text-[var(--tint)] shrink-0" />
                ) : !isFocused && isActiveExternal ? (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation()
                      const r = e.currentTarget.getBoundingClientRect()
                      void window.lucent.openSiteInfoPopover(r.left, r.bottom)
                    }}
                    title={isHttps ? 'HTTPS 安全连接 · 点击查看站点信息与权限' : '站点信息与权限'}
                    className={`w-5 h-5 -ml-1 ${btnRadius} hover:bg-[var(--bg-hover)] flex items-center justify-center transition cursor-pointer shrink-0 ${
                      isHttps
                        ? 'text-emerald-600'
                        : isHttp
                          ? 'text-amber-500'
                          : 'text-[var(--text-muted)]'
                    }`}
                  >
                    {isHttps ? <Lock className="w-3 h-3" /> : <ShieldAlert className="w-3 h-3" />}
                  </button>
                ) : (
                  <Search className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" />
                )}

                {isFocused || alwaysWideOmnibox ? (
                  <input
                    ref={inputRef}
                    type="text"
                    value={fullDisplayUrl}
                    onFocus={openExpandedOmnibox}
                    onBlur={() => {
                      blurSuggestTimerRef.current = setTimeout(() => {
                        setIsFocused(false)
                        window.lucent.hideOmniboxSuggest()
                      }, 150)
                    }}
                    onKeyDown={handleOmniboxKeyDown}
                    onChange={(e) => setInputValue(e.target.value)}
                    placeholder="输入网址、搜索或 /ask 问 Lucent AI..."
                    className="flex-1 bg-transparent text-[12.5px] font-medium text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none min-w-0 select-text"
                  />
                ) : (
                  <span
                    title={`${activeTab?.url || ''}\n点击或按 Ctrl+L 展开完整地址与搜索栏`}
                    className="text-[12px] font-semibold text-[var(--text-primary)] truncate max-w-[126px]"
                  >
                    {compactHost || '搜索或输入网址'}
                  </span>
                )}

                {renderOmniboxInlineControls(isFocused || alwaysWideOmnibox)}
              </div>
            </motion.form>
          )}
        </AnimatePresence>

        {/* 4. Right Clean Minimal Liquid Glass Utility & Window Pill */}
        {renderRightGlassPill('h-[38px]')}
      </div>

      {/* Optional Bookmarks Whisper Ribbon (toggled cleanly via Ctrl+Shift+B or UI Studio) */}
      {showBookmarksBar && <BookmarksBar />}
    </header>
  )
}
