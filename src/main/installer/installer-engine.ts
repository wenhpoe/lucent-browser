import { execFile, spawn } from 'child_process'
import { app, dialog } from 'electron'
import {
  copyFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statfsSync,
  writeFileSync
} from 'fs'
import { homedir, tmpdir } from 'os'
import { dirname, join, resolve } from 'path'
import { LUCENT_APP_VERSION } from '@shared/version'

export { LUCENT_APP_VERSION }
export const LUCENT_APP_NAME = 'Lucent Browser'
export const LUCENT_PUBLISHER = 'Lucent Studio'
const UNINSTALL_REG_KEY = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\LucentBrowser'
const APP_PATHS_KEY = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\App Paths\\Lucent.exe'
const RUN_REG_KEY = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run'
const CLIENT_KEY = 'HKCU\\Software\\Clients\\StartMenuInternet\\LucentBrowser'
const REGISTERED_APPS_KEY = 'HKCU\\Software\\RegisteredApplications'
const PROGID_KEY = 'HKCU\\Software\\Classes\\LucentHTML'

export interface InstallerInitInfo {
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

export interface InstallOptions {
  installDir: string
  createDesktopShortcut: boolean
  createStartMenuShortcut: boolean
  autoStart: boolean
  installAgentSkill: boolean
}

export interface UninstallOptions {
  installDir: string
  removeUserData: boolean
}

export interface InstallerProgressEvent {
  phase: 'prepare' | 'copy' | 'shortcuts' | 'registry' | 'skill' | 'cleanup' | 'done' | 'error'
  percent: number
  message: string
  detail?: string
}

export interface InstallerResult {
  ok: boolean
  installDir: string
  exePath: string
  skillInstalledPath?: string
  error?: string
}

function runPsEncoded(script: string, timeoutMs = 20_000): Promise<{ ok: boolean; stdout: string; stderr: string }> {
  const encoded = Buffer.from(script, 'utf16le').toString('base64')
  return new Promise((resolveRun) => {
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded],
      { timeout: timeoutMs, windowsHide: true },
      (err, stdout, stderr) => {
        resolveRun({
          ok: !err,
          stdout: String(stdout || '').trim(),
          stderr: String(stderr || '').trim()
        })
      }
    )
  })
}

function psQuote(s: string): string {
  return `'${s.replace(/'/g, "''")}'`
}

export function getDefaultInstallDir(): string {
  if (process.platform === 'darwin') {
    const sysApps = '/Applications'
    try {
      // Check if /Applications is writable without root; otherwise fall back to ~/Applications
      const probe = join(sysApps, `.lucent-write-test-${process.pid}`)
      writeFileSync(probe, '')
      rmSync(probe, { force: true })
      return join(sysApps, 'Lucent Browser.app')
    } catch {
      return join(homedir(), 'Applications', 'Lucent Browser.app')
    }
  }
  const localAppData = process.env['LOCALAPPDATA'] || join(homedir(), 'AppData', 'Local')
  return join(localAppData, 'Programs', 'Lucent Browser')
}

export function getFreeDiskSpaceGB(targetPath: string): number | null {
  try {
    let probe = resolve(targetPath)
    while (!existsSync(probe)) {
      const parent = dirname(probe)
      if (parent === probe) break
      probe = parent
    }
    const stat = statfsSync(probe)
    const freeBytes = Number(stat.bavail) * Number(stat.bsize)
    return Math.round((freeBytes / (1024 * 1024 * 1024)) * 10) / 10
  } catch {
    return null
  }
}

