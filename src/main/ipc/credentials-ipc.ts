import { app, ipcMain, shell } from 'electron'
import { IPC } from '@shared/ipc-channels'
import type { AutofillProfileItem, PasswordGenerateOptions, PasswordUpsertInput } from '@shared/types'
import { computeTotpCode, generateStrongPassword } from '@main/data/password-vault'
import type { WindowRegistry } from '@main/window/window-registry'

export function registerCredentialsIpc(registry: WindowRegistry): void {
  // Local Encrypted Password Vault & 2FA TOTP
  ipcMain.handle(IPC.VAULT_STATUS, () => registry.services.vault.getStatus())
  ipcMain.handle(IPC.VAULT_LIST, (_e, query?: string, spaceId?: string) =>
    registry.services.vault.listEntries(query, spaceId)
  )
  ipcMain.handle(IPC.VAULT_UPSERT, (_e, input: PasswordUpsertInput) =>
    registry.services.vault.upsertEntry(input)
  )
  ipcMain.handle(IPC.VAULT_DELETE, (_e, id: string) => registry.services.vault.deleteEntry(id))
  ipcMain.handle(IPC.VAULT_REVEAL, (_e, id: string) => registry.services.vault.revealSecret(id))
  ipcMain.handle(IPC.VAULT_TOTP_CODE, (_e, id: string) =>
    registry.services.vault.getTotpCode(id)
  )
  ipcMain.handle(IPC.VAULT_TOTP_PREVIEW, (_e, rawSecret: string) =>
    computeTotpCode(String(rawSecret ?? ''))
  )
  ipcMain.handle(IPC.VAULT_GENERATE_PASSWORD, (_e, opts?: PasswordGenerateOptions) =>
    generateStrongPassword(opts)
  )
  ipcMain.handle(
    IPC.VAULT_SET_MASTER_PASSWORD,
    (_e, newPassword: string, currentPassword?: string) =>
      registry.services.vault.setMasterPassword(String(newPassword ?? ''), currentPassword)
  )
  ipcMain.handle(IPC.VAULT_UNLOCK, (_e, masterPassword: string) =>
    registry.services.vault.unlock(String(masterPassword ?? ''))
  )
  ipcMain.handle(IPC.VAULT_LOCK, () => {
    registry.services.vault.lock()
  })
  ipcMain.handle(IPC.VAULT_SET_AUTO_LOCK, (_e, minutes: number) => {
    registry.services.vault.setAutoLockMinutes(Number(minutes ?? 15))
  })
  ipcMain.handle(IPC.VAULT_REMOVE_NEVER_SAVE, (_e, host: string) => {
    registry.services.vault.removeNeverSaveHost(String(host ?? ''))
    return registry.services.vault.getStatus()
  })
  ipcMain.handle(IPC.VAULT_IMPORT_CSV, (_e, csvText: string) =>
    registry.services.vault.importFromCsv(String(csvText ?? ''))
  )
  ipcMain.handle(IPC.VAULT_EXPORT_CSV, () => registry.services.vault.exportToCsv())
  ipcMain.handle(IPC.VAULT_FILL_ACTIVE, (e, id: string, includeTotp?: boolean) =>
    registry.resolve(e.sender).fillPasswordIntoActiveTab(String(id ?? ''), Boolean(includeTotp))
  )

  // General Form Autofill Profiles (#9)
  ipcMain.handle(IPC.AUTOFILL_LIST, () => registry.services.autofill.list())
  ipcMain.handle(
    IPC.AUTOFILL_UPSERT,
    (_e, input: Omit<AutofillProfileItem, 'id' | 'updatedAt'> & { id?: string }) =>
      registry.services.autofill.upsert(input)
  )
  ipcMain.handle(IPC.AUTOFILL_DELETE, (_e, id: string) =>
    registry.services.autofill.remove(String(id ?? ''))
  )
  ipcMain.handle(IPC.AUTOFILL_FILL_ACTIVE, (e, id: string) =>
    registry.resolve(e.sender).fillAutofillProfileIntoActiveTab(String(id ?? ''))
  )

  // Chrome Extensions (#10)
  ipcMain.handle(IPC.EXTENSIONS_LIST, () => registry.services.extensions.list())
  ipcMain.handle(IPC.EXTENSIONS_INSTALL_DIALOG, (e) =>
    registry.resolve(e.sender).installExtensionViaDialog()
  )
  ipcMain.handle(IPC.EXTENSIONS_INSTALL_PATH, (_e, dirPath: string) =>
    registry.services.extensions.installFromDirectory(String(dirPath ?? ''))
  )
  ipcMain.handle(IPC.EXTENSIONS_TOGGLE, (_e, idOrPath: string, enabled: boolean) =>
    registry.services.extensions.setEnabled(String(idOrPath ?? ''), Boolean(enabled))
  )
  ipcMain.handle(IPC.EXTENSIONS_REMOVE, (_e, idOrPath: string) =>
    registry.services.extensions.remove(String(idOrPath ?? ''))
  )
  ipcMain.handle(IPC.EXTENSIONS_OPEN_POPUP, (e, extensionId: string) => {
    registry.resolve(e.sender).openExtensionPopup(String(extensionId ?? ''))
  })

  // Default Browser Protocol Registration (#12)
  ipcMain.handle(IPC.APP_DEFAULT_BROWSER_STATUS, () => ({
    isDefaultHttp: app.isDefaultProtocolClient('http'),
    isDefaultHttps: app.isDefaultProtocolClient('https'),
    platform: process.platform
  }))
  ipcMain.handle(IPC.APP_SET_DEFAULT_BROWSER, () => {
    const httpOk = app.setAsDefaultProtocolClient('http')
    const httpsOk = app.setAsDefaultProtocolClient('https')
    if (process.platform === 'win32') {
      void shell.openExternal('ms-settings:defaultapps').catch(() => {})
    } else if (process.platform === 'darwin') {
      void shell
        .openExternal('x-apple.systempreferences:com.apple.Desktop-Settings.extension')
        .catch(() => {})
    }
    return {
      ok: httpOk || httpsOk,
      isDefaultHttp: app.isDefaultProtocolClient('http'),
      isDefaultHttps: app.isDefaultProtocolClient('https')
    }
  })

  // Page-Preload Password Capture & Inline Autofill Trigger
  ipcMain.on(
    IPC.PAGE_PASSWORD_SUBMITTED,
    (
      event,
      payload: { url?: string; title?: string; username?: string; password?: string }
    ) => {
      registry.resolve(event.sender).handlePagePasswordSubmitted(event.sender, payload || {})
    }
  )
  ipcMain.on(
    IPC.PAGE_PASSWORD_OPEN_POPOVER,
    (event, rect?: { x: number; y: number; width: number; height: number }) => {
      registry.resolve(event.sender).handlePagePasswordOpenPopover(event.sender, rect)
    }
  )
  ipcMain.on(
    IPC.PAGE_PASSWORD_INPUT_FOCUS,
    (
      event,
      payload: {
        fieldType?: 'username' | 'password'
        query?: string
        rect?: { x: number; y: number; width: number; height: number }
      }
    ) => {
      registry.resolve(event.sender).handlePagePasswordInputFocus(event.sender, payload || {})
    }
  )
  ipcMain.on(IPC.PAGE_PASSWORD_INPUT_BLUR, (event) => {
    registry.resolve(event.sender).handlePagePasswordInputBlur(event.sender)
  })
  ipcMain.on(
    IPC.PAGE_PASSWORD_INPUT_KEY,
    (event, key: 'ArrowDown' | 'ArrowUp' | 'Enter' | 'Escape') => {
      registry.resolve(event.sender).handlePagePasswordInputKey(event.sender, key)
    }
  )

  ipcMain.on('page:editing', event => {
    const id = registry.findByWebContents(event.sender)?.findTabIdByWebContents(event.sender)
    if (id) registry.services.activity.edit(id)
  })
  ipcMain.on('chrome:online', event => {
    if (registry.findByWebContents(event.sender)?.chromeView.webContents === event.sender) {
      void registry.services.cloudSync.checkGithubAuth().catch(() => registry.resolve(event.sender).sendToast('授权复检失败', 'warn'))
    }
  })
  ipcMain.on(
    IPC.PAGE_AGENT_CONTROL_ACTION,
    (event, payload: { action?: 'takeover' | 'handback' | 'stop' }) => {
      const act = payload?.action
      if (act === 'takeover' || act === 'handback' || act === 'stop') {
        registry.resolve(event.sender).handlePageAgentControlAction(event.sender, act)
      }
    }
  )
  ipcMain.handle(
    IPC.AGENT_CONTROL_ACTION,
    (e, action: 'takeover' | 'handback' | 'stop', spaceId?: string) => {
      const owner = registry.getAll().find(m => m.hasSpace(spaceId ?? '')) ?? registry.resolve(e.sender)
      return owner.handleAgentControlAction(spaceId ?? '', action)
    }
  )
}
