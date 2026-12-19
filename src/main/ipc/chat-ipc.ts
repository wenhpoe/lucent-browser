import { ipcMain } from 'electron'
import { IPC } from '@shared/ipc-channels'
import type { ChatRequestPayload } from '@shared/types'
import { TriBrainRouter } from '@main/ai/tri-brain-router'
import type { BrowserManager } from '@main/window/browser-manager'
import type { WindowRegistry } from '@main/window/window-registry'

export function registerChatIpc(registry: WindowRegistry): void {
  const routers = new WeakMap<BrowserManager, TriBrainRouter>()
  const getRouter = (browser: BrowserManager): TriBrainRouter => {
    let r = routers.get(browser)
    if (!r) {
      r = new TriBrainRouter(browser)
      routers.set(browser, r)
    }
    return r
  }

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
}
