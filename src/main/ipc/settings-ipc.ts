import { ipcMain } from 'electron'
import { createWeatherLookup } from '../session/city-weather'
import { IPC } from '@shared/ipc-channels'
import type { LucentSettings } from '@shared/types'
import type { WindowRegistry } from '@main/window/window-registry'

export function registerSettingsIpc(registry: WindowRegistry): void {
  const lookup = createWeatherLookup()
  ipcMain.handle('chrome:city-weather', (event, city) => {
    const owner = registry.findByWebContents(event.sender)
    if (!owner || owner.chromeView.webContents !== event.sender || event.senderFrame !== event.sender.mainFrame ||
        owner.isIncognito || !owner.settings.get().ui.weather) return '天气未启用'
    return lookup(city)
  })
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
}