export async function detectExistingInstallation(): Promise<{
  installDir: string | null
  version: string | null
}> {
  if (process.platform === 'darwin') {
    const macCandidates = [
      '/Applications/Lucent Browser.app',
      join(homedir(), 'Applications', 'Lucent Browser.app')
    ]
    for (const appBundle of macCandidates) {
      if (existsSync(appBundle)) {
        let ver: string | null = null
        try {
          const plist = readFileSync(join(appBundle, 'Contents', 'Info.plist'), 'utf-8')
          const m = /<key>CFBundleShortVersionString<\/key>\s*<string>([^<]+)<\/string>/.exec(plist)
          if (m?.[1]) ver = m[1].trim()
        } catch {
          // Ignore
        }
        return { installDir: appBundle, version: ver }
      }
    }
    return { installDir: null, version: null }
  }
  if (process.platform !== 'win32') return { installDir: null, version: null }
  const script = `
$p = 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\LucentBrowser'
if (Test-Path $p) {
  $item = Get-ItemProperty -Path $p -ErrorAction SilentlyContinue
  if ($item -and $item.InstallLocation) {
    @{ dir = [string]$item.InstallLocation; ver = [string]$item.DisplayVersion } | ConvertTo-Json -Compress
  }
}
`
  const res = await runPsEncoded(script, 6000)
  if (res.ok && res.stdout) {
    try {
      const parsed = JSON.parse(res.stdout) as { dir?: string; ver?: string }
      if (parsed.dir && existsSync(join(parsed.dir, 'Lucent.exe'))) {
        return { installDir: parsed.dir, version: parsed.ver || null }
      }
    } catch {
      // Ignore
    }
  }
  const defDir = getDefaultInstallDir()
  if (existsSync(join(defDir, 'Lucent.exe'))) {
    return { installDir: defDir, version: null }
  }
  return { installDir: null, version: null }
}

export function loadInstallerIconDataUrl(payloadDir: string): string | null {
  const iconNames = ['lucent-icon-512.png', 'lucent-icon-256.png']
  const baseDirs = [
    join(payloadDir, 'resources', 'app', 'assets', 'icons'),
    join(payloadDir, 'Contents', 'Resources', 'app', 'assets', 'icons'),
    join(app.getAppPath(), 'assets', 'icons'),
    join(dirname(process.execPath), 'resources', 'app', 'assets', 'icons'),
    join(dirname(process.execPath), '..', 'Resources', 'app', 'assets', 'icons')
  ]
  for (const dir of baseDirs) {
    for (const name of iconNames) {
      const p = join(dir, name)
      if (existsSync(p)) {
        try {
          return `data:image/png;base64,${readFileSync(p).toString('base64')}`
        } catch {
          // Ignore
        }
      }
    }
  }
  return null
}

function collectFilesRecursive(
  baseDir: string,
  rel = '',
  out: Array<{ src: string; rel: string; size: number }> = []
): Array<{ src: string; rel: string; size: number }> {
  const cur = rel ? join(baseDir, rel) : baseDir
  let entries: string[] = []
  try {
    entries = readdirSync(cur)
  } catch {
    return out
  }
  for (const name of entries) {
    const full = join(cur, name)
    const nextRel = rel ? join(rel, name) : name
    let st
    try {
      st = lstatSync(full)
    } catch {
      continue
    }
    if (st.isDirectory()) {
      collectFilesRecursive(baseDir, nextRel, out)
    } else if (st.isFile()) {
      out.push({ src: full, rel: nextRel, size: st.size })
    }
  }
  return out
}

async function stopOtherLucentProcesses(targetInstallDir: string): Promise<void> {
  if (process.platform !== 'win32') return
  const normDir = resolve(targetInstallDir).toLowerCase()
  const myPid = process.pid
  const script = `
$target = ${psQuote(normDir)}
$selfPid = ${myPid}
Get-CimInstance Win32_Process -Filter "Name='Lucent.exe'" -ErrorAction SilentlyContinue | ForEach-Object {
  if ($_.ProcessId -ne $selfPid -and $_.ExecutablePath) {
    if ($_.ExecutablePath.ToLower().StartsWith($target)) {
      Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue
    }
  }
}
Start-Sleep -Milliseconds 350
`
  await runPsEncoded(script, 10_000)
}

