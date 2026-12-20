import { once } from 'node:events'
import { createServer, type ServerResponse } from 'node:http'
import { join } from 'node:path'
import { writeFileSync } from 'node:fs'
import { setTimeout as wait } from 'node:timers/promises'
import type { WebContents } from 'electron'
import type { BrowserManager } from '../window/browser-manager'
import { captureChrome } from './chrome-capture'

async function expect(wc: WebContents, expression: string, name: string) {
  for (let i = 0; i < 65; i++) {
    if (await wc.executeJavaScript(expression, true)) return
    await wait(45)
  }
  throw Error('Experience check failed: ' + name)
}

async function shot(wc: WebContents, directory: string, name: string) {
  await captureChrome(wc)
  await wait(380)
  await captureChrome(wc)
  await wait(80)
  writeFileSync(join(directory, name + '.png'), (await captureChrome(wc)).toPNG())
}

async function checkReading(owner: BrowserManager, tab: string, directory: string) {
  const chrome = owner.chromeView.webContents
  const page = owner.getTabWebContents(tab)!
  const overlay = (await owner.ensureOverlayView()).webContents
  owner.showBrowserAppMenu()
  await expect(overlay, 'document.body.innerText.includes("本站沉浸阅读")', 'reading switch')
  await shot(overlay, directory, 'menu')
  await overlay.executeJavaScript('document.querySelector("[role=switch]").click()')
  await expect(chrome, '!!document.querySelector(".recall-header")', 'collapse')
  const view = owner.window.contentView.children.find(v => 'webContents' in v && v.webContents === page)
  if (!view?.getVisible() || view.getBounds().y !== 27) throw Error('Reading viewport mismatch')
  await chrome.executeJavaScript('document.querySelector(".recall-header").click()')
  await expect(chrome, '!document.querySelector(".recall-header")', 'reveal')
  // The verification window is hidden. Allow Chromium to dispatch frame-bound scroll events.
  page.setBackgroundThrottling(false)
  await page.executeJavaScript('window.scrollTo(0, 600)')
  await expect(page, 'window.scrollY >= 500', 'page moved')
  await expect(chrome, '!!document.querySelector(".recall-header")', 'scroll down')
  await page.executeJavaScript('window.scrollTo(0, 0)')
  await expect(chrome, '!document.querySelector(".recall-header")', 'scroll up')
  owner.toggleImmersive('127.0.0.1')
  const items = await owner.getOmniboxSuggestions('1280 × 0.85')
  owner.showOmniboxSuggest('1280 × 0.85', { x: 380, y: 50, width: 420 }, items, 0)
  await expect(overlay, 'document.body.innerText.includes("1088")', 'calculator')
  await shot(overlay, directory, 'calculator')
  owner.hideOverlay()
}

async function checkHome(owner: BrowserManager, directory: string) {
  const chrome = owner.chromeView.webContents
  const overlay = (await owner.ensureOverlayView()).webContents
  owner.showStudioPopover()
  await expect(overlay, 'document.body.innerText.includes("组件拼装")', 'studio')
  await overlay.executeJavaScript('[...document.querySelectorAll("button")].find(b => b.textContent === "组件拼装").click()')
  await expect(overlay, 'document.body.innerText.includes("网页融色")', 'studio controls')
  await shot(overlay, directory, 'studio')
  await overlay.executeJavaScript('[...document.querySelectorAll("button")].find(b => b.textContent === "待办").click()')
  await expect(chrome, 'document.body.innerText.includes("待办")', 'task enabled')
  owner.hideOverlay()
  await chrome.executeJavaScript(
    '[...document.querySelectorAll(".home-chip")].find(b => b.textContent.includes("待办")).click()')
  await expect(chrome, '!!document.querySelector(".home-popover input")', 'planner opened')
  await chrome.executeJavaScript('document.querySelector(".home-popover input").value="Test task";' +
    'document.querySelector(".home-popover form").requestSubmit()')
  await expect(chrome, 'document.body.innerText.includes("Test task")', 'task saved')
  await chrome.executeJavaScript('document.querySelector("[aria-label=完成待办]").click()')
  await expect(chrome, '!document.body.innerText.includes("Test task")', 'task completed')
  await chrome.executeJavaScript('document.body.dispatchEvent(new PointerEvent("pointerdown",{bubbles:true}))')
  await chrome.executeJavaScript(
    'document.querySelector("[data-dock-item=github] button").dispatchEvent(new MouseEvent("contextmenu", {bubbles:true}))')
  await expect(chrome, '!!document.querySelector("[data-dock-item=github] .lucide-pin")', 'pin')
  await chrome.executeJavaScript(`(() => {
    const transfer = new DataTransfer()
    const drag = (id, type) => document.querySelector('[data-dock-item=' + id + ']').dispatchEvent(
      new DragEvent(type, { dataTransfer: transfer, bubbles: true, cancelable: true }))
    drag('explore', 'dragstart')
    drag('zhihu', 'drop')
  })()`)
  await expect(chrome, 'Array.from(document.querySelectorAll("[data-dock-item]"), n => n.dataset.dockItem)' +
    '.slice(0,4).join() === "github,bilibili,zhihu,explore"', 'sort around pinned items')
  await shot(chrome, directory, 'home-tools')
  await chrome.executeJavaScript('localStorage.removeItem("lucent.dock.order"); window.dispatchEvent(new Event("storage"))')
}

