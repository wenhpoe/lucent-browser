import { once } from 'node:events'
import { createServer, type ServerResponse } from 'node:http'
import { setTimeout as wait } from 'node:timers/promises'
import type { BrowserManager } from '../window/browser-manager'
import { checkProgress, verifyProgressLayouts } from './verify-page-progress'

async function settle(owner: BrowserManager, id: string): Promise<void> {
  await owner.waitForTabLoad(id, 5000)
  const wc = owner.getTabWebContents(id)
  const ready = wc && await wc.executeJavaScript('document.querySelector("main")?.textContent === "ready"')
  if (!ready || owner.getStateSnapshot().activeTabId !== id) throw Error('Successor did not display its document')
}

async function verifyStages(
  owner: BrowserManager,
  origin: string,
  pending: ReadonlyMap<string, ServerResponse>,
  directory: string
): Promise<void> {
  owner.chromeView.webContents.setBackgroundThrottling(false)
  const id = owner.createTab(origin + '/staged', true)
  const other = owner.createTab(origin + '/waiting', false)
  const expectStage = async (stage: string): Promise<void> => {
    for (let index = 0; index < 100; index++) {
      const tab = owner.getStateSnapshot().tabs.find(row => row.id === id)
      if (tab?.loadStage === stage && tab.isLoading === (stage !== 'complete')) return
      await wait(25)
    }
    throw Error('Missing loading stage ' + stage + ', observed ' + owner.getTabInfo(id)?.loadStage)
  }
  const response = async (path: string) => {
    for (let index = 0; index < 100; index++) {
      const res = pending.get(path)
      if (res) return res
      await wait(25)
    }
    throw Error('Fixture timeout for ' + path)
  }
  try {
    const html = await response('/staged')
    await expectStage('request')
    await response('/waiting')
    await checkProgress(owner, id, 'request', other, 'request')
    html.writeHead(200, { 'Content-Type': 'text/html' })
    html.write('<title>Staged</title><main>ready</main><img src="/asset">' + ' '.repeat(2048))
    await expectStage('committed')
    await checkProgress(owner, id, 'committed', other, 'request')
    owner.switchTab(other)
    await checkProgress(owner, other, 'request', id, 'committed')
    html.end()
    const image = await response('/asset')
    await expectStage('interactive')
    await checkProgress(owner, other, 'request', id, 'interactive')
    owner.switchTab(id)
    await verifyProgressLayouts(owner, id, other, directory)
    owner.stop(other)
    await checkProgress(owner, id, 'interactive', other, null)
    image.writeHead(204).end()
    await expectStage('complete')
    await checkProgress(owner, id, null, other, null)
    await settle(owner, id)
  } finally {
    owner.closeTab(other)
    owner.closeTab(id)
  }
}

export async function verifyTabActivation(owner: BrowserManager, directory: string): Promise<void> {
  if (process.env.LUCENT_MCP_VERIFY !== '1') throw Error('Isolation required')
  let available = true
  let requests = 0
  const requestCount = () => requests
  const pending = new Map<string, ServerResponse>()
  const server = createServer((req, res) => {
    if (req.url === '/staged' || req.url === '/asset' || req.url === '/waiting') {
      pending.set(req.url, res)
      return
    }
    if (req.url !== '/successor') {
      res.writeHead(204).end()
      return
    }
    if (!available) {
      res.destroy()
      return
    }
    requests++
    res.writeHead(200, { 'Content-Type': 'text/html', 'Cache-Control': 'no-store' })
    res.end('<title>Local fixture</title><main>ready</main>')
  })
  server.listen(0, '127.0.0.1')
  try {
    await once(server, 'listening', { signal: AbortSignal.timeout(5000) })
    const address = server.address()
    if (!address || typeof address === 'string') throw Error('Missing local server')
    const origin = 'http://127.0.0.1:' + address.port
    await verifyStages(owner, origin, pending, directory)
    const url = origin + '/successor'
    const first = owner.createTab('lucent://newtab', true)
    const sleeping = owner.createTab(url, false)
    await owner.waitForTabLoad(sleeping, 5000)
    if (owner.batchHibernateTabs([sleeping]) !== 1) throw Error('Expected a sleeping tab')
    owner.closeTab(first)
    await settle(owner, sleeping)
    const cover = owner.createTab('lucent://newtab', true)
    owner.closeTab(cover)
    await settle(owner, sleeping)
    if (requestCount() !== 2) throw Error('Unexpected reload of a healthy page')
    available = false
    const interrupted = owner.createTab(url, false)
    const wc = owner.getTabWebContents(interrupted)
    if (!wc) throw Error('Missing background view')
    await once(wc, 'did-stop-loading', { signal: AbortSignal.timeout(5000) })
    await checkProgress(owner, sleeping, null, interrupted, null)
    available = true
    owner.closeTab(sleeping)
    if (owner.getStateSnapshot().activeTabId !== interrupted) throw Error('Wrong successor selected')
    if (!owner.window.contentView.children.some(child => 'webContents' in child && child.webContents === wc)) {
      throw Error('Selected view not attached')
    }
    await settle(owner, interrupted)
    if (requestCount() !== 3) throw Error('Expected exactly one recovery request')
    owner.closeTab(interrupted)
  } finally {
    server.close()
    server.closeAllConnections()
  }
}