async function createWindowsShortcuts(
  installDir: string,
  opts: { desktop: boolean; startMenu: boolean }
): Promise<void> {
  if (process.platform !== 'win32') return
  const exePath = join(installDir, 'Lucent.exe')
  const iconLoc = `${exePath},0`
  const script = `
$ws = New-Object -ComObject WScript.Shell
$exe = ${psQuote(exePath)}
$dir = ${psQuote(installDir)}
$ico = ${psQuote(iconLoc)}

if (${opts.desktop ? '$true' : '$false'}) {
  $desk = [Environment]::GetFolderPath('Desktop')
  $lnk = $ws.CreateShortcut((Join-Path $desk 'Lucent Browser.lnk'))
  $lnk.TargetPath = $exe
  $lnk.WorkingDirectory = $dir
  $lnk.IconLocation = $ico
  $lnk.Description = 'Lucent — AI 原生液态玻璃浏览器'
  $lnk.Save()
}

if (${opts.startMenu ? '$true' : '$false'}) {
  $prog = Join-Path ([Environment]::GetFolderPath('Programs')) 'Lucent Browser'
  New-Item -ItemType Directory -Path $prog -Force | Out-Null

  $mainLnk = $ws.CreateShortcut((Join-Path $prog 'Lucent Browser.lnk'))
  $mainLnk.TargetPath = $exe
  $mainLnk.WorkingDirectory = $dir
  $mainLnk.IconLocation = $ico
  $mainLnk.Description = 'Lucent — AI 原生液态玻璃浏览器'
  $mainLnk.Save()

  $unLnk = $ws.CreateShortcut((Join-Path $prog '卸载 Lucent Browser.lnk'))
  $unLnk.TargetPath = $exe
  $unLnk.Arguments = '--uninstall'
  $unLnk.WorkingDirectory = $dir
  $unLnk.IconLocation = $ico
  $unLnk.Description = '卸载 Lucent Browser'
  $unLnk.Save()
}
`
  await runPsEncoded(script, 15_000)
}

