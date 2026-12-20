import { ipcMain } from 'electron'
import { IPC } from '@shared/ipc-channels'
import type { TabGroupColorId } from '@shared/types'
import type { WindowRegistry } from '@main/window/window-registry'

export function registerSpacesIpc(registry: WindowRegistry): void {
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
  ipcMain.on('chrome:reveal-header', event => {
    const owner = registry.findByWebContents(event.sender)
    if (owner?.chromeView.webContents === event.sender && event.senderFrame === event.sender.mainFrame) {
      owner.collapseHeader(false)
    }
  })
  ipcMain.on('chrome:preview-tab', (event, anchor) => {
    const owner = registry.findByWebContents(event.sender)
    if (owner?.chromeView.webContents === event.sender && event.senderFrame === event.sender.mainFrame) {
      owner.previewTab(anchor)
    }
  })
  ipcMain.handle(IPC.TABS_GET_THUMBNAILS, (e, id?: string) => {
    const owner = registry.resolve(e.sender)
    return id ? owner.getTabThumbnail(id) : owner.getTabThumbnails()
  })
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
}
