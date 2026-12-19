import { captureChrome } from './chrome-capture'
import { app } from 'electron'
import { mkdirSync, mkdtempSync, unlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { BrowserManager } from '@main/window/browser-manager'
import { setTimeout as wait } from 'node:timers/promises'

export async function verifyChrome(owner: BrowserManager, fixture: string, output?: string): Promise<boolean> {
  const chrome = owner.chromeView.webContents
  const run = (code: string) => chrome.executeJavaScript(code, true)
  const ensure = async (condition: string, label: string) => {
    for (let i = 0; i < 40; i++) {
      if (await run(condition)) return
      await wait(100)
    }
    throw new Error('UI check failed: ' + label)
  }
  const capture = async (name: string) => {
    await wait(1000)
    await run('Promise.race([new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true)))), new Promise(resolve => setTimeout(resolve, 1200))])')
    const image = await captureChrome(chrome)
    if (image.isEmpty()) throw new Error('Empty chrome: ' + name)
    if (output) {
      mkdirSync(output, { recursive: true })
      writeFileSync(join(output, name + '.png'), image.toPNG())
    }
  }
  const setTheme = async (dark: boolean) => {
    owner.settings.save({ ...owner.settings.get(), theme: dark ? 'graphite' : 'alabaster' })
    owner.broadcastSettings()
    await ensure('document.documentElement.dataset.themeMode === "' + (dark ? 'dark' : 'light') + '"', 'theme')
  }
  owner.window.setContentSize(1280, 800)
  owner.window.showInactive()
  owner.layoutViews()
  const pill = `document.querySelector('button[aria-label^="AI 任务"]')`
  await ensure(pill + ' != null', 'task pill')
  await run(pill + '.click()')
  await ensure('document.body.innerText.includes("任务记录") && document.body.innerText.includes("交还给 Agent")', 'task center')
  for (const dark of [true, false]) {
    await setTheme(dark)
    await capture('browser-ai-tasks-' + (dark ? 'dark' : 'light'))
  }
  owner.setSidebar(false)
  const settings = owner.createTab('lucent://settings#settings-mcp', true)
    await ensure('document.body.innerText.includes("连接诊断中心") && document.body.innerText.includes("7 / 7") && document.body.innerText.includes("复制诊断报告")', 'diagnostics')
  for (const dark of [false, true]) {
    await setTheme(dark)
    await capture('settings-mcp-diagnostics-' + (dark ? 'dark' : 'light'))
  }
  owner.window.setContentSize(980, 720)
  await ensure('innerWidth <= 1080 && ' + pill + '.getBoundingClientRect().right <= innerWidth', 'narrow controls')
  owner.showBrowserAppMenu()
  const menu = await owner.ensureOverlayView()
  await wait(650)
  const menuText = await menu.webContents.executeJavaScript('document.body.innerText')
  if (!menuText.includes('MCP 连接诊断中心') || !menuText.includes('工具箱与分屏平铺')) throw Error('Narrow menu')
  if (output) {
    const base = await captureChrome(chrome)
    const overlay = await captureChrome(menu.webContents)
    const composite = await run(`(async () => {
      const canvas = document.createElement('canvas')
      const ctx = canvas.getContext('2d')
      canvas.width = innerWidth
      canvas.height = innerHeight
      for (const source of ['${base.toDataURL()}', '${overlay.toDataURL()}']) {
        const image = new Image()
        image.src = source
        await image.decode()
        ctx.drawImage(image, 0, 0, innerWidth, innerHeight)
      }
      return canvas.toDataURL().split(',')[1]
    })()`)
    writeFileSync(join(output, 'browser-narrow-collapsed-dark.png'), Buffer.from(composite, 'base64'))
  }
  owner.hideOverlay()
  const first = owner.createTab(fixture, true)
  const second = owner.createTab(fixture, false)
  try {
    owner.setTileLayout({ mode: '2-col', tabIds: [first, second] })
    owner.utility.show('Lucent · 分屏验证')
    const topControls = () => {
      const top = owner.window.contentView.children.at(-1)
      const wc = top && 'webContents' in top ? top.webContents as Electron.WebContents : undefined
      return wc && owner.utility.owns(wc) ? wc : undefined
    }
    let controls: Electron.WebContents | undefined
    for (let i = 0; i < 50; i++) {
      const current = topControls()
      const visible = await current?.executeJavaScript('document.body.innerText')
      if (visible?.includes('分屏验证') && visible.includes('互换')) {
        controls = current
        break
      }
      await wait(50)
    }
    if (!controls) throw Error(topControls() ? 'Missing overlay' : 'Native controls obscured')
    owner.setTileLayout({ mode: '2-col', tabIds: [first, second] })
    if (topControls() !== controls) throw Error('Native controls obscured after page remount')
    await controls.executeJavaScript('Array.from(document.querySelectorAll("button")).at(-1).click()')
    for (let i = 0; i < 40 && owner.utilityLayout().tiled; i++) await wait(50)
    if (owner.utilityLayout().tiled) throw Error('Tile exit failed')
  } finally {
    owner.utility.show('')
    owner.closeTab(second)
    owner.closeTab(first)
    owner.closeTab(settings)
  }
  await verifyInbox(owner, run, ensure, setTheme)
  return true
}

async function verifyInbox(
  owner: BrowserManager,
  run: (code: string) => Promise<unknown>,
  ensure: (condition: string, label: string) => Promise<void>,
  setTheme: (dark: boolean) => Promise<void>
): Promise<void> {
  if (process.env.LUCENT_MCP_VERIFY !== '1') throw Error('Expected isolated verification mode')
  const sync = owner.cloudSync
  const previous = sync.getConfig()
  const folderPath = mkdtempSync(join(app.getPath('temp'), 'sync-'))
  const inbox = join(folderPath, 'handoff', previous.deviceId)
  mkdirSync(inbox, { recursive: true })
  const unreadable = join(inbox, 'example.enc.json')
  writeFileSync(unreadable, '{}')
  const tab = owner.createTab('lucent://settings#settings-account', true)
  try {
    sync.saveConfig({
      backend: 'folder', folderPath, passphrase: 'fixture', autoReceiveHandoff: true,
      syncTabsAndDevices: false, syncSettings: false, autoSync: false
    })
    const outcome = await sync.syncNow({ silent: true })
    if (!outcome.partial || outcome.ok) throw Error('Missing partial sync result')
    const retry = 'Array.from(document.querySelectorAll("button")).find(b => b.innerText === "重试收件")'
    for (const dark of [false, true]) {
      owner.window.setContentSize(dark ? 980 : 1280, dark ? 720 : 800)
      await setTheme(dark)
      await ensure('document.body.innerText.includes("部分成功") && !!(' + retry + ')', 'inbox warning')
      await run('(' + retry + ').scrollIntoView({block:"center"})')
      await ensure('(' + retry + ').getBoundingClientRect().right <= innerWidth', 'inbox retry layout')
    }
    unlinkSync(unreadable)
    await run('(' + retry + ').click()')
    await ensure('!(' + retry + ') && !document.body.innerText.includes("部分成功")', 'inbox recovery')
  } finally {
    owner.closeTab(tab)
    sync.saveConfig(previous)
  }
}