async function writeWindowsRegistry(
  installDir: string,
  estimatedSizeKB: number,
  autoStart: boolean
): Promise<void> {
  if (process.platform !== 'win32') return
  const exePath = join(installDir, 'Lucent.exe')
  const today = new Date()
  const installDate = `${today.getFullYear()}${String(today.getMonth() + 1).padStart(2, '0')}${String(today.getDate()).padStart(2, '0')}`

  const script = `
$exe = ${psQuote(exePath)}
$dir = ${psQuote(installDir)}
$unKey = 'Registry::${UNINSTALL_REG_KEY}'
New-Item -Path $unKey -Force | Out-Null
Set-ItemProperty -Path $unKey -Name 'DisplayName' -Value ${psQuote(LUCENT_APP_NAME)}
Set-ItemProperty -Path $unKey -Name 'DisplayVersion' -Value ${psQuote(LUCENT_APP_VERSION)}
Set-ItemProperty -Path $unKey -Name 'Publisher' -Value ${psQuote(LUCENT_PUBLISHER)}
Set-ItemProperty -Path $unKey -Name 'DisplayIcon' -Value ($exe + ',0')
Set-ItemProperty -Path $unKey -Name 'InstallLocation' -Value $dir
Set-ItemProperty -Path $unKey -Name 'InstallDate' -Value ${psQuote(installDate)}
Set-ItemProperty -Path $unKey -Name 'UninstallString' -Value ('"' + $exe + '" --uninstall')
Set-ItemProperty -Path $unKey -Name 'QuietUninstallString' -Value ('"' + $exe + '" --uninstall --quiet')
Set-ItemProperty -Path $unKey -Name 'EstimatedSize' -Type DWord -Value ${Math.max(1024, Math.round(estimatedSizeKB))}
Set-ItemProperty -Path $unKey -Name 'NoModify' -Type DWord -Value 1
Set-ItemProperty -Path $unKey -Name 'NoRepair' -Type DWord -Value 1

# App Paths (Win+R -> lucent)
$apKey = 'Registry::${APP_PATHS_KEY}'
New-Item -Path $apKey -Force | Out-Null
Set-ItemProperty -Path $apKey -Name '(Default)' -Value $exe
Set-ItemProperty -Path $apKey -Name 'Path' -Value $dir

# Per-user Default Browser capabilities registration
$progKey = 'Registry::${PROGID_KEY}'
New-Item -Path "$progKey\\DefaultIcon" -Force | Out-Null
New-Item -Path "$progKey\\shell\\open\\command" -Force | Out-Null
Set-ItemProperty -Path $progKey -Name '(Default)' -Value 'Lucent HTML Document'
Set-ItemProperty -Path "$progKey\\DefaultIcon" -Name '(Default)' -Value ($exe + ',0')
Set-ItemProperty -Path "$progKey\\shell\\open\\command" -Name '(Default)' -Value ('"' + $exe + '" "%1"')

$cliKey = 'Registry::${CLIENT_KEY}'
New-Item -Path "$cliKey\\Capabilities\\URLAssociations" -Force | Out-Null
New-Item -Path "$cliKey\\Capabilities\\FileAssociations" -Force | Out-Null
New-Item -Path "$cliKey\\DefaultIcon" -Force | Out-Null
New-Item -Path "$cliKey\\shell\\open\\command" -Force | Out-Null
Set-ItemProperty -Path $cliKey -Name '(Default)' -Value ${psQuote(LUCENT_APP_NAME)}
Set-ItemProperty -Path "$cliKey\\Capabilities" -Name 'ApplicationName' -Value ${psQuote(LUCENT_APP_NAME)}
Set-ItemProperty -Path "$cliKey\\Capabilities" -Name 'ApplicationDescription' -Value 'Lucent — 本地优先 AI 原生液态玻璃浏览器'
Set-ItemProperty -Path "$cliKey\\Capabilities\\URLAssociations" -Name 'http' -Value 'LucentHTML'
Set-ItemProperty -Path "$cliKey\\Capabilities\\URLAssociations" -Name 'https' -Value 'LucentHTML'
Set-ItemProperty -Path "$cliKey\\Capabilities\\FileAssociations" -Name '.html' -Value 'LucentHTML'
Set-ItemProperty -Path "$cliKey\\Capabilities\\FileAssociations" -Name '.htm' -Value 'LucentHTML'
Set-ItemProperty -Path "$cliKey\\DefaultIcon" -Name '(Default)' -Value ($exe + ',0')
Set-ItemProperty -Path "$cliKey\\shell\\open\\command" -Name '(Default)' -Value ('"' + $exe + '"')

$regApps = 'Registry::${REGISTERED_APPS_KEY}'
New-Item -Path $regApps -Force | Out-Null
Set-ItemProperty -Path $regApps -Name 'LucentBrowser' -Value 'Software\\Clients\\StartMenuInternet\\LucentBrowser\\Capabilities'

# Optional auto-start on boot
$runKey = 'Registry::${RUN_REG_KEY}'
if (${autoStart ? '$true' : '$false'}) {
  New-Item -Path $runKey -Force | Out-Null
  Set-ItemProperty -Path $runKey -Name 'LucentBrowser' -Value ('"' + $exe + '"')
} else {
  Remove-ItemProperty -Path $runKey -Name 'LucentBrowser' -ErrorAction SilentlyContinue
}
`
  await runPsEncoded(script, 18_000)
}

