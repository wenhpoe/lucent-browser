import { verifyIsolation } from './mcp/verify-isolation'
import { verifyChrome } from './mcp/verify-chrome'
import { verifyFiles, verificationStorage } from './mcp/verify-files'
import { verifyBridge, verifyCli } from './mcp/verify-clients'
import { inspectJpeg } from './mcp/diagnostics'
import { app, Menu, Tray } from 'electron'
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'fs'
import { createServer } from 'http'
import { join } from 'path'
import { registerIpcHandlers } from '@main/ipc/register-ipc'
import { flushTranslationCacheSync } from '@main/ai/translation-cache'
import { getInstallerLaunchMode, runInstallerApplication } from '@main/installer/installer-window'
import {
  applyEarlyGraphicsStartupPolicy,
  detectGraphicsCapability,
  reportGpuProcessCrash
} from '@main/system/graphics-capability'
import { getLucentDockIcon, getLucentTrayIcon } from '@main/window/app-icon'
import type { BrowserManager } from '@main/window/browser-manager'
import { WindowRegistry } from '@main/window/window-registry'

import { automatedMode } from '@main/system/automated-mode'
import { mkdtempSync, realpathSync } from 'node:fs'
import { tmpdir } from 'node:os'
function createVerificationDir() {
  const root = realpathSync.native(tmpdir())
  if (/^e:/i.test(root)) throw Error('PATH_DENIED')
  return mkdtempSync(join(root, 'lucent-verify-'))
}
const loadBenchmark = process.env.LUCENT_LOAD_BENCH === '1'
const verificationDir = process.env.LUCENT_MCP_VERIFY === '1' || loadBenchmark
  ? createVerificationDir()
  : undefined
const preservedUserDataDir = verificationDir
  ? join(verificationDir, process.platform === 'darwin' ? 'Library/Application Support' : '', 'lucent-browser')
  : app.getPath('userData')
if (verificationDir) {
  mkdirSync(preservedUserDataDir, { recursive: true })
  app.setPath('temp', verificationDir)
}
app.setName('Lucent')
app.setPath('userData', preservedUserDataDir)

// Early GPU / Software-render policy MUST execute before app.whenReady()
const earlyGraphicsMode = applyEarlyGraphicsStartupPolicy(preservedUserDataDir)

// Only the isolated frame sampler needs an uninterrupted compositor clock under occlusion.
if (verificationDir && process.env.LUCENT_NEW_TAB_VERIFY === '1' && process.env.LUCENT_FRAME_SAMPLE === '1') {
  app.commandLine.appendSwitch('disable-backgrounding-occluded-windows')
  app.commandLine.appendSwitch('disable-renderer-backgrounding')
  app.commandLine.appendSwitch('disable-background-timer-throttling')
}

// Chromium process-level memory & background-tab throttling flags
app.commandLine.appendSwitch('enable-features', 'QuickIntensiveWakeUpThrottlingAfterLoading')
// Prevent Chromium BFCache (up to 6 pinned heavy SPA pages/tab) & idle spare renderer processes
app.commandLine.appendSwitch('disable-features', 'BackForwardCache,SpareRendererForSitePerProcess')
if (process.platform !== 'darwin') {
  // Keep Metal shader cache & process scheduler unrestricted on macOS Retina / Apple Silicon
  app.commandLine.appendSwitch('renderer-process-limit', earlyGraphicsMode === 'software' ? '4' : '6')
  if (earlyGraphicsMode !== 'software') {
    app.commandLine.appendSwitch('gpu-program-cache-size-kb', '16384')
  }
}
app.commandLine.appendSwitch('disk-cache-size', String(120 * 1024 * 1024))
app.commandLine.appendSwitch('media-cache-size', String(40 * 1024 * 1024))
app.commandLine.appendSwitch('js-flags', '--expose-gc')

let registry: WindowRegistry | null = null
let browserManager: BrowserManager | null = null
let appTray: Tray | null = null
let isQuitting = false
let pendingOpenUrl: string | null = null

// Global Main-Process Resilience: prevent stray async/network errors from crashing all open tabs
process.on('uncaughtException', (err) => {
  console.error('[LUCENT][uncaughtException]', err?.stack || err?.message || err)
})
process.on('unhandledRejection', (reason) => {
  console.error('[LUCENT][unhandledRejection]', reason instanceof Error ? reason.stack : reason)
})
app.on('child-process-gone', (_event, details) => {
  if (details.reason !== 'clean-exit') {
    console.warn(
      `[LUCENT][child-process-gone] type=${details.type} reason=${details.reason} exitCode=${details.exitCode}`
    )
    if (details.type === 'GPU') {
      const downgraded = reportGpuProcessCrash(details.reason)
      if (downgraded) {
        registry?.getFocusedOrPrimary()?.sendToast(
          '检测到显卡进程异常，已自动切换为无 GPU 极速兼容模式以保持流畅',
          'warn'
        )
      }
    }
  }
})

function setupMacApplicationMenu(): void {
  if (process.platform !== 'darwin') {
    Menu.setApplicationMenu(null)
    return
  }
  const template: Electron.MenuItemConstructorOptions[] = [
    {
      label: 'Lucent',
      submenu: [
        { role: 'about', label: '关于 Lucent Browser' },
        { type: 'separator' },
        {
          label: '偏好设置...',
          accelerator: 'Cmd+,',
          click: () => focusOrCreatePrimaryWindow('lucent://settings')
        },
        { type: 'separator' },
        { role: 'services', label: '服务' },
        { type: 'separator' },
        { role: 'hide', label: '隐藏 Lucent' },
        { role: 'hideOthers', label: '隐藏其他' },
        { role: 'unhide', label: '显示全部' },
        { type: 'separator' },
        { label: '退出 Lucent', accelerator: 'Cmd+Q', click: () => quitApplicationCleanly() }
      ]
    },
    {
      label: '文件',
      submenu: [
        {
          label: '新建标签页',
          accelerator: 'Cmd+T',
          click: () => registry?.getFocusedOrPrimary()?.createTab('lucent://newtab', true)
        },
        {
          label: '新建窗口',
          accelerator: 'Cmd+N',
          click: () => void registry?.createWindow({ incognito: false })
        },
        {
          label: '新建无痕窗口',
          accelerator: 'Cmd+Shift+N',
          click: () => void registry?.createWindow({ incognito: true })
        },
        { type: 'separator' },
        {
          label: '关闭标签页',
          accelerator: 'Cmd+W',
          click: () => {
            const target = registry?.getFocusedOrPrimary()
            const activeId = target?.getStateSnapshot().activeTabId
            if (target && activeId) target.closeTab(activeId)
          }
        }
      ]
    },
    {
      label: '编辑',
      submenu: [
        { role: 'undo', label: '撤销' },
        { role: 'redo', label: '重做' },
        { type: 'separator' },
        { role: 'cut', label: '剪切' },
        { role: 'copy', label: '拷贝' },
        { role: 'paste', label: '粘贴' },
        { role: 'pasteAndMatchStyle', label: '粘贴并匹配样式' },
        { role: 'delete', label: '删除' },
        { role: 'selectAll', label: '全选' }
      ]
    },
    {
      label: '显示',
      submenu: [
        {
          label: '重新加载页面',
          accelerator: 'Cmd+R',
          click: () => registry?.getFocusedOrPrimary()?.reload()
        },
        {
          label: '查找...',
          accelerator: 'Cmd+F',
          click: () => registry?.getFocusedOrPrimary()?.showFindBar()
        },
        { type: 'separator' },
        {
          label: '开发者工具',
          accelerator: 'Alt+Cmd+I',
          click: () => registry?.getFocusedOrPrimary()?.openDevTools()
        },
        { type: 'separator' },
        { role: 'togglefullscreen', label: '进入/退出全屏' }
      ]
    },
    {
      label: '窗口',
      submenu: [
        { role: 'minimize', label: '最小化' },
        { role: 'zoom', label: '缩放' },
        { type: 'separator' },
        { role: 'front', label: '前置全部窗口' }
      ]
    }
  ]
  Menu.setApplicationMenu(Menu.buildFromTemplate(template))
}

function focusOrCreatePrimaryWindow(openUrl?: string): void {
  if (!registry) return
  const target = registry.getFocusedOrPrimary()
  if (target) {
    if (target.window.isMinimized()) target.window.restore()
    target.window.show()
    target.window.focus()
    if (openUrl) {
      const existing = target.getStateSnapshot().tabs.find((t) => t.url === openUrl)
      if (existing) target.switchTab(existing.id)
      else target.createTab(openUrl, true)
    }
    return
  }
  void registry.createWindow({ initialUrl: openUrl })
}

function destroyAppTray(): void {
  if (appTray) {
    try {
      appTray.destroy()
    } catch {
      // Ignore
    }
    appTray = null
  }
}

function quitApplicationCleanly(): void {
  if (isQuitting) return
  isQuitting = true
  try {
    flushTranslationCacheSync()
  } catch {
    // Ignore
  }
  destroyAppTray()
  try {
    registry?.quitAllWindows()
  } catch {
    // Ignore
  }
  app.quit()
  // Safety net: ensure zero residual processes ever linger in Windows Task Manager
  setTimeout(() => {
    app.exit(0)
  }, 600)
}

function setupSystemTray(): void {
  if (isAutomatedMode || appTray) return
  try {
    const tray = new Tray(getLucentTrayIcon())
    tray.setToolTip('Lucent Browser')
    const menu = Menu.buildFromTemplate([
      {
        label: '显示主窗口',
        click: () => focusOrCreatePrimaryWindow()
      },
      {
        label: '新建标签页',
        click: () => focusOrCreatePrimaryWindow('lucent://newtab')
      },
      {
        label: '新建浏览器窗口',
        click: () => void registry?.createWindow({ incognito: false })
      },
      {
        label: '新建无痕窗口',
        click: () => void registry?.createWindow({ incognito: true })
      },
      { type: 'separator' },
      {
        label: '密码管理器',
        click: () => focusOrCreatePrimaryWindow('lucent://passwords')
      },
      {
        label: '浏览器设置',
        click: () => focusOrCreatePrimaryWindow('lucent://settings')
      },
      { type: 'separator' },
      {
        label: '彻底退出 Lucent',
        click: () => quitApplicationCleanly()
      }
    ])
    tray.setContextMenu(menu)
    tray.on('click', () => focusOrCreatePrimaryWindow())
    tray.on('double-click', () => focusOrCreatePrimaryWindow())
    appTray = tray
  } catch (err) {
    console.warn('[LUCENT] Failed to initialize system tray:', err)
  }
}

