import { createSyncedStores } from '@main/storage/synced-stores'
import { app, powerMonitor, type WebContents } from 'electron'
import { FileStorage } from '@main/ai-files/storage'
import { basename, join } from 'node:path'
import { onPersistenceFailure, flushAllSync } from '@main/storage/atomic-json-store'
import { SessionStore } from '@main/data/session-store'
import { FileOperations } from '@main/ai-files/operations'
import { AgentDownloads } from '@main/ai-files/downloads'
import { AiTaskService } from '@main/ai/ai-task-service'
import { PageActivity } from './tab-hibernation'
import { SemanticMemoryEngine } from '@main/ai/semantic-memory'
import { AdBlockEngine } from '@main/session/adblock-engine'
import { AccountContainerStore } from '@main/session/container-store'
import { PrivacyShieldStore } from '@main/session/privacy-shield'
import { CloudSyncEngine } from '@main/sync/cloud-sync'
import { DropShelfManager } from '@main/tools/drop-shelf'
import { TilePresetStore } from '@main/tools/tile-presets'
import { IPC } from '@shared/ipc-channels'
import { BrowserDataStore } from '@main/data/browser-data-store'
import { PasswordVaultStore } from '@main/data/password-vault'
import { LucentMcpServer } from '@main/mcp/mcp-server'
import { LucentAutoUpdater } from '@main/updater/auto-updater'
import { ExtensionManager } from '@main/session/extension-manager'
import { configureSessionServices } from '@main/session/session-manager'
import { SitePermissionsStore } from '@main/session/site-permissions'
import { SettingsStore } from '@main/settings/settings-store'
import { BrowserManager, type BrowserSharedServices } from '@main/window/browser-manager'

export class WindowRegistry {
  readonly services: BrowserSharedServices
  readonly mcp: LucentMcpServer
  readonly updater: LucentAutoUpdater
  private windows = new Map<number, BrowserManager>()
  private onQuitRequest?: () => void

  constructor(onQuitRequest?: () => void, storage?: FileStorage) {
    this.onQuitRequest = onQuitRequest
    this.unsubscribe = onPersistenceFailure(({ path }) => {
      const msg = '本地存储失败，请检查磁盘空间和权限 · ' + basename(path)
      const owner = this.getFocusedOrPrimary()
      if (owner) owner.sendToast(msg, 'warn')
      else this.pendingAlert = msg
    })
    const settings = new SettingsStore()
    const data = new BrowserDataStore()
    const exclusions = process.platform === 'win32' ? join(app.getPath('userData'), 'lucent-ai-excluded-disks.json') : undefined
    const files = new FileOperations(storage ?? new FileStorage(undefined, undefined, exclusions))
    const vault = new PasswordVaultStore()
    vault.isIsolated = id => this.getAll().some(m => m.getSpaceInfoById(id)?.isolated)
    const permissions = new SitePermissionsStore()
    const extensions = new ExtensionManager()

    this.services = {
      settings,
      data,
      files,
      agentDownloads: new AgentDownloads(files),
      vault,
      permissions,
      ...createSyncedStores(() => this.normalWindows()),
      extensions,
      adblock: new AdBlockEngine(),
      semanticMemory: new SemanticMemoryEngine(),
      containers: new AccountContainerStore(),
      privacyShield: new PrivacyShieldStore(),
      tilePresets: new TilePresetStore(),
      cloudSync: new CloudSyncEngine(() => this.normalWindows()),
      dropShelf: new DropShelfManager(() => this.normalWindows()),
      sessions: new SessionStore(),
      tasks: new AiTaskService(() => this.broadcastAll(m => m.broadcastState(false, false))),
      activity: new PageActivity(),
      windows: () => this.normalWindows()
    }

    this.mcp = new LucentMcpServer(this, (status) => {
      this.broadcastAll((m) => {
        if (!m.chromeView.webContents.isDestroyed()) {
          m.chromeView.webContents.send(IPC.MCP_STATUS_UPDATED, status)
        }
      })
    })

    this.updater = new LucentAutoUpdater(settings, {
      onStateChange: (state) => {
        this.broadcastAll((m) => {
          if (!m.chromeView.webContents.isDestroyed()) {
            m.chromeView.webContents.send(IPC.UPDATE_STATE_UPDATED, state)
          }
        })
      },
      onNotifyUser: (msg, tone) => {
        this.getFocusedOrPrimary()?.sendToast(msg, tone)
      },
      onRequestQuit: () => {
        if (this.onQuitRequest) {
          this.onQuitRequest()
        } else {
          this.quitAllWindows()
        }
      }
    })

    powerMonitor.on('resume', this.resume)
    const initialSettings = settings.get()
    configureSessionServices({
      permissionsStore: permissions,
      proxy: initialSettings.proxy,
      spellcheck: {
        enabled: initialSettings.browser.spellcheckEnabled !== false,
        languages: initialSettings.browser.spellcheckLanguages ?? ['en-US']
      },
      onPermissionPrompt: (wc, origin, permission, callback) => {
        const owner = this.findByWebContents(wc) ?? this.getFocusedOrPrimary()
        if (owner) {
          owner.handlePermissionPrompt(wc, origin, permission, callback)
        } else {
          callback(false)
        }
      }
    })
  }

