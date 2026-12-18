import { app, ipcMain, shell } from 'electron'
import { IPC } from '@shared/ipc-channels'
import type {
  AutofillProfileItem,
  ChatRequestPayload,
  CommandPaletteAction,
  DevToolsDockMode,
  DevToolsPanelTab,
  LucentSettings,
  MouseGestureAction,
  OmniboxSuggestion,
  OverlayPopoverAction,
  PasswordGenerateOptions,
  PasswordUpsertInput,
  SelectionActionEvent,
  SelectionPayload,
  TabGroupColorId
} from '@shared/types'
import { extractPageContent } from '@main/ai/page-extractor'
import { clearTranslationCache, getTranslationCacheStats } from '@main/ai/translation-cache'
import { TriBrainRouter } from '@main/ai/tri-brain-router'
import { computeTotpCode, generateStrongPassword } from '@main/data/password-vault'
import { getAllInitializedSessions } from '@main/session/session-manager'
import type { BrowserManager } from '@main/window/browser-manager'
import type { WindowRegistry } from '@main/window/window-registry'
import { stopTaskRun } from './stop-task-run'

export function registerIpcHandlers(registry: WindowRegistry): void {
  const routers = new WeakMap<BrowserManager, TriBrainRouter>()
  const getRouter = (browser: BrowserManager): TriBrainRouter => {
    let r = routers.get(browser)
    if (!r) {
      r = new TriBrainRouter(browser)
      routers.set(browser, r)
    }
    return r
  }

  // Window & Layout
  ipcMain.handle(IPC.WINDOW_MINIMIZE, (e) => registry.resolve(e.sender).window.minimize())
  ipcMain.handle(IPC.WINDOW_MAXIMIZE_TOGGLE, (e) => {
    const win = registry.resolve(e.sender).window
    if (win.isMaximized()) win.unmaximize()
    else win.maximize()
  })
  ipcMain.handle(IPC.WINDOW_CLOSE, (e) => {
    const win = registry.resolve(e.sender).window
    setImmediate(() => {
      if (!win.isDestroyed()) win.close()
    })
  })
  ipcMain.handle(IPC.WINDOW_FULLSCREEN_TOGGLE, (e) => registry.resolve(e.sender).toggleFullScreen())
  ipcMain.handle(IPC.WINDOW_NEW, (_e, initialUrl?: string) =>
    registry.createWindow({ incognito: false, initialUrl })
  )
  ipcMain.handle(IPC.WINDOW_NEW_INCOGNITO, (_e, initialUrl?: string) =>
    registry.createWindow({ incognito: true, initialUrl })
  )

  ipcMain.handle(IPC.LAYOUT_SET_SIDEBAR, (e, open: boolean, width?: number) => {
    registry.resolve(e.sender).setSidebar(Boolean(open), width)
  })
  ipcMain.handle(IPC.LAYOUT_SET_LEFT_RAIL, (e, collapsed: boolean) => {
    registry.resolve(e.sender).setLeftRailCollapsed(Boolean(collapsed))
  })
  ipcMain.handle(IPC.LAYOUT_SET_MODE, (e, mode: 'top' | 'vertical') => {
    registry.resolve(e.sender).setLayoutMode(mode === 'vertical' ? 'vertical' : 'top')
  })
  ipcMain.handle(
    IPC.LAYOUT_SET_DEVTOOLS,
    (
      e,
      opts: {
        open?: boolean
        dock?: DevToolsDockMode
        width?: number
        height?: number
        tab?: DevToolsPanelTab
      }
    ) => {
      registry.resolve(e.sender).setDevTools(opts || {})
    }
  )
  ipcMain.on(
    IPC.LAYOUT_RESIZE_LIVE,
    (
      e,
      payload: {
        target: 'devtools' | 'sidebar' | 'split'
        width?: number
        height?: number
        ratio?: number
      }
    ) => {
      if (!payload) return
      registry.resolve(e.sender).resizeLayoutLive(payload)
    }
  )
  ipcMain.handle(IPC.STATE_GET, (e) => registry.resolve(e.sender).getStateSnapshot())

  // Tabs & Navigation
  ipcMain.handle(IPC.TAB_CREATE, (e, url?: string, activate = true) =>
    registry.resolve(e.sender).createTab(url || 'lucent://newtab', activate)
  )
  ipcMain.handle(IPC.TAB_SWITCH, (e, tabId: string) => {
    const local = registry.resolve(e.sender)
    const owner = local.getTabInfo(tabId) ? local : registry.normalWindows().find(m => m.getTabInfo(tabId))
    if (!owner) throw Error('目标网页已关闭')
    owner.switchTab(tabId)
    if (local !== owner) owner.window.focus()
  })
  ipcMain.handle(IPC.TAB_CLOSE, (e, tabId: string) => registry.resolve(e.sender).closeTab(tabId))
  ipcMain.handle(IPC.TAB_CLOSE_OTHERS, (e, tabId: string) =>
    registry.resolve(e.sender).closeOtherTabs(tabId)
  )
  ipcMain.handle(IPC.TAB_CLOSE_RIGHT, (e, tabId: string) =>
    registry.resolve(e.sender).closeTabsToRight(tabId)
  )
  ipcMain.handle(IPC.TAB_DUPLICATE, (e, tabId: string) =>
    registry.resolve(e.sender).duplicateTab(tabId)
  )
  ipcMain.handle(IPC.TAB_TOGGLE_PIN, (e, tabId: string) =>
    registry.resolve(e.sender).togglePinTab(tabId)
  )
  ipcMain.handle(IPC.TAB_TOGGLE_MUTE, (e, tabId: string) =>
    registry.resolve(e.sender).toggleMuteTab(tabId)
  )
  ipcMain.handle(IPC.TAB_HIBERNATE, (e, tabId: string) =>
    registry.resolve(e.sender).hibernateTab(tabId, true)
  )
  ipcMain.handle(IPC.TAB_HIBERNATE_OTHERS, (e) =>
    registry.resolve(e.sender).hibernateBackgroundTabs(false)
  )
  ipcMain.handle(IPC.TAB_REOPEN_CLOSED, (e) => registry.resolve(e.sender).reopenClosedTab())
  ipcMain.handle(
    IPC.TAB_REORDER,
    (
      e,
      tabId: string,
      targetTabId: string,
      position: 'before' | 'after' = 'before',
      targetGroupId?: string | null
    ) => {
      registry.resolve(e.sender).reorderTab(tabId, targetTabId, position, targetGroupId)
    }
  )
  ipcMain.handle(IPC.TAB_DETACH_WINDOW, (e, tabId: string) =>
    registry.resolve(e.sender).detachTabToNewWindow(tabId)
  )
  ipcMain.handle(IPC.TAB_CYCLE, (e, direction: 1 | -1) =>
    registry.resolve(e.sender).cycleTab(direction === -1 ? -1 : 1)
  )
  ipcMain.handle(IPC.TAB_SWITCH_INDEX, (e, oneBasedIndex: number) =>
    registry.resolve(e.sender).switchTabByIndex(Number(oneBasedIndex) || 1)
  )
  ipcMain.handle(IPC.TAB_SAVE_AS, (e, tabId?: string) =>
    registry.resolve(e.sender).savePageAs(tabId)
  )
  ipcMain.handle(IPC.TAB_EXPORT_PDF, (e, tabId?: string) =>
    registry.resolve(e.sender).exportPageToPdf(tabId)
  )
  ipcMain.handle(IPC.TAB_VIEW_SOURCE, (e, tabId?: string) =>
    registry.resolve(e.sender).viewPageSource(tabId)
  )
  ipcMain.handle(IPC.TAB_TOGGLE_PIP, (e, tabId?: string) =>
    registry.resolve(e.sender).togglePictureInPicture(tabId)
  )

  // Tab Groups & Auto-Organize
  ipcMain.handle(
    IPC.TAB_GROUP_CREATE,
    (
      e,
      tabId?: string,
      name?: string,
      color?: TabGroupColorId,
      openEditor?: { x?: number; y?: number }
    ) => registry.resolve(e.sender).createTabGroup(tabId, name, color, openEditor)
  )
  ipcMain.handle(
    IPC.TAB_GROUP_UPDATE,
    (
      e,
      groupId: string,
      patch: { name?: string; color?: TabGroupColorId; collapsed?: boolean }
    ) => registry.resolve(e.sender).updateTabGroup(groupId, patch || {})
  )
  ipcMain.handle(IPC.TAB_GROUP_TOGGLE_COLLAPSE, (e, groupId: string) =>
    registry.resolve(e.sender).toggleTabGroupCollapsed(groupId)
  )
  ipcMain.handle(IPC.TAB_GROUP_ASSIGN_TAB, (e, tabId: string, groupId: string | null) =>
    registry.resolve(e.sender).assignTabToGroup(tabId, groupId)
  )
  ipcMain.handle(IPC.TAB_GROUP_NEW_TAB, (e, groupId: string, url?: string) =>
    registry.resolve(e.sender).createTabInGroup(groupId, url)
  )
  ipcMain.handle(IPC.TAB_GROUP_UNGROUP, (e, groupId: string) =>
    registry.resolve(e.sender).ungroupTabs(groupId)
  )
  ipcMain.handle(IPC.TAB_GROUP_CLOSE, (e, groupId: string) =>
    registry.resolve(e.sender).closeTabGroup(groupId)
  )
  ipcMain.handle(IPC.TAB_GROUP_HIBERNATE, (e, groupId: string) =>
    registry.resolve(e.sender).hibernateTabGroup(groupId)
  )
  ipcMain.handle(IPC.TAB_GROUP_AUTO_BY_DOMAIN, (e) =>
    registry.resolve(e.sender).autoGroupTabsByDomain()
  )
  ipcMain.handle(IPC.TAB_DEDUPLICATE, (e) => registry.resolve(e.sender).deduplicateTabs())

  // Spaces & Mission Control Overview
  ipcMain.handle(IPC.SPACES_SET_OVERVIEW, (e, open: boolean) =>
    registry.resolve(e.sender).setSpacesOverview(Boolean(open))
  )
  ipcMain.handle(IPC.SPACES_SET_OVERVIEW_MODE, (e, mode: 'closed' | 'spaces' | 'tabs') =>
    registry.resolve(e.sender).setOverviewMode(mode)
  )
  ipcMain.handle(
    IPC.SPACES_CREATE,
    (
      e,
      opts?: {
        name?: string
        url?: string
        activate?: boolean
        keepOverviewOpen?: boolean
        isolated?: boolean
      }
    ) => registry.resolve(e.sender).createSpace(opts)
  )
  ipcMain.handle(IPC.SPACES_SWITCH, (e, spaceId: string, closeOverview = true) =>
    registry.resolve(e.sender).switchSpace(spaceId, Boolean(closeOverview))
  )
  ipcMain.handle(IPC.SPACES_RENAME, (e, spaceId: string, name: string) =>
    registry.resolve(e.sender).renameSpace(spaceId, String(name ?? ''))
  )
  ipcMain.handle(IPC.SPACES_CLOSE, (e, spaceId: string) =>
    registry.resolve(e.sender).closeSpace(spaceId)
  )
  ipcMain.handle(IPC.SPACES_HIBERNATE, (e, spaceId: string) =>
    registry.resolve(e.sender).hibernateSpace(spaceId)
  )
  ipcMain.handle(
    IPC.SPACES_SET_ATTENTION,
    (e, spaceId: string, needsAttention: boolean, label?: string) =>
      registry.resolve(e.sender).setSpaceAttention(spaceId, Boolean(needsAttention), label)
  )
  ipcMain.handle(IPC.SPACES_GET_THUMBNAILS, (e) =>
    registry.resolve(e.sender).getSpaceThumbnails()
  )

  // Tab Deck Visual Manager & Batch Operations
  ipcMain.handle(IPC.TABS_GET_THUMBNAILS, (e) => registry.resolve(e.sender).getTabThumbnails())
  ipcMain.handle(IPC.TABS_BATCH_CLOSE, (e, tabIds: string[]) =>
    registry.resolve(e.sender).batchCloseTabs(Array.isArray(tabIds) ? tabIds : [])
  )
  ipcMain.handle(IPC.TABS_BATCH_HIBERNATE, (e, tabIds: string[]) =>
    registry.resolve(e.sender).batchHibernateTabs(Array.isArray(tabIds) ? tabIds : [])
  )
  ipcMain.handle(
    IPC.TABS_BATCH_GROUP,
    (
      e,
      tabIds: string[],
      opts?: { groupId?: string; newGroupName?: string; color?: TabGroupColorId }
    ) => registry.resolve(e.sender).batchGroupTabs(Array.isArray(tabIds) ? tabIds : [], opts)
  )
  ipcMain.handle(IPC.TABS_BATCH_MOVE_SPACE, (e, tabIds: string[], targetSpaceId: string) =>
    registry
      .resolve(e.sender)
      .batchMoveTabsToSpace(Array.isArray(tabIds) ? tabIds : [], targetSpaceId)
  )

  // Split View & Shift-Click Peek Preview
  ipcMain.handle(
    IPC.SPLIT_SET,
    (e, opts: { tabId?: string | null; url?: string; ratio?: number }) =>
      registry.resolve(e.sender).setSplitView(opts || {})
  )
  ipcMain.handle(IPC.SPLIT_SWAP, (e) => registry.resolve(e.sender).swapSplitView())
  ipcMain.handle(IPC.SPLIT_CLOSE, (e) => registry.resolve(e.sender).closeSplitView())
  ipcMain.handle(IPC.PEEK_OPEN, (e, url: string) =>
    registry.resolve(e.sender).openPeek(String(url ?? ''))
  )
  ipcMain.on(IPC.PEEK_OPEN, (e, url: string) =>
    registry.resolve(e.sender).openPeek(String(url ?? ''))
  )
  ipcMain.handle(IPC.PEEK_CLOSE, (e) => registry.resolve(e.sender).closePeek())
  ipcMain.handle(IPC.PEEK_PROMOTE, (e) => registry.resolve(e.sender).promotePeekToTab())
  ipcMain.handle(IPC.PEEK_RELOAD, (e) => registry.resolve(e.sender).reloadPeek())

  // Session Templates & AdBlock Shield
  ipcMain.handle(IPC.SESSION_TEMPLATES_LIST, (e) =>
    registry.resolve(e.sender).listSessionTemplates()
  )
  ipcMain.handle(IPC.SESSION_TEMPLATES_SAVE, (e, name: string) =>
    registry.resolve(e.sender).saveSessionTemplate(String(name ?? ''))
  )
  ipcMain.handle(IPC.SESSION_TEMPLATES_APPLY, (e, id: string) =>
    registry.resolve(e.sender).applySessionTemplate(String(id ?? ''))
  )
  ipcMain.handle(IPC.SESSION_TEMPLATES_DELETE, (e, id: string) =>
    registry.resolve(e.sender).deleteSessionTemplate(String(id ?? ''))
  )
  ipcMain.handle(IPC.ADBLOCK_TOGGLE_SITE, (e, host: string) =>
    registry.resolve(e.sender).toggleAdBlockForSite(String(host ?? ''))
  )

  // Reader Mode, Bilingual Translate & Mouse Gestures
  ipcMain.handle(IPC.PAGE_TOGGLE_READER, (e, tabId?: string) =>
    registry.resolve(e.sender).toggleReaderMode(tabId)
  )
  ipcMain.handle(
    IPC.PAGE_TOGGLE_TRANSLATE,
    (e, tabId?: string, opts?: { forceRefresh?: boolean }) =>
      registry.resolve(e.sender).toggleBilingualTranslate(tabId, opts)
  )
  ipcMain.handle(IPC.TRANSLATE_CACHE_STATS, () => getTranslationCacheStats())
  ipcMain.handle(IPC.TRANSLATE_CACHE_CLEAR, () => clearTranslationCache())
  ipcMain.on(IPC.PAGE_MOUSE_GESTURE, (event, action: MouseGestureAction) => {
    registry.resolve(event.sender).handleMouseGesture(event.sender, action)
  })

  // Local Semantic History Memory
  ipcMain.handle(IPC.SEMANTIC_SEARCH, (e, query: string, limit?: number) => {
    const b = registry.resolve(e.sender)
    return b.semanticMemory.search(String(query ?? ''), b.settings.get(), limit)
  })
  ipcMain.handle(IPC.SEMANTIC_STATS, (e) => {
    const b = registry.resolve(e.sender)
    return b.semanticMemory.getStats(b.settings.get())
  })
  ipcMain.handle(IPC.SEMANTIC_CLEAR, (e) => registry.resolve(e.sender).semanticMemory.clear())

  // AI Webpage Autopilot (CDP Agent)
  ipcMain.handle(IPC.AUTOPILOT_START, (e, goal: string, tabId?: string) => {
    const owner = registry.findByWebContents(e.sender)
    if (!owner || owner.chromeView.webContents !== e.sender || e.senderFrame !== e.sender.mainFrame) {
      throw Error('请在浏览器侧栏发起任务')
    }
    return owner.autopilot.start(String(goal ?? ''), tabId)
  })
  ipcMain.handle(IPC.AUTOPILOT_STOP, (e, runId?: string) =>
    stopTaskRun(registry, registry.resolve(e.sender), 'autopilot', runId)
  )

  // Clip Notes & Side Scratchpad
  ipcMain.handle(IPC.NOTES_LIST, () => registry.services.data.listNotes())
  ipcMain.handle(
    IPC.NOTES_CREATE,
    (_e, input: { title: string; content: string; sourceUrl?: string; sourceTitle?: string }) => {
      const note = registry.services.data.createNote(input)
      registry.broadcastAll((m) => m.broadcastNotes())
      return note
    }
  )
  ipcMain.handle(
    IPC.NOTES_UPDATE,
    (_e, id: string, patch: { title?: string; content?: string; pinned?: boolean }) => {
      const updated = registry.services.data.updateNote(id, patch || {})
      registry.broadcastAll((m) => m.broadcastNotes())
      return updated
    }
  )
  ipcMain.handle(IPC.NOTES_DELETE, (_e, id: string) => {
    const list = registry.services.data.deleteNote(id)
    registry.broadcastAll((m) => m.broadcastNotes())
    return list
  })

  ipcMain.handle(IPC.TAB_CONTEXT_MENU, (e, tabId: string, x?: number, y?: number) => {
    registry.resolve(e.sender).showTabContextMenu(tabId, x, y)
  })
  ipcMain.handle(IPC.BROWSER_APP_MENU, (e, anchorX?: number, anchorY?: number) => {
    registry.resolve(e.sender).showBrowserAppMenu(anchorX, anchorY)
  })

  ipcMain.handle(IPC.TAB_NAVIGATE, (e, tabId: string, url: string) => {
    registry.resolve(e.sender).navigate(tabId, url)
  })
  ipcMain.handle(IPC.TAB_OMNIBOX_SUBMIT, (e, input: string) =>
    registry.resolve(e.sender).submitOmnibox(String(input ?? ''))
  )
  ipcMain.handle(IPC.TAB_BACK, (e, tabId?: string) => registry.resolve(e.sender).goBack(tabId))
  ipcMain.handle(IPC.TAB_FORWARD, (e, tabId?: string) =>
    registry.resolve(e.sender).goForward(tabId)
  )
  ipcMain.handle(IPC.TAB_RELOAD, (e, tabId?: string) => registry.resolve(e.sender).reload(tabId))
  ipcMain.handle(IPC.TAB_STOP, (e, tabId?: string) => registry.resolve(e.sender).stop(tabId))
  ipcMain.handle(IPC.TAB_DEVTOOLS, (e, tabId?: string, panelTab?: DevToolsPanelTab) => {
    registry.resolve(e.sender).openDevTools(tabId, panelTab)
  })
  ipcMain.handle(IPC.TAB_DEVTOOLS_NATIVE, (e, tabId?: string) => {
    registry.resolve(e.sender).openNativeDevTools(tabId)
  })
  ipcMain.handle(IPC.TAB_PRINT, (e, tabId?: string) => registry.resolve(e.sender).printPage(tabId))
  ipcMain.handle(IPC.TAB_ZOOM, (e, action: 'in' | 'out' | 'reset', tabId?: string) =>
    registry.resolve(e.sender).zoomTab(action, tabId)
  )

  // Find in Page
  ipcMain.handle(IPC.FIND_OPEN, (e) => registry.resolve(e.sender).showFindBar())
  ipcMain.on(IPC.FIND_QUERY, (e, query: string) =>
    registry.resolve(e.sender).findInPage(String(query ?? ''))
  )
  ipcMain.on(IPC.FIND_NEXT, (e, forward: boolean) =>
    registry.resolve(e.sender).findNextInPage(Boolean(forward))
  )
  ipcMain.on(IPC.FIND_STOP, (e) => registry.resolve(e.sender).stopFindInPage())

  // Bookmarks (Folders + Bar Toggle + Netscape HTML Import/Export)
  ipcMain.handle(IPC.BOOKMARKS_LIST, () => registry.services.data.listBookmarks())
  ipcMain.handle(
    IPC.BOOKMARKS_TOGGLE,
    (e, url?: string, title?: string, favicon?: string, folder?: string) => {
      const browser = registry.resolve(e.sender)
      if (!url) {
        const bookmarked = browser.toggleBookmarkForActiveTab()
        registry.broadcastAll((m) => m.broadcastBookmarks())
        return { bookmarked, items: registry.services.data.listBookmarks() }
      }
      const res = registry.services.data.toggleBookmark(url, title || url, favicon, folder)
      registry.broadcastAll((m) => m.broadcastBookmarks())
      return res
    }
  )
  ipcMain.handle(IPC.BOOKMARKS_REMOVE, (_e, id: string) => {
    const items = registry.services.data.removeBookmark(id)
    registry.broadcastAll((m) => m.broadcastBookmarks())
    return items
  })
  ipcMain.handle(
    IPC.BOOKMARKS_UPDATE,
    (_e, id: string, patch: { title?: string; url?: string; folder?: string }) => {
      const items = registry.services.data.updateBookmark(id, patch || {})
      registry.broadcastAll((m) => m.broadcastBookmarks())
      return items
    }
  )
  ipcMain.handle(IPC.BOOKMARKS_IMPORT_HTML, (_e, html: string) => {
    const res = registry.services.data.importBookmarksHtml(String(html ?? ''))
    registry.broadcastAll((m) => m.broadcastBookmarks())
    return res
  })
  ipcMain.handle(IPC.BOOKMARKS_EXPORT_HTML, () => registry.services.data.exportBookmarksHtml())
  ipcMain.handle(IPC.BOOKMARKS_BAR_TOGGLE, (e) =>
    registry.resolve(e.sender).toggleBookmarksBar()
  )

  // History
  ipcMain.handle(IPC.HISTORY_LIST, (_e, query?: string) =>
    registry.services.data.listHistory(query)
  )
  ipcMain.handle(IPC.HISTORY_REMOVE, (_e, id: string) => {
    registry.services.data.removeHistory(id)
    return registry.services.data.listHistory()
  })
  ipcMain.handle(IPC.HISTORY_CLEAR, () => {
    registry.services.data.clearHistory()
    return []
  })

  // Downloads
  ipcMain.handle(IPC.DOWNLOADS_LIST, () => registry.services.data.inspectDownloads())
  ipcMain.handle(IPC.DOWNLOADS_PAUSE_TOGGLE, (_e, id: string) => {
    registry.services.data.togglePauseDownload(id)
    registry.broadcastAll((m) => m.broadcastDownloads())
  })
  ipcMain.handle(IPC.DOWNLOADS_CANCEL, (_e, id: string) => {
    registry.services.data.cancelDownload(id)
    registry.broadcastAll((m) => {
      m.broadcastDownloads()
      m.broadcastState()
    })
  })
  ipcMain.handle(IPC.DOWNLOADS_OPEN_FILE, (_e, savePath: string) => {
    registry.services.data.openDownloadedFile(savePath)
  })
  ipcMain.handle(IPC.DOWNLOADS_SHOW_FOLDER, (_e, savePath: string) => {
    registry.services.data.showDownloadInFolder(savePath)
  })
  ipcMain.handle(IPC.DOWNLOADS_CLEAR_FINISHED, () => {
    const items = registry.services.data.clearFinishedDownloads()
    registry.broadcastAll((m) => {
      m.broadcastDownloads()
      m.broadcastState()
    })
    return items
  })
  ipcMain.handle(IPC.DOWNLOADS_OPEN_DIR, () => registry.services.data.openDownloadsFolder())

  // Privacy: Clear History / Cache / Cookies across all sessions
  ipcMain.handle(
    IPC.PRIVACY_CLEAR_DATA,
    async (_e, opts: { history?: boolean; cache?: boolean; cookies?: boolean }) => {
      if (opts.history) registry.services.data.clearHistory()
      for (const ses of getAllInitializedSessions()) {
        if (opts.cache) await ses.clearCache()
        if (opts.cookies) {
          await ses.clearStorageData({
            storages: ['cookies', 'localstorage', 'indexdb', 'serviceworkers']
          })
        }
      }
      return { ok: true }
    }
  )

  // Memory Saver & Performance Telemetry
  ipcMain.handle(IPC.MEMORY_GET_METRICS, (e) => registry.resolve(e.sender).getMemoryMetrics())
  ipcMain.handle(IPC.MEMORY_BOOST, (e) => registry.resolve(e.sender).boostMemory())

  // CDP Network X-Ray
  ipcMain.handle(IPC.XRAY_TOGGLE, (e, tabId: string, enabled?: boolean) =>
    registry.resolve(e.sender).cdp.toggleXRay(tabId, enabled)
  )
  ipcMain.handle(IPC.XRAY_GET_ITEMS, (e, tabId: string) =>
    registry.resolve(e.sender).cdp.getCaptures(tabId)
  )
  ipcMain.handle(IPC.XRAY_CLEAR, (e, tabId: string) =>
    registry.resolve(e.sender).cdp.clearCaptures(tabId)
  )

  // Built-in DevTools CDP IPC
  ipcMain.handle(IPC.DEVTOOLS_ATTACH, (e, tabId: string) =>
    registry.resolve(e.sender).cdp.enableDevTools(tabId)
  )
  ipcMain.handle(IPC.DEVTOOLS_SNAPSHOT, (e, tabId: string) =>
    registry.resolve(e.sender).cdp.getDevToolsSnapshot(tabId)
  )
  ipcMain.handle(IPC.DEVTOOLS_CONSOLE_EVAL, (e, tabId: string, expression: string) =>
    registry.resolve(e.sender).cdp.evaluateConsole(tabId, expression)
  )
  ipcMain.handle(IPC.DEVTOOLS_CONSOLE_CLEAR, (e, tabId: string) =>
    registry.resolve(e.sender).cdp.clearConsole(tabId)
  )
  ipcMain.handle(IPC.DEVTOOLS_NETWORK_BODY, (e, tabId: string, requestId: string) =>
    registry.resolve(e.sender).cdp.getNetworkResponseBody(tabId, requestId)
  )
  ipcMain.handle(IPC.DEVTOOLS_NETWORK_CLEAR, (e, tabId: string) =>
    registry.resolve(e.sender).cdp.clearNetwork(tabId)
  )
  ipcMain.handle(IPC.DEVTOOLS_DOM_ROOT, (e, tabId: string, forceRefresh?: boolean) =>
    registry.resolve(e.sender).cdp.getDomRoot(tabId, Boolean(forceRefresh))
  )
  ipcMain.handle(IPC.DEVTOOLS_DOM_EXPAND, (e, tabId: string, nodeId: number) =>
    registry.resolve(e.sender).cdp.expandDomNode(tabId, nodeId)
  )
  ipcMain.handle(IPC.DEVTOOLS_DOM_SEARCH, (e, tabId: string, query: string) =>
    registry.resolve(e.sender).cdp.searchDom(tabId, query)
  )
  ipcMain.handle(IPC.DEVTOOLS_DOM_DETAILS, (e, tabId: string, nodeId: number) =>
    registry.resolve(e.sender).cdp.getNodeDetails(tabId, nodeId)
  )
  ipcMain.handle(IPC.DEVTOOLS_DOM_HIGHLIGHT, (e, tabId: string, nodeId: number | null) =>
    registry.resolve(e.sender).cdp.highlightDomNode(tabId, nodeId)
  )
  ipcMain.handle(
    IPC.DEVTOOLS_DOM_SET_STYLE,
    (e, tabId: string, nodeId: number, styleText: string) =>
      registry.resolve(e.sender).cdp.setNodeInlineStyle(tabId, nodeId, styleText)
  )
  ipcMain.handle(IPC.DEVTOOLS_DOM_DELETE, (e, tabId: string, nodeId: number) =>
    registry.resolve(e.sender).cdp.deleteDomNode(tabId, nodeId)
  )
  ipcMain.handle(IPC.DEVTOOLS_PICKER_TOGGLE, (e, tabId: string, active: boolean) =>
    registry.resolve(e.sender).cdp.toggleElementPicker(tabId, active)
  )
  ipcMain.handle(IPC.DEVTOOLS_STORAGE_GET, (e, tabId: string) =>
    registry.resolve(e.sender).cdp.getStorageSnapshot(tabId)
  )
  ipcMain.handle(
    IPC.DEVTOOLS_STORAGE_DELETE,
    (
      e,
      tabId: string,
      kind: 'cookie' | 'localStorage' | 'sessionStorage',
      key: string,
      domain?: string,
      path?: string
    ) => registry.resolve(e.sender).cdp.deleteStorageItem(tabId, kind, key, domain, path)
  )

  // Page Extraction
  ipcMain.handle(IPC.PAGE_EXTRACT, async (e, tabId: string) => {
    const browser = registry.resolve(e.sender)
    const info = browser.getTabInfo(tabId)
    const wc = browser.getTabWebContents(tabId)
    if (!info || info.isInternal || !wc) {
      return {
        tabId,
        url: info?.url ?? '',
        title: info?.title ?? '内部页面',
        markdown: '',
        method: 'internal' as const,
        truncated: false
      }
    }
    return extractPageContent(tabId, wc)
  })

  ipcMain.on(IPC.NAVIGATION_HINT, (event, kind: unknown, value: unknown) => {
    if (event.senderFrame !== event.sender.mainFrame || typeof value !== 'string') return
    if (kind !== 'tab' && kind !== 'url') return
    registry.findByWebContents(event.sender)?.handleNavigationHint(event.sender, kind, value)
  })

  // Omnibox Suggest, Site Info, Media & Overlays
  ipcMain.handle(IPC.NEW_TAB_MATCHES, (event, tabId: unknown, query: unknown, phase: unknown) => {
    const owner = registry.findByWebContents(event.sender)
    if (!owner || owner.chromeView.webContents !== event.sender || event.senderFrame !== event.sender.mainFrame) return []
    if (typeof tabId !== 'string' || typeof query !== 'string') return []
    if (phase !== 'local' && phase !== 'online' && phase !== 'cancel') return []
    return owner.newTabMatches(tabId, query, phase)
  })
  ipcMain.handle(IPC.OMNIBOX_SUGGEST, (e, query: string) =>
    registry.resolve(e.sender).getOmniboxSuggestions(String(query ?? ''))
  )
  ipcMain.on(
    IPC.OMNIBOX_SHOW_SUGGEST,
    (
      e,
      payload: {
        query: string
        anchorRect: { x: number; y: number; width: number }
        items: OmniboxSuggestion[]
        selectedIndex: number
      }
    ) => {
      if (payload) {
        registry
          .resolve(e.sender)
          .showOmniboxSuggest(
            payload.query,
            payload.anchorRect,
            payload.items,
            payload.selectedIndex
          )
      }
    }
  )
  ipcMain.on(IPC.OMNIBOX_HIDE_SUGGEST, (e) => {
    registry.resolve(e.sender).hideOmniboxSuggest()
  })

  ipcMain.handle(IPC.OVERLAY_SHOW_COMMAND, (e) => registry.resolve(e.sender).showCommandPalette())
  ipcMain.handle(IPC.OVERLAY_SHOW_STUDIO, (e, anchorX?: number) => {
    registry.resolve(e.sender).showStudioPopover(anchorX)
  })
  ipcMain.handle(IPC.SET_SCENE_MOTION, (event, motion: unknown) => {
    if (motion !== 'on' && motion !== 'off') return
    const manager = registry.resolve(event.sender)
    manager.handleOverlayPopoverAction({ type: 'ui-patch', patch: { sceneMotion: motion } })
  })
  ipcMain.handle(IPC.OVERLAY_SHOW_BOOKMARKS, (e, anchorX?: number, anchorY?: number, editing?: boolean) => {
    registry.resolve(e.sender).showBookmarksPopover(anchorX, anchorY, editing === true)
  })
  ipcMain.handle(IPC.OVERLAY_SHOW_DOWNLOADS, (e, anchorX?: number, anchorY?: number) => {
    registry.resolve(e.sender).showDownloadsPopover(anchorX, anchorY)
  })
  ipcMain.handle(IPC.OVERLAY_SHOW_HISTORY, (e, anchorX?: number, anchorY?: number) => {
    registry.resolve(e.sender).showHistoryPopover(anchorX, anchorY)
  })
  ipcMain.handle(IPC.OVERLAY_SHOW_MEMORY, (e, anchorX?: number, anchorY?: number) => {
    registry.resolve(e.sender).showMemoryPopover(anchorX, anchorY)
  })
  ipcMain.handle(IPC.OVERLAY_SHOW_PASSWORDS, (e, anchorX?: number, anchorY?: number) => {
    registry.resolve(e.sender).showPasswordsPopover(anchorX, anchorY)
  })
  ipcMain.handle(IPC.OVERLAY_SHOW_SITE_INFO, (e, anchorX?: number, anchorY?: number) => {
    registry.resolve(e.sender).showSiteInfoPopover(anchorX, anchorY)
  })
  ipcMain.handle(IPC.OVERLAY_SHOW_MEDIA, (e, anchorX?: number, anchorY?: number) => {
    registry.resolve(e.sender).showMediaPopover(anchorX, anchorY)
  })
  ipcMain.handle(IPC.OVERLAY_SHOW_TABS, (e, anchorX?: number, anchorY?: number) => {
    registry.resolve(e.sender).showTabsPopover(anchorX, anchorY)
  })
  ipcMain.handle(
    IPC.OVERLAY_SHOW_GROUP_EDITOR,
    (e, groupId: string, anchorX?: number, anchorY?: number) => {
      registry.resolve(e.sender).showGroupEditor(groupId, anchorX, anchorY)
    }
  )

  ipcMain.on(IPC.PAGE_SELECTION_SHOW, (event, raw: Omit<SelectionPayload, 'tabId'>) => {
    const browser = registry.resolve(event.sender)
    const tabId = browser.findTabIdByWebContents(event.sender)
    if (!tabId) return
    browser.showSelectionOverlay({ ...raw, tabId })
  })
  ipcMain.on(IPC.PAGE_SELECTION_CLEAR, (e) => registry.resolve(e.sender).hideOverlay())
  ipcMain.on(IPC.OVERLAY_DISMISS, (e) => registry.resolve(e.sender).hideOverlay())

  ipcMain.on(IPC.OVERLAY_SELECTION_ACTION, (e, ev: SelectionActionEvent) => {
    const browser = registry.resolve(e.sender)
    browser.hideOverlay()
    if (ev.action === 'clip') {
      const tabInfo = browser.getTabInfo(ev.payload.tabId)
      registry.services.data.createNote({
        title: tabInfo?.title?.slice(0, 48) || '网页剪藏',
        content: `> ${ev.payload.text.trim()}\n`,
        sourceUrl: tabInfo?.url,
        sourceTitle: tabInfo?.title
      })
      registry.broadcastAll((m) => m.broadcastNotes())
      browser.sendToast('已剪藏到侧边便签', 'success')
      browser.setSidebar(true)
      if (!browser.chromeView.webContents.isDestroyed()) {
        browser.chromeView.webContents.send(IPC.CHROME_SELECTION_ACTION, ev)
      }
      return
    }
    browser.setSidebar(true)
    if (!browser.chromeView.webContents.isDestroyed()) {
      browser.chromeView.webContents.send(IPC.CHROME_SELECTION_ACTION, ev)
    }
  })

  ipcMain.on(IPC.OVERLAY_COMMAND_EXECUTE, (e, action: CommandPaletteAction) => {
    void registry.resolve(e.sender).executeCommandPaletteAction(action)
  })

  ipcMain.on('chrome:native-toast', (event, message: string) => {
    const owner = registry.findByWebContents(event.sender)
    if (owner?.chromeView.webContents === event.sender && typeof message === 'string') owner.utility.show(message)
  })
  ipcMain.on('utility:action', (event, action: string) => {
    const owner = registry.getAll().find(m => m.utility.owns(event.sender))
    if (!owner) return
    if (action === 'swap') owner.swapSplitView()
    if (action === 'close') owner.setTileLayout({ mode: 'single' })
    if (action === 'dismiss') owner.utility.show('')
  })
  ipcMain.on(IPC.OVERLAY_CONTEXT_SELECT, (e, payload: { menuId: string; itemId: string }) => {
    if (payload?.menuId && payload?.itemId) {
      registry.resolve(e.sender).executeContextMenuItem(payload.menuId, payload.itemId)
    }
  })

  ipcMain.on(IPC.OVERLAY_POPOVER_ACTION, (e, action: OverlayPopoverAction) => {
    if (action) {
      registry.resolve(e.sender).handleOverlayPopoverAction(action)
    }
  })

  // Tri-Brain AI Chat Streaming
  ipcMain.handle(IPC.AI_CHAT_START, (e, payload: ChatRequestPayload) => {
    const browser = registry.resolve(e.sender)
    void getRouter(browser).startChat(payload, (streamEvent) => {
      if (!browser.chromeView.webContents.isDestroyed()) {
        browser.chromeView.webContents.send(IPC.AI_CHAT_STREAM, streamEvent)
      }
    })
  })
  ipcMain.handle(IPC.AI_CHAT_STOP, (e, requestId: string) =>
    getRouter(registry.resolve(e.sender)).stop(requestId)
  )

  // Settings
  ipcMain.handle(IPC.SETTINGS_GET, () => registry.services.settings.get())
  ipcMain.handle(IPC.SETTINGS_SAVE, async (e, next: LucentSettings) => {
    const saved = registry.services.settings.save(next)
    registry.updater.refreshConfiguration()
    registry.resolve(e.sender).broadcastSettings(true)
    await registry.mcp.syncWithSettings()
    return saved
  })
  ipcMain.handle(
    IPC.SETTINGS_TEST_PROVIDER,
    (_e, provider: 'deepseek' | 'openai' | 'ollama', settings: LucentSettings) =>
      registry.services.settings.testProvider(provider, settings)
  )

  // Local MCP Server & Agent Bridge
  ipcMain.handle(IPC.MCP_RUN_DIAGNOSTICS, () => registry.mcp.diagnose())
  ipcMain.handle(IPC.AI_FILE_ACTION, async (event, taskId: string, id: string, action: import('@shared/ai-files').FileDecision) => {
    const owner = registry.findByWebContents(event.sender)
    if (!owner || owner.isIncognito || owner.chromeView.webContents !== event.sender ||
        event.senderFrame !== event.sender.mainFrame) throw Error('不允许从此窗口操作任务文件')
    const task = registry.services.tasks.get(taskId)
    const file = task?.files?.find(row => row.id === id)
    if (!task || !file) throw Error('文件记录已过期')
    await registry.services.files.decide(task, file, action)
  })
  ipcMain.handle(IPC.AI_TASK_EVIDENCE, (event, id: string) => {
    const owner = registry.findByWebContents(event.sender)
    return !owner?.isIncognito && owner?.chromeView.webContents === event.sender ? registry.services.tasks.evidence(id) : []
  })
  ipcMain.handle(IPC.MCP_STATUS, () => registry.mcp.getStatus())
  ipcMain.handle(IPC.MCP_ROTATE_TOKEN, async (e) => {
    const saved = registry.services.settings.rotateMcpToken()
    registry.resolve(e.sender).broadcastSettings(true)
    const status = await registry.mcp.syncWithSettings()
    return { settings: saved, status }
  })
  ipcMain.handle(IPC.MCP_CLEAR_ACTIVITY, () => registry.mcp.clearActivity())
  ipcMain.handle(IPC.MCP_INSTALL_SKILL, () => registry.mcp.installAgentSkill())

  // In-App Auto-Updater (GitHub Releases)
  ipcMain.handle(IPC.UPDATE_GET_STATE, () => registry.updater.getState())
  ipcMain.handle(IPC.UPDATE_CHECK, () => registry.updater.checkForUpdates({ silent: false }))
  ipcMain.handle(IPC.UPDATE_DOWNLOAD, () => registry.updater.downloadUpdate())
  ipcMain.handle(IPC.UPDATE_CANCEL_DOWNLOAD, () => registry.updater.cancelDownload())
  ipcMain.handle(IPC.UPDATE_INSTALL, () => registry.updater.installDownloadedUpdate())

  // Local Encrypted Password Vault & 2FA TOTP
  ipcMain.handle(IPC.VAULT_STATUS, () => registry.services.vault.getStatus())
  ipcMain.handle(IPC.VAULT_LIST, (_e, query?: string, spaceId?: string) =>
    registry.services.vault.listEntries(query, spaceId)
  )
  ipcMain.handle(IPC.VAULT_UPSERT, (_e, input: PasswordUpsertInput) =>
    registry.services.vault.upsertEntry(input)
  )
  ipcMain.handle(IPC.VAULT_DELETE, (_e, id: string) => registry.services.vault.deleteEntry(id))
  ipcMain.handle(IPC.VAULT_REVEAL, (_e, id: string) => registry.services.vault.revealSecret(id))
  ipcMain.handle(IPC.VAULT_TOTP_CODE, (_e, id: string) =>
    registry.services.vault.getTotpCode(id)
  )
  ipcMain.handle(IPC.VAULT_TOTP_PREVIEW, (_e, rawSecret: string) =>
    computeTotpCode(String(rawSecret ?? ''))
  )
  ipcMain.handle(IPC.VAULT_GENERATE_PASSWORD, (_e, opts?: PasswordGenerateOptions) =>
    generateStrongPassword(opts)
  )
  ipcMain.handle(
    IPC.VAULT_SET_MASTER_PASSWORD,
    (_e, newPassword: string, currentPassword?: string) =>
      registry.services.vault.setMasterPassword(String(newPassword ?? ''), currentPassword)
  )
  ipcMain.handle(IPC.VAULT_UNLOCK, (_e, masterPassword: string) =>
    registry.services.vault.unlock(String(masterPassword ?? ''))
  )
  ipcMain.handle(IPC.VAULT_LOCK, () => {
    registry.services.vault.lock()
  })
  ipcMain.handle(IPC.VAULT_SET_AUTO_LOCK, (_e, minutes: number) => {
    registry.services.vault.setAutoLockMinutes(Number(minutes ?? 15))
  })
  ipcMain.handle(IPC.VAULT_REMOVE_NEVER_SAVE, (_e, host: string) => {
    registry.services.vault.removeNeverSaveHost(String(host ?? ''))
    return registry.services.vault.getStatus()
  })
  ipcMain.handle(IPC.VAULT_IMPORT_CSV, (_e, csvText: string) =>
    registry.services.vault.importFromCsv(String(csvText ?? ''))
  )
  ipcMain.handle(IPC.VAULT_EXPORT_CSV, () => registry.services.vault.exportToCsv())
  ipcMain.handle(IPC.VAULT_FILL_ACTIVE, (e, id: string, includeTotp?: boolean) =>
    registry.resolve(e.sender).fillPasswordIntoActiveTab(String(id ?? ''), Boolean(includeTotp))
  )

  // General Form Autofill Profiles (#9)
  ipcMain.handle(IPC.AUTOFILL_LIST, () => registry.services.autofill.list())
  ipcMain.handle(
    IPC.AUTOFILL_UPSERT,
    (_e, input: Omit<AutofillProfileItem, 'id' | 'updatedAt'> & { id?: string }) =>
      registry.services.autofill.upsert(input)
  )
  ipcMain.handle(IPC.AUTOFILL_DELETE, (_e, id: string) =>
    registry.services.autofill.remove(String(id ?? ''))
  )
  ipcMain.handle(IPC.AUTOFILL_FILL_ACTIVE, (e, id: string) =>
    registry.resolve(e.sender).fillAutofillProfileIntoActiveTab(String(id ?? ''))
  )

  // Chrome Extensions (#10)
  ipcMain.handle(IPC.EXTENSIONS_LIST, () => registry.services.extensions.list())
  ipcMain.handle(IPC.EXTENSIONS_INSTALL_DIALOG, (e) =>
    registry.resolve(e.sender).installExtensionViaDialog()
  )
  ipcMain.handle(IPC.EXTENSIONS_INSTALL_PATH, (_e, dirPath: string) =>
    registry.services.extensions.installFromDirectory(String(dirPath ?? ''))
  )
  ipcMain.handle(IPC.EXTENSIONS_TOGGLE, (_e, idOrPath: string, enabled: boolean) =>
    registry.services.extensions.setEnabled(String(idOrPath ?? ''), Boolean(enabled))
  )
  ipcMain.handle(IPC.EXTENSIONS_REMOVE, (_e, idOrPath: string) =>
    registry.services.extensions.remove(String(idOrPath ?? ''))
  )
  ipcMain.handle(IPC.EXTENSIONS_OPEN_POPUP, (e, extensionId: string) => {
    registry.resolve(e.sender).openExtensionPopup(String(extensionId ?? ''))
  })

  // Default Browser Protocol Registration (#12)
  ipcMain.handle(IPC.APP_DEFAULT_BROWSER_STATUS, () => ({
    isDefaultHttp: app.isDefaultProtocolClient('http'),
    isDefaultHttps: app.isDefaultProtocolClient('https'),
    platform: process.platform
  }))
  ipcMain.handle(IPC.APP_SET_DEFAULT_BROWSER, () => {
    const httpOk = app.setAsDefaultProtocolClient('http')
    const httpsOk = app.setAsDefaultProtocolClient('https')
    if (process.platform === 'win32') {
      void shell.openExternal('ms-settings:defaultapps').catch(() => {})
    } else if (process.platform === 'darwin') {
      void shell
        .openExternal('x-apple.systempreferences:com.apple.Desktop-Settings.extension')
        .catch(() => {})
    }
    return {
      ok: httpOk || httpsOk,
      isDefaultHttp: app.isDefaultProtocolClient('http'),
      isDefaultHttps: app.isDefaultProtocolClient('https')
    }
  })

  // Page-Preload Password Capture & Inline Autofill Trigger
  ipcMain.on(
    IPC.PAGE_PASSWORD_SUBMITTED,
    (
      event,
      payload: { url?: string; title?: string; username?: string; password?: string }
    ) => {
      registry.resolve(event.sender).handlePagePasswordSubmitted(event.sender, payload || {})
    }
  )
  ipcMain.on(
    IPC.PAGE_PASSWORD_OPEN_POPOVER,
    (event, rect?: { x: number; y: number; width: number; height: number }) => {
      registry.resolve(event.sender).handlePagePasswordOpenPopover(event.sender, rect)
    }
  )
  ipcMain.on(
    IPC.PAGE_PASSWORD_INPUT_FOCUS,
    (
      event,
      payload: {
        fieldType?: 'username' | 'password'
        query?: string
        rect?: { x: number; y: number; width: number; height: number }
      }
    ) => {
      registry.resolve(event.sender).handlePagePasswordInputFocus(event.sender, payload || {})
    }
  )
  ipcMain.on(IPC.PAGE_PASSWORD_INPUT_BLUR, (event) => {
    registry.resolve(event.sender).handlePagePasswordInputBlur(event.sender)
  })
  ipcMain.on(
    IPC.PAGE_PASSWORD_INPUT_KEY,
    (event, key: 'ArrowDown' | 'ArrowUp' | 'Enter' | 'Escape') => {
      registry.resolve(event.sender).handlePagePasswordInputKey(event.sender, key)
    }
  )

  ipcMain.on('page:editing', event => {
    const id = registry.findByWebContents(event.sender)?.findTabIdByWebContents(event.sender)
    if (id) registry.services.activity.edit(id)
  })
  ipcMain.on('chrome:online', event => {
    if (registry.findByWebContents(event.sender)?.chromeView.webContents === event.sender) {
      void registry.services.cloudSync.checkGithubAuth().catch(() => registry.resolve(event.sender).sendToast('授权复检失败', 'warn'))
    }
  })
  ipcMain.on(
    IPC.PAGE_AGENT_CONTROL_ACTION,
    (event, payload: { action?: 'takeover' | 'handback' | 'stop' }) => {
      const act = payload?.action
      if (act === 'takeover' || act === 'handback' || act === 'stop') {
        registry.resolve(event.sender).handlePageAgentControlAction(event.sender, act)
      }
    }
  )
  ipcMain.handle(
    IPC.AGENT_CONTROL_ACTION,
    (e, action: 'takeover' | 'handback' | 'stop', spaceId?: string) => {
      const owner = registry.getAll().find(m => m.getSpaceInfoById(spaceId ?? '')) ?? registry.resolve(e.sender)
      return owner.handleAgentControlAction(spaceId ?? '', action)
    }
  )

  // ==================== AI Power Suite (v1.1.0) ====================

  // 1. Deep Research
  ipcMain.handle(
    IPC.DEEP_RESEARCH_START,
    (e, topic: string, opts?: { includeOpenTabs?: boolean; maxSources?: number }) =>
      registry.resolve(e.sender).deepResearch.start(String(topic ?? ''), opts)
  )
  ipcMain.handle(IPC.DEEP_RESEARCH_STOP, (e, runId?: string) => {
    return stopTaskRun(registry, registry.resolve(e.sender), 'research', runId)
  })
  ipcMain.handle(
    IPC.DEEP_RESEARCH_EXPORT_MD,
    (e, title: string, markdown: string, sources: import('@shared/types').DeepResearchSource[]) =>
      registry.resolve(e.sender).deepResearch.exportMarkdown(title, markdown, sources)
  )

  // 2. Universal Webpage Data Extractor
  ipcMain.handle(
    IPC.DATA_EXTRACT_RUN,
    async (e, opts: { tabId?: string; instruction?: string; maxPages?: number; includeXRay?: boolean }) => {
      const owner = registry.resolve(e.sender)
      const result = await owner.dataExtractor.extract(opts || {})
      if (!owner.isIncognito && result.rows.length) {
        owner.data.createNote({ title: '提取表格 · ' + result.title, sourceUrl: result.sourceUrl,
          content: [result.columns.join('\t'), ...result.rows.map(row => result.columns.map(c => row[c]).join('\t'))].join('\n') })
        registry.broadcastAll(m => m.broadcastNotes())
      }
      return result
    }
  )
  ipcMain.handle(
    IPC.DATA_EXTRACT_EXPORT,
    (
      e,
      table: import('@shared/types').ExtractedTableResult,
      format: 'csv' | 'excel' | 'json' | 'markdown'
    ) => registry.resolve(e.sender).dataExtractor.exportTable(table, format)
  )

  // 3. Background AI Watch & Monitor
  ipcMain.handle(IPC.WATCH_LIST, (e) => registry.services.watchMonitor.list())
  ipcMain.handle(
    IPC.WATCH_UPSERT,
    (
      e,
      input: {
        id?: string
        name: string
        url: string
        condition: string
        intervalMinutes: number
        enabled?: boolean
      }
    ) => registry.services.watchMonitor.upsert(input)
  )
  ipcMain.handle(IPC.WATCH_DELETE, (e, id: string) =>
    registry.services.watchMonitor.remove(id)
  )
  ipcMain.handle(IPC.WATCH_TOGGLE, (e, id: string, enabled?: boolean) =>
    registry.services.watchMonitor.toggle(id, enabled)
  )
  ipcMain.handle(IPC.WATCH_CHECK_NOW, (e, id: string) =>
    registry.services.watchMonitor.checkNow(id)
  )

  // 4. AI Workflow Recorder & Skill Replay
  ipcMain.handle(IPC.WORKFLOW_LIST, () => registry.services.workflowStore.list())
  ipcMain.handle(
    IPC.WORKFLOW_SAVE,
    (
      e,
      input: {
        id?: string
        name: string
        description?: string
        startUrl: string
        steps: import('@shared/types').WorkflowStep[]
      }
    ) => registry.resolve(e.sender).workflows.saveSkill(input)
  )
  ipcMain.handle(IPC.WORKFLOW_DELETE, (e, id: string) =>
    registry.resolve(e.sender).workflows.deleteSkill(id)
  )
  ipcMain.handle(IPC.WORKFLOW_RECORD_START, (e, tabId?: string) =>
    registry.resolve(e.sender).workflows.startRecording(tabId)
  )
  ipcMain.handle(
    IPC.WORKFLOW_RECORD_STOP,
    (e, opts?: { save?: boolean; name?: string; description?: string }) =>
      registry.resolve(e.sender).workflows.stopRecording(opts)
  )
  ipcMain.handle(IPC.WORKFLOW_SAVE_LAST_AUTOPILOT, (e, name?: string) =>
    registry.resolve(e.sender).workflows.saveFromLastAutopilot(name)
  )
  ipcMain.handle(
    IPC.WORKFLOW_RUN,
    (e, workflowId: string, params?: Record<string, string>, tabId?: string) =>
      registry.resolve(e.sender).workflows.runSkill(workflowId, params || {}, tabId)
  )
  ipcMain.handle(IPC.WORKFLOW_STOP, (e, runId?: string) => {
    return stopTaskRun(registry, registry.resolve(e.sender), 'workflow', runId)
  })
  ipcMain.on(
    IPC.PAGE_WORKFLOW_RECORD_STEP,
    (event, step: Partial<import('@shared/types').WorkflowStep>) => {
      registry.resolve(event.sender).workflows.handleRecordedStepFromPage(event.sender, step || {})
    }
  )

  // 5. Inline Ghost Writer & AI Smart Form Fill
  ipcMain.handle(
    IPC.INLINE_WRITER_GENERATE,
    (e, req: import('@shared/types').InlineWriterRequest) =>
      registry.resolve(e.sender).inlineWriter.generate(req)
  )
  ipcMain.handle(
    IPC.SMART_FORM_FILL,
    (e, opts?: { tabId?: string; profileId?: string; customContext?: string }) =>
      registry.resolve(e.sender).inlineWriter.smartFillActiveForm(opts)
  )
  ipcMain.on(
    IPC.PAGE_GHOST_WRITER_REQUEST,
    (event, req: import('@shared/types').InlineWriterRequest) => {
      const browser = registry.resolve(event.sender)
      void browser.inlineWriter.generate(req).then((res) => {
        if (!event.sender.isDestroyed()) {
          event.sender.send(IPC.PAGE_GHOST_WRITER_RESULT, {
            requestId: req.requestId,
            text: res.text,
            error: res.error
          })
        }
      })
    }
  )
  ipcMain.on(
    IPC.PAGE_GHOST_WRITER_SMART_FILL,
    (event, payload?: { requestId?: string; customContext?: string }) => {
      const browser = registry.resolve(event.sender)
      const tabId = browser.findTabIdByWebContents(event.sender) ?? undefined
      void browser.inlineWriter
        .smartFillActiveForm({ tabId, customContext: payload?.customContext })
        .then((res) => {
          if (!event.sender.isDestroyed()) {
            event.sender.send(IPC.PAGE_GHOST_WRITER_RESULT, {
              requestId: payload?.requestId || 'smart-fill',
              text: '',
              smartFillMessage: res.message,
              filledCount: res.filledCount
            })
          }
        })
        .catch((err) => {
          if (!event.sender.isDestroyed()) {
            event.sender.send(IPC.PAGE_GHOST_WRITER_RESULT, {
              requestId: payload?.requestId || 'smart-fill',
              text: '',
              error: err instanceof Error ? err.message : String(err)
            })
          }
        })
    }
  )

  // 6. Video / Podcast AI Subtitle Digest & Timestamp Seek
  ipcMain.handle(IPC.VIDEO_DIGEST_RUN, (e, tabId?: string) =>
    registry.resolve(e.sender).videoDigest.digestActiveVideo(tabId)
  )
  ipcMain.handle(IPC.VIDEO_DIGEST_ASK, (e, question: string, tabId?: string) =>
    registry.resolve(e.sender).videoDigest.askQuestion(question, tabId)
  )
  ipcMain.handle(IPC.VIDEO_SEEK, (e, seconds: number, tabId?: string) =>
    registry.resolve(e.sender).videoDigest.seekVideo(seconds, tabId)
  )

  // 7. AI Page Vibe-Mods (Persistent Per-Domain Enhancers)
  ipcMain.handle(IPC.PAGE_MOD_LIST, (e, domain?: string) =>
    registry.resolve(e.sender).pageMods.list(domain)
  )
  ipcMain.handle(IPC.PAGE_MOD_GENERATE, (e, prompt: string, tabId?: string) =>
    registry.resolve(e.sender).pageMods.generateMod(prompt, tabId)
  )
  ipcMain.handle(IPC.PAGE_MOD_TOGGLE, (e, modId: string) =>
    registry.resolve(e.sender).pageMods.toggleMod(modId)
  )
  ipcMain.handle(IPC.PAGE_MOD_DELETE, (e, modId: string) =>
    registry.resolve(e.sender).pageMods.deleteMod(modId)
  )

  // 8. Proactive Semantic Memory Recall
  ipcMain.handle(IPC.MEMORY_RECALL_GET, (e, tabId?: string) =>
    registry.resolve(e.sender).getMemoryRecall(tabId)
  )

  // ==================== Ultimate Power Suite (v1.2.0 — 16 Features) ====================
  ipcMain.handle(IPC.LAYOUT_SET_CHROME_MODAL, (e, open: boolean) => {
    registry.resolve(e.sender).setChromeModal(Boolean(open))
  })
  ipcMain.handle(IPC.LAYOUT_SET_DROP_SHELF, (e, open: boolean) => {
    registry.resolve(e.sender).setDropShelfOpen(Boolean(open))
  })

  // #1 Screenshot & Long Capture
  ipcMain.handle(
    IPC.SCREENSHOT_CAPTURE,
    (e, mode: 'viewport' | 'fullpage', tabId?: string) =>
      registry.resolve(e.sender).screenshot.capture(mode, tabId)
  )
  ipcMain.handle(IPC.SCREENSHOT_COPY_IMAGE, (e, dataUrl: string) =>
    registry.resolve(e.sender).screenshot.copyDataUrlToClipboard(dataUrl)
  )
  ipcMain.handle(IPC.SCREENSHOT_SAVE_IMAGE, (e, dataUrl: string, suggestedName?: string) =>
    registry.resolve(e.sender).screenshot.saveDataUrlToDisk(dataUrl, suggestedName)
  )

  // #2 Drop Shelf & Clipboard History
  ipcMain.handle(IPC.SHELF_LIST, (e) => registry.resolve(e.sender).dropShelf.list())
  ipcMain.handle(
    IPC.SHELF_ADD,
    (
      e,
      input: { kind: 'text' | 'url' | 'image'; content: string; title?: string; sourceUrl?: string }
    ) => registry.resolve(e.sender).dropShelf.add(input)
  )
  ipcMain.handle(IPC.SHELF_REMOVE, (e, id: string) =>
    registry.resolve(e.sender).dropShelf.remove(id)
  )
  ipcMain.handle(IPC.SHELF_CLEAR, (e, onlyClipboard?: boolean) =>
    registry.resolve(e.sender).dropShelf.clear(Boolean(onlyClipboard))
  )
  ipcMain.handle(IPC.SHELF_COPY, (e, id: string) =>
    registry.resolve(e.sender).dropShelf.copyItem(id)
  )

  // #3 Multi-Tile Workspace (2/3/4 panes + presets)
  ipcMain.handle(
    IPC.TILE_SET_LAYOUT,
    (
      e,
      opts: {
        mode: import('@shared/types').TileLayoutMode
        tabIds?: string[]
        ratioX?: number
        ratioY?: number
      }
    ) => {
      registry.resolve(e.sender).setTileLayout(opts)
    }
  )
  ipcMain.handle(IPC.TILE_LIST_PRESETS, (e) => registry.resolve(e.sender).tilePresets.list())
  ipcMain.handle(
    IPC.TILE_SAVE_PRESET,
    (
      e,
      input: {
        name: string
        mode: import('@shared/types').TileLayoutMode
        urls: string[]
        ratioX: number
        ratioY: number
      }
    ) => registry.resolve(e.sender).tilePresets.savePreset(input)
  )
  ipcMain.handle(IPC.TILE_DELETE_PRESET, (e, id: string) =>
    registry.resolve(e.sender).tilePresets.remove(id)
  )

  // #4 Mini-Window & Custom Shortcuts / Boss Key
  ipcMain.handle(IPC.MINI_WINDOW_OPEN, (e, url?: string, title?: string) => {
    const b = registry.resolve(e.sender)
    const active = b.getStateSnapshot().activeTabId
    const info = active ? b.getTabInfo(active) : null
    const targetUrl = url || (info && !info.isInternal ? info.url : '')
    return b.miniWindows.openMiniWindow(targetUrl, title || info?.title)
  })
  ipcMain.handle(IPC.SHORTCUTS_GET, (e) => registry.resolve(e.sender).miniWindows.getShortcuts())
  ipcMain.handle(
    IPC.SHORTCUTS_SAVE,
    (e, patch: Partial<import('@shared/types').CustomShortcutsConfig>) =>
      registry.resolve(e.sender).miniWindows.saveShortcuts(patch)
  )

  // #5 Offline Archive
  ipcMain.handle(IPC.ARCHIVE_LIST, (e, query?: string) =>
    registry.resolve(e.sender).archive.list(query)
  )
  ipcMain.handle(IPC.ARCHIVE_SAVE_ACTIVE, (e, tabId?: string) =>
    registry.resolve(e.sender).archive.saveActiveTab(tabId)
  )
  ipcMain.handle(IPC.ARCHIVE_OPEN, (e, id: string) =>
    registry.resolve(e.sender).archive.openArchive(id)
  )
  ipcMain.handle(IPC.ARCHIVE_TOGGLE_READ, (e, id: string) =>
    registry.resolve(e.sender).archive.toggleRead(id)
  )
  ipcMain.handle(IPC.ARCHIVE_DELETE, (e, id: string) =>
    registry.resolve(e.sender).archive.remove(id)
  )

  // #6 Per-Space Proxy
  ipcMain.handle(
    IPC.SPACE_PROXY_SET,
    (e, spaceId: string, cfg: import('@shared/types').SpaceProxyConfig) =>
      registry.resolve(e.sender).setSpaceProxy(spaceId, cfg)
  )

  // #7 Account Containers
  ipcMain.handle(IPC.CONTAINER_LIST, (e) => registry.resolve(e.sender).containers.list())
  ipcMain.handle(
    IPC.CONTAINER_UPSERT,
    (e, input: { id?: string; name: string; color?: string; icon?: string }) => {
      const b = registry.resolve(e.sender)
      const res = b.containers.upsert(input)
      b.broadcastState(true)
      return res
    }
  )
  ipcMain.handle(IPC.CONTAINER_DELETE, (e, id: string) => {
    const b = registry.resolve(e.sender)
    const list = b.containers.remove(id)
    b.broadcastState(true)
    return list
  })
  ipcMain.handle(IPC.CONTAINER_OPEN_TAB, (e, containerId: string, url?: string) =>
    registry.resolve(e.sender).openContainerTab(containerId, url)
  )

  // #8 Privacy Shield
  ipcMain.handle(IPC.PRIVACY_SHIELD_GET, (e) => registry.resolve(e.sender).privacyShield.get())
  ipcMain.handle(
    IPC.PRIVACY_SHIELD_SAVE,
    (e, patch: Partial<import('@shared/types').PrivacyShieldSettings>) => {
      const b = registry.resolve(e.sender)
      const next = b.privacyShield.update(patch)
      for (const tab of b.getStateSnapshot().tabs) {
        const wc = b.getTabWebContents(tab.id)
        if (wc && !wc.isDestroyed()) b.pushPrivacyShieldConfig(wc)
      }
      return next
    }
  )
  ipcMain.on(IPC.PAGE_PRIVACY_SHIELD_HIT, (event, payload: { kind?: 'cookie' | 'tracker' }) => {
    registry.resolve(event.sender).handlePagePrivacyShieldHit(event.sender, payload?.kind || 'cookie')
  })

  // #9 Per-Tab Volume Boost & Site Playback Speed
  ipcMain.handle(IPC.MEDIA_SET_VOLUME, (e, tabId: string, volumePercent: number) => {
    const b = registry.resolve(e.sender)
    const wc = b.getTabWebContents(tabId)
    if (!wc) return 100
    return b.mediaController.setTabVolume(tabId, wc, volumePercent).then((v) => {
      b.broadcastState()
      return v
    })
  })
  ipcMain.handle(IPC.MEDIA_SET_SPEED, (e, tabId: string, speed: number) => {
    const b = registry.resolve(e.sender)
    const info = b.getTabInfo(tabId)
    const wc = b.getTabWebContents(tabId)
    if (!info || !wc) return 1
    return b.mediaController.setSiteSpeed(wc, info.url, speed)
  })
  ipcMain.handle(IPC.MEDIA_GET_PREFS, (e) => registry.resolve(e.sender).mediaController.getPrefs())

  // #10 Read Aloud TTS
  ipcMain.handle(IPC.TTS_EXTRACT_BLOCKS, (e, tabId?: string) => {
    const b = registry.resolve(e.sender)
    const id = tabId || b.getStateSnapshot().activeTabId
    const wc = id ? b.getTabWebContents(id) : null
    if (!wc) return []
    return b.mediaController.extractTtsBlocks(wc)
  })
  ipcMain.handle(IPC.TTS_HIGHLIGHT_BLOCK, (e, blockId: number | null, tabId?: string) => {
    const b = registry.resolve(e.sender)
    const id = tabId || b.getStateSnapshot().activeTabId
    const wc = id ? b.getTabWebContents(id) : null
    if (!wc) return
    return b.mediaController.highlightTtsBlock(wc, blockId)
  })

  // #11 RSS Reader + AI Morning Brief
  ipcMain.handle(IPC.RSS_LIST, () => registry.services.rssReader.getSnapshot())
  ipcMain.handle(IPC.RSS_ADD_FEED, (e, url: string, title?: string) =>
    registry.resolve(e.sender).rssReader.addFeed(url, title)
  )
  ipcMain.handle(IPC.RSS_DISCOVER_ACTIVE, (e, tabId?: string) =>
    registry.resolve(e.sender).rssReader.discoverFromActiveTab(tabId)
  )
  ipcMain.handle(IPC.RSS_REFRESH, (e, feedId?: string) =>
    registry.resolve(e.sender).rssReader.refreshAll(feedId)
  )
  ipcMain.handle(IPC.RSS_DELETE_FEED, (e, feedId: string) =>
    registry.resolve(e.sender).rssReader.deleteFeed(feedId)
  )
  ipcMain.handle(IPC.RSS_MARK_READ, (e, itemId?: string) =>
    registry.resolve(e.sender).rssReader.markRead(itemId)
  )
  ipcMain.handle(IPC.RSS_MORNING_BRIEF, (e) =>
    registry.resolve(e.sender).rssReader.generateMorningBrief()
  )

  // #12 Focus Guard
  ipcMain.handle(IPC.FOCUS_GET_STATE, (e) => registry.resolve(e.sender).focusGuard.getState())
  ipcMain.handle(
    IPC.FOCUS_START,
    (e, durationMinutes: number, ambientSound?: import('@shared/types').FocusGuardState['ambientSound']) =>
      registry.resolve(e.sender).focusGuard.start(durationMinutes, ambientSound)
  )
  ipcMain.handle(IPC.FOCUS_STOP, (e) => registry.resolve(e.sender).focusGuard.stop())
  ipcMain.handle(
    IPC.FOCUS_UPDATE_BLOCKLIST,
    (e, domains: string[], ambientSound?: import('@shared/types').FocusGuardState['ambientSound']) =>
      registry.resolve(e.sender).focusGuard.updateBlocklist(domains, ambientSound)
  )
  ipcMain.handle(IPC.FOCUS_ALLOW_TEMP, (e, domain: string, minutes?: number) =>
    registry.resolve(e.sender).focusGuard.allowTemp(domain, minutes)
  )

  // #13 X-Ray API Lab & Local Mock
  ipcMain.handle(IPC.API_LAB_REPLAY, (e, req: import('@shared/types').ApiLabReplayRequest) =>
    registry.resolve(e.sender).devPowerLab.replayRequest(req)
  )
  ipcMain.handle(IPC.API_LAB_MOCK_LIST, (e) => registry.resolve(e.sender).devPowerLab.listMocks())
  ipcMain.handle(
    IPC.API_LAB_MOCK_UPSERT,
    async (e, input: Omit<import('@shared/types').ApiMockRule, 'id' | 'hitCount'> & { id?: string }) => {
      const b = registry.resolve(e.sender)
      const created = b.devPowerLab.upsertMock(input)
      const activeId = b.getStateSnapshot().activeTabId
      const wc = activeId ? b.getTabWebContents(activeId) : null
      if (wc) await b.devPowerLab.syncMocksToWebContents(wc)
      return created
    }
  )
  ipcMain.handle(IPC.API_LAB_MOCK_TOGGLE, async (e, id: string) => {
    const b = registry.resolve(e.sender)
    const list = b.devPowerLab.toggleMock(id)
    const activeId = b.getStateSnapshot().activeTabId
    const wc = activeId ? b.getTabWebContents(activeId) : null
    if (wc) await b.devPowerLab.syncMocksToWebContents(wc)
    return list
  })
  ipcMain.handle(IPC.API_LAB_MOCK_DELETE, async (e, id: string) => {
    const b = registry.resolve(e.sender)
    const list = b.devPowerLab.deleteMock(id)
    const activeId = b.getStateSnapshot().activeTabId
    const wc = activeId ? b.getTabWebContents(activeId) : null
    if (wc) await b.devPowerLab.syncMocksToWebContents(wc)
    return list
  })

  // #14 Multi-Device Responsive Emulation Lab
  ipcMain.handle(
    IPC.DEVICE_EMULATE_APPLY,
    (e, cfg: import('@shared/types').DeviceEmulationConfig, tabId?: string) => {
      const b = registry.resolve(e.sender)
      const id = tabId || b.getStateSnapshot().activeTabId
      const wc = id ? b.getTabWebContents(id) : null
      if (!wc) return false
      return b.devPowerLab.applyDeviceEmulation(wc, cfg)
    }
  )
  ipcMain.handle(IPC.DEVICE_EMULATE_RESET, (e, tabId?: string) => {
    const b = registry.resolve(e.sender)
    const id = tabId || b.getStateSnapshot().activeTabId
    const wc = id ? b.getTabWebContents(id) : null
    if (!wc) return false
    return b.devPowerLab.resetDeviceEmulation(wc)
  })

  // #15 End-to-End Encrypted Cloud Sync & GitHub Multi-Device Handoff
  ipcMain.handle(IPC.SYNC_GET_CONFIG, (e) => registry.services.cloudSync.getConfig())
  ipcMain.handle(
    IPC.SYNC_SAVE_CONFIG,
    (e, patch: Partial<import('@shared/types').CloudSyncConfig>) =>
      registry.services.cloudSync.saveConfig(patch)
  )
  ipcMain.handle(IPC.SYNC_RUN_NOW, (e) => registry.services.cloudSync.syncNow())
  ipcMain.handle(IPC.SYNC_GITHUB_AUTH_START, (e, clientId?: string, mode?: unknown) =>
    registry.services.cloudSync.startGithubDeviceAuth(clientId, mode === 'remote' ? 'remote' : 'local')
  )
  ipcMain.handle(IPC.SYNC_GITHUB_AUTH_CANCEL, (e) =>
    registry.services.cloudSync.cancelGithubDeviceAuth()
  )
  ipcMain.handle(IPC.SYNC_GITHUB_AUTH_CHECK, (e) =>
    registry.services.cloudSync.checkGithubAuth()
  )
  ipcMain.handle(IPC.SYNC_GITHUB_AUTH_STATUS, (e) =>
    registry.services.cloudSync.getGithubAuthStatus()
  )
  ipcMain.handle(IPC.SYNC_GITHUB_LOGIN_TOKEN, (e, token: string, customRepo?: string) =>
    registry.services.cloudSync.loginWithGithubToken(token, customRepo)
  )
  ipcMain.handle(IPC.SYNC_GITHUB_LOGOUT, (e) => registry.services.cloudSync.logoutGithub())
  ipcMain.handle(IPC.SYNC_LIST_DEVICES, (e, forceRefresh?: boolean) =>
    registry.services.cloudSync.listDevices(forceRefresh !== false)
  )
  ipcMain.handle(
    IPC.SYNC_SEND_TABS,
    (e, req: import('@shared/types').SendTabsToDeviceRequest) =>
      registry.services.cloudSync.sendTabsToDevice(req)
  )
  ipcMain.handle(
    IPC.SYNC_PULL_DEVICE_TABS,
    (e, req: import('@shared/types').PullDeviceTabsRequest) =>
      registry.services.cloudSync.pullDeviceTabs(req)
  )
  ipcMain.handle(IPC.SYNC_CHECK_HANDOFF_NOW, (e) =>
    registry.services.cloudSync.checkHandoffInboxNow({ silent: false })
  )

  // #16 FX Rates
  ipcMain.handle(IPC.FX_RATES_GET, (e) => registry.resolve(e.sender).devPowerLab.getFxRates())
}
