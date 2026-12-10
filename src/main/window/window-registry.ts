import type { WebContents } from 'electron'
import { IPC } from '@shared/ipc-channels'
import { AutofillProfileStore } from '@main/data/autofill-profile-store'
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

  constructor(onQuitRequest?: () => void) {
    this.onQuitRequest = onQuitRequest
    const settings = new SettingsStore()
    const data = new BrowserDataStore()
    const vault = new PasswordVaultStore()
    const permissions = new SitePermissionsStore()
    const autofill = new AutofillProfileStore()
    const extensions = new ExtensionManager()

    this.services = {
      settings,
      data,
      vault,
      permissions,
      autofill,
      extensions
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

  async createWindow(opts?: {
    incognito?: boolean
    initialUrl?: string
  }): Promise<BrowserManager> {
    const manager = new BrowserManager(
      this.services.settings,
      this.services.data,
      this.services,
      {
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
    void this.mcp.stop()
    const all = this.getAll()
    for (const m of all) {
      try {
        m.saveSessionNow()
      } catch {
        // Ignore
      }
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
    this.services.vault.dispose()
  }
}
