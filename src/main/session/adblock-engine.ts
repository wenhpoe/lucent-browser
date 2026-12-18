/**
 * Lightweight zero-dependency Ad & Tracker Blocker running directly on
 * Electron's Network Service webRequest hook.
 *
 * Design goals:
 * - O(1) hostname suffix lookups (no heavy regex backtracking -> 0ms request latency)
 * - Never blocks mainFrame document navigations so websites never break
 * - Supports global enable/disable + per-site allowlist
 * - Significantly trims single-tab RAM & CPU by killing ad/tracker JS bundles before download
 */

const BLOCKED_DOMAINS = new Set<string>([
  // Global Ad Networks & Exchanges
  'doubleclick.net',
  'googlesyndication.com',
  'googleadservices.com',
  'adservice.google.com',
  'adservice.google.com.hk',
  'pagead2.googlesyndication.com',
  'tpc.googlesyndication.com',
  'adnxs.com',
  'adsrvr.org',
  'criteo.com',
  'criteo.net',
  'taboola.com',
  'outbrain.com',
  'pubmatic.com',
  'rubiconproject.com',
  'openx.net',
  'casalemedia.com',
  'amazon-adsystem.com',
  'moatads.com',
  'serving-sys.com',
  'adroll.com',
  'mgid.com',
  'revcontent.com',
  'bidswitch.net',
  'sharethrough.com',
  'smartadserver.com',
  'lijit.com',
  '33across.com',
  'indexww.com',
  'yieldmo.com',

  // Global Trackers & Telemetry Beacons
  'google-analytics.com',
  'googletagmanager.com',
  'hotjar.com',
  'hotjar.io',
  'mixpanel.com',
  'segment.io',
  'segment.com',
  'amplitude.com',
  'fullstory.com',
  'clarity.ms',
  'scorecardresearch.com',
  'quantserve.com',
  'omtrdc.net',
  'demdex.net',
  'krxd.net',
  'bluekai.com',
  'rlcdn.com',
  'tapad.com',
  'ads-twitter.com',
  'analytics.twitter.com',
  'connect.facebook.net',
  'pixel.facebook.com',
  'bat.bing.com',
  'analytics.tiktok.com',

  // Chinese Ad Networks & Trackers (Baidu / Alibaba / Tencent / ByteDance / Umeng)
  'pos.baidu.com',
  'cpro.baidu.com',
  'eclick.baidu.com',
  'cbjs.baidu.com',
  'hm.baidu.com',
  'als.baidu.com',
  'dup.baidustatic.com',
  'tanx.com',
  'alimama.com',
  'mmstat.com',
  'cnzz.com',
  'umeng.com',
  'umengcloud.com',
  '51.la',
  'gdt.qq.com',
  'l.qq.com',
  'e.qq.com',
  'beacon.qq.com',
  'pingjs.qq.com',
  'pangolin-sdk-toutiao.com',
  'pglstatp-toutiao.com',
  'ad.toutiao.com',
  'sf3-fe-tos.pglstatp-toutiao.com',
  'mediav.com',
  '360yield.com',
  'irs01.com',
  'miaozhen.com',
  'admaster.com.cn',
  'gridsumdissector.com',
  'sensorsdata.cn',
  'growingio.com'
])

const BLOCKED_HOST_PREFIXES = ['ads.', 'ad.', 'adserver.', 'tracker.', 'tracking.', 'telemetry.', 'pixel.']

const BLOCKED_PATH_TOKENS = [
  '/pagead/',
  '/doubleclick/',
  '/adservice/',
  '/ads/ga-audiences',
  '/gpt/pubads',
  '/ad_status.js',
  '/prebid.js',
  '/adsense/',
  '/adserver/'
]

function normalizeHost(raw: string): string {
  return raw.toLowerCase().replace(/^www\./, '').trim()
}

export function extractHostSafe(url: string): string {
  try {
    return normalizeHost(new URL(url).hostname)
  } catch {
    return ''
  }
}

export class AdBlockEngine {
  private totalBlocked = 0
  private tabBlocked = new Map<number, number>()

  getTotalBlocked(): number {
    return this.totalBlocked
  }

  getBlockedForWebContents(webContentsId?: number): number {
    if (!webContentsId) return 0
    return this.tabBlocked.get(webContentsId) ?? 0
  }

  resetForWebContents(webContentsId: number): void {
    this.tabBlocked.delete(webContentsId)
  }

  shouldBlock(params: {
    url: string
    resourceType: string
    pageHost: string
    enabled: boolean
    allowlist: readonly string[]
    webContentsId?: number
  }): boolean {
    if (!params.enabled) return false
    // Never block top-level page navigations so sites always load cleanly
    if (params.resourceType === 'mainFrame') return false

    const pageHost = normalizeHost(params.pageHost)
    if (pageHost && params.allowlist.some((h) => normalizeHost(h) === pageHost)) {
      return false
    }

    let parsed: URL
    try {
      parsed = new URL(params.url)
    } catch {
      return false
    }

    const host = parsed.hostname.toLowerCase()
    if (!host || host === 'localhost' || host === '127.0.0.1') return false

    let blocked = false

    // 1. Exact or suffix domain match (O(parts) <= 4 lookups)
    const parts = host.split('.')
    for (let i = 0; i <= parts.length - 2; i++) {
      const candidate = parts.slice(i).join('.')
      if (BLOCKED_DOMAINS.has(candidate)) {
        blocked = true
        break
      }
    }

    // 2. Third-party ad/tracker subdomain prefixes
    if (!blocked && pageHost && host !== pageHost && !host.endsWith(`.${pageHost}`)) {
      if (BLOCKED_HOST_PREFIXES.some((p) => host.startsWith(p))) {
        blocked = true
      }
    }

    // 3. Explicit ad script path signatures
    if (!blocked && (params.resourceType === 'script' || params.resourceType === 'xhr' || params.resourceType === 'subFrame')) {
      const lowerPath = parsed.pathname.toLowerCase()
      if (BLOCKED_PATH_TOKENS.some((tok) => lowerPath.includes(tok))) {
        blocked = true
      }
    }

    if (blocked) {
      this.totalBlocked++
      if (params.webContentsId) {
        this.tabBlocked.set(params.webContentsId, (this.tabBlocked.get(params.webContentsId) ?? 0) + 1)
      }
    }
    return blocked
  }
}
