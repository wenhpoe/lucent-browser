import React, { useEffect, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import { AnimatePresence, motion } from 'framer-motion'
import { ArrowLeftRight, ExternalLink, Globe, Loader2, RotateCw, X } from 'lucide-react'
import { SpacesOverview } from '@renderer/chrome/SpacesOverview'
import { TabDeckView } from '@renderer/chrome/TabDeckView'
import { ToastStack } from '@renderer/chrome/ToastStack'
import { TopBar } from '@renderer/chrome/TopBar'
import { VerticalTabRail } from '@renderer/chrome/VerticalTabRail'
import { WebGLFluidBackdrop } from '@renderer/components/WebGLFluidBackdrop'
import { DevToolsPanel } from '@renderer/devtools/DevToolsPanel'
import { BookmarksPage } from '@renderer/pages/BookmarksPage'
import { DownloadsPage } from '@renderer/pages/DownloadsPage'
import { ExtensionsPage } from '@renderer/pages/ExtensionsPage'
import { HistoryPage } from '@renderer/pages/HistoryPage'
import { NewTabPage } from '@renderer/pages/NewTabPage'
import { PasswordsPage } from '@renderer/pages/PasswordsPage'
import { SettingsPage } from '@renderer/pages/SettingsPage'
import { AiSidebar } from '@renderer/sidebar/AiSidebar'
import { useBrowserStore } from '@renderer/store/use-browser-store'
import './styles/globals.css'

function renderInternalPage(url: string): React.JSX.Element {
  if (url.startsWith('lucent://settings')) return <SettingsPage />
  if (url.startsWith('lucent://history')) return <HistoryPage />
  if (url.startsWith('lucent://bookmarks')) return <BookmarksPage />
  if (url.startsWith('lucent://downloads')) return <DownloadsPage />
  if (url.startsWith('lucent://passwords')) return <PasswordsPage />
  if (url.startsWith('lucent://extensions')) return <ExtensionsPage />
  return <NewTabPage />
}

function ChromeApp(): React.JSX.Element {
  // Granular Zustand selectors so AI chat token streaming never re-renders Chrome shell!
  const browser = useBrowserStore((s) => s.browser)
  const theme = useBrowserStore((s) => s.settings.theme)
  const ui = useBrowserStore((s) => s.settings.ui)
  const backdropMode = useBrowserStore((s) => s.settings.performance.backdropMode)
  const altCycleTick = useBrowserStore((s) => s.altCycleTick)
  const altReleaseTick = useBrowserStore((s) => s.altReleaseTick)

  useEffect(() => {
    const root = document.documentElement
    root.dataset.platform = window.lucent?.platform ?? 'win32'
    root.dataset.surfaceStyle = ui?.surfaceStyle ?? 'liquid-glass'
    root.dataset.cornerStyle = ui?.cornerStyle ?? 'pill'
    const alpha = Math.max(0.45, Math.min(0.95, (ui?.glassOpacity ?? 68) / 100))
    root.style.setProperty('--lucent-glass-alpha', String(alpha))
  }, [ui?.surfaceStyle, ui?.cornerStyle, ui?.glassOpacity])

  useEffect(() => {
    const store = useBrowserStore.getState()
    void window.lucent.getState().then(store.setBrowserState)
    void window.lucent.getSettings().then(store.setSettings)
    void window.lucent.listBookmarks().then(store.setBookmarks)
    void window.lucent.listDownloads().then(store.setDownloads)
    void window.lucent.listNotes().then(store.setNotes)
    void window.lucent.getUpdateState().then(store.setUpdateState)

    const unsubState = window.lucent.onStateUpdated((s) => useBrowserStore.getState().setBrowserState(s))
    const unsubSettings = window.lucent.onSettingsUpdated((s) => useBrowserStore.getState().setSettings(s))
    const unsubBookmarks = window.lucent.onBookmarksUpdated((b) =>
      useBrowserStore.getState().setBookmarks(b)
    )
    const unsubDownloads = window.lucent.onDownloadsUpdated((d) =>
      useBrowserStore.getState().setDownloads(d)
    )
    const unsubNotes = window.lucent.onNotesUpdated((n) => useBrowserStore.getState().setNotes(n))
    const unsubUpdate = window.lucent.onUpdateStateUpdated((u) =>
      useBrowserStore.getState().setUpdateState(u)
    )
    const unsubAutopilot = window.lucent.onAutopilotEvent((ev) =>
      useBrowserStore.getState().handleAutopilotEvent(ev)
    )
    const unsubStream = window.lucent.onChatStream((ev) =>
      useBrowserStore.getState().handleStreamEvent(ev)
    )
    const unsubSelection = window.lucent.onSelectionAction((ev) =>
      useBrowserStore.getState().handleSelectionAction(ev)
    )
    const unsubOmniboxAsk = window.lucent.onOmniboxAsk((prompt) => {
      void useBrowserStore.getState().sendMessage(prompt)
    })
    const unsubFocusOmnibox = window.lucent.onFocusOmnibox(() =>
      useBrowserStore.getState().triggerOmniboxFocus()
    )
    const unsubVision = window.lucent.onVisionAnalyze(() => {
      void useBrowserStore
        .getState()
        .sendMessage('请结合当前网页截屏画面，解读页面展示的图表、布局或关键视觉信息。', {
          forceScreenshot: true
        })
    })
    const unsubToast = window.lucent.onToast((ev) => {
      useBrowserStore.getState().pushToast(ev.message, ev.tone)
    })
    const unsubAltCycle = window.lucent.onSpacesAltCycle(() => {
      useBrowserStore.getState().bumpAltCycle()
    })
    const unsubAltRelease = window.lucent.onSpacesAltRelease(() => {
      useBrowserStore.getState().bumpAltRelease()
    })

    return () => {
      unsubState()
      unsubSettings()
      unsubBookmarks()
      unsubDownloads()
      unsubNotes()
      unsubUpdate()
      unsubAutopilot()
      unsubStream()
      unsubSelection()
      unsubOmniboxAsk()
      unsubFocusOmnibox()
      unsubVision()
      unsubToast()
      unsubAltCycle()
      unsubAltRelease()
    }
  }, [])

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.key === 'F12') {
        e.preventDefault()
        void window.lucent.openDevTools()
        return
      }
      if (e.key === 'F11') {
        e.preventDefault()
        void window.lucent.toggleFullScreen()
        return
      }

      const mod = e.ctrlKey || e.metaKey
      if (!mod) return

      const openInternal = (url: string): void => {
        const existing = browser.tabs.find((t) => t.url === url)
        if (existing) {
          void window.lucent.switchTab(existing.id)
        } else {
          void window.lucent.createTab(url, true)
        }
      }

      const key = e.key.toLowerCase()
      if (key === 'tab') {
        e.preventDefault()
        void window.lucent.cycleTab(e.shiftKey ? -1 : 1)
      } else if (/^[1-9]$/.test(key)) {
        e.preventDefault()
        void window.lucent.switchTabByIndex(Number(key))
      } else if (key === 'n' && e.shiftKey) {
        e.preventDefault()
        void window.lucent.newIncognitoWindow()
      } else if (key === 'n') {
        e.preventDefault()
        void window.lucent.newWindow()
      } else if (key === 'b' && e.shiftKey) {
        e.preventDefault()
        void window.lucent.toggleBookmarksBar()
      } else if (key === 's') {
        e.preventDefault()
        void window.lucent.savePageAs()
      } else if (key === 'u' && e.shiftKey) {
        e.preventDefault()
        void window.lucent.openStudioPopover()
      } else if (key === 'u') {
        e.preventDefault()
        void window.lucent.viewPageSource()
      } else if (key === 'k') {
        e.preventDefault()
        void window.lucent.openCommandPalette()
      } else if (key === 'a' && e.shiftKey) {
        e.preventDefault()
        void window.lucent.setOverviewMode(browser.overviewMode === 'tabs' ? 'closed' : 'tabs')
      } else if (key === 'i' && e.shiftKey) {
        e.preventDefault()
        void window.lucent.openDevTools()
      } else if (key === 't' && e.shiftKey) {
        e.preventDefault()
        void window.lucent.reopenClosedTab()
      } else if (key === 't') {
        e.preventDefault()
        void window.lucent.createTab('lucent://newtab', true)
      } else if (key === 'w') {
        e.preventDefault()
        if (browser.activeTabId) void window.lucent.closeTab(browser.activeTabId)
      } else if (key === 'l') {
        e.preventDefault()
        useBrowserStore.getState().triggerOmniboxFocus()
      } else if (key === 'r') {
        e.preventDefault()
        void window.lucent.reload()
      } else if (key === 'f') {
        e.preventDefault()
        void window.lucent.openFindBar()
      } else if (key === 'h') {
        e.preventDefault()
        void window.lucent.openHistoryPopover()
      } else if (key === 'j') {
        e.preventDefault()
        void window.lucent.openDownloadsPopover()
      } else if (key === 'o' && e.shiftKey) {
        e.preventDefault()
        void window.lucent.openBookmarksPopover()
      } else if (key === 'd') {
        e.preventDefault()
        void window.lucent.toggleBookmark()
      } else if (key === 'p') {
        e.preventDefault()
        void window.lucent.printPage()
      } else if (key === ',') {
        e.preventDefault()
        openInternal('lucent://settings')
      } else if (key === '=' || key === '+') {
        e.preventDefault()
        void window.lucent.zoomTab('in')
      } else if (key === '-') {
        e.preventDefault()
        void window.lucent.zoomTab('out')
      } else if (key === '0') {
        e.preventDefault()
        void window.lucent.zoomTab('reset')
      } else if (key === 'b') {
        e.preventDefault()
        void window.lucent.setSidebar(!browser.sidebarOpen)
      } else if (key === '\\') {
        e.preventDefault()
        if (browser.layoutMode === 'top') {
          void window.lucent.setLayoutMode('vertical')
        } else {
          void window.lucent.setLeftRailCollapsed(!browser.leftRailCollapsed)
        }
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [
    browser.activeTabId,
    browser.tabs,
    browser.sidebarOpen,
    browser.layoutMode,
    browser.leftRailCollapsed,
    browser.overviewMode
  ])

  const viewportRowRef = useRef<HTMLDivElement>(null)
  const splitLeftPaneRef = useRef<HTMLElement>(null)
  const activeTab = browser.tabs.find((t) => t.id === browser.activeTabId) ?? null
  const splitTab = browser.splitTabId
    ? browser.tabs.find((t) => t.id === browser.splitTabId) ?? null
    : null
  const isInternal = Boolean(activeTab?.isInternal)
  const isNewTab = isInternal && (!activeTab?.url || activeTab.url === 'lucent://newtab')
  const isTopLayout = browser.layoutMode === 'top'
  const hasActiveSplit = Boolean(
    activeTab && !activeTab.isInternal && splitTab && !splitTab.isInternal && splitTab.id !== activeTab.id
  )

  const handleSplitPointerDown = (e: React.PointerEvent<HTMLDivElement>): void => {
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    const row = viewportRowRef.current
    if (!row) return
    const rect = row.getBoundingClientRect()
    const target = e.currentTarget
    let rafId: number | null = null
    let pendingRatio: number | null = null
    let lastRatio = browser.splitRatio

    const applyRatio = (ratio: number): void => {
      const clamped = Math.round(Math.max(0.28, Math.min(0.72, ratio)) * 10000) / 10000
      if (clamped === lastRatio) return
      lastRatio = clamped
      if (splitLeftPaneRef.current) {
        splitLeftPaneRef.current.style.width = `calc(${(clamped * 100).toFixed(2)}% - 5px)`
      }
      window.lucent.resizeLayoutLive({ target: 'split', ratio: clamped })
    }

    const flush = (): void => {
      rafId = null
      if (pendingRatio !== null) {
        const r = pendingRatio
        pendingRatio = null
        applyRatio(r)
      }
    }

    const onMove = (ev: PointerEvent): void => {
      pendingRatio = (ev.clientX - rect.left) / Math.max(200, rect.width)
      if (rafId === null) rafId = requestAnimationFrame(flush)
    }
    const onUp = (ev: PointerEvent): void => {
      if (target.hasPointerCapture(ev.pointerId)) target.releasePointerCapture(ev.pointerId)
      target.removeEventListener('pointermove', onMove)
      target.removeEventListener('pointerup', onUp)
      target.removeEventListener('pointercancel', onUp)
      if (rafId !== null) {
        cancelAnimationFrame(rafId)
        rafId = null
      }
      if (pendingRatio !== null) {
        applyRatio(pendingRatio)
        pendingRatio = null
      }
      useBrowserStore.setState((s) => ({
        browser: { ...s.browser, splitRatio: lastRatio }
      }))
      void window.lucent.setSplitView({ ratio: lastRatio })
    }
    target.addEventListener('pointermove', onMove)
    target.addEventListener('pointerup', onUp)
    target.addEventListener('pointercancel', onUp)
  }

  return (
    <div className="relative w-screen h-screen flex flex-col overflow-hidden bg-[var(--bg-canvas)]">
      {/* Adaptive Low-VRAM WebGL Liquid Art Shader Canvas */}
      <WebGLFluidBackdrop
        theme={theme}
        quality={backdropMode}
        occludedByWebpage={!isInternal}
      />

      {/* Optional Minimalist Matte Veil when user switches surfaceStyle to 'matte' in UI Studio */}
      {ui?.surfaceStyle === 'matte' && !isNewTab && !browser.spacesOverviewOpen && (
        <div
          className="pointer-events-none fixed inset-0 z-[1] transition-opacity duration-300"
          style={{
            backgroundColor: theme === 'graphite' ? '#171921' : '#eaedf3'
          }}
        />
      )}

      {/* Floating Liquid Glass Header */}
      <TopBar />

      {/* Main Spatial Layer (12px floating margins) */}
      <div
        className={`relative z-10 flex-1 flex min-h-0 pb-[12px] pr-[12px] overflow-hidden ${
          isTopLayout ? 'pl-[12px]' : ''
        }`}
      >
        {!isTopLayout && <VerticalTabRail />}

        {/* Center Spatial Column: Viewport + Optional Bottom-Docked Liquid Glass DevTools */}
        <div className="flex-1 min-w-0 h-full flex flex-col min-h-0 overflow-hidden">
          {isNewTab ? (
            <main className="flex-1 min-h-0 relative overflow-hidden">
              <NewTabPage />
            </main>
          ) : isInternal && activeTab ? (
            <main className="flex-1 min-h-0 rounded-[20px] liquid-glass-sheet overflow-hidden relative">
              {renderInternalPage(activeTab.url)}
            </main>
          ) : hasActiveSplit ? (
            <div ref={viewportRowRef} className="flex-1 min-h-0 flex items-stretch relative">
              <main
                ref={splitLeftPaneRef}
                style={{
                  width: `calc(${(browser.splitRatio * 100).toFixed(2)}% - 5px)`,
                  boxShadow: 'var(--shadow-float)'
                }}
                className="h-full rounded-[18px] border border-[var(--border)] overflow-hidden relative bg-white shrink-0"
              />
              {/* Interactive Draggable Liquid Glass Split Divider */}
              <div
                onPointerDown={handleSplitPointerDown}
                onDoubleClick={() => void window.lucent.setSplitView({ ratio: 0.5 })}
                title="左右拖动调整分屏比例（双击恢复 50/50）"
                className="group w-[10px] h-full flex items-center justify-center cursor-col-resize shrink-0 touch-none relative z-20"
              >
                <div className="w-[4px] h-14 rounded-full bg-[var(--text-muted)]/45 ring-1 ring-white/40 group-hover:bg-[var(--tint)] group-hover:ring-transparent group-hover:h-24 transition-all shadow-sm" />
              </div>
              <main
                style={{ boxShadow: 'var(--shadow-float)' }}
                className="flex-1 min-w-0 h-full rounded-[18px] border border-[var(--border)] overflow-hidden relative bg-white"
              />
            </div>
          ) : (
            <main
              style={{ boxShadow: 'var(--shadow-float)' }}
              className="flex-1 min-h-0 rounded-[18px] border border-[var(--border)] overflow-hidden relative bg-white"
            >
              {activeTab?.isLoading && (
                <div className="pointer-events-none absolute top-0 left-0 right-0 h-[2.5px] z-30 overflow-hidden bg-black/5">
                  <div className="w-2/5 h-full animate-progress" />
                </div>
              )}
            </main>
          )}

          <AnimatePresence>
            {browser.devtoolsOpen && browser.devtoolsDock === 'bottom' && (
              <DevToolsPanel dock="bottom" />
            )}
          </AnimatePresence>
        </div>

        <AnimatePresence>
          {browser.devtoolsOpen && browser.devtoolsDock === 'right' && (
            <DevToolsPanel dock="right" />
          )}
        </AnimatePresence>

        <AnimatePresence>{browser.sidebarOpen && <AiSidebar />}</AnimatePresence>
      </div>

      <ToastStack />

      {/* Shift+Click Floating Peek Preview Liquid Glass Frame */}
      <AnimatePresence>
        {browser.peekUrl && !browser.spacesOverviewOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={() => void window.lucent.closePeek()}
            className="fixed inset-0 z-40 bg-slate-950/50 backdrop-blur-[4px]"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              style={{
                width: Math.max(540, Math.min(1140, Math.round(window.innerWidth * 0.78))),
                height: 44,
                left: Math.round(
                  (window.innerWidth -
                    Math.max(540, Math.min(1140, Math.round(window.innerWidth * 0.78)))) /
                    2
                ),
                top: Math.max(
                  66,
                  Math.round(
                    (window.innerHeight -
                      Math.max(400, Math.round((window.innerHeight - 92) * 0.84))) /
                      2
                  ) + 12
                )
              }}
              className="fixed rounded-t-[16px] liquid-glass-strong px-3.5 flex items-center justify-between gap-3 border-b border-[var(--border-hairline)]"
            >
              <div className="flex items-center gap-2 min-w-0">
                {browser.peekLoading ? (
                  <Loader2 className="w-3.5 h-3.5 text-[var(--tint)] animate-spin shrink-0" />
                ) : (
                  <Globe className="w-3.5 h-3.5 text-[var(--tint)] shrink-0" />
                )}
                <span className="text-[12.5px] font-semibold text-[var(--text-primary)] truncate">
                  {browser.peekTitle || browser.peekUrl}
                </span>
                <span className="text-[11px] text-[var(--text-muted)] truncate hidden sm:inline">
                  {browser.peekUrl}
                </span>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => void window.lucent.reloadPeek()}
                  title="刷新轻窗"
                  className="w-7 h-7 rounded-full hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] flex items-center justify-center cursor-pointer transition"
                >
                  <RotateCw className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => void window.lucent.promotePeekToTab()}
                  title="转为正式标签页打开"
                  className="h-7 px-2.5 rounded-full lucent-cta text-[11.5px] font-medium flex items-center gap-1 cursor-pointer"
                >
                  <ExternalLink className="w-3 h-3" />
                  <span>转为标签</span>
                </button>
                <button
                  type="button"
                  onClick={() => void window.lucent.closePeek()}
                  title="关闭轻窗预览 (Esc)"
                  className="w-7 h-7 rounded-full hover:bg-rose-500 hover:text-white text-[var(--text-secondary)] flex items-center justify-center cursor-pointer transition"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Subtle floating Split Swap/Close pill when Split View is active */}
      {hasActiveSplit && !browser.spacesOverviewOpen && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-30 flex items-center gap-1 px-2 py-1 rounded-full liquid-glass-strong text-[11px]">
          <span className="px-1.5 text-[var(--text-muted)] font-medium">双栏分屏中</span>
          <button
            type="button"
            onClick={() => void window.lucent.swapSplitView()}
            title="左右互换分屏网页"
            className="h-6 px-2 rounded-full hover:bg-[var(--bg-hover)] text-[var(--text-primary)] flex items-center gap-1 cursor-pointer transition"
          >
            <ArrowLeftRight className="w-3 h-3" />
            <span>互换</span>
          </button>
          <button
            type="button"
            onClick={() => void window.lucent.closeSplitView()}
            title="关闭分屏恢复单页"
            className="h-6 px-2 rounded-full hover:bg-rose-500/15 hover:text-rose-500 text-[var(--text-secondary)] flex items-center gap-1 cursor-pointer transition"
          >
            <X className="w-3 h-3" />
            <span>退出分屏</span>
          </button>
        </div>
      )}

      <AnimatePresence mode="wait">
        {browser.overviewMode === 'spaces' ? (
          <SpacesOverview
            key="overview-spaces"
            spaces={browser.spaces}
            allTabsCount={browser.allTabs.length}
            activeSpaceId={browser.activeSpaceId}
            theme={theme}
            isMaximized={browser.isMaximized}
            altCycleTick={altCycleTick}
            altReleaseTick={altReleaseTick}
            onSwitchOverviewMode={(mode) => void window.lucent.setOverviewMode(mode)}
          />
        ) : browser.overviewMode === 'tabs' ? (
          <TabDeckView
            key="overview-tabs"
            allTabs={browser.allTabs}
            allTabGroups={browser.allTabGroups}
            spaces={browser.spaces}
            activeSpaceId={browser.activeSpaceId}
            activeTabId={browser.activeTabId}
            theme={theme}
            isMaximized={browser.isMaximized}
            onSwitchOverviewMode={(mode) => void window.lucent.setOverviewMode(mode)}
          />
        ) : null}
      </AnimatePresence>
    </div>
  )
}

createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ChromeApp />
  </React.StrictMode>
)
