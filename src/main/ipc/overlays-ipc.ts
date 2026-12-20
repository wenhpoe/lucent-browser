import { ipcMain } from 'electron'
import { IPC } from '@shared/ipc-channels'
import type { CommandPaletteAction, OmniboxSuggestion, OverlayPopoverAction, SelectionActionEvent, SelectionPayload } from '@shared/types'
import type { WindowRegistry } from '@main/window/window-registry'

export function registerOverlaysIpc(registry: WindowRegistry): void {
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
  ipcMain.on('utility:action', (event, action: string, id?: number) => {
    const owner = registry.getAll().find(m => m.utility.owns(event.sender))
    if (!owner) return
    if (action === 'undo') owner.utility.runUndo(id)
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
}