export async function checkFrames(owner: BrowserManager, directory: string) {
  if (process.env.LUCENT_MCP_VERIFY !== '1') throw Error('Isolation required')
  const chrome = owner.chromeView.webContents
  const original = owner.getStateSnapshot().activeTabId
  chrome.setBackgroundThrottling(false)
  owner.window.setContentSize(1100, 760)
  const ids = Array.from({ length: 48 }, () => owner.createTab('lucent://history', false))
  try {
    owner.window.showInactive()
    owner.layoutViews()
    await expect(chrome, '!!document.querySelector(".workspace-header")', 'frame sampler header')
    await wait(500)
    const metrics = await chrome.executeJavaScript(`(async () => {
      let step = 0
      return Promise.race([
      new Promise((_, reject) => setTimeout(() => reject(Error('Frame sampler timed out at ' + step + ' hidden=' + document.hidden)), 8500)),
      (async () => {
      const samples = []
      const latencies = []
      let previous = await new Promise(requestAnimationFrame)
      const ids = ${JSON.stringify(ids)}
      for (let i = 0; i < 60; i++) {
        step = i + 1
        const start = performance.now()
        if (i % 5 === 0) await window.lucent.switchTab(ids[i / 5])
        const next = await new Promise(requestAnimationFrame)
        samples.push(next - previous)
        if (i % 5 === 0) latencies.push(performance.now() - start)
        previous = next
      }
      const elapsed = samples.reduce((n, v) => n + v, 0)
      const median = samples.sort((a,b) => a-b)[30]
      return { tabs: ids.length, frames: samples.length, fps: Math.round(60000 / elapsed), median,
        longIntervals: samples.filter(v => v > 1.5 * median).length,
        switchToNextFrameMs: latencies.map(Math.round) }
    })()])})()`)
    writeFileSync(join(directory, 'frame-sample.json'), JSON.stringify(metrics, null, 2))
  } finally {
    if (original) owner.switchTab(original)
    for (const id of ids.reverse()) owner.closeTab(id)
    owner.window.hide()
  }
}

