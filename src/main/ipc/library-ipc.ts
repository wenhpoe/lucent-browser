import { ipcMain } from 'electron'
import { IPC } from '@shared/ipc-channels'
import type { DevToolsPanelTab, MouseGestureAction } from '@shared/types'
import { clearTranslationCache, getTranslationCacheStats } from '@main/ai/translation-cache'
import { getAllInitializedSessions } from '@main/session/session-manager'
import type { WindowRegistry } from '@main/window/window-registry'
import { stopTaskRun } from './stop-task-run'

export function registerLibraryIpc(registry: WindowRegistry): void {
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
  ipcMain.handle(IPC.BOOKMARKS_REMOVE, (e, id: string) => {
    registry.resolve(e.sender).removeBookmarkWithUndo(id)
    const items = registry.services.data.listBookmarks()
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
}
