import { ipcMain } from 'electron'
import { IPC } from '@shared/ipc-channels'
import type { DevToolsDockMode, DevToolsPanelTab } from '@shared/types'
import type { WindowRegistry } from '@main/window/window-registry'

export function registerWindowIpc(registry: WindowRegistry): void {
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
  ipcMain.handle(IPC.WINDOW_NEW, async (_e, initialUrl?: string) => {
    await registry.createWindow({ incognito: false, initialUrl })
  })
  ipcMain.handle(IPC.WINDOW_NEW_INCOGNITO, async (_e, initialUrl?: string) => {
    await registry.createWindow({ incognito: true, initialUrl })
  })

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
}
