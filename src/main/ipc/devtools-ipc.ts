import { ipcMain } from 'electron'
import { IPC } from '@shared/ipc-channels'
import { extractPageContent } from '@main/ai/page-extractor'
import type { WindowRegistry } from '@main/window/window-registry'

export function registerDevtoolsIpc(registry: WindowRegistry): void {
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
}
