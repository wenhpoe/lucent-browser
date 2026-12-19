import { ipcMain } from 'electron'
import { IPC } from '@shared/ipc-channels'
import type { WindowRegistry } from '@main/window/window-registry'

export function registerToolsIpc(registry: WindowRegistry): void {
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
    const id = tabId || b.selection().activeTabId
    const wc = id ? b.getTabWebContents(id) : null
    if (!wc) return []
    return b.mediaController.extractTtsBlocks(wc)
  })
  ipcMain.handle(IPC.TTS_HIGHLIGHT_BLOCK, (e, blockId: number | null, tabId?: string) => {
    const b = registry.resolve(e.sender)
    const id = tabId || b.selection().activeTabId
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
      const activeId = b.selection().activeTabId
      const wc = activeId ? b.getTabWebContents(activeId) : null
      if (wc) await b.devPowerLab.syncMocksToWebContents(wc)
      return created
    }
  )
  ipcMain.handle(IPC.API_LAB_MOCK_TOGGLE, async (e, id: string) => {
    const b = registry.resolve(e.sender)
    const list = b.devPowerLab.toggleMock(id)
    const activeId = b.selection().activeTabId
    const wc = activeId ? b.getTabWebContents(activeId) : null
    if (wc) await b.devPowerLab.syncMocksToWebContents(wc)
    return list
  })
  ipcMain.handle(IPC.API_LAB_MOCK_DELETE, async (e, id: string) => {
    const b = registry.resolve(e.sender)
    const list = b.devPowerLab.deleteMock(id)
    const activeId = b.selection().activeTabId
    const wc = activeId ? b.getTabWebContents(activeId) : null
    if (wc) await b.devPowerLab.syncMocksToWebContents(wc)
    return list
  })

  // #14 Multi-Device Responsive Emulation Lab
  ipcMain.handle(
    IPC.DEVICE_EMULATE_APPLY,
    (e, cfg: import('@shared/types').DeviceEmulationConfig, tabId?: string) => {
      const b = registry.resolve(e.sender)
      const id = tabId || b.selection().activeTabId
      const wc = id ? b.getTabWebContents(id) : null
      if (!wc) return false
      return b.devPowerLab.applyDeviceEmulation(wc, cfg)
    }
  )
  ipcMain.handle(IPC.DEVICE_EMULATE_RESET, (e, tabId?: string) => {
    const b = registry.resolve(e.sender)
    const id = tabId || b.selection().activeTabId
    const wc = id ? b.getTabWebContents(id) : null
    if (!wc) return false
    return b.devPowerLab.resetDeviceEmulation(wc)
  })
}