function installAgentSkillForDir(installDir: string): string | undefined {
  try {
    const mcpBase =
      process.platform === 'darwin' && installDir.endsWith('.app')
        ? join(installDir, 'Contents', 'Resources', 'mcp')
        : join(installDir, 'mcp')
    const skillSrc = join(mcpBase, 'skill', 'SKILL.md')
    if (!existsSync(skillSrc)) return undefined
    const cliPath = join(mcpBase, 'lucent-cli.mjs').replace(/\\/g, '/')
    const mcpPath = join(mcpBase, 'lucent-mcp.mjs').replace(/\\/g, '/')
    const connPath = join(app.getPath('userData'), 'mcp-connection.json').replace(/\\/g, '/')
    const rendered = readFileSync(skillSrc, 'utf-8')
      .replace(/\{\{LUCENT_CLI_PATH\}\}/g, cliPath)
      .replace(/\{\{LUCENT_MCP_PATH\}\}/g, mcpPath)
      .replace(/\{\{LUCENT_CONN_PATH\}\}/g, connPath)
    const dest = join(homedir(), '.agents', 'skills', 'lucent-browser', 'SKILL.md')
    mkdirSync(dirname(dest), { recursive: true })
    writeFileSync(dest, rendered, 'utf-8')
    return dest
  } catch {
    return undefined
  }
}

function runUnixCmd(
  bin: string,
  args: string[],
  timeoutMs = 60_000
): Promise<{ ok: boolean; stdout: string; stderr: string }> {
  return new Promise((resolveCmd) => {
    execFile(bin, args, { timeout: timeoutMs }, (err, stdout, stderr) => {
      resolveCmd({
        ok: !err,
        stdout: String(stdout || '').trim(),
        stderr: String(stderr || '').trim()
      })
    })
  })
}

async function runMacInstall(
  payloadDir: string,
  opts: InstallOptions,
  onProgress: (ev: InstallerProgressEvent) => void
): Promise<InstallerResult> {
  let targetApp = resolve(opts.installDir.trim() || getDefaultInstallDir())
  if (!targetApp.endsWith('.app')) {
    targetApp = join(targetApp, 'Lucent Browser.app')
  }
  const srcApp = payloadDir.endsWith('.app')
    ? payloadDir
    : resolve(dirname(process.execPath), '..', '..')

  try {
    onProgress({
      phase: 'prepare',
      percent: 10,
      message: '正在准备 macOS 应用程序目录...',
      detail: targetApp
    })
    if (!existsSync(srcApp)) {
      throw new Error(`未找到 Lucent Browser.app 应用包（${srcApp}）`)
    }

    mkdirSync(dirname(targetApp), { recursive: true })

    if (resolve(srcApp) !== targetApp) {
      onProgress({
        phase: 'copy',
        percent: 32,
        message: '正在部署 Lucent Browser.app 核心应用包...',
        detail: targetApp
      })
      if (existsSync(targetApp)) {
        await runUnixCmd('rm', ['-rf', targetApp], 30_000)
      }
      const cp = await runUnixCmd('cp', ['-R', srcApp, targetApp], 120_000)
      if (!cp.ok) {
        throw new Error(cp.stderr || '复制 Lucent Browser.app 失败，请选择有写入权限的目录（如 ~/Applications）')
      }
      await runUnixCmd('xattr', ['-dr', 'com.apple.quarantine', targetApp], 15_000)
    }

    onProgress({
      phase: 'registry',
      percent: 82,
      message: '正在配置 macOS 启动台与登录项...',
      detail: opts.autoStart ? '已开启登录时自动启动' : '已注册应用包'
    })
    if (opts.autoStart) {
      await runUnixCmd('osascript', [
        '-e',
        `tell application "System Events" to make login item at end with properties {path:"${targetApp}", hidden:false}`
      ])
    }

    let skillInstalledPath: string | undefined
    if (opts.installAgentSkill) {
      onProgress({
        phase: 'skill',
        percent: 94,
        message: '正在配置本机 AI Agent Skill（lucent-browser）...',
        detail: '~/.agents/skills/lucent-browser/SKILL.md'
      })
      skillInstalledPath = installAgentSkillForDir(targetApp)
    }

    onProgress({
      phase: 'done',
      percent: 100,
      message: '安装完成！Lucent Browser 已部署至应用程序目录',
      detail: targetApp
    })
    return { ok: true, installDir: targetApp, exePath: targetApp, skillInstalledPath }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    onProgress({ phase: 'error', percent: 0, message: 'macOS 安装遇到错误', detail: msg })
    return { ok: false, installDir: targetApp, exePath: targetApp, error: msg }
  }
}

