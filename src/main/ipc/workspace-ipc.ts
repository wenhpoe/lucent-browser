import { ipcMain } from 'electron'
import { IPC } from '@shared/ipc-channels'
import type { WindowRegistry } from '@main/window/window-registry'

export function registerWorkspaceIpc(registry: WindowRegistry): void {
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
    const active = b.selection().activeTabId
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
      for (const tab of b.listTabInfo(b.selection().activeSpaceId)) {
        const wc = b.getTabWebContents(tab.id)
        if (wc && !wc.isDestroyed()) b.pushPrivacyShieldConfig(wc)
      }
      return next
    }
  )
  ipcMain.on(IPC.PAGE_PRIVACY_SHIELD_HIT, (event, payload: { kind?: 'cookie' | 'tracker' }) => {
    registry.resolve(event.sender).handlePagePrivacyShieldHit(event.sender, payload?.kind || 'cookie')
  })
}
