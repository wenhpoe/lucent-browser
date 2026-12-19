import { strict as assert } from 'node:assert'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { setTimeout as wait } from 'node:timers/promises'
import type { WebContents } from 'electron'
import type { BrowserManager } from '../window/browser-manager'

const count = 200
const loaded = 12
const job = 'benchmark-progress'

function memory(browser: BrowserManager) {
  const { liveWebTabs, hibernatedTabs, totalMB, rendererMB } = browser.getMemoryMetrics()
  return { liveWebTabs, hibernatedTabs, totalMB, rendererMB }
}

async function scriptTime(wc: WebContents): Promise<number> {
  const result = await wc.debugger.sendCommand('Performance.getMetrics')
  const script = result.metrics.find((m: { name: string }) => m.name === 'ScriptDuration')
  if (!Number.isFinite(script?.value)) throw Error('Missing renderer script timing')
  return script.value * 1000
}

async function measureProgress(browser: BrowserManager) {
  const wc = browser.chromeView.webContents
  browser.tasks.begin(job, 'workflow', 'Local benchmark')
  await wait(400)
  wc.debugger.attach('1.3')
  try {
    await wc.debugger.sendCommand('Performance.enable')
    const start = await scriptTime(wc)
    const frames = wc.executeJavaScript(`new Promise((resolve, reject) => {
      const gaps = []
      let last = null
      const timeout = setTimeout(() => reject(Error('Frame timeout')), 8000)
      function measure(now) {
        if (last !== null) gaps.push(now - last)
        last = now
        if (gaps.length < 90) requestAnimationFrame(measure)
        else {
          clearTimeout(timeout)
          gaps.sort((a, b) => a - b)
          resolve({ p50Ms: gaps[44], p95Ms: gaps[85], over33Ms: gaps.filter(ms => ms > 33.4).length })
        }
      }
      requestAnimationFrame(measure)
    })`)
    const updates = async () => {
      for (let i = 0; i < 60; i++) {
        browser.tasks.progress(job, 'running', 'Progress ' + i)
        await wait(20)
      }
      browser.tasks.progress(job, 'needs-human', 'Waiting')
      await wait(150)
    }
    const [timing] = await Promise.all([frames, updates()])
    const scriptMs = Math.round((await scriptTime(wc)) - start)
    const delivered = await wc.executeJavaScript(
      `!!document.querySelector('button[aria-label="AI 任务 1，等待处理 1"]')`
    )
    assert.ok(delivered, 'Task status was not rendered')
    return { ...timing, scriptMs }
  } finally {
    if (wc.debugger.isAttached()) wc.debugger.detach()
  }
}

export async function measureTabs(browser: BrowserManager) {
  if (process.env.LUCENT_LOAD_BENCH !== '1') throw Error('Isolated profile required')
  const server = createServer((_req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html' })
    res.end('<!doctype html><title>Local tab</title><main></main><script>' +
      'document.querySelector("main").innerHTML="<p>Lucent local page</p>".repeat(500)</script>')
  })
  try {
    server.listen(0, '127.0.0.1')
    await once(server, 'listening', { signal: AbortSignal.timeout(5000) })
    const addr = server.address()
    if (!addr || typeof addr === 'string') throw Error('Missing loopback port')
    browser.window.setContentSize(1280, 800)
    browser.window.showInactive()
    browser.layoutViews()
    await wait(500)
    const initial = memory(browser)
    const session = browser.buildPersistedSession()
    session.tabs = Array.from({ length: count }, (_, i) => ({
      id: 'local-' + i, spaceId: session.activeSpaceId, url: 'http://127.0.0.1:' + addr.port + '/' + i,
      title: 'Local ' + i, isPinned: false, zoomFactor: 1, lastActiveAt: i + 1
    }))
    const imported = browser.importSyncedSession(session, { mode: 'merge-current', silent: true })
    assert.equal(imported.tabCount, count)
    const ids = browser.listTabInfo().filter(t => !t.isInternal).map(t => t.id)
    assert.equal(ids.length, count)
    await wait(500)
    const sleeping = memory(browser)
    assert.equal(sleeping.hibernatedTabs, count)
    // Pin the test workload independently of the user's default six-page budget.
    const settings = browser.settings.get()
    browser.settings.save({
      ...settings,
      performance: { ...settings.performance, memorySaverEnabled: true, maxActiveTabs: loaded }
    })
    for (const id of ids.slice(0, loaded)) {
      browser.wakeTab(id)
      await browser.waitForTabLoad(id, 5000)
    }
    browser.switchTab(ids[0])
    await wait(600)
    const active = memory(browser)
    assert.equal(active.liveWebTabs, loaded)
    const frames = await measureProgress(browser)
    const released = browser.hibernateBackgroundTabs()
    assert.equal(released, loaded - 1)
    await wait(1000)
    const reclaimed = memory(browser)
    assert.equal(reclaimed.liveWebTabs, 1)
    browser.switchTab(ids[1])
    await browser.waitForTabLoad(ids[1], 5000)
    assert.equal(memory(browser).liveWebTabs, 2)
    browser.settings.save(settings)
    const limit = settings.performance.maxActiveTabs
    for (const id of ids.slice(2, limit + 3)) browser.switchTab(id)
    await wait(600)
    const limited = memory(browser)
    assert.equal(limited.liveWebTabs, limit)
    return { initial, sleeping, active, frames, released, reclaimed, restored: true, limited }
  } finally {
    server.closeAllConnections()
    server.close()
  }
}
