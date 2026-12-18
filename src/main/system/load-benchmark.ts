import { once } from 'node:events'
import { createServer } from 'node:http'
import type { WebContents } from 'electron'
import type { BrowserManager } from '../window/browser-manager'

const resources = 200
const html = '<!doctype html><title>Lucent</title><h1>Lucent Browser</h1>' +
  Array.from({ length: resources }, (_, i) => '<script defer src="/asset/' + i + '"></script>').join('')

interface Sample {
  ttfbMs: number
  domMs: number
  loadMs: number
  fcpMs: number | null
  lcpMs: number | null
  assets: number
  cached: number
}

async function readSample(wc: WebContents): Promise<Sample> {
  // The hidden verification window may not paint. Report absent paint marks as null.
  return wc.executeJavaScript(`(async () => {
    const [nav] = performance.getEntriesByType('navigation')
    const scripts = performance.getEntriesByType('resource').filter(r => r.initiatorType === 'script')
    let lcp = null
    const observer = new PerformanceObserver(list => {
      lcp = list.getEntries().at(-1)?.startTime ?? lcp
    })
    observer.observe({ type: 'largest-contentful-paint', buffered: true })
    await new Promise(resolve => setTimeout(resolve, 150))
    observer.disconnect()
    return {
      ttfbMs: nav.responseStart,
      domMs: nav.domContentLoadedEventEnd,
      loadMs: nav.loadEventEnd,
      fcpMs: performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? null,
      lcpMs: lcp,
      assets: scripts.length,
      cached: scripts.filter(r => r.transferSize === 0 && r.decodedBodySize > 0).length
    }
  })()`)
}

export async function measurePageLoads(browser: BrowserManager) {
  const server = createServer((req, res) => {
    if (req.url?.startsWith('/asset/')) {
      res.writeHead(200, { 'Content-Type': 'application/javascript', 'Cache-Control': 'max-age=600' })
      res.end('void 0')
      return
    }
    res.writeHead(200, { 'Content-Type': 'text/html', 'Cache-Control': 'no-store' })
    res.end(html)
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening', { signal: AbortSignal.timeout(5000) })
  try {
    const address = server.address()
    if (!address || typeof address === 'string') throw Error('No benchmark server')
    const base = 'http://127.0.0.1:' + address.port
    const samples = []
    const tabId = browser.createTab(base + '/first', true)
    browser.getMemoryMetrics()
    for (const pass of ['first', 'repeat']) {
      if (pass === 'repeat') browser.navigate(tabId, base + '/repeat')
      await browser.waitForTabLoad(tabId)
      const wc = browser.getTabWebContents(tabId)
      if (!wc || wc.getURL() !== base + '/' + pass) throw Error('Unexpected benchmark document')
      const sample = await readSample(wc)
      if (sample.assets !== resources || !sample.loadMs) throw Error('Incomplete resource timing')
      const { totalMB, cpuPercent } = browser.getMemoryMetrics()
      samples.push({ pass, ...sample, memoryMB: totalMB, cpuPercent })
    }
    return samples
  } finally {
    server.close()
    server.closeAllConnections()
  }
}