export async function runRealInstall(
  payloadDir: string,
  opts: InstallOptions,
  onProgress: (ev: InstallerProgressEvent) => void
): Promise<InstallerResult> {
  if (process.platform === 'darwin') {
    return runMacInstall(payloadDir, opts, onProgress)
  }
  const targetDir = resolve(opts.installDir.trim() || getDefaultInstallDir())
  const exePath = join(targetDir, 'Lucent.exe')

  try {
    onProgress({
      phase: 'prepare',
      percent: 4,
      message: '正在校验安装目录与磁盘空间...',
      detail: targetDir
    })

    if (!existsSync(join(payloadDir, 'Lucent.exe'))) {
      throw new Error(`未找到安装包核心文件（${payloadDir}）`)
    }

    const files = collectFilesRecursive(payloadDir)
    const totalBytes = files.reduce((s, f) => s + f.size, 0)
    if (files.length === 0 || totalBytes === 0) {
      throw new Error('安装包文件列表为空')
    }

    // Stop any running Lucent instance installed at the target directory before overwriting
    await stopOtherLucentProcesses(targetDir)

    mkdirSync(targetDir, { recursive: true })

    // If upgrading in-place, clean old compiled app out/ first so stale hashed bundles don't linger
    const oldOut = join(targetDir, 'resources', 'app', 'out')
    if (existsSync(oldOut) && resolve(payloadDir).toLowerCase() !== targetDir.toLowerCase()) {
      try {
        rmSync(oldOut, { recursive: true, force: true })
      } catch {
        // Ignore if locked
      }
    }

    onProgress({
      phase: 'copy',
      percent: 10,
      message: '正在部署 Lucent 核心引擎与光学界面...',
      detail: `共 ${files.length} 个组件 (${Math.round(totalBytes / 1024 / 1024)} MB)`
    })

    let copiedBytes = 0
    let lastEmitAt = 0
    const sameDir = resolve(payloadDir).toLowerCase() === targetDir.toLowerCase()

    if (!sameDir) {
      for (let i = 0; i < files.length; i++) {
        const f = files[i]
        const dest = join(targetDir, f.rel)
        mkdirSync(dirname(dest), { recursive: true })
        copyFileSync(f.src, dest)
        copiedBytes += f.size

        const now = Date.now()
        if (now - lastEmitAt >= 45 || i === files.length - 1) {
          lastEmitAt = now
          const ratio = totalBytes > 0 ? copiedBytes / totalBytes : 1
          const pct = Math.min(82, Math.round(10 + ratio * 72))
          onProgress({
            phase: 'copy',
            percent: pct,
            message:
              ratio < 0.72
                ? '正在部署 Chromium / Electron 35 核心引擎...'
                : '正在写入 Liquid Glass 界面与 MCP 套件...',
            detail: f.rel
          })
          // Yield to event loop so smooth progress frames render at 60fps
          await new Promise((r) => setImmediate(r))
        }
      }
    }

    onProgress({
      phase: 'shortcuts',
      percent: 86,
      message: '正在创建桌面与开始菜单快捷方式...',
      detail: opts.createDesktopShortcut ? 'Desktop · Start Menu' : 'Start Menu'
    })
    await createWindowsShortcuts(targetDir, {
      desktop: opts.createDesktopShortcut,
      startMenu: opts.createStartMenuShortcut
    })

    onProgress({
      phase: 'registry',
      percent: 93,
      message: '正在注册 Windows 应用、协议与卸载入口...',
      detail: 'HKCU\\...\\Uninstall\\LucentBrowser'
    })
    await writeWindowsRegistry(targetDir, Math.round(totalBytes / 1024), opts.autoStart)

    let skillInstalledPath: string | undefined
    if (opts.installAgentSkill) {
      onProgress({
        phase: 'skill',
        percent: 97,
        message: '正在配置本机 AI Agent Skill（lucent-browser）...',
        detail: '~/.agents/skills/lucent-browser/SKILL.md'
      })
      skillInstalledPath = installAgentSkillForDir(targetDir)
    }

    onProgress({
      phase: 'done',
      percent: 100,
      message: '安装完成！Lucent Browser 已准备就绪',
      detail: exePath
    })

    return { ok: true, installDir: targetDir, exePath, skillInstalledPath }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    onProgress({ phase: 'error', percent: 0, message: '安装过程中遇到错误', detail: msg })
    return { ok: false, installDir: targetDir, exePath, error: msg }
  }
}

