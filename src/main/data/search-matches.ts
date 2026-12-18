import { toUSVString } from 'node:util'
import type { BookmarkItem, HistoryItem, SearchEngineId, TabInfo } from '@shared/types'
import type { NewTabMatch } from '@shared/new-tab-search'

export function buildSearchUrl(query: string, engine: SearchEngineId): string {
  const q = encodeURIComponent(toUSVString(query))
  if (engine === 'google') return `https://www.google.com/search?q=${q}`
  if (engine === 'baidu') return `https://www.baidu.com/s?wd=${q}`
  return `https://www.bing.com/search?q=${q}`
}

export function normalizeUrlInput(raw: string): string | null {
  const input = raw.trim()
  if (!input) return null
  if (/^(https?|lucent):\/\//i.test(input)) return input
  if (/^localhost(:\d+)?(\/.*)?$/i.test(input)) return `http://${input}`
  if (/^\d{1,3}(\.\d{1,3}){3}(:\d+)?(\/.*)?$/.test(input)) return `http://${input}`
  if (!/\s/.test(input) && /^[a-zA-Z0-9-]+(\.[a-zA-Z0-9-]+)+(\/.*)?$/.test(input)) {
    return `https://${input}`
  }
  return null
}

const engines = { bing: 'Bing', google: 'Google', baidu: '百度' }
const searchHosts = new Map([
  ['www.google.com', 'q'], ['google.com', 'q'], ['www.google.com.hk', 'q'],
  ['www.bing.com', 'q'], ['cn.bing.com', 'q'], ['bing.com', 'q'],
  ['www.baidu.com', 'wd'], ['baidu.com', 'wd'], ['m.baidu.com', 'word']
])

export function pastQuery(url: URL): string | undefined {
  const param = searchHosts.get(url.hostname)
  if (!param || url.port || url.pathname !== (param === 'q' ? '/search' : '/s')) return
  const term = url.searchParams.get(param) ?? (param !== 'q' ? url.searchParams.get('word') : null)
  return term?.trim() || undefined
}

interface Sources {
  bookmarks: BookmarkItem[]
  history: HistoryItem[]
  tabs: TabInfo[]
  engine: SearchEngineId
}

function website(raw: string): URL | null {
  const url = URL.parse(raw)
  if (!url || url.username || url.password || !['http:', 'https:'].includes(url.protocol)) return null
  return url
}

function address(url: URL): string {
  return url.host + (url.pathname === '/' ? '' : url.pathname)
}

function hits(key: string, item: { title: string; url: string }): boolean {
  return item.title.toLowerCase().includes(key) || item.url.toLowerCase().includes(key)
}

function rank(item: HistoryItem): number {
  return item.visitedAt + Math.log2(1 + item.visitCount) * 86_400_000
}

function historyMatches(key: string, history: HistoryItem[], used: Set<string>) {
  const visits: NewTabMatch[] = []
  const searches: NewTabMatch[] = []
  const words = new Set<string>()
  const candidates = history.filter(item => hits(key, item) ||
    /[?&](?:q|wd|word)=/i.test(item.url)).sort((a, b) => rank(b) - rank(a))
  for (const item of candidates) {
    const url = website(item.url)
    if (!url) continue
    const term = pastQuery(url)
    if (term) {
      const word = term.toLowerCase()
      if (!word.includes(key) || words.has(word) || searches.length >= 2) continue
      words.add(word)
      searches.push({ kind: 'past', title: term })
    } else if (visits.length < 5 && !used.has(url.href) && hits(key, item)) {
      visits.push({ kind: 'history', title: item.title || url.host, url: url.href, address: address(url) })
      used.add(url.href)
    }
    if (visits.length === 5 && searches.length === 2) break
  }
  return { visits, searches }
}

export function localMatches(query: string, sources: Sources): NewTabMatch[] {
  const key = query.trim().toLowerCase()
  if (!key) return []
  const used = new Set<string>()
  const tabs: NewTabMatch[] = []
  const bookmarks: NewTabMatch[] = []
  for (const tab of sources.tabs) {
    if (!hits(key, tab)) continue
    const url = website(tab.url)
    if (!url || used.has(url.href)) continue
    tabs.push({ kind: 'tab', title: tab.title || url.host, tabId: tab.id, url: url.href, address: address(url) })
    used.add(url.href)
    if (tabs.length === 5) break
  }
  for (const entry of sources.bookmarks) {
    if (!hits(key, entry)) continue
    const url = website(entry.url)
    if (!url || used.has(url.href)) continue
    bookmarks.push({ kind: 'bookmark', title: entry.title || url.host, url: url.href, address: address(url) })
    used.add(url.href)
    if (bookmarks.length === 5) break
  }
  const { visits, searches } = historyMatches(key, sources.history, used)
  // Reserve a place for each matching source before filling from the larger collections.
  const groups = [bookmarks, visits, tabs]
  const matches = groups.flatMap(group => group.slice(0, 1)).concat(searches)
  for (let i = 1; i < 5 && matches.length < 5; i++) {
    for (const group of groups) if (group[i]) matches.push(group[i])
  }
  if (matches.length) return matches.slice(0, 5)
  const action = normalizeUrlInput(query) ? '直接访问' : '使用 ' + engines[sources.engine] + ' 搜索'
  return [{ kind: 'direct', title: query, action }]
}

export function suggestionUrl(query: string, engine: SearchEngineId): string | undefined {
  if (query.length < 2 || query.length > 160 || normalizeUrlInput(query)) return
  if (/^(?:[a-z][a-z\d+.-]*:|[/?\\])|@|[\u0000-\u001f]/i.test(query)) return
  if (!/\s/.test(query) && /[.:/\\?#]/.test(query)) return
  const encoded = encodeURIComponent(toUSVString(query))
  if (engine === 'google') return 'https://suggestqueries.google.com/complete/search?client=firefox&q=' + encoded
  if (engine === 'baidu') return 'https://suggestion.baidu.com/su?action=opensearch&wd=' + encoded
  return 'https://api.bing.com/osjson.aspx?query=' + encoded
}

export function suggestedTerms(data: unknown, query: string): NewTabMatch[] {
  if (!Array.isArray(data) || !Array.isArray(data[1])) return []
  const seen = new Set([query.toLowerCase()])
  const rows: NewTabMatch[] = []
  for (const raw of data[1]) {
    if (typeof raw !== 'string') continue
    const title = raw.trim()
    if (!title || title.length > 160 || seen.has(title.toLowerCase())) continue
    seen.add(title.toLowerCase())
    rows.push({ kind: 'suggestion', title })
    if (rows.length === 4) break
  }
  return rows
}
