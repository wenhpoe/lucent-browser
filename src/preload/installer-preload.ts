import { contextBridge, ipcRenderer } from 'electron'

// Inline string literals to keep sandboxed preload single-file with zero shared chunks
const INST_GET_INFO = 'installer:get-info'
const INST_BROWSE_DIR = 'installer:browse-dir'
const INST_CHECK_DISK = 'installer:check-disk'
const INST_START = 'installer:start'
const INST_UNINSTALL = 'installer:uninstall'
const INST_PROGRESS = 'installer:progress'
const INST_FINISH = 'installer:finish'
const INST_MINIMIZE = 'installer:minimize'
const INST_CLOSE = 'installer:close'

export interface InstallerInitPayload {
  mode: 'install' | 'uninstall'
  autoUpdate?: boolean
  version: string
  defaultInstallDir: string
  existingInstallDir: string | null
  existingVersion: string | null
  userDataDir: string
  payloadDir: string
  estimatedSizeMB: number
  freeDiskGB: number | null
  iconDataUrl: string | null
}

export interface InstallerProgressPayload {
  phase: 'prepare' | 'copy' | 'shortcuts' | 'registry' | 'skill' | 'cleanup' | 'done' | 'error'
  percent: number
  message: string
  detail?: string
}

export interface LucentInstallerAPI {
  platform: NodeJS.Platform
  getInfo: () => Promise<InstallerInitPayload>
  browseDir: (currentDir: string) => Promise<{ path: string; freeDiskGB: number | null } | null>
  checkDiskSpace: (targetDir: string) => Promise<number | null>
  startInstall: (opts: {
    installDir: string
    createDesktopShortcut: boolean
    createStartMenuShortcut: boolean
    autoStart: boolean
    installAgentSkill: boolean
  }) => Promise<{
    ok: boolean
    installDir: string
    exePath: string
    skillInstalledPath?: string
    error?: string
  }>
  startUninstall: (opts: {
    installDir: string
    removeUserData: boolean
  }) => Promise<{ ok: boolean; error?: string }>
  onProgress: (cb: (ev: InstallerProgressPayload) => void) => () => void
  finishAndExit: (opts: { launchApp?: boolean; exePath?: string; openDefaultApps?: boolean }) => Promise<void>
  minimize: () => void
  close: () => void
}

const api: LucentInstallerAPI = {
  platform: process.platform,
  getInfo: () => ipcRenderer.invoke(INST_GET_INFO),
  browseDir: (currentDir) => ipcRenderer.invoke(INST_BROWSE_DIR, currentDir),
  checkDiskSpace: (targetDir) => ipcRenderer.invoke(INST_CHECK_DISK, targetDir),
  startInstall: (opts) => ipcRenderer.invoke(INST_START, opts),
  startUninstall: (opts) => ipcRenderer.invoke(INST_UNINSTALL, opts),
  onProgress: (cb) => {
    const handler = (_e: Electron.IpcRendererEvent, ev: InstallerProgressPayload): void => cb(ev)
    ipcRenderer.on(INST_PROGRESS, handler)
    return () => ipcRenderer.removeListener(INST_PROGRESS, handler)
  },
  finishAndExit: (opts) => ipcRenderer.invoke(INST_FINISH, opts),
  minimize: () => ipcRenderer.send(INST_MINIMIZE),
  close: () => ipcRenderer.send(INST_CLOSE)
}

contextBridge.exposeInMainWorld('lucentInstaller', api)
