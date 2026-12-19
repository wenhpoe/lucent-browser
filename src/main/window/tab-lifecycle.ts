import type { WebContentsView } from 'electron'
import type { TabInfo } from '@shared/types'

export interface ManagedTab {
  agentSurfaceTimer?: ReturnType<typeof setTimeout>
  navigation?: Promise<void>
  loadFailures?: Set<(message: string) => void>
  lastLoadError?: string
  info: TabInfo
  view: WebContentsView | null
  lastActiveAt: number
}

export async function waitForPage(
  managed: ManagedTab | undefined,
  timeoutMs: number
): Promise<{ url: string; title: string; timedOut: boolean }> {
  const wc = managed?.view?.webContents
  if (!managed || !wc || wc.isDestroyed()) {
    throw Error('TAB_DESTROYED')
  }
  if (managed.lastLoadError && !managed.info.isLoading) throw Error(managed.lastLoadError)
  if (!wc.isLoadingMainFrame() && !managed.info.isLoading && wc.getURL()) {
    return { url: wc.getURL(), title: wc.getTitle() || managed.info.title, timedOut: false }
  }
  return new Promise((resolve, reject) => {
    let settled = false
    const failed = (_: unknown, code: number, message: string, _url: string, main: boolean) => {
      if (main && code !== -3) done(false, 'NAVIGATION_FAILED: ' + message)
    }
    const destroyed = () => done(false, 'TAB_DESTROYED')
    const rejected = (message: string) => done(false, message)
    const done = (timedOut: boolean, error?: string): void => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      managed.loadFailures?.delete(rejected)
      wc.removeListener('did-stop-loading', onStop)
      wc.removeListener('did-fail-load', failed)
      wc.removeListener('destroyed', destroyed)
      if (error || timedOut) return reject(new Error(error ?? 'NAVIGATION_TIMEOUT'))
      resolve({
        url: wc.isDestroyed() ? managed.info.url : wc.getURL() || managed.info.url,
        title: wc.isDestroyed() ? managed.info.title : wc.getTitle() || managed.info.title,
        timedOut
      })
    }
    const onStop = (): void => {
      if (wc.isDestroyed() || managed.view?.webContents !== wc) return destroyed()
      if (managed.lastLoadError) return done(false, managed.lastLoadError)
      if (!wc.isLoadingMainFrame()) done(false)
    }
    const timeout = Number.isFinite(timeoutMs) ? timeoutMs : 15_000
    const timer = setTimeout(() => done(true), Math.max(500, Math.min(60_000, timeout)))
    managed.loadFailures ??= new Set()
    managed.loadFailures.add(rejected)
    wc.on('did-stop-loading', onStop)
    wc.on('did-fail-load', failed)
    wc.on('destroyed', destroyed)
  })
}

export function beginLoad(tab: ManagedTab, url: string, changed: () => void): void {
  const view = tab.view
  if (!view) throw Error('TAB_DESTROYED')
  tab.lastLoadError = undefined
  tab.info.isHibernated = false
  tab.info.isLoading = true
  const request = view.webContents.loadURL(url)
  tab.navigation = request
  void request.catch(error => {
    if (tab.view !== view || tab.navigation !== request || view.webContents.isDestroyed()) return
    if (error?.code === 'ERR_ABORTED' || error?.errno === -3 || tab.lastLoadError) return
    tab.info.isLoading = false
    tab.lastLoadError = 'NAVIGATION_FAILED: ' + (error?.code ?? 'LOAD_ERROR')
    for (const reject of tab.loadFailures ?? []) reject(tab.lastLoadError)
    changed()
  }).finally(() => {
    if (tab.navigation === request) delete tab.navigation
  })
}

export function sleepPage(tab: ManagedTab, destroy: (tab: ManagedTab) => void): boolean {
  if (tab.info.isInternal || tab.info.isHibernated || !tab.view) return false
  destroy(tab)
  tab.info.isHibernated = true
  tab.info.isLoading = false
  tab.info.isAudible = false
  tab.info.isMuted = false
  return true
}

export function resumePage(
  tab: ManagedTab,
  attach: (tab: ManagedTab, url: string) => void,
  destroy: (tab: ManagedTab) => void,
  now: number
): boolean {
  if (tab.info.isInternal || (tab.view && !tab.view.webContents.isDestroyed())) return false
  try {
    attach(tab, tab.info.url)
    tab.lastActiveAt = now
    return true
  } catch (error) {
    if (tab.view) destroy(tab)
    tab.info.isHibernated = true
    tab.info.isLoading = false
    throw error
  }
}

interface MemoryPolicy {
  maxActiveTabs: number
  idleHibernateMinutes: number
}

// Count protected pages toward the limit, but never choose them for eviction.
export function planHibernation(
  order: readonly string[],
  tabs: ReadonlyMap<string, ManagedTab>,
  eligible: (id: string) => boolean,
  policy: MemoryPolicy,
  now: number
): string[] {
  const idleMs = policy.idleHibernateMinutes * 60_000
  const idle: string[] = []
  const candidates: ManagedTab[] = []
  let live = 0
  for (const id of order) {
    const tab = tabs.get(id)
    if (!tab?.view || tab.info.isInternal || tab.info.isHibernated) continue
    live++
    if (!eligible(id)) continue
    if (idleMs > 0 && now - tab.lastActiveAt >= idleMs) idle.push(id)
    else candidates.push(tab)
  }
  const overflow = live - idle.length - policy.maxActiveTabs
  if (policy.maxActiveTabs > 0 && overflow > 0) {
    candidates.sort((a, b) => a.lastActiveAt - b.lastActiveAt)
    for (const tab of candidates.slice(0, overflow)) idle.push(tab.info.id)
  }
  return idle
}