function extractUrlFromArgv(argv: string[]): string | undefined {
  for (const arg of argv.slice(1)) {
    if (/^https?:\/\//i.test(arg.trim())) return arg.trim()
  }
  return undefined
}

const installerMode = getInstallerLaunchMode()

const isAutomatedMode = installerMode || automatedMode

// Single-instance lock so external http/https links from WeChat/Feishu/OS open inside existing Lucent window
if (!isAutomatedMode) {
  const gotLock = app.requestSingleInstanceLock()
  if (!gotLock) {
    app.quit()
  } else {
    app.on('second-instance', (_event, commandLine) => {
      const incomingUrl = extractUrlFromArgv(commandLine)
      if (registry) {
        if (incomingUrl) {
          void registry.openExternalUrl(incomingUrl)
        } else {
          const target = registry.getFocusedOrPrimary()
          if (target) {
            if (target.window.isMinimized()) target.window.restore()
            target.window.show()
            target.window.focus()
          }
        }
      }
    })
  }
}

async function bootstrap(): Promise<void> {
  if (installerMode) {
    Menu.setApplicationMenu(null)
    await runInstallerApplication(installerMode)
    return
  }

  setupMacApplicationMenu()
  if (process.platform === 'darwin') {
    try {
      app.dock?.setIcon(getLucentDockIcon())
    } catch {
      // Ignore if dock unavailable
    }
  }

  const storage = verificationDir && !loadBenchmark ? verificationStorage(verificationDir) : undefined
  registry = new WindowRegistry(() => quitApplicationCleanly(), storage)

  if (process.env['LUCENT_VAULT_IMPORT_STDIN'] === '1') {
    const importUrl = process.env['LUCENT_VAULT_IMPORT_URL']
    let raw = ''
    if (importUrl && /^http:\/\/127\.0\.0\.1:\d+\//.test(importUrl)) {
      const resp = await fetch(importUrl)
      if (resp.ok) raw = (await resp.text()).trim()
    } else {
      const chunks: Buffer[] = []
      for await (const chunk of process.stdin) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk))
      }
      raw = Buffer.concat(chunks).toString('utf8').trim()
    }
    const items = raw
      ? (JSON.parse(raw) as Array<{
          origin: string
          title?: string
          username: string
          password: string
        }>)
      : []
    const vault = registry.services.vault
    const beforeCount = vault.listEntries().length
    let processed = 0
    for (const item of items) {
      if (!item?.origin || !item.password) continue
      const saved = vault.upsertEntry({
        origin: item.origin,
        title: item.title || '',
        username: item.username || '',
        password: item.password
      })
      if (saved) processed++
    }
    const entries = vault.listEntries()
    let verifiedDecryptable = 0
    let failedDecrypt = 0
    for (const e of entries) {
      const sec = vault.revealSecret(e.id)
      if (sec?.password && sec.password.length > 0) verifiedDecryptable++
      else failedDecrypt++
    }
    const report = {
      userData: app.getPath('userData'),
      beforeCount,
      inputCount: items.length,
      processed,
      afterCount: entries.length,
      verifiedDecryptable,
      failedDecrypt
    }
    const reportPath = process.env['LUCENT_VAULT_IMPORT_REPORT']
    if (reportPath) {
      writeFileSync(reportPath, JSON.stringify(report, null, 2), 'utf-8')
    }
    console.log('[LUCENT_VAULT_IMPORT_STDIN]', JSON.stringify(report))
    app.exit(0)
    return
  }

  registerIpcHandlers(registry)
  const initialArgUrl = !isAutomatedMode
    ? pendingOpenUrl || extractUrlFromArgv(process.argv)
    : undefined
  pendingOpenUrl = null
  browserManager = await registry.createWindow({ initialUrl: initialArgUrl })
  setupSystemTray()

  if (verificationDir && process.env.LUCENT_MCP_VERIFY === '1' && process.env.LUCENT_NEW_TAB_VERIFY === '1') {
    const { verifyNewTab } = await import('./mcp/verify-new-tab')
    await verifyNewTab(browserManager, registry, verificationDir)
    console.log('[LUCENT_NEW_TAB_VERIFY]', verificationDir)
    app.exit(0)
    return
  }

  if (loadBenchmark && process.env.LUCENT_TAB_BENCH === '1') {
    const { measureTabs } = await import('./system/tab-benchmark')
    const results = await measureTabs(browserManager)
    console.log('[LUCENT_TAB_BENCH]', JSON.stringify(results))
    app.exit(0)
    return
  }

  if (loadBenchmark) {
    const { measurePageLoads } = await import('./system/load-benchmark')
    const results = await measurePageLoads(browserManager)
    console.log('[LUCENT_LOAD_BENCH]', JSON.stringify(results))
    app.exit(0)
    return
  }

  if (!isAutomatedMode) {
    void registry.mcp.syncWithSettings()
    // Silent background update check 10s after launch
    setTimeout(() => {
      if (isQuitting || !registry) return
      if (registry.services.settings.get().updates?.autoCheck !== false) {
        void registry.updater.checkForUpdates({ silent: true })
      }
    }, 10_000)
  }

  const capturePath = process.env['LUCENT_CAPTURE_PATH']
  if (capturePath) {
    const captureTheme = process.env['LUCENT_CAPTURE_THEME'] as
      | 'alabaster'
      | 'graphite'
      | 'mist'
      | 'sage'
      | undefined
    if (captureTheme) {
      const cur = browserManager.settings.get()
      browserManager.settings.save({ ...cur, theme: captureTheme })
      browserManager.broadcastSettings()
    }
    if (process.env['LUCENT_CAPTURE_SIDEBAR'] === '1') {
      browserManager.setSidebar(true)
    }
    const captureDevTools = process.env['LUCENT_CAPTURE_DEVTOOLS'] as 'right' | 'bottom' | undefined
    if (captureDevTools === 'right' || captureDevTools === 'bottom') {
      browserManager.setDevTools({ open: true, dock: captureDevTools })
    }
    if (process.env['LUCENT_CAPTURE_TAB_DECK'] === '1') {
      const demoSrv = createServer((req, res) => {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
        const p = req.url || '/'
        const pages: Record<string, { bg: string; fg: string; title: string; accent: string }> = {
          '/gh-pr': { bg: '#0d1117', fg: '#e6edf3', title: 'PR #482 · Liquid Glass Engine', accent: '#238636' },
          '/gh-issues': { bg: '#0d1117', fg: '#e6edf3', title: 'Issues · Lucent Browser Roadmap', accent: '#388bfd' },
          '/gh-actions': { bg: '#0d1117', fg: '#e6edf3', title: 'Actions · Electron Release CI', accent: '#a371f7' },
          '/trip-lijiang': { bg: '#f8fafc', fg: '#0f172a', title: '丽江雪山观景民宿 · 携程旅行', accent: '#2563eb' },
          '/trip-dali': { bg: '#f8fafc', fg: '#0f172a', title: '大理洱海海景精选酒店', accent: '#0284c7' },
          '/docs-ai': { bg: '#ffffff', fg: '#1e293b', title: 'DeepSeek & OpenAI Tri-Brain API Docs', accent: '#4f46e5' },
          '/zhihu': { bg: '#f6f6f6', fg: '#121212', title: '如何设计高颜值 AI 原生浏览器？- 知乎', accent: '#0066ff' }
        }
        const cfg = pages[p] ?? pages['/docs-ai']
        res.end(`<!doctype html><html><head><title>${cfg.title}</title></head><body style="margin:0;background:${cfg.bg};color:${cfg.fg};font-family:system-ui;padding:28px;"><div style="height:10px;width:96px;border-radius:99px;background:${cfg.accent};margin-bottom:18px;"></div><div style="font-size:26px;font-weight:700;margin-bottom:16px;">${cfg.title}</div><div style="display:grid;grid-template-columns:1fr 1fr;gap:14px;"><div style="height:140px;border-radius:14px;background:${cfg.bg === '#0d1117' ? '#161b22' : '#e2e8f0'};"></div><div style="height:140px;border-radius:14px;background:${cfg.bg === '#0d1117' ? '#161b22' : '#e2e8f0'};"></div></div></body></html>`)
      })
      await new Promise<void>((resolve) => demoSrv.listen(0, '127.0.0.1', () => resolve()))
      const addr = demoSrv.address()
      const port = typeof addr === 'object' && addr ? addr.port : 0
      const base = `http://127.0.0.1:${port}`

      const t1 = browserManager.getStateSnapshot().activeTabId!
      browserManager.navigate(t1, `${base}/gh-pr`)
      await new Promise((r) => setTimeout(r, 550))
      await browserManager.captureTabThumbnail(t1)

      const t2 = browserManager.createTab(`${base}/gh-issues`, true)
      await new Promise((r) => setTimeout(r, 550))
      await browserManager.captureTabThumbnail(t2)

      const t3 = browserManager.createTab(`${base}/gh-actions`, true)
      await new Promise((r) => setTimeout(r, 550))
      await browserManager.captureTabThumbnail(t3)

      const t4 = browserManager.createTab(`${base}/trip-lijiang`, true)
      await new Promise((r) => setTimeout(r, 550))
      await browserManager.captureTabThumbnail(t4)

      const t5 = browserManager.createTab(`${base}/trip-dali`, true)
      await new Promise((r) => setTimeout(r, 550))
      await browserManager.captureTabThumbnail(t5)

      // Intentional duplicate tab to showcase duplicate detection pill!
      const t5dup = browserManager.createTab(`${base}/trip-lijiang`, true)
      await new Promise((r) => setTimeout(r, 450))
      await browserManager.captureTabThumbnail(t5dup)

      const t6 = browserManager.createTab(`${base}/docs-ai`, true)
      await new Promise((r) => setTimeout(r, 550))
      await browserManager.captureTabThumbnail(t6)

      const t7 = browserManager.createTab(`${base}/zhihu`, true)
      await new Promise((r) => setTimeout(r, 550))
      await browserManager.captureTabThumbnail(t7)

      // Organize into 2 jewel groups + hibernate one tab to show live badges
      browserManager.batchGroupTabs([t1, t2, t3], { newGroupName: 'GitHub 研发', color: 'indigo' })
      browserManager.batchGroupTabs([t4, t5, t5dup], { newGroupName: '云南旅行攻略', color: 'emerald' })
      browserManager.hibernateTab(t3, true)

      // Also create a second Space with a tab so cross-space badge renders!
      const s2 = browserManager.createSpace({ name: '产品调研', url: `${base}/docs-ai`, activate: true })
      await new Promise((r) => setTimeout(r, 450))
      await browserManager.captureSpaceThumbnail(s2)

      browserManager.switchTab(t1)
      await new Promise((r) => setTimeout(r, 250))
      await browserManager.setOverviewMode('tabs')
      await new Promise((r) => setTimeout(r, 650))

      const img = await browserManager.chromeView.webContents.capturePage()
      writeFileSync(capturePath, img.toPNG())
      console.log('[LUCENT_CAPTURE_TAB_DECK]', capturePath, img.getSize())
      demoSrv.closeAllConnections?.()
      demoSrv.close()
      app.exit(0)
      return
    }

    if (process.env['LUCENT_CAPTURE_SPACES'] === '1') {
      const demoSrv = createServer((req, res) => {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
        const p = req.url || '/'
        if (p === '/dark-search') {
          res.end(`<!doctype html><html><body style="margin:0;background:#1f2124;color:#e8eaed;font-family:system-ui;display:flex;flex-direction:column;align-items:center;justify-content:center;height:100vh;"><div style="font-size:52px;font-weight:700;letter-spacing:-1px;background:linear-gradient(90deg,#60a5fa,#f472b6,#facc15,#34d399);-webkit-background-clip:text;color:transparent;">Lucent</div><div style="margin-top:24px;width:460px;height:44px;border-radius:999px;background:#303134;border:1px solid #44474d;"></div><div style="margin-top:22px;display:flex;gap:14px;"><span style="width:36px;height:36px;border-radius:999px;background:#2b2e33;"></span><span style="width:36px;height:36px;border-radius:999px;background:#2b2e33;"></span><span style="width:36px;height:36px;border-radius:999px;background:#2b2e33;"></span><span style="width:36px;height:36px;border-radius:999px;background:#2b2e33;"></span></div></body></html>`)
        } else if (p === '/dashboard') {
          res.end(`<!doctype html><html><body style="margin:0;background:#f8fafc;color:#0f172a;font-family:system-ui;"><div style="height:44px;background:#0d9488;color:#fff;display:flex;align-items:center;padding:0 20px;font-weight:600;">Workspace Console</div><div style="display:flex;height:calc(100vh - 44px);"><div style="width:180px;background:#fff;border-right:1px solid #e2e8f0;padding:16px;"><div style="height:12px;width:90px;background:#cbd5e1;border-radius:6px;margin-bottom:14px;"></div><div style="height:10px;width:120px;background:#e2e8f0;border-radius:6px;margin-bottom:10px;"></div><div style="height:10px;width:100px;background:#e2e8f0;border-radius:6px;"></div></div><div style="flex:1;padding:20px;"><div style="background:#fff;border:1px solid #e2e8f0;border-radius:12px;padding:18px;height:360px;"><div style="height:14px;width:220px;background:#e2e8f0;border-radius:6px;margin-bottom:18px;"></div><div style="height:28px;background:#f1f5f9;border-radius:6px;margin-bottom:10px;"></div><div style="height:28px;background:#f8fafc;border-radius:6px;margin-bottom:10px;"></div><div style="height:28px;background:#f1f5f9;border-radius:6px;margin-bottom:10px;"></div><div style="height:28px;background:#f8fafc;border-radius:6px;"></div></div></div></div></body></html>`)
        } else if (p === '/review') {
          res.end(`<!doctype html><html><body style="margin:0;background:#121316;color:#e2e8f0;font-family:system-ui;display:flex;height:100vh;"><div style="width:190px;background:#181a1f;border-right:1px solid #262930;padding:18px;"><div style="font-size:13px;font-weight:600;margin-bottom:14px;">OpenVetta</div><div style="height:10px;width:110px;background:#2a2e38;border-radius:5px;margin-bottom:10px;"></div><div style="height:10px;width:90px;background:#2a2e38;border-radius:5px;"></div></div><div style="flex:1;padding:26px;"><div style="font-size:18px;font-weight:600;margin-bottom:18px;">交互界面设计评审</div><div style="background:#1c1f26;border:1px solid #2b2f3a;border-radius:12px;padding:18px;margin-bottom:14px;height:110px;"></div><div style="background:#1c1f26;border:1px solid #2b2f3a;border-radius:12px;padding:18px;height:160px;"></div></div></body></html>`)
        } else if (p === '/approval') {
          res.end(`<!doctype html><html><body style="margin:0;background:linear-gradient(135deg,#dbeafe,#f8fafc 45%,#eff6ff);font-family:system-ui;display:flex;align-items:center;justify-content:center;height:100vh;"><div style="width:320px;background:#fff;border-radius:16px;padding:28px;box-shadow:0 20px 50px rgba(30,64,175,0.12);text-align:center;"><div style="font-size:16px;font-weight:700;color:#0f172a;margin-bottom:8px;">上线发布审批确认</div><div style="font-size:12px;color:#64748b;margin-bottom:18px;">请确认 StoryLoom 生产环境配置</div><div style="height:36px;border-radius:8px;background:#f1f5f9;margin-bottom:10px;"></div><div style="height:36px;border-radius:8px;background:#ef4444;color:#fff;line-height:36px;font-size:13px;font-weight:600;">确认审批</div></div></body></html>`)
        } else {
          res.end(`<!doctype html><html><body style="margin:0;background:#ffffff;color:#1e293b;font-family:system-ui;padding:32px;"><div style="max-width:720px;margin:0 auto;"><div style="font-size:24px;font-weight:700;margin-bottom:14px;">StoryLoom Batch Recovery Diagnosis</div><div style="height:12px;background:#e2e8f0;border-radius:6px;margin-bottom:12px;width:85%;"></div><div style="height:12px;background:#e2e8f0;border-radius:6px;margin-bottom:12px;width:92%;"></div><div style="height:140px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;margin-top:20px;"></div></div></body></html>`)
        }
      })
      await new Promise<void>((resolve) => demoSrv.listen(0, '127.0.0.1', () => resolve()))
      const addr = demoSrv.address()
      const port = typeof addr === 'object' && addr ? addr.port : 0

      // Space 1 -> dark search
      const s1 = browserManager.getStateSnapshot().activeSpaceId
      const t1 = browserManager.getStateSnapshot().activeTabId!
      browserManager.navigate(t1, `http://127.0.0.1:${port}/dark-search`)
      await new Promise((r) => setTimeout(r, 700))
      await browserManager.captureSpaceThumbnail(s1)

      // Space 2 -> dashboard
      const s2 = browserManager.createSpace({ name: 'Space', url: `http://127.0.0.1:${port}/dashboard`, activate: true })
      await new Promise((r) => setTimeout(r, 700))
      await browserManager.captureSpaceThumbnail(s2)

      // Space 3 -> review
      const s3 = browserManager.createSpace({ name: 'OpenVetta 交互界面设计评审', url: `http://127.0.0.1:${port}/review`, activate: true })
      await new Promise((r) => setTimeout(r, 700))
      await browserManager.captureSpaceThumbnail(s3)

      // Space 4 -> approval (Needs Attention!)
      const s4 = browserManager.createSpace({ name: 'StoryLoom 审批弹窗上线校对', url: `http://127.0.0.1:${port}/approval`, activate: true })
      await new Promise((r) => setTimeout(r, 700))
      await browserManager.captureSpaceThumbnail(s4)

      // Space 5 -> NewTab native liquid silk preview
      browserManager.createSpace({ name: 'Space', url: 'lucent://newtab', activate: true })
      await new Promise((r) => setTimeout(r, 300))

      // Space 6 -> docs
      const s6 = browserManager.createSpace({ name: 'StoryLoom batch recovery diagnosis', url: `http://127.0.0.1:${port}/docs`, activate: true })
      await new Promise((r) => setTimeout(r, 700))
      await browserManager.captureSpaceThumbnail(s6)

      // Mark Space 4 as Needs Attention and focus Space 2
      browserManager.setSpaceAttention(s4, true, '需要你处理')
      browserManager.switchSpace(s2, true)
      await new Promise((r) => setTimeout(r, 300))
      await browserManager.setSpacesOverview(true)
      await new Promise((r) => setTimeout(r, 700))

      const img = await browserManager.chromeView.webContents.capturePage()
      writeFileSync(capturePath, img.toPNG())
      console.log('[LUCENT_CAPTURE_SPACES]', capturePath, img.getSize())
      demoSrv.closeAllConnections?.()
      demoSrv.close()
      app.exit(0)
      return
    }

    if (process.env['LUCENT_CAPTURE_PASSWORDS'] === '1') {
      const s1 = browserManager.getStateSnapshot().activeSpaceId
      browserManager.vault.upsertEntry({
        origin: 'https://github.com',
        title: 'GitHub',
        username: 'dev@lucent.ai',
        password: 'Lucent#Strong!2026',
        totpSecret: 'JBSWY3DPEHPK3PXP',
        notes: '主力研发账号 · 已开启硬件 2FA'
      })
      browserManager.vault.upsertEntry({
        origin: 'https://console.aliyun.com',
        title: '阿里云工作台',
        username: 'ops@company.cn',
        password: 'Cloud@Prod!8891',
        totpSecret: 'MFRGGZDFMZTWQ2LK',
        spaceId: s1,
        notes: '仅工作空间隔离使用'
      })
      browserManager.vault.upsertEntry({
        origin: 'https://chat.deepseek.com',
        title: 'DeepSeek 开放平台',
        username: 'founder@lucent.ai',
        password: '123456',
        notes: '示例弱密码提醒'
      })
      browserManager.vault.upsertEntry({
        origin: 'https://platform.openai.com',
        title: 'OpenAI Platform',
        username: 'founder@lucent.ai',
        password: 'Lucent#Strong!2026',
        notes: '示例重复密码提醒'
      })

      const tabId = browserManager.getStateSnapshot().activeTabId!
      browserManager.navigate(tabId, 'lucent://passwords')
      await new Promise((r) => setTimeout(r, 900))
      const img = await browserManager.chromeView.webContents.capturePage()
      writeFileSync(capturePath, img.toPNG())
      console.log('[LUCENT_CAPTURE_PASSWORDS]', capturePath, img.getSize())
      app.exit(0)
      return
    }

    if (process.env['LUCENT_CAPTURE_AUTOFILL'] === '1') {
      const srv = createServer((_req, res) => {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
        res.end(`<!doctype html><html><head><title>欢迎回来 · 登录工作台</title></head><body style="margin:0;height:100vh;display:flex;align-items:center;justify-content:center;background:linear-gradient(135deg,#0f172a,#1e1b4b);font-family:system-ui,-apple-system,sans-serif;color:#f8fafc;"><div style="width:380px;padding:34px 32px;border-radius:20px;background:rgba(15,23,42,0.82);border:1px solid rgba(255,255,255,0.12);box-shadow:0 24px 60px rgba(0,0,0,0.5);"><h1 style="margin:0 0 6px;font-size:22px;font-weight:700;">欢迎回来</h1><p style="margin:0 0 24px;font-size:13px;color:#94a3b8;">登录您的账号以继续使用工作台</p><form id="loginForm" onsubmit="event.preventDefault()"><label style="display:block;font-size:12px;color:#cbd5e1;margin-bottom:6px;">邮箱或用户名</label><input id="u" type="text" placeholder="请输入您的邮箱或用户名" style="width:100%;box-sizing:border-box;height:40px;padding:0 12px;border-radius:10px;border:1px solid rgba(255,255,255,0.18);background:rgba(255,255,255,0.06);color:#fff;font-size:14px;outline:none;margin-bottom:16px;" /><label style="display:block;font-size:12px;color:#cbd5e1;margin-bottom:6px;">密码</label><input id="p" type="password" placeholder="请输入您的密码" style="width:100%;box-sizing:border-box;height:40px;padding:0 12px;border-radius:10px;border:1px solid rgba(255,255,255,0.18);background:rgba(255,255,255,0.06);color:#fff;font-size:14px;outline:none;margin-bottom:20px;" /><button type="submit" style="width:100%;height:40px;border-radius:10px;border:0;background:#6366f1;color:#fff;font-weight:600;font-size:14px;cursor:pointer;">登录</button></form></div></body></html>`)
      })
      await new Promise<void>((resolve) => srv.listen(0, '127.0.0.1', () => resolve()))
      const addr = srv.address()
      const port = typeof addr === 'object' && addr ? addr.port : 0
      const testOrigin = `http://127.0.0.1:${port}`
      const e1 = browserManager.vault.upsertEntry({
        origin: testOrigin,
        title: 'Lucent Workspace',
        username: 'admin@lucent.dev',
        password: 'Test#Password2026!',
        totpSecret: 'JBSWY3DPEHPK3PXP'
      })
      const e2 = browserManager.vault.upsertEntry({
        origin: testOrigin,
        title: 'Lucent Workspace',
        username: '799771344@qq.com',
        password: 'Second#Password2026!'
      })
      const tId = browserManager.createTab(`${testOrigin}/login`, true)
      await new Promise((r) => setTimeout(r, 900))
      const wc = browserManager.getTabWebContents(tId)!
      const inputRect = (await wc.executeJavaScript(`(() => {
        const el = document.getElementById('u');
        const r = el.getBoundingClientRect();
        return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) };
      })()`)) as { x: number; y: number }
      // Real mouse click on username input — triggers focusin + mousedown -> floating autofill dropdown!
      wc.sendInputEvent({ type: 'mouseDown', x: inputRect.x, y: inputRect.y, button: 'left', clickCount: 1 })
      wc.sendInputEvent({ type: 'mouseUp', x: inputRect.x, y: inputRect.y, button: 'left', clickCount: 1 })
      await new Promise((r) => setTimeout(r, 700))

      const chromeImg = await browserManager.chromeView.webContents.capturePage()
      const pageImg = await wc.capturePage()
      const overlayView = await browserManager.ensureOverlayView()
      const overlayBounds = overlayView.getBounds()
      const overlayImg = await overlayView.webContents.capturePage()
      const [winW, winH] = browserManager.window.getContentSize()
      // Composite chrome + page + bounded floating autofill dropdown at exact coordinates
      const pageBounds = browserManager.window.contentView.children
        .find((c) => 'webContents' in c && (c as { webContents: unknown }).webContents === wc)
        ?.getBounds() ?? { x: 12, y: 56, width: winW - 24, height: winH - 68 }
      const mergedDataUrl = (await browserManager.chromeView.webContents.executeJavaScript(`
        (async () => {
          const load = (src) => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });
          const [ch, pg, ov] = await Promise.all([
            load(${JSON.stringify(chromeImg.toDataURL())}),
            load(${JSON.stringify(pageImg.toDataURL())}),
            load(${JSON.stringify(overlayImg.toDataURL())})
          ]);
          const c = document.createElement('canvas');
          c.width = ${winW};
          c.height = ${winH};
          const ctx = c.getContext('2d');
          ctx.drawImage(ch, 0, 0, ${winW}, ${winH});
          ctx.drawImage(pg, ${pageBounds.x}, ${pageBounds.y}, ${pageBounds.width}, ${pageBounds.height});
          ctx.drawImage(ov, ${overlayBounds.x}, ${overlayBounds.y}, ${overlayBounds.width}, ${overlayBounds.height});
          return c.toDataURL('image/png');
        })()
      `)) as string
      writeFileSync(capturePath, Buffer.from(mergedDataUrl.replace(/^data:image\/png;base64,/, ''), 'base64'))

      // Now simulate clicking the first account in the dropdown and verify DOM values fill!
      if (e1) {
        browserManager.handleOverlayPopoverAction({ type: 'password-fill', id: e1.id, includeTotp: true })
      }
      await new Promise((r) => setTimeout(r, 350))
      const filled = (await wc.executeJavaScript(
        `({ u: document.getElementById('u').value, pLen: document.getElementById('p').value.length })`
      )) as { u: string; pLen: number }

      // Clean up temporary test entries & test tab without touching user's real session/vault!
      if (e1) browserManager.vault.deleteEntry(e1.id)
      if (e2) browserManager.vault.deleteEntry(e2.id)
      browserManager.closeTab(tId)

      const reportPath = process.env['LUCENT_CAPTURE_REPORT_PATH']
      if (reportPath) {
        writeFileSync(
          reportPath,
          JSON.stringify({ overlayBounds, filledUser: filled.u, filledPassOk: filled.pLen === 18 }, null, 2),
          'utf-8'
        )
      }
      srv.closeAllConnections?.()
      srv.close()
      app.exit(0)
      return
    }

    if (process.env['LUCENT_CAPTURE_CHROME_NATIVE'] === '1') {
      // Showcase Bookmarks Bar + Bookmarks Folders + Omnibox + Lock + Media + Extensions icons!
      browserManager.data.importBookmarksHtml(
        '<!DOCTYPE NETSCAPE-Bookmark-file-1><DL><p><DT><H3>研发常用</H3><DL><p><DT><A HREF="https://github.com">GitHub</A><DT><A HREF="https://react.dev">React 文档</A><DT><A HREF="https://typescriptlang.org">TypeScript</A></DL><p><DT><H3>AI 工具</H3><DL><p><DT><A HREF="https://chat.deepseek.com">DeepSeek</A><DT><A HREF="https://platform.openai.com">OpenAI</A></DL><p></DL><p>'
      )
      browserManager.broadcastBookmarks()
      browserManager.toggleBookmarksBar()
      const srv = createServer((_req, res) => {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
        res.end(`<!doctype html><html><head><title>Lucent Browser Workspace</title></head><body style="margin:0;font-family:system-ui;background:linear-gradient(135deg,#f8fafc,#eef2ff);height:100vh;display:flex;align-items:center;justify-content:center;color:#0f172a;"><div style="background:#fff;padding:32px 42px;border-radius:20px;box-shadow:0 20px 60px rgba(15,23,42,0.08);text-align:center;"><h1 style="margin:0 0 8px;font-size:24px;">Lucent Native Chrome Suite</h1><p style="margin:0;color:#64748b;font-size:14px;">常驻书签栏 · 地址栏智能联想 · 标签拖拽排序 · 站点权限锁 · 媒体画中画 · 扩展程序</p></div></body></html>`)
      })
      await new Promise<void>((resolve) => srv.listen(0, '127.0.0.1', () => resolve()))
      const addr = srv.address()
      const port = typeof addr === 'object' && addr ? addr.port : 0
      const t1 = browserManager.getStateSnapshot().activeTabId!
      browserManager.navigate(t1, `http://127.0.0.1:${port}/`)
      browserManager.createTab('lucent://extensions', false)
      browserManager.createTab('lucent://passwords', false)
      await new Promise((r) => setTimeout(r, 850))
      const img = await browserManager.chromeView.webContents.capturePage()
      writeFileSync(capturePath, img.toPNG())
      console.log('[LUCENT_CAPTURE_CHROME_NATIVE]', capturePath, img.getSize())
      srv.closeAllConnections?.()
      srv.close()
      app.exit(0)
      return
    }

    const captureOverlay = process.env['LUCENT_CAPTURE_OVERLAY']
    const capturePreset = process.env['LUCENT_CAPTURE_UI_PRESET']
    const origSettingsSnapshot = capturePreset ? browserManager.settings.get() : null
    if (capturePreset) {
      browserManager.handleOverlayPopoverAction({ type: 'ui-apply-preset', presetId: capturePreset })
    }
    if (captureOverlay === 'app-menu') {
      browserManager.showBrowserAppMenu()
    } else if (captureOverlay === 'bookmarks') {
      browserManager.showBookmarksPopover()
    } else if (captureOverlay === 'downloads') {
      browserManager.showDownloadsPopover()
    } else if (captureOverlay === 'studio') {
      browserManager.showStudioPopover()
    } else if (captureOverlay === 'context') {
      const firstId = browserManager.getStateSnapshot().tabs[0]?.id
      if (firstId) browserManager.showTabContextMenu(firstId, 240, 56)
    }
    // Allow backdrop & Framer Motion springs to settle
    await new Promise((r) => setTimeout(r, 1800))
    const reportPath = process.env['LUCENT_CAPTURE_REPORT_PATH']
    if (reportPath) {
      const snap = browserManager.getStateSnapshot()
      const cfg = browserManager.settings.get()
      writeFileSync(
        reportPath,
        JSON.stringify(
          {
            userData: app.getPath('userData'),
            appName: app.getName(),
            restoreSession: cfg.browser.restoreSession,
            showBookmarksBar: cfg.browser.showBookmarksBar,
            spaces: snap.spaces.map((s) => ({ id: s.id, name: s.name, tabCount: s.tabCount })),
            tabGroups: snap.allTabGroups.map((g) => ({
              id: g.id,
              name: g.name,
              color: g.color,
              collapsed: g.collapsed
            })),
            totalTabs: snap.allTabs.length,
            activeSpaceTabs: snap.tabs.length,
            hibernatedTabs: snap.allTabs.filter((t) => t.isHibernated).length,
            bookmarksCount: browserManager.data.listBookmarks().length,
            historyCount: browserManager.data.listHistory().length,
            vaultCount: browserManager.vault.listEntries().length,
            templatesCount: browserManager.listSessionTemplates().length
          },
          null,
          2
        ),
        'utf-8'
      )
    }
    if (captureOverlay === 'studio') {
      // Composite chromeView + overlayView so live TopBar + Studio Drawer appear together
      const chromeImg = await browserManager.chromeView.webContents.capturePage()
      const overlayView = await browserManager.ensureOverlayView()
      const overlayImg = await overlayView.webContents.capturePage()
      const size = chromeImg.getSize()
      const chromeUrl = chromeImg.toDataURL()
      const overlayUrl = overlayImg.toDataURL()
      const mergedDataUrl = (await browserManager.chromeView.webContents.executeJavaScript(`
        (async () => {
          const load = (src) => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });
          const [a, b] = await Promise.all([load(${JSON.stringify(chromeUrl)}), load(${JSON.stringify(overlayUrl)})]);
          const c = document.createElement('canvas');
          c.width = ${size.width};
          c.height = ${size.height};
          const ctx = c.getContext('2d');
          ctx.drawImage(a, 0, 0, c.width, c.height);
          ctx.drawImage(b, 0, 0, c.width, c.height);
          return c.toDataURL('image/png');
        })()
      `)) as string
      const base64 = mergedDataUrl.replace(/^data:image\/png;base64,/, '')
      writeFileSync(capturePath, Buffer.from(base64, 'base64'))
      console.log('[LUCENT_CAPTURE_COMPOSITE]', capturePath, size)
    } else {
      const targetView = captureOverlay
        ? await browserManager.ensureOverlayView()
        : browserManager.chromeView
      const img = await targetView.webContents.capturePage()
      writeFileSync(capturePath, img.toPNG())
      console.log('[LUCENT_CAPTURE]', capturePath, img.getSize())
    }
    if (origSettingsSnapshot) {
      // Restore user's original settings so capture never mutates real profile
      browserManager.settings.save(origSettingsSnapshot)
    }
    app.quit()
    return
  }

  if (process.env['LUCENT_MEM_PROFILE'] === '1') {
    const dump = (label: string): void => {
      const list = app.getAppMetrics().map((p) => ({
        pid: p.pid,
        type: p.type,
        name: p.name ?? '',
        wsMB: Math.round((p.memory?.workingSetSize ?? 0) / 1024),
        privMB: Math.round((p.memory?.privateBytes ?? 0) / 1024),
        cpu: Math.round((p.cpu?.percentCPUUsage ?? 0) * 10) / 10
      }))
      const sumWs = list.reduce((a, b) => a + b.wsMB, 0)
      const sumPriv = list.reduce((a, b) => a + b.privMB, 0)
      console.log(`[LUCENT_PROFILE ${label}] sumWs=${sumWs}MB sumPriv=${sumPriv}MB`, JSON.stringify(list))
    }

    await new Promise((r) => setTimeout(r, 1500))
    dump('NEWTAB_IDLE')

    browserManager.createTab('https://www.baidu.com/', true)
    await new Promise((r) => setTimeout(r, 3500))
    dump('AFTER_1_WEB_TAB')

    browserManager.showMemoryPopover()
    await new Promise((r) => setTimeout(r, 800))
    const memSnap = browserManager.getMemoryMetrics()
    console.log('[LUCENT_PROFILE METRICS_API]', JSON.stringify(memSnap))
    dump('WITH_POPOVER_OPEN')

    app.exit(0)
  }

  if (process.env['LUCENT_SMOKE_TEST'] === '1') {
    const dtSrv = createServer((_req, res) => {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
      res.end('<!doctype html><html><head><title>DevTools Test</title></head><body><h1>Hello Chromium DevTools</h1></body></html>')
    })
    await new Promise<void>((resolve) => dtSrv.listen(0, '127.0.0.1', () => resolve()))
    const dtAddr = dtSrv.address()
    const dtPort = typeof dtAddr === 'object' && dtAddr ? dtAddr.port : 0

    browserManager.createTab(`http://127.0.0.1:${dtPort}/`, true)
    await new Promise((r) => setTimeout(r, 500))
    browserManager.openDevTools()
    browserManager.showBrowserAppMenu()
    await new Promise((r) => setTimeout(r, 900))
    const dtWc = browserManager.getEmbeddedDevToolsWebContents()
    const dtUrl = dtWc && !dtWc.isDestroyed() ? dtWc.getURL() : ''
    const chromeCheck = (await browserManager.chromeView.webContents.executeJavaScript(
      `({ hasApi: typeof window.lucent?.openDevTools === 'function', hasBuiltInDevToolsPanel: document.body.innerText.includes('Chromium DevTools') || document.body.innerText.includes('当前为 Lucent 内置页面'), titleText: document.body.innerText.slice(0, 140) })`
    )) as { hasApi: boolean; hasBuiltInDevToolsPanel: boolean; titleText: string }
    const ov = await browserManager.ensureOverlayView()
    const overlayCheck = (await ov.webContents.executeJavaScript(
      `({ hasOverlayApi: typeof window.lucentOverlay?.selectContextMenuItem === 'function', hasAppMenu: document.body.innerText.includes('页面缩放') })`
    )) as { hasOverlayApi: boolean; hasAppMenu: boolean }
    const snapshotOpen = browserManager.getStateSnapshot()
    // Toggle closed again to verify pure native toggle sync
    browserManager.openDevTools()
    await new Promise((r) => setTimeout(r, 350))
    const snapshotClosed = browserManager.getStateSnapshot()
    console.log(
      '[LUCENT_SMOKE]',
      JSON.stringify({
        hasChromeApi: chromeCheck.hasApi,
        noBuiltInDevToolsPanel: !chromeCheck.hasBuiltInDevToolsPanel,
        nativeDevToolsLoaded: dtUrl.startsWith('devtools://'),
        nativeDevToolsUrl: dtUrl.slice(0, 48),
        hasOverlayApi: overlayCheck.hasOverlayApi,
        hasAppMenu: overlayCheck.hasAppMenu,
        devtoolsOpenAfterOpen: snapshotOpen.devtoolsOpen,
        devtoolsOpenAfterToggleClose: snapshotClosed.devtoolsOpen,
        tabsCount: snapshotOpen.tabs.length
      })
    )
    dtSrv.closeAllConnections?.()
    dtSrv.close()
    app.exit(0)
  }

  if (process.env['LUCENT_CDP_VERIFY'] === '1') {
    const srv = createServer((req, res) => {
      if (req.url?.startsWith('/api/test')) {
        let body = ''
        req.on('data', (c) => (body += String(c)))
        req.on('end', () => {
          res.writeHead(200, {
            'Content-Type': 'application/json',
            'X-Lucent-Server': 'verified-http',
            'Set-Cookie': 'lucent_sid=abc123; Path=/'
          })
          res.end(JSON.stringify({ ok: true, received: body, clientHdr: req.headers['x-lucent-client'] }))
        })
        return
      }
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Set-Cookie': 'page_visit=1; Path=/'
      })
      res.end(`<!doctype html><html><head><style>.primary{padding:12px 20px;margin:24px;background:#1d4ed8;color:#fff;}</style></head><body><section><div id="card"><button id="target-btn" class="primary">Inspect Me</button></div></section></body></html>`)
    })

    await new Promise<void>((resolve) => srv.listen(0, '127.0.0.1', () => resolve()))
    const addr = srv.address()
    const port = typeof addr === 'object' && addr ? addr.port : 0

    // 1. Navigate BEFORE opening DevTools to verify passive webRequest capture
    const tabId = browserManager.createTab(`http://127.0.0.1:${port}/`, true)
    await new Promise((r) => setTimeout(r, 900))
    const preSnap = browserManager.cdp.getDevToolsSnapshot(tabId)

    // 2. Open DevTools & trigger live HTTP POST with custom headers + JSON payload
    browserManager.setDevTools({ open: true, dock: 'right', tab: 'network' })
    await browserManager.cdp.enableDevTools(tabId)
    const wc = browserManager.getTabWebContents(tabId)!
    await wc.executeJavaScript(`
      fetch('/api/test?foo=bar&num=42', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Lucent-Client': 'hello-cdp' },
        body: JSON.stringify({ hello: 'lucent' })
      }).then(r => r.text())
    `)
    await new Promise((r) => setTimeout(r, 500))

    // 3. Test Element Inspect-at-Point on nested #target-btn
    const rect = (await wc.executeJavaScript(
      `(() => { const r = document.getElementById('target-btn').getBoundingClientRect(); return { x: Math.round(r.left + r.width/2), y: Math.round(r.top + r.height/2) }; })()`
    )) as { x: number; y: number }
    const inspectedId = await browserManager.cdp.inspectAtPoint(tabId, rect.x, rect.y)
    const details = inspectedId ? await browserManager.cdp.getNodeDetails(tabId, inspectedId) : null
    const searchRes = await browserManager.cdp.searchDom(tabId, '#target-btn')

    const postSnap = browserManager.cdp.getDevToolsSnapshot(tabId)
    const apiReq = postSnap.network.find((n) => n.url.includes('/api/test'))
    const apiBody = apiReq
      ? await browserManager.cdp.getNetworkResponseBody(tabId, apiReq.requestId)
      : null

    // 4. Test real HTTPS capture on a fast reachable HTTPS site
    let httpsReport: Record<string, unknown> | null = null
    try {
      const httpsTab = browserManager.createTab('https://www.baidu.com/', true)
      await new Promise((r) => setTimeout(r, 3200))
      const hs = browserManager.cdp.getDevToolsSnapshot(httpsTab)
      const docReq = hs.network.find((n) => n.url.startsWith('https://'))
      httpsReport = docReq
        ? {
            totalCaptured: hs.network.length,
            url: docReq.url,
            status: docReq.status,
            source: docReq.source,
            protocol: docReq.protocol,
            reqHdrCount: Object.keys(docReq.requestHeaders ?? {}).length,
            resHdrCount: Object.keys(docReq.responseHeaders ?? {}).length,
            tlsProtocol: docReq.securityDetails?.protocol ?? null,
            tlsIssuer: docReq.securityDetails?.issuer ?? null,
            hasTiming: Boolean(docReq.timing)
          }
        : { captured: hs.network.length }
    } catch {
      httpsReport = { skipped: true }
    }

    console.log(
      '[LUCENT_CDP_VERIFY]',
      JSON.stringify({
        preDevToolsCaptured: preSnap.network.length,
        preDocHeaders: Object.keys(preSnap.network[0]?.responseHeaders ?? {}).length,
        apiCaptured: Boolean(apiReq),
        apiReqHeadersCount: Object.keys(apiReq?.requestHeaders ?? {}).length,
        apiHasCustomReqHdr: Boolean(
          Object.entries(apiReq?.requestHeaders ?? {}).some(
            ([k, v]) => k.toLowerCase() === 'x-lucent-client' && v === 'hello-cdp'
          )
        ),
        apiHasCookieHdr: Boolean(
          Object.keys(apiReq?.requestHeaders ?? {}).some((k) => k.toLowerCase() === 'cookie')
        ),
        apiHasSetCookieRes: Boolean(
          Object.keys(apiReq?.responseHeaders ?? {}).some((k) => k.toLowerCase() === 'set-cookie')
        ),
        apiPostData: apiReq?.postData ?? null,
        apiBodyFormatted: apiBody?.formatted ?? false,
        apiBodySnippet: apiBody?.body?.slice(0, 80) ?? null,
        inspectedSelector: details?.selector ?? null,
        inspectedHasBoxModel: Boolean(details?.boxModel),
        inspectedRulesCount: details?.matchedRules.length ?? 0,
        domSearchFound: searchRes?.nodeId ? searchRes.total : 0,
        httpsReport
      })
    )
    srv.closeAllConnections?.()
    srv.close()
    app.exit(0)
  }

  if (process.env['LUCENT_MEM_BENCH'] === '1') {
    const srv = createServer((req, res) => {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
      res.end(
        `<!doctype html><html><head><title>Page ${req.url}</title></head><body><h1>Tab ${req.url}</h1><script>window.__buf = new Uint8Array(12 * 1024 * 1024); window.__buf.fill(7);</script></body></html>`
      )
    })
    await new Promise<void>((resolve) => srv.listen(0, '127.0.0.1', () => resolve()))
    const addr = srv.address()
    const port = typeof addr === 'object' && addr ? addr.port : 0

    // Open 10 distinct web tabs -> LRU Memory Saver (maxActiveTabs=6) should auto-hibernate oldest 4!
    const createdIds: string[] = []
    for (let i = 1; i <= 10; i++) {
      const id = browserManager.createTab(`http://127.0.0.1:${port}/tab-${i}`, true)
      createdIds.push(id)
      await new Promise((r) => setTimeout(r, 260))
    }
    await new Promise((r) => setTimeout(r, 700))
    const after10Tabs = browserManager.getMemoryMetrics()

    // Trigger One-Click Memory Boost -> hibernates remaining 5 background tabs!
    const boostRes = await browserManager.boostMemory()

    // Test instant wakeup on tab-1 (which was auto-hibernated!)
    browserManager.switchTab(createdIds[0])
    await new Promise((r) => setTimeout(r, 600))
    const wokeInfo = browserManager.getTabInfo(createdIds[0])

    console.log(
      '[LUCENT_MEM_BENCH]',
      JSON.stringify({
        after10Tabs: {
          totalMB: after10Tabs.totalMB,
          mainMB: after10Tabs.mainMB,
          gpuMB: after10Tabs.gpuMB,
          rendererMB: after10Tabs.rendererMB,
          liveWebTabs: after10Tabs.liveWebTabs,
          hibernatedTabs: after10Tabs.hibernatedTabs
        },
        afterBoost: {
          hibernatedByBoost: boostRes.hibernatedCount,
          freedMB: boostRes.freedMB,
          totalMB: boostRes.metrics.totalMB,
          liveWebTabs: boostRes.metrics.liveWebTabs,
          hibernatedTabs: boostRes.metrics.hibernatedTabs
        },
        wokeTab1Ok: Boolean(wokeInfo && !wokeInfo.isHibernated && wokeInfo.url.includes('/tab-1'))
      })
    )
    srv.closeAllConnections?.()
    srv.close()
    app.exit(0)
  }

  if (process.env['LUCENT_FEATURES_VERIFY'] === '1') {
    const srv = createServer((req, res) => {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
      if (req.url === '/article') {
        res.end(`<!doctype html><html><head><title>Electron 内存优化实践指南</title></head><body><article><h1>Electron 内存优化深度指南</h1><p>本文系统介绍如何通过按需惰性创建视图、禁用 BFCache、LRU 自动休眠与精准私有内存统计，将桌面浏览器单页内存占用降低一半以上。</p><p>借助独立的 WebContentsView 架构，我们还能原生实现零跨域限制的同屏双栏分屏与轻窗预览。</p></article></body></html>`)
      } else {
        res.end(`<!doctype html><html><head><title>对比参考页 ${req.url}</title></head><body><main><h1>参考页 ${req.url}</h1><p>用于测试原生分屏与轻窗预览功能。</p></main></body></html>`)
      }
    })
    await new Promise<void>((resolve) => srv.listen(0, '127.0.0.1', () => resolve()))
    const addr = srv.address()
    const port = typeof addr === 'object' && addr ? addr.port : 0
    const base = `http://127.0.0.1:${port}`

    // 1. AdBlock engine check
    const adBlocked = browserManager.adblock.shouldBlock({
      url: 'https://hm.baidu.com/hm.js?abc',
      resourceType: 'script',
      pageHost: 'example.com',
      enabled: true,
      allowlist: []
    })
    const adAllowedWhitelist = !browserManager.adblock.shouldBlock({
      url: 'https://hm.baidu.com/hm.js?abc',
      resourceType: 'script',
      pageHost: 'example.com',
      enabled: true,
      allowlist: ['example.com']
    })

    // 2. Isolated Space Container + Session Template & Hibernated Restore
    const tArticle = browserManager.createTab(`${base}/article`, true)
    const tSecond = browserManager.createTab(`${base}/second`, false)
    const isoSpaceId = browserManager.createSpace({
      name: '公司账号',
      url: `${base}/work`,
      activate: false,
      isolated: true
    })
    await new Promise((r) => setTimeout(r, 700))

    // 3. Immersive Reader Mode
    const readerOn = await browserManager.toggleReaderMode(tArticle)
    const hasReaderDom = (await browserManager
      .getTabWebContents(tArticle)!
      .executeJavaScript(`Boolean(document.getElementById('lucent-reader-root'))`)) as boolean
    const readerOff = !(await browserManager.toggleReaderMode(tArticle))

    // 4. Native Split View + Swap + Close
    browserManager.setSplitView({ tabId: tSecond })
    const splitSnap = browserManager.getStateSnapshot()
    const splitOk = splitSnap.splitTabId === tSecond
    browserManager.swapSplitView()
    const swapOk = browserManager.getStateSnapshot().activeTabId === tSecond
    browserManager.closeSplitView()

    // 5. Shift-Click Peek Preview + Promote
    browserManager.openPeek(`${base}/peek-page`)
    await new Promise((r) => setTimeout(r, 400))
    const peekOpened = browserManager.getStateSnapshot().peekUrl === `${base}/peek-page`
    browserManager.promotePeekToTab()
    const peekPromoted =
      browserManager.getStateSnapshot().peekUrl === null &&
      browserManager.getStateSnapshot().allTabs.some((t) => t.url === `${base}/peek-page`)

    // 6. Session Template Save + Hibernated Restore (background tabs -> 0 MB!)
    const tpl = browserManager.saveSessionTemplate('验收模板')
    const restoredOk = browserManager.applySessionTemplate(tpl.id)
    const postRestore = browserManager.getStateSnapshot()
    const restoredHibernatedCount = postRestore.allTabs.filter((t) => t.isHibernated).length

    // 7. Local Semantic History Memory
    const cfg = browserManager.settings.get()
    await browserManager.semanticMemory.indexPage(
      'https://hk.trip.com/hotel/lijiang',
      '丽江雪山观景民宿 · 日照金山大床房',
      '位于丽江束河古镇，推窗即见玉龙雪山与日照金山，配备戴森吹风机与地暖。',
      cfg
    )
    await browserManager.semanticMemory.indexPage(
      'https://docs.example.com/electron',
      'Electron 内存优化深度指南',
      '通过禁用 BFCache、LRU 后台标签休眠与 privateBytes 统计降低内存占用。',
      cfg
    )
    const semHits = await browserManager.semanticMemory.search('丽江看雪山的民宿', cfg, 5)
    const semanticTopOk =
      semHits.length > 0 && semHits[0].url.includes('lijiang') && (semHits[0].score ?? 0) >= 20

    // 8. Clip Notes CRUD
    const note = browserManager.data.createNote({
      title: '测试剪藏',
      content: '> 这是划词剪藏内容',
      sourceUrl: `${base}/article`
    })
    const notesAfterCreate = browserManager.data.listNotes().length
    browserManager.data.deleteNote(note.id)

    // 9. Chrome Preload APIs exposed
    const chromeApiCheck = (await browserManager.chromeView.webContents.executeJavaScript(`({
      split: typeof window.lucent?.setSplitView === 'function',
      peek: typeof window.lucent?.openPeek === 'function',
      tpl: typeof window.lucent?.saveSessionTemplate === 'function',
      adblock: typeof window.lucent?.toggleAdBlockForSite === 'function',
      reader: typeof window.lucent?.toggleReaderMode === 'function',
      translate: typeof window.lucent?.toggleBilingualTranslate === 'function',
      semantic: typeof window.lucent?.searchSemanticMemory === 'function',
      autopilot: typeof window.lucent?.startAutopilot === 'function',
      notes: typeof window.lucent?.createNote === 'function'
    })`)) as Record<string, boolean>

    const isoSpaceObj = postRestore.spaces.find((s) => s.id === isoSpaceId)
    console.log(
      '[LUCENT_FEATURES_VERIFY]',
      JSON.stringify({
        adBlocked,
        adAllowedWhitelist,
        isolatedSpaceRestored: Boolean(isoSpaceObj?.isolated),
        readerOn,
        hasReaderDom,
        readerOff,
        splitOk,
        swapOk,
        peekOpened,
        peekPromoted,
        templateSaved: tpl.tabCount >= 3,
        restoredOk,
        restoredHibernatedCount,
        semanticTopOk,
        semanticTopScore: semHits[0]?.score ?? 0,
        notesAfterCreate,
        allChromeApisOk: Object.values(chromeApiCheck).every(Boolean)
      })
    )
    srv.closeAllConnections?.()
    srv.close()
    app.exit(0)
  }

  // Dedicated End-to-End Verification for Encrypted Password Vault, Autofill, 2FA TOTP, Master Lock & CSV Import
  if (process.env['LUCENT_VAULT_VERIFY'] === '1') {
    const srv = createServer((_req, res) => {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
      res.end(`<!doctype html><html><head><title>Lucent Login Test</title></head><body>
        <form id="loginForm" onsubmit="event.preventDefault(); window.__submitted = true;">
          <input id="user" name="email" type="email" autocomplete="username" />
          <input id="pass" name="password" type="password" autocomplete="current-password" />
          <input id="otp" name="totp" type="text" autocomplete="one-time-code" />
          <button id="go" type="submit">登录</button>
        </form>
      </body></html>`)
    })
    await new Promise<void>((resolve) => srv.listen(0, '127.0.0.1', () => resolve()))
    const addr = srv.address()
    const port = typeof addr === 'object' && addr ? addr.port : 0
    const loginUrl = `http://127.0.0.1:${port}/login`

    // 1. Encrypt & store credential with 2FA TOTP, verify ZERO plaintext on disk!
    const secretPw = 'SuperSecret!Vault#9942'
    const secretTotp = 'JBSWY3DPEHPK3PXP'
    const created = browserManager.vault.upsertEntry({
      origin: loginUrl,
      title: 'Test Portal',
      username: 'alice@lucent.dev',
      password: secretPw,
      totpSecret: secretTotp
    })
    const diskText = readFileSync(join(app.getPath('userData'), 'lucent-vault.json'), 'utf-8')
    const zeroPlaintextOnDisk = !diskText.includes(secretPw) && !diskText.includes(secretTotp)
    const status1 = browserManager.vault.getStatus()
    const totpObj = created ? browserManager.vault.getTotpCode(created.id) : null
    const totpValid = Boolean(totpObj && /^\d{6}$/.test(totpObj.code) && totpObj.remainingSeconds >= 1)

    // 2. Open login page, verify match count & autofill (username + password + 2FA OTP) into real DOM inputs!
    const tabId = browserManager.getStateSnapshot().activeTabId!
    browserManager.navigate(tabId, loginUrl)
    await new Promise((r) => setTimeout(r, 850))
    const snapOnLogin = browserManager.getStateSnapshot()
    const tabMatches = snapOnLogin.tabs.find((t) => t.id === tabId)?.savedPasswordCount ?? 0
    const fillOk = created ? browserManager.fillPasswordIntoActiveTab(created.id, true) : false
    await new Promise((r) => setTimeout(r, 250))
    const wc = browserManager.getTabWebContents(tabId)!
    const filledDom = (await wc.executeJavaScript(`({
      u: document.getElementById('user').value,
      p: document.getElementById('pass').value,
      o: document.getElementById('otp').value
    })`)) as { u: string; p: string; o: string }
    const autofillDomOk =
      filledDom.u === 'alice@lucent.dev' &&
      filledDom.p === secretPw &&
      /^\d{6}$/.test(filledDom.o)

    // 3. Test form submission capture -> triggers Pending Save Prompt for a brand-new user!
    await wc.executeJavaScript(`(() => {
      const u = document.getElementById('user');
      const p = document.getElementById('pass');
      u.value = 'bob@lucent.dev';
      u.dispatchEvent(new Event('input', { bubbles: true }));
      p.value = 'NewUserPass#771';
      p.dispatchEvent(new Event('input', { bubbles: true }));
      document.getElementById('go').click();
    })()`)
    await new Promise((r) => setTimeout(r, 350))
    const pendingCaptured = Boolean(
      browserManager.getStateSnapshot().tabs.find((t) => t.id === tabId)?.hasPendingPasswordSave
    )

    // 4. Custom Protection Password Envelope Encryption (scrypt KEK + AES-256-GCM DEK), Lock / Rotate / Disable
    const setMasterOk = browserManager.vault.setMasterPassword('master-2026').ok
    const customBackend = browserManager.vault.getStatus().encryptionBackend
    const customDiskText = readFileSync(join(app.getPath('userData'), 'lucent-vault.json'), 'utf-8')
    const envelopeEncryptedOnDisk =
      customDiskText.includes('"wrappedDek"') &&
      customDiskText.includes('"vault:') &&
      !customDiskText.includes(secretPw)
    browserManager.vault.lock()
    const lockedHidesList = browserManager.vault.listEntries().length === 0
    const lockedBlocksReveal = browserManager.vault.revealSecret(created!.id) === null
    const wrongUnlockRejected = !browserManager.vault.unlock('wrong-pass').ok
    const rightUnlockOk = browserManager.vault.unlock('master-2026').ok
    const revealedAfterUnlock = browserManager.vault.revealSecret(created!.id)?.password === secretPw
    const rotateMasterOk = browserManager.vault.setMasterPassword('rotated-2026', 'master-2026').ok
    browserManager.vault.lock()
    const rotatedUnlockOk =
      browserManager.vault.unlock('rotated-2026').ok &&
      browserManager.vault.revealSecret(created!.id)?.password === secretPw
    const disableMasterOk =
      browserManager.vault.setMasterPassword('', 'rotated-2026').ok &&
      browserManager.vault.revealSecret(created!.id)?.password === secretPw

    // 5. Chrome / Edge CSV Import & Export
    const sampleCsv =
      'name,url,username,password,note\nGitHub,https://github.com,octocat,Gh#Pass!2026,Work\nNotion,https://notion.so,team@lucent.ai,123456,Note\n'
    const importRes = browserManager.vault.importFromCsv(sampleCsv)
    const exportedCsv = browserManager.vault.exportToCsv() || ''
    const csvRoundtripOk =
      importRes.imported === 2 &&
      exportedCsv.includes('octocat') &&
      exportedCsv.includes('Gh#Pass!2026')

    // 6. Chrome Preload Vault APIs exposed
    const preloadOk = (await browserManager.chromeView.webContents.executeJavaScript(
      `Boolean(
        typeof window.lucent?.vaultList === 'function' &&
        typeof window.lucent?.vaultUpsert === 'function' &&
        typeof window.lucent?.vaultGetTotpCode === 'function' &&
        typeof window.lucent?.vaultUnlock === 'function' &&
        typeof window.lucent?.vaultImportCsv === 'function' &&
        typeof window.lucent?.openPasswordsPopover === 'function'
      )`
    )) as boolean

    console.log(
      '[LUCENT_VAULT_VERIFY]',
      JSON.stringify({
        encryptionBackend: status1.encryptionBackend,
        customBackend,
        zeroPlaintextOnDisk,
        envelopeEncryptedOnDisk,
        totpValid,
        tabMatches,
        fillOk,
        autofillDomOk,
        pendingCaptured,
        setMasterOk,
        lockedHidesList,
        lockedBlocksReveal,
        wrongUnlockRejected,
        rightUnlockOk,
        revealedAfterUnlock,
        rotateMasterOk,
        rotatedUnlockOk,
        disableMasterOk,
        csvRoundtripOk,
        preloadOk
      })
    )
    srv.closeAllConnections?.()
    srv.close()
    app.exit(0)
  }

  // Comprehensive E2E Verification for ALL 12 Chrome Native Features
  if (process.env['LUCENT_CHROME_NATIVE_VERIFY'] === '1' && registry) {
    const srv = createServer((req, res) => {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
      if (req.url === '/incognito-only') {
        res.end('<!doctype html><html><head><title>Secret Incognito Page</title></head><body>Secret</body></html>')
        return
      }
      res.end(`<!doctype html><html><head><title>Lucent Form & Media Test</title></head><body>
        <form>
          <input id="f_name" name="fullname" autocomplete="name" />
          <input id="f_email" name="email" type="email" autocomplete="email" />
          <input id="f_phone" name="phone" type="tel" autocomplete="tel" />
          <input id="f_company" name="company" autocomplete="organization" />
          <input id="f_addr" name="address" autocomplete="street-address" />
        </form>
      </body></html>`)
    })
    await new Promise<void>((resolve) => srv.listen(0, '127.0.0.1', () => resolve()))
    const addr = srv.address()
    const port = typeof addr === 'object' && addr ? addr.port : 0
    const baseUrl = `http://127.0.0.1:${port}`

    // #4 Bookmarks HTML Import/Export + Folder Preservation + Persistent Bookmarks Bar
    const bmImport = registry.services.data.importBookmarksHtml(
      '<!DOCTYPE NETSCAPE-Bookmark-file-1><DL><p><DT><H3>前端研发</H3><DL><p><DT><A HREF="https://react.dev">React Docs</A><DT><A HREF="https://github.com/lucent">Lucent GitHub</A></DL><p></DL><p>'
    )
    const bmExport = registry.services.data.exportBookmarksHtml()
    const bookmarksHtmlOk =
      bmImport.imported === 2 &&
      bmImport.items.some((b) => b.folder === '前端研发' && b.url === 'https://react.dev') &&
      bmExport.includes('<H3>前端研发</H3>')
    const t1 = browserManager.getStateSnapshot().activeTabId!
    browserManager.navigate(t1, `${baseUrl}/form`)
    await new Promise((r) => setTimeout(r, 700))
    const pageYBeforeBar = browserManager.getTabWebContents(t1) ? browserManager.getStateSnapshot().showBookmarksBar : false
    const barEnabled = browserManager.toggleBookmarksBar()
    const bookmarksBarOk = !pageYBeforeBar && barEnabled && browserManager.getStateSnapshot().showBookmarksBar

    // #1 Omnibox Autocomplete (Bookmarks + Open Tabs + URL)
    const sug = await browserManager.getOmniboxSuggestions('react')
    const omniboxSuggestOk = sug.some((s) => s.kind === 'bookmark' && s.url === 'https://react.dev')

    // #2 Tab Drag Reorder + #5 Shortcuts (cycleTab / switchTabByIndex) + Detach to New Window
    const t2 = browserManager.createTab('lucent://bookmarks', false)
    const t3 = browserManager.createTab('lucent://extensions', false)
    browserManager.reorderTab(t3, t1, 'before')
    const orderAfterReorder = browserManager.getStateSnapshot().tabs.map((t) => t.id)
    const reorderOk = orderAfterReorder[0] === t3 && orderAfterReorder[1] === t1 && orderAfterReorder[2] === t2
    browserManager.switchTabByIndex(1)
    const switchIdx1Ok = browserManager.getStateSnapshot().activeTabId === t3
    browserManager.cycleTab(1)
    const cycleTabOk = browserManager.getStateSnapshot().activeTabId === t1
    await browserManager.detachTabToNewWindow(t2)
    const multiWindowOk = registry.getAll().length === 2

    // #3 Incognito Window (in-memory partition, zero history recorded!)
    const incWin = await registry.createWindow({
      incognito: true,
      initialUrl: `${baseUrl}/incognito-only`
    })
    await new Promise((r) => setTimeout(r, 700))
    const incognitoOk =
      incWin.isIncognito &&
      !registry.services.data.listHistory().some((h) => h.url.includes('/incognito-only'))
    incWin.window.close()

    // #6 Per-Origin Site Permissions Store
    registry.services.permissions.setDecision(baseUrl, 'camera', 'allow')
    registry.services.permissions.setDecision(baseUrl, 'notifications', 'block')
    const perms = registry.services.permissions.getForOrigin(baseUrl)
    const permissionsOk = perms.camera === 'allow' && perms.notifications === 'block' && perms.microphone === 'ask'

    // #7 View Source & PDF Generation
    browserManager.switchTab(t1)
    await new Promise((r) => setTimeout(r, 250))
    const wc1 = browserManager.getTabWebContents(t1)!
    const pdfBuf = await wc1.printToPDF({ printBackground: true })
    const pdfOk = pdfBuf.subarray(0, 5).toString('ascii') === '%PDF-'
    browserManager.viewPageSource(t1)
    const viewSourceOk = browserManager
      .getStateSnapshot()
      .tabs.some((t) => t.url.startsWith('view-source:'))

    // #9 General Form Autofill Profile into Real DOM Inputs
    browserManager.switchTab(t1)
    await new Promise((r) => setTimeout(r, 200))
    const prof = registry.services.autofill.upsert({
      label: '个人常用',
      fullName: '张三',
      email: 'zhangsan@lucent.ai',
      phone: '13800138000',
      company: 'Lucent Labs',
      address: '海淀区中关村软件园'
    })
    const autofillSent = browserManager.fillAutofillProfileIntoActiveTab(prof.id)
    await new Promise((r) => setTimeout(r, 250))
    const afDom = (await wc1.executeJavaScript(`({
      n: document.getElementById('f_name').value,
      e: document.getElementById('f_email').value,
      p: document.getElementById('f_phone').value,
      c: document.getElementById('f_company').value,
      a: document.getElementById('f_addr').value
    })`)) as { n: string; e: string; p: string; c: string; a: string }
    const autofillDomOk =
      autofillSent &&
      afDom.n === '张三' &&
      afDom.e === 'zhangsan@lucent.ai' &&
      afDom.p === '13800138000' &&
      afDom.c === 'Lucent Labs' &&
      afDom.a === '海淀区中关村软件园'

    // #10 Unpacked Chrome Extension Load / Popup URL / Toggle / Remove
    const extDir = join(app.getPath('userData'), 'tmp-test-ext')
    mkdirSync(extDir, { recursive: true })
    writeFileSync(
      join(extDir, 'manifest.json'),
      JSON.stringify({
        manifest_version: 3,
        name: 'Lucent Test Extension',
        version: '1.2.3',
        description: 'E2E unpacked extension test',
        action: { default_popup: 'popup.html' }
      })
    )
    writeFileSync(join(extDir, 'popup.html'), '<!doctype html><html><body>Hello Ext</body></html>')
    const extInstall = await registry.services.extensions.installFromDirectory(extDir)
    const extPopupUrl = extInstall.extension
      ? registry.services.extensions.getPopupUrl(extInstall.extension.id)
      : null
    const extToggleOff = extInstall.extension
      ? await registry.services.extensions.setEnabled(extInstall.extension.id, false)
      : []
    if (extInstall.extension) registry.services.extensions.remove(extInstall.extension.id)
    rmSync(extDir, { recursive: true, force: true })
    const extensionOk = Boolean(
      extInstall.ok &&
        extInstall.extension?.name === 'Lucent Test Extension' &&
        extPopupUrl?.startsWith('chrome-extension://') &&
        extToggleOff.some((e) => !e.enabled)
    )

    // #11 Independent Proxy Config Live Apply
    const curSettings = registry.services.settings.get()
    registry.services.settings.save({
      ...curSettings,
      proxy: { ...curSettings.proxy, mode: 'direct' }
    })
    browserManager.broadcastSettings()
    const proxyOk = registry.services.settings.get().proxy.mode === 'direct'

    // #8 & #12 Preload API surface check across all 12 features
    const preloadApisOk = (await browserManager.chromeView.webContents.executeJavaScript(
      `Boolean(
        typeof window.lucent?.getOmniboxSuggestions === 'function' &&
        typeof window.lucent?.reorderTab === 'function' &&
        typeof window.lucent?.detachTabToNewWindow === 'function' &&
        typeof window.lucent?.newWindow === 'function' &&
        typeof window.lucent?.newIncognitoWindow === 'function' &&
        typeof window.lucent?.toggleBookmarksBar === 'function' &&
        typeof window.lucent?.importBookmarksHtml === 'function' &&
        typeof window.lucent?.openSiteInfoPopover === 'function' &&
        typeof window.lucent?.savePageAs === 'function' &&
        typeof window.lucent?.exportPageToPdf === 'function' &&
        typeof window.lucent?.viewPageSource === 'function' &&
        typeof window.lucent?.openMediaPopover === 'function' &&
        typeof window.lucent?.togglePictureInPicture === 'function' &&
        typeof window.lucent?.autofillUpsert === 'function' &&
        typeof window.lucent?.extensionsInstallDialog === 'function' &&
        typeof window.lucent?.getDefaultBrowserStatus === 'function'
      )`
    )) as boolean

    console.log(
      '[LUCENT_CHROME_NATIVE_VERIFY]',
      JSON.stringify({
        omniboxSuggestOk,
        reorderOk,
        multiWindowOk,
        incognitoOk,
        bookmarksHtmlOk,
        bookmarksBarOk,
        switchIdx1Ok,
        cycleTabOk,
        permissionsOk,
        pdfOk,
        viewSourceOk,
        autofillDomOk,
        extensionOk,
        proxyOk,
        preloadApisOk
      })
    )
    srv.closeAllConnections?.()
    srv.close()
    app.exit(0)
  }

  if (process.env['LUCENT_MCP_VERIFY'] === '1') {
    const outPath = process.env['LUCENT_MCP_VERIFY_REPORT']
    const testPort = Number(process.env.LUCENT_MCP_VERIFY_PORT || 0)
    const report: Record<string, unknown> = {}
    const owner = browserManager
    const service = registry.mcp
    let demoSrv: ReturnType<typeof createServer> | null = null
    let passed = false
    try {
      demoSrv = createServer((req, res) => {
        if (req.url === '/export') {
          res.writeHead(200, { 'Content-Type': 'text/plain', 'Content-Disposition': 'attachment; filename="report.txt"' })
          res.end('Lucent file verification')
          return
        }
        if (req.url === '/api/info') {
          res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' })
          res.end(JSON.stringify({ ok: true, service: 'lucent-demo', items: ['alpha', 'beta'] }))
          return
        }
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
        res.end(`<!doctype html><html><head><title>Lucent MCP Test App</title></head><body style="font-family:system-ui;padding:32px;background:#f8fafc;">
        <h1 style="background:#23405d;color:#fff">Lucent MCP Lab</h1>
        <form id="f" onsubmit="event.preventDefault();window.submits=(window.submits||0)+1; document.getElementById('out').textContent = 'Hi ' + document.getElementById('u').value; fetch('/api/info').then(r=>r.json()).then(d=>{ console.log('API_OK', d.service); console.error('DEMO_ERR_CHECK'); document.getElementById('api').textContent = d.items.join(','); });">
          <label for="u">用户名</label>
          <input id="u" name="username" placeholder="输入用户名" />
          <label for="p">密码</label>
          <input id="p" type="password" value="SuperSecret999" />
          <button type="submit" id="go">立即提交</button>
        </form>
        <div id="out" role="status"></div>
        <div id="api"></div>
      </body></html>`)
      })
      await new Promise<void>((r) => demoSrv!.listen(0, '127.0.0.1', () => r()))
      const demoAddr = demoSrv.address()
      const demoPort = typeof demoAddr === 'object' && demoAddr ? demoAddr.port : 0
      const demoUrl = `http://127.0.0.1:${demoPort}/`

      // Background tabs need a compositor surface even on headless Windows desktops.
      owner.window.showInactive()
      owner.layoutViews()
      report.stdioColdStartAndChainOk = await verifyBridge(verificationDir!, service.getStatus(), demoUrl, async () => {
        await service.start(testPort)
        if (!service.getStatus().running) throw Error('MCP start failed')
      })
      const status = service.getStatus()
      report.cliScreenshotFileOk = await verifyCli(verificationDir!, status, demoUrl)
      report.autoDiscoveryOk = Boolean(report.cliScreenshotFileOk && report.stdioColdStartAndChainOk)
      const diagnostics = await service.diagnose()
      report.diagnostics = diagnostics.checks
      report.diagnosticsOk = diagnostics.ok
      const authHeaders = {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${status.token}`
      }
      let session = ''
      const callMcp = async (method: string, params?: Record<string, unknown>, id = 1) => {
        const resp = await fetch(`http://127.0.0.1:${status.port}/mcp`, {
          method: 'POST',
          headers: session ? { ...authHeaders, 'Mcp-Session-Id': session } : authHeaders,
          signal: AbortSignal.timeout(25_000),
          body: JSON.stringify({ jsonrpc: '2.0', id, method, params })
        })
        session = resp.headers.get('mcp-session-id') ?? session
        return (await resp.json()) as { result?: Record<string, unknown>; error?: unknown }
      }

      const activeSpaceBefore = browserManager.getStateSnapshot().activeSpaceId
      const initRes = await callMcp('initialize', { protocolVersion: '2025-03-26' }, 1)
      const toolsRes = await callMcp('tools/list', {}, 2)
      const toolsList = (toolsRes.result?.tools as Array<{ name: string }>) ?? []

      // 1. Create background AI Task Space without stealing focus
      const spaceRes = await callMcp(
        'tools/call',
        { name: 'lucent_use_or_create_task_space', arguments: { name: 'AI · MCP Verify', url: demoUrl } },
        3
      )
      const spacePayload = JSON.parse(
        ((spaceRes.result?.content as Array<{ text?: string }>)?.[0]?.text || '{}')
      ) as { spaceId: string; tabId: string }
      const activeSpaceAfter = browserManager.getStateSnapshot().activeSpaceId
      const focusPreserved = activeSpaceBefore === activeSpaceAfter && spacePayload.spaceId !== activeSpaceBefore

      // 2. Enable network/console early via lucent_network_logs + take @N semantic snapshot
      await callMcp(
        'tools/call',
        { name: 'lucent_network_logs', arguments: { tabId: spacePayload.tabId, enableXRay: true } },
        4
      )
      const snapRes = await callMcp(
        'tools/call',
        { name: 'lucent_snapshot', arguments: { tabId: spacePayload.tabId } },
        5
      )
      const snapText = ((snapRes.result?.content as Array<{ text?: string }>)?.[0]?.text || '')
      const passwordMasked = !snapText.includes('SuperSecret999') && snapText.includes('••••')
      const refs = Array.from(snapText.matchAll(/\[(@\d+)\]/g), match => match[1])
      const hasRefs = refs.length >= 3

      // 3. Fill + Click via @N refs
      await callMcp(
        'tools/call',
        { name: 'lucent_fill', arguments: { tabId: spacePayload.tabId, target: refs[0], value: 'LucentUser' } },
        6
      )
      await callMcp(
        'tools/call',
        { name: 'lucent_click', arguments: { tabId: spacePayload.tabId, target: refs[2] } },
        7
      )
      await callMcp(
        'tools/call',
        { name: 'lucent_wait_for', arguments: { tabId: spacePayload.tabId, text: 'alpha,beta', timeoutMs: 5000 } },
        8
      )

      // 4. Ego-Lite style batch script execution
      const scriptRes = await callMcp(
        'tools/call',
        {
          name: 'lucent_run_script',
          arguments: {
            tabId: spacePayload.tabId,
            code: 'return { out: lucent.text("#out"), api: lucent.text("#api") };'
          }
        },
        9
      )
      const scriptText = ((scriptRes.result?.content as Array<{ text?: string }>)?.[0]?.text || '')
      const scriptOk = scriptText.includes('Hi LucentUser') && scriptText.includes('alpha,beta')

      // 5. Background screenshot
      const shotRes = await callMcp(
        'tools/call',
        { name: 'lucent_screenshot', arguments: { tabId: spacePayload.tabId } },
        10
      )
      const imgBlock = (shotRes.result?.content as Array<{ type: string; data?: string }>)?.find(
        (c) => c.type === 'image'
      )
      const screenshotOk = Boolean(imgBlock?.data && inspectJpeg(Buffer.from(imgBlock.data, 'base64')))
      report.realImageValid = screenshotOk
      const meta = shotRes.result?.structuredContent as { viewport?: { hudHidden?: boolean } }
      report.hudFreeScreenshot = screenshotOk && meta?.viewport?.hudHidden === true

      // 6. Console + X-Ray Network logs
      const consoleRes = await callMcp(
        'tools/call',
        { name: 'lucent_console_logs', arguments: { tabId: spacePayload.tabId, level: 'all' } },
        11
      )
      const consoleText = ((consoleRes.result?.content as Array<{ text?: string }>)?.[0]?.text || '')
      const consoleOk = consoleText.includes('API_OK') && consoleText.includes('DEMO_ERR_CHECK')

      const netRes = await callMcp(
        'tools/call',
        { name: 'lucent_network_logs', arguments: { tabId: spacePayload.tabId, urlPattern: '/api/info' } },
        12
      )
      const netText = ((netRes.result?.content as Array<{ text?: string }>)?.[0]?.text || '')
      const netParsed = JSON.parse(netText || '{}') as {
        requests?: Array<{ requestId: string; url: string }>
      }
      const apiReqId = netParsed.requests?.[0]?.requestId || ''
      const bodyRes = apiReqId
        ? await callMcp(
            'tools/call',
            { name: 'lucent_network_logs', arguments: { tabId: spacePayload.tabId, requestId: apiReqId } },
            121
          )
        : null
      const bodyText = ((bodyRes?.result?.content as Array<{ text?: string }>)?.[0]?.text || '')
      const networkOk = netText.includes('/api/info') && bodyText.includes('lucent-demo')

      const { tabId, spaceId } = spacePayload
      const wc = owner.getTabWebContents(tabId)
      if (!wc) throw Error('Missing verification tab')
      const count = () => wc.executeJavaScript('window.submits')
      const click = () => callMcp('tools/call', { name: 'lucent_click', arguments: { tabId, target: '#go', nativeMouse: true } })
      if (await count() !== 1) throw Error('DOM click count')
      await wc.executeJavaScript('document.querySelector("#go").before(document.createElement("button"))')
      await callMcp('tools/call', { name: 'lucent_snapshot', arguments: { tabId } })
      const stale = await callMcp('tools/call', { name: 'lucent_click', arguments: { tabId, target: refs[2] } })
      report.staleReferenceRejected = stale.result?.isError === true && await count() === 1
      await wc.executeJavaScript('document.querySelector("#go").previousElementSibling.remove()')
      await wc.executeJavaScript('window.submits=0')
      const native = await click()
      report.noDuplicateClick = !native.result?.isError && await count() === 1
      Object.assign(report, await verifyIsolation(registry, demoUrl))

      // 7. Human-in-the-loop attention beacon
      await callMcp(
        'tools/call',
        {
          name: 'lucent_request_human_attention',
          arguments: { spaceId: spacePayload.spaceId, label: '请扫码确认', message: '验证提醒' }
        },
        13
      )
      const spAfterAttention = browserManager.getSpaceInfoById(spacePayload.spaceId)
      const attentionOk = Boolean(spAfterAttention?.needsAttention && spAfterAttention.attentionLabel === '请扫码确认')
      report.productUiOk = await verifyChrome(owner, demoUrl, process.env.LUCENT_MCP_VERIFY_UI_DIR)
      const paused = await click()
      report.pausedClickBlocked = paused.result?.isError === true && await count() === 1
      owner.handleAgentControlAction(spaceId, 'handback')
      const resumed = await click()
      const submits = await count()
      report.handbackClickAccepted = Boolean(resumed.result && !resumed.result.isError)
      report.handbackSubmittedOnce = submits === 2
      if (!report.handbackClickAccepted) {
        const content = resumed.result?.content as Array<{ text?: string }> | undefined
        report.handbackFailure = content?.[0]?.text?.match(/\b[A-Z][A-Z_]{3,}\b/)?.[0] ?? 'UNCLASSIFIED'
      }
      owner.handleAgentControlAction(spaceId, 'stop')
      const stopped = await click()
      report.stoppedClickBlocked = stopped.result?.isError === true && await count() === 2
      report.takeoverPauseAndStopOk = report.pausedClickBlocked && report.handbackClickAccepted &&
        report.handbackSubmittedOnce && report.stoppedClickBlocked

      // 8. Unauthorized request blocked
      const unauthResp = await fetch(`http://127.0.0.1:${status.port}/mcp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 99, method: 'tools/list' })
      })
      const authGuardOk = unauthResp.status === 401

      // 9. Complete & clean up AI Task Space
      await callMcp(
        'tools/call',
        { name: 'lucent_complete_task_space', arguments: { spaceId: spacePayload.spaceId } },
        14
      )
      report.aiFilesOk = await verifyFiles(registry, demoUrl, process.env.LUCENT_MCP_VERIFY_UI_DIR)
      const cleanedUp = !owner.listAiTaskSpaceIds().length
      Object.assign(report, {
        running: status.running,
        initOk: Boolean(initRes.result?.protocolVersion),
        toolCount: toolsList.length,
        focusPreserved,
        passwordMasked,
        hasRefs,
        scriptOk,
        screenshotOk,
        screenshotBytes: imgBlock?.data ? Math.round((imgBlock.data.length * 3) / 4) : 0,
        consoleOk,
        networkOk,
        stdioBridgeOk: report.stdioColdStartAndChainOk,
        cliRunnerOk: report.cliScreenshotFileOk,
        attentionOk,
        authGuardOk,
        cleanedUp
      })
      passed = toolsList.length >= 32 && Object.values(report).every(value => value !== false && value != null)
    } catch (err) {
      report.fatalError = err instanceof Error ? err.message : String(err)
    } finally {
      try {
        await service.stop()
        demoSrv?.closeAllConnections()
        if (demoSrv?.listening) {
          await new Promise<void>((resolve, reject) => demoSrv!.close(error => error ? reject(error) : resolve()))
        }
        const leaked = owner.listAiTaskSpaceIds()
        for (const id of leaked) owner.closeSpace(id)
        if (leaked.length) throw Error('Verification spaces required emergency cleanup')
        if (owner.listAiTaskSpaceIds().length || service.getStatus().running) throw Error('验证服务未清理')
        if (verificationDir) rmSync(join(verificationDir, 'cli.jpg'), { force: true })
      } catch (error) {
        report.cleanedUp = false
        report.cleanupError = String(error)
        passed = false
      }
      if (outPath) writeFileSync(outPath, JSON.stringify(report, null, 2))
      console.log('[LUCENT_MCP_VERIFY]', JSON.stringify(report))
      app.exit(passed ? 0 : 1)
    }
  }
}

app.on('open-url', (event, url) => {
  event.preventDefault()
  if (!url || !/^https?:\/\//i.test(url)) return
  if (registry) {
    void registry.openExternalUrl(url)
  } else {
    pendingOpenUrl = url
  }
})

app.whenReady().then(() => {
  void detectGraphicsCapability()
  bootstrap().catch((err) => {
    console.error('[LUCENT] bootstrap error:', err)
    if (verificationDir) app.exit(1)
  })

  app.on('activate', () => {
    if (registry && registry.getAll().length === 0) {
      void registry.createWindow()
    } else if (!browserManager) {
      void bootstrap()
    }
  })
})

app.on('before-quit', () => {
  if (!isQuitting) {
    quitApplicationCleanly()
  }
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    quitApplicationCleanly()
  }
})