export async function runRealUninstall(
  opts: UninstallOptions,
  onProgress: (ev: InstallerProgressEvent) => void
): Promise<{ ok: boolean; error?: string; deferredCleanupDir?: string }> {
  if (process.platform === 'darwin') {
    const targetApp = resolve(opts.installDir || getDefaultInstallDir())
    try {
      onProgress({ phase: 'prepare', percent: 25, message: '正在移除登录项与系统关联...', detail: targetApp })
      await runUnixCmd('osascript', [
        '-e',
        'tell application "System Events" to delete (every login item whose name is "Lucent Browser")'
      ])
      if (opts.removeUserData) {
        onProgress({ phase: 'cleanup', percent: 75, message: '正在清除本地书签与配置数据...', detail: app.getPath('userData') })
        try {
          rmSync(app.getPath('userData'), { recursive: true, force: true })
        } catch {
          // Ignore
        }
      }
      onProgress({
        phase: 'done',
        percent: 100,
        message: 'Lucent Browser 已卸载完成',
        detail: opts.removeUserData ? '应用包与本地数据已清理' : '应用包已移除（已保留书签与密码数据）'
      })
      return { ok: true, deferredCleanupDir: targetApp }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      onProgress({ phase: 'error', percent: 0, message: '卸载失败', detail: msg })
      return { ok: false, error: msg }
    }
  }

  const targetDir = resolve(opts.installDir || dirname(process.execPath))

  try {
    onProgress({
      phase: 'prepare',
      percent: 12,
      message: '正在关闭正在运行的 Lucent Browser 窗口...',
      detail: targetDir
    })
    await stopOtherLucentProcesses(targetDir)

    onProgress({
      phase: 'shortcuts',
      percent: 38,
      message: '正在移除桌面与开始菜单快捷方式...',
      detail: 'Desktop & Start Menu'
    })
    const cleanupScript = `
$deskLnk = Join-Path ([Environment]::GetFolderPath('Desktop')) 'Lucent Browser.lnk'
Remove-Item -Path $deskLnk -Force -ErrorAction SilentlyContinue

$progDir = Join-Path ([Environment]::GetFolderPath('Programs')) 'Lucent Browser'
Remove-Item -Path $progDir -Recurse -Force -ErrorAction SilentlyContinue

Remove-Item -Path 'Registry::${UNINSTALL_REG_KEY}' -Recurse -Force -ErrorAction SilentlyContinue
Remove-Item -Path 'Registry::${APP_PATHS_KEY}' -Recurse -Force -ErrorAction SilentlyContinue
Remove-Item -Path 'Registry::${CLIENT_KEY}' -Recurse -Force -ErrorAction SilentlyContinue
Remove-Item -Path 'Registry::${PROGID_KEY}' -Recurse -Force -ErrorAction SilentlyContinue
Remove-ItemProperty -Path 'Registry::${REGISTERED_APPS_KEY}' -Name 'LucentBrowser' -ErrorAction SilentlyContinue
Remove-ItemProperty -Path 'Registry::${RUN_REG_KEY}' -Name 'LucentBrowser' -ErrorAction SilentlyContinue
`
    await runPsEncoded(cleanupScript, 15_000)

    onProgress({
      phase: 'registry',
      percent: 68,
      message: '已清理 Windows 系统注册项与协议关联...',
      detail: 'HKCU Registry Cleaned'
    })

    if (opts.removeUserData) {
      onProgress({
        phase: 'cleanup',
        percent: 82,
        message: '正在清除本地书签、配置与加密密码库数据...',
        detail: app.getPath('userData')
      })
      try {
        const ud = app.getPath('userData')
        for (const f of readdirSync(ud)) {
          try {
            rmSync(join(ud, f), { recursive: true, force: true })
          } catch {
            // Skip active Chromium lock files; deferred script removes remaining
          }
        }
      } catch {
        // Ignore
      }
    }

    onProgress({
      phase: 'done',
      percent: 100,
      message: 'Lucent Browser 已成功卸载',
      detail: opts.removeUserData ? '程序与用户数据已全部清理' : '程序已移除（已为你保留书签与密码数据）'
    })

    return { ok: true, deferredCleanupDir: targetDir }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    onProgress({ phase: 'error', percent: 0, message: '卸载失败', detail: msg })
    return { ok: false, error: msg }
  }
}

