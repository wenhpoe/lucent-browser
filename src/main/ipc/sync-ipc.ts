import { ipcMain } from 'electron'
import { IPC } from '@shared/ipc-channels'
import type { WindowRegistry } from '@main/window/window-registry'

export function registerSyncIpc(registry: WindowRegistry): void {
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
