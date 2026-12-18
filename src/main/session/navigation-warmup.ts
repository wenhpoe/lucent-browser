import type { Session, WebContentsView } from 'electron'
import { isIP } from 'node:net'

// Only speculate on public-looking web origins. Never pass paths or query strings to Chromium.
export function warmOrigin(raw: string): string | null {
  if (!raw || raw.length > 4096 || /[\s\\]/.test(raw)) return null
  const url = URL.parse(raw)
  if (!url || !['https:', 'http:'].includes(url.protocol)) return null
  if (url.username || url.password || url.port) return null
  const host = url.hostname.replace(/\.$/, '')
  if (isIP(host) || !/^(?:[a-z0-9-]+\.)+[a-z]{2,}$/i.test(host)) return null
  if (/\.(?:local|localhost|internal|lan|home|arpa|onion|invalid|test|example)$/.test(host)) return null
  return url.origin
}

interface SpareView {
  tabId: string
  partition: string
  view: WebContentsView
  timer: ReturnType<typeof setTimeout>
}

export class NavigationWarmup {
  private readonly recent = new WeakMap<Session, Map<string, number>>()
  private spare?: SpareView
  private lastConnection = -Infinity
  private lastView = -Infinity

  connect(session: Session, origin: string, now = performance.now()): void {
    if (now - this.lastConnection < 300) return
    const origins = this.recent.get(session) ?? new Map<string, number>()
    for (const [url, time] of origins) {
      if (now - time >= 10_000) origins.delete(url)
    }
    if (origins.has(origin) || origins.size >= 6) return
    this.lastConnection = now
    session.preconnect({ url: origin, numSockets: 1 })
    origins.set(origin, now)
    this.recent.set(session, origins)
  }

  prepare(tabId: string, partition: string, create: () => WebContentsView): void {
    const now = performance.now()
    if (this.spare?.tabId === tabId || now - this.lastView < 1500) return
    this.clear()
    this.lastView = now
    const view = create()
    this.spare = { tabId, partition, view, timer: setTimeout(() => this.clear(), 4000) }
  }

  take(tabId: string, partition: string): WebContentsView | undefined {
    const spare = this.spare
    if (!spare || spare.tabId !== tabId) return
    if (spare.partition !== partition || spare.view.webContents.isDestroyed()) {
      this.clear()
      return
    }
    clearTimeout(spare.timer)
    this.spare = undefined
    return spare.view
  }

  clear(tabId?: string): void {
    const spare = this.spare
    if (!spare || (tabId && spare.tabId !== tabId)) return
    clearTimeout(spare.timer)
    this.spare = undefined
    if (!spare.view.webContents.isDestroyed()) spare.view.webContents.close()
  }
}