export function scheduleDeferredDirectoryRemoval(dirPath: string): void {
  if (!dirPath) return
  const clean = resolve(dirPath)
  if (process.platform === 'darwin') {
    if (!clean.endsWith('.app') || !clean.toLowerCase().includes('lucent')) return
    try {
      const child = spawn('sh', ['-c', `sleep 1.2 && rm -rf "${clean.replace(/"/g, '\\"')}"`], {
        cwd: tmpdir(),
        detached: true,
        stdio: 'ignore'
      })
      child.unref()
    } catch {
      // Ignore
    }
    return
  }
  if (process.platform !== 'win32') return
  // Safety guard: only ever delete a directory that is inside Temp or ends with Lucent
  const low = clean.toLowerCase()
  const tmpLow = resolve(tmpdir()).toLowerCase()
  const isSafeTemp = low.startsWith(tmpLow) && low.includes('lucentsetup')
  const isSafeInstall = existsSync(join(clean, 'Lucent.exe')) && low.includes('lucent')
  if (!isSafeTemp && !isSafeInstall) return

  try {
    const ps = `
$target = ${psQuote(clean)}
for ($i = 0; $i -lt 8; $i++) {
  Start-Sleep -Milliseconds 900
  if (-not (Test-Path -LiteralPath $target)) { break }
  Remove-Item -LiteralPath $target -Recurse -Force -ErrorAction SilentlyContinue
}
`
    const encoded = Buffer.from(ps, 'utf16le').toString('base64')
    const child = spawn(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded],
      { cwd: tmpdir(), detached: true, stdio: 'ignore', windowsHide: true }
    )
    child.unref()
  } catch {
    // Ignore
  }
}

export function launchInstalledLucent(exePath: string): void {
  if (!existsSync(exePath)) return
  try {
    if (process.platform === 'darwin') {
      const child = spawn('open', ['-a', exePath], {
        detached: true,
        stdio: 'ignore'
      })
      child.unref()
      return
    }
    const child = spawn(exePath, [], {
      cwd: dirname(exePath),
      detached: true,
      stdio: 'ignore',
      windowsHide: false
    })
    child.unref()
  } catch {
    // Ignore
  }
}

export async function browseInstallDirectory(
  win: Electron.BrowserWindow,
  currentDir: string
): Promise<string | null> {
  const res = await dialog.showOpenDialog(win, {
    title: '选择 Lucent Browser 安装位置',
    defaultPath: existsSync(currentDir) ? currentDir : dirname(currentDir),
    properties: ['openDirectory', 'createDirectory']
  })
  if (res.canceled || !res.filePaths[0]) return null
  const picked = res.filePaths[0]
  // Append "Lucent Browser" subfolder if user picked a non-empty generic folder like D:\Software
  if (!picked.toLowerCase().endsWith('lucent browser') && !picked.toLowerCase().endsWith('lucent-browser')) {
    try {
      if (readdirSync(picked).length > 0) {
        return join(picked, 'Lucent Browser')
      }
    } catch {
      // Ignore
    }
  }
  return picked
}