  private pendingAlert = ''
  private unsubscribe: () => void
  private resume = (): void => {
    void this.services.cloudSync.checkGithubAuth().catch(() => this.getFocusedOrPrimary()?.sendToast('同步授权复检失败', 'warn'))
  }

  normalWindows(): BrowserManager[] {
    return this.getAll().filter(m => !m.isIncognito).sort((a, b) => Number(b.window.isFocused()) - Number(a.window.isFocused()))
  }

  async createWindow(opts?: {
    incognito?: boolean
    initialUrl?: string
  }): Promise<BrowserManager> {
    const manager = new BrowserManager(
      this.services.settings,
      this.services.data,
      this.services,
      {
        restore: this.normalWindows().length === 0,
        incognito: Boolean(opts?.incognito),
        initialUrl: opts?.initialUrl,
        onCreateWindow: (childOpts) => this.createWindow(childOpts),
        onBroadcastGlobal: (fn) => this.broadcastAll(fn)
      }
    )

    const winId = manager.window.id
    this.windows.set(winId, manager)
    manager.window.on('closed', () => {
      this.windows.delete(winId)
    })

    await manager.init()
    if (this.pendingAlert) {
      manager.sendToast(this.pendingAlert, 'warn')
      this.pendingAlert = ''
    }
    return manager
  }

  getAll(): BrowserManager[] {
    return Array.from(this.windows.values()).filter((m) => !m.window.isDestroyed())
  }

  getPrimary(): BrowserManager | null {
    const all = this.getAll()
    return all[0] ?? null
  }

  getFocusedOrPrimary(): BrowserManager | null {
    const all = this.getAll()
    const focused = all.find((m) => m.window.isFocused())
    return focused ?? all[0] ?? null
  }

  findByWebContents(wc: WebContents): BrowserManager | null {
    for (const m of this.getAll()) {
      if (m.ownsWebContents(wc)) return m
    }
    return null
  }

  resolve(sender?: WebContents | null): BrowserManager {
    if (sender) {
      const found = this.findByWebContents(sender)
      if (found) return found
    }
    const primary = this.getFocusedOrPrimary()
    if (!primary) {
      throw new Error('No active Lucent browser window')
    }
    return primary
  }

  broadcastAll(fn: (manager: BrowserManager) => void): void {
    for (const m of this.getAll()) {
      try {
        fn(m)
      } catch {
        // Ignore closed window races
      }
    }
  }

  async openExternalUrl(url: string): Promise<void> {
    const target = this.getAll().find((m) => !m.isIncognito) ?? this.getFocusedOrPrimary()
    if (target) {
      if (target.window.isMinimized()) target.window.restore()
      target.window.show()
      target.window.focus()
      target.createTab(url, true)
      return
    }
    await this.createWindow({ initialUrl: url })
  }

  quitAllWindows(): void {
    void this.mcp.stop().catch(() => console.error('MCP 服务未正常关闭'))
    const all = this.getAll()
    const normal = this.normalWindows()[0]
    try {
      normal?.saveSessionNow()
    } catch {
      console.error('退出时未能保存浏览会话')
    }
    for (const m of all) {
      try {
        m.disposeAllResources()
        if (!m.window.isDestroyed()) {
          m.window.destroy()
        }
      } catch {
        // Ignore
      }
    }
    this.windows.clear()
    powerMonitor.off('resume', this.resume)
    this.services.cloudSync.dispose()
    this.services.watchMonitor.dispose()
    this.services.dropShelf.dispose()
    this.services.sessions.dispose()
    this.services.vault.dispose()
    flushAllSync()
    this.unsubscribe()
  }
}
