import { app, BrowserWindow, ipcMain, shell } from 'electron'
import { existsSync, writeFileSync } from 'fs'
import { dirname, join, resolve } from 'path'
import { getLucentAppIcon } from '@main/window/app-icon'
import { detectGraphicsCapability } from '@main/system/graphics-capability'
import {
  browseInstallDirectory,
  detectExistingInstallation,
  getDefaultInstallDir,
  getFreeDiskSpaceGB,
  launchInstalledLucent,
  loadInstallerIconDataUrl,
  LUCENT_APP_VERSION,
  runRealInstall,
  runRealUninstall,
  scheduleDeferredDirectoryRemoval,
  type InstallerInitInfo,
  type InstallOptions,
  type UninstallOptions
} from './installer-engine'

function parseArgValue(prefix: string): string | null {
  for (const arg of process.argv.slice(1)) {
    if (arg.startsWith(prefix)) {
      return arg.slice(prefix.length).replace(/^"|"$/g, '')
    }
  }
  return null
}

export function getInstallerLaunchMode(): 'install' | 'uninstall' | null {
  const args = process.argv.slice(1)
  if (args.includes('--uninstall') || process.env['LUCENT_UNINSTALL_UI'] === '1') {
    return 'uninstall'
  }
  if (args.includes('--installer') || process.env['LUCENT_INSTALLER_UI'] === '1') {
    return 'install'
  }
  return null
}