export async function verifyExperience(owner: BrowserManager, directory: string) {
  if (process.env.LUCENT_MCP_VERIFY !== '1') throw Error('Isolation required')
  let answer: 'ready' | 'pending' | 'error' = 'ready'
  let requests = 0
  let pending: ServerResponse | undefined
  const server = createServer((req, res) => {
    if (req.url !== '/book') return res.writeHead(204).end()
    requests++
    if (answer === 'error') return res.destroy()
    if (answer === 'pending') {
      pending = res
      return
    }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' })
    res.end('<meta name="theme-color" content="#26bfa9"><title>沿海列车</title>' +
      '<main style="padding:80px;height:2200px;background:linear-gradient(#73ded4,#172954)"><h1>沿海列车</h1></main>')
  })
  const initial = owner.settings.get()
  const chrome = owner.chromeView.webContents
  const [width, height] = owner.window.getContentSize()
  server.listen(0, '127.0.0.1')
  try {
    await once(server, 'listening', { signal: AbortSignal.timeout(5000) })
    const host = server.address()
    if (!host || typeof host === 'string') throw Error('Missing address')
    owner.window.setContentSize(1100, 760)
    owner.settings.save({ ...initial, theme: 'graphite' })
    owner.broadcastSettings(false)
    const tab = owner.createTab('http://127.0.0.1:' + host.port + '/book', true)
    await owner.waitForTabLoad(tab, 5000)
    await checkReading(owner, tab, directory)
    await verifyRecovery(owner, directory, tab, () => requests, state => {
      answer = state
      if (state === 'error') pending?.destroy()
    })
    await checkHome(owner, directory)
    await expect(chrome, '!!document.querySelector(".isle-search")', 'return home')
  } finally {
    server.close()
    server.closeAllConnections()
    owner.window.setContentSize(width, height)
    owner.settings.save(initial)
    owner.broadcastSettings(false)
  }
}

async function verifyRecovery(owner: BrowserManager, directory: string, tab: string, count: () => number,
  respond: (stage: 'ready' | 'pending' | 'error') => void) {
  const chrome = owner.chromeView.webContents
  const overlay = (await owner.ensureOverlayView()).webContents
  if (!owner.getTabInfo(tab)?.siteColor) throw Error('Missing site tint')
  await owner.captureTabThumbnail(tab)
  const home = owner.createTab('lucent://newtab', true)
  if (!owner.batchHibernateTabs([tab])) throw Error('Sleep failed')
  const before = count()
  await chrome.executeJavaScript(`window.lucent.previewTab({id:'${tab}', x:300, y:56})`)
  await expect(overlay, 'document.body.innerText.includes("已休眠") && !!document.querySelector(".tab-preview img")', 'cache preview')
  await shot(overlay, directory, 'preview')
  if (count() !== before || owner.getTabWebContents(tab)) throw Error('Preview woke a page')
  respond('pending')
  owner.switchTab(tab)
  await expect(chrome, '!!document.querySelector(".page-cover img")', 'resume with preview')
  await shot(chrome, directory, 'resume')
  respond('error')
  await expect(chrome, 'document.body.innerText.includes("ERR_EMPTY_RESPONSE")', 'error recovery')
  await shot(chrome, directory, 'network')
  const failed = count()
  if (failed <= before) throw Error('Missing restore request')
  respond('ready')
  await chrome.executeJavaScript('document.querySelector(".page-cover .lucent-cta").click()')
  await expect(chrome, '!document.querySelector(".page-cover")', 'manual retry')
  await owner.waitForTabLoad(tab, 5000)
  if (count() !== failed + 1) throw Error('Unexpected retry count ' + [before, failed, count()])
  await expect(owner.getTabWebContents(tab)!, 'document.title === "沿海列车"', 'retry document')
  owner.closeTab(tab)
  const utility = owner.window.contentView.children.find(v => 'webContents' in v && owner.utility.owns(v.webContents as WebContents))
  if (!utility || !('webContents' in utility)) throw Error('No native toast')
  const toast = utility.webContents as WebContents
  toast.setBackgroundThrottling(false)
  await expect(toast, 'document.body.innerText.includes("撤销")', 'undo action')
  await shot(toast, directory, 'undo')
  await toast.executeJavaScript('[...document.querySelectorAll("button")].find(b => b.textContent === "撤销").click()')
  await expect(chrome, '!!document.querySelector(".page-cover") || document.body.innerText.includes("沿海列车")', 'restore closed')
  const reopened = owner.getStateSnapshot().activeTabId!
  if (reopened === home || reopened === tab) throw Error('Undo did not create a new tab')
  await owner.waitForTabLoad(reopened, 5000)
  if (count() !== failed + 2) throw Error('Undo request missing or duplicated')
  owner.closeTab(reopened)
  owner.switchTab(home)
  owner.utility.show('')
}