export async function runInstallerApplication(mode: 'install' | 'uninstall'): Promise<void> {
  const isQuiet = process.argv.includes('--quiet')
  const isAutoUpdate = process.argv.includes('--auto-update')
  const payloadDirArg = parseArgValue('--payload-dir=')
  const explicitInstallDirArg = parseArgValue('--install-dir=')
  const payloadDir = payloadDirArg ? resolve(payloadDirArg) : dirname(process.execPath)
  const readyFileArg = parseArgValue('--ready-file=')

  // Support silent / quiet uninstall from Windows CLI or enterprise tooling
  if (mode === 'uninstall' && isQuiet) {
    const existing = await detectExistingInstallation()
    const targetDir = existing.installDir || dirname(process.execPath)
    const res = await runRealUninstall(
      { installDir: targetDir, removeUserData: false },
      () => {}
    )
    if (res.ok && res.deferredCleanupDir) {
      scheduleDeferredDirectoryRemoval(res.deferredCleanupDir)
    }
    app.exit(res.ok ? 0 : 1)
    return
  }

  let deferredCleanupDir: string | null = payloadDirArg ? payloadDir : null
  let uninstalledCleanupDir: string | null = null

  const existing = await detectExistingInstallation()
  const defaultInstallDir = explicitInstallDirArg
    ? resolve(explicitInstallDirArg)
    : existing.installDir || getDefaultInstallDir()
  const initInfo: InstallerInitInfo = {
    mode,
    autoUpdate: isAutoUpdate,
    version: LUCENT_APP_VERSION,
    defaultInstallDir,
    existingInstallDir: existing.installDir,
    existingVersion: existing.version,
    userDataDir: app.getPath('userData'),
    payloadDir,
    estimatedSizeMB: 280,
    freeDiskGB: getFreeDiskSpaceGB(defaultInstallDir),
    iconDataUrl: loadInstallerIconDataUrl(payloadDir)
  }

  const gpuCap = await detectGraphicsCapability()
  const isSoftwareRender = gpuCap.detectedTier === 'software'

  const win = new BrowserWindow({
    width: 868,
    height: 618,
    frame: false,
    transparent: !isSoftwareRender,
    backgroundColor: isSoftwareRender ? '#0d111b' : '#00000000',
    resizable: false,
    maximizable: false,
    fullscreenable: false,
    center: true,
    show: false,
    icon: getLucentAppIcon(),
    title: mode === 'uninstall' ? '卸载 Lucent Browser' : '安装 Lucent Browser',
    webPreferences: {
      preload: join(__dirname, '../preload/installer-preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  })

  if (isSoftwareRender) {
    win.webContents.on('dom-ready', () => {
      if (!win.isDestroyed()) {
        void win.webContents
          .executeJavaScript(`document.documentElement.dataset.graphicsTier = 'software';`)
          .catch(() => {})
      }
    })
  }

  ipcMain.handle('installer:get-info', () => initInfo)
  ipcMain.handle('installer:browse-dir', async (_e, currentDir: string) => {
    const picked = await browseInstallDirectory(win, currentDir || initInfo.defaultInstallDir)
    if (!picked) return null
    return { path: picked, freeDiskGB: getFreeDiskSpaceGB(picked) }
  })
  ipcMain.handle('installer:check-disk', (_e, targetDir: string) =>
    getFreeDiskSpaceGB(targetDir || initInfo.defaultInstallDir)
  )

  ipcMain.handle('installer:start', async (_e, opts: InstallOptions) => {
    return runRealInstall(payloadDir, opts, (ev) => {
      if (!win.isDestroyed()) {
        win.webContents.send('installer:progress', ev)
      }
    })
  })

  ipcMain.handle('installer:uninstall', async (_e, opts: UninstallOptions) => {
    const res = await runRealUninstall(opts, (ev) => {
      if (!win.isDestroyed()) {
        win.webContents.send('installer:progress', ev)
      }
    })
    if (res.ok && res.deferredCleanupDir) {
      uninstalledCleanupDir = res.deferredCleanupDir
    }
    return { ok: res.ok, error: res.error }
  })

  ipcMain.handle(
    'installer:finish',
    async (_e, opts: { launchApp?: boolean; exePath?: string; openDefaultApps?: boolean }) => {
      if (opts?.openDefaultApps) {
        if (process.platform === 'win32') {
          void shell.openExternal('ms-settings:defaultapps').catch(() => {})
        } else if (process.platform === 'darwin') {
          void shell
            .openExternal('x-apple.systempreferences:com.apple.Desktop-Settings.extension')
            .catch(() => {})
        }
      }
      if (opts?.launchApp && opts.exePath && existsSync(opts.exePath)) {
        launchInstalledLucent(opts.exePath)
      }
      if (uninstalledCleanupDir) {
        scheduleDeferredDirectoryRemoval(uninstalledCleanupDir)
      } else if (deferredCleanupDir) {
        scheduleDeferredDirectoryRemoval(deferredCleanupDir)
      }
      setTimeout(() => app.exit(0), 120)
    }
  )

  ipcMain.on('installer:minimize', () => {
    if (!win.isDestroyed()) win.minimize()
  })

  ipcMain.on('installer:close', () => {
    if (uninstalledCleanupDir) {
      scheduleDeferredDirectoryRemoval(uninstalledCleanupDir)
    } else if (deferredCleanupDir) {
      scheduleDeferredDirectoryRemoval(deferredCleanupDir)
    }
    app.exit(0)
  })

  win.on('closed', () => {
    if (uninstalledCleanupDir) {
      scheduleDeferredDirectoryRemoval(uninstalledCleanupDir)
    } else if (deferredCleanupDir) {
      scheduleDeferredDirectoryRemoval(deferredCleanupDir)
    }
    app.exit(0)
  })

  win.once('ready-to-show', () => {
    win.show()
    win.focus()
    // Signal native C# SFX preloader to fade out seamlessly
    if (readyFileArg) {
      try {
        writeFileSync(readyFileArg, 'ready', 'utf-8')
      } catch {
        // Ignore
      }
    }
  })

  const devUrl = process.env['ELECTRON_RENDERER_URL']
  if (devUrl) {
    await win.loadURL(`${devUrl}/installer.html`)
  } else {
    await win.loadFile(join(__dirname, '../renderer/installer.html'))
  }

  // Optional screenshot verification hook for automated visual polish checks
  const capturePath = process.env['LUCENT_INSTALLER_CAPTURE_PATH']
  if (capturePath) {
    await new Promise((r) => setTimeout(r, 1500))
    const demoState = process.env['LUCENT_INSTALLER_CAPTURE_STATE']
    if (demoState) {
      await win.webContents.executeJavaScript(
        `window.__setInstallerDemoState && window.__setInstallerDemoState(${JSON.stringify(demoState)})`,
        true
      )
      await new Promise((r) => setTimeout(r, 650))
    }
    const img = await win.webContents.capturePage()
    writeFileSync(capturePath, img.toPNG())
    if (deferredCleanupDir) {
      scheduleDeferredDirectoryRemoval(deferredCleanupDir)
    }
    app.exit(0)
  }
}
