import { app } from 'electron'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs'
import { dirname, join } from 'path'
import type { RssFeedItem, RssFeedSource, RssSnapshot } from '@shared/types'
import { completeLlmText, hasConfiguredLlm, lucentFetch } from '@main/ai/llm-client'
import type { BrowserManager } from '@main/window/browser-manager'

const DEFAULT_FEEDS: RssFeedSource[] = [
  {
    id: 'feed-hn',
    title: 'Hacker News 精选',
    url: 'https://hnrss.org/frontpage',
    siteUrl: 'https://news.ycombinator.com'
  },
  {
    id: 'feed-ruanyf',
    title: '阮一峰的网络日志',
    url: 'https://www.ruanyifeng.com/blog/atom.xml',
    siteUrl: 'https://www.ruanyifeng.com/blog/'
  }
]

function decodeXmlEntities(s: string): string {
  return s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function getTagContent(xml: string, tag: string): string {
  const m = xml.match(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tag}>`, 'i'))
  return m ? decodeXmlEntities(m[1]) : ''
}

function parseRssOrAtom(
  xml: string,
  feed: RssFeedSource
): { feedTitle: string; items: RssFeedItem[] } {
  const isAtom = /<feed[\s>]/i.test(xml) && /<entry[\s>]/i.test(xml)
  const rawTitle = getTagContent(xml.slice(0, 1500), 'title')
  const feedTitle = rawTitle || feed.title
  const items: RssFeedItem[] = []

  if (isAtom) {
    const entryRegex = /<entry(?:\s[^>]*)?>([\s\S]*?)<\/entry>/gi
    let m: RegExpExecArray | null
    while ((m = entryRegex.exec(xml)) !== null && items.length < 20) {
      const block = m[1]
      const title = getTagContent(block, 'title')
      const linkMatch =
        block.match(/<link[^>]+rel=["']alternate["'][^>]+href=["']([^"']+)["']/i) ||
        block.match(/<link[^>]+href=["']([^"']+)["']/i)
      const link = linkMatch ? linkMatch[1].trim() : ''
      const summary = (getTagContent(block, 'summary') || getTagContent(block, 'content')).slice(0, 220)
      const dateStr = getTagContent(block, 'updated') || getTagContent(block, 'published')
      const ts = dateStr ? Date.parse(dateStr) || Date.now() : Date.now()
      if (title && link) {
        items.push({
          id: `${feed.id}:${Buffer.from(link).toString('base64').slice(0, 20)}`,
          feedId: feed.id,
          feedTitle,
          title,
          link,
          summary,
          publishedAt: ts,
          isRead: false
        })
      }
    }
  } else {
    const itemRegex = /<item(?:\s[^>]*)?>([\s\S]*?)<\/item>/gi
    let m: RegExpExecArray | null
    while ((m = itemRegex.exec(xml)) !== null && items.length < 20) {
      const block = m[1]
      const title = getTagContent(block, 'title')
      const link = getTagContent(block, 'link')
      const summary = (getTagContent(block, 'description') || getTagContent(block, 'content:encoded')).slice(0, 220)
      const dateStr = getTagContent(block, 'pubDate') || getTagContent(block, 'dc:date')
      const ts = dateStr ? Date.parse(dateStr) || Date.now() : Date.now()
      if (title && link) {
        items.push({
          id: `${feed.id}:${Buffer.from(link).toString('base64').slice(0, 20)}`,
          feedId: feed.id,
          feedTitle,
          title,
          link,
          summary,
          publishedAt: ts,
          isRead: false
        })
      }
    }
  }

  return { feedTitle, items }
}

export class RssReaderEngine {
  private feedsPath: string
  private itemsPath: string
  private feeds: RssFeedSource[]
  private items: RssFeedItem[]

  private get browser(): BrowserManager {
    const owner = this.windows()[0]
    if (!owner) throw new Error('没有可用普通窗口')
    return owner
  }

  constructor(private windows: () => BrowserManager[]) {
    this.feedsPath = join(app.getPath('userData'), 'lucent-rss-feeds.json')
    this.itemsPath = join(app.getPath('userData'), 'lucent-rss-items.json')
    this.feeds = this.loadFeeds()
    this.items = this.loadItems()
  }

  private loadFeeds(): RssFeedSource[] {
    try {
      if (!existsSync(this.feedsPath)) return DEFAULT_FEEDS.map((f) => ({ ...f }))
      const parsed = JSON.parse(readFileSync(this.feedsPath, 'utf-8'))
      return Array.isArray(parsed) && parsed.length > 0
        ? (parsed as RssFeedSource[])
        : DEFAULT_FEEDS.map((f) => ({ ...f }))
    } catch {
      return DEFAULT_FEEDS.map((f) => ({ ...f }))
    }
  }

  private loadItems(): RssFeedItem[] {
    try {
      if (!existsSync(this.itemsPath)) return []
      const parsed = JSON.parse(readFileSync(this.itemsPath, 'utf-8'))
      return Array.isArray(parsed) ? (parsed as RssFeedItem[]) : []
    } catch {
      return []
    }
  }

  private save(): void {
    try {
      mkdirSync(dirname(this.feedsPath), { recursive: true })
      writeFileSync(this.feedsPath, JSON.stringify(this.feeds, null, 2), 'utf-8')
      writeFileSync(this.itemsPath, JSON.stringify(this.items.slice(0, 200), null, 2), 'utf-8')
    } catch {
      // Ignore
    }
  }

  getSnapshot(): RssSnapshot {
    return {
      feeds: this.feeds.map((f) => ({ ...f })),
      items: [...this.items].sort((a, b) => b.publishedAt - a.publishedAt)
    }
  }

  async addFeed(rawUrl: string, title?: string): Promise<RssSnapshot> {
    let url = rawUrl.trim()
    if (!url) throw new Error('请输入 RSS / Atom 订阅链接或 GitHub 仓库地址。')
    if (!/^https?:\/\//i.test(url)) url = `https://${url}`
    // Convenience: if user pastes a GitHub repo URL, convert automatically to releases.atom!
    if (/^https?:\/\/github\.com\/[^/]+\/[^/]+\/?$/i.test(url)) {
      url = `${url.replace(/\/+$/, '')}/releases.atom`
    }

    if (!this.feeds.some((f) => f.url === url)) {
      const feed: RssFeedSource = {
        id: `feed-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
        title: title?.trim() || url.replace(/^https?:\/\/(www\.)?/i, '').slice(0, 32),
        url
      }
      this.feeds.unshift(feed)
      this.save()
      await this.refreshFeed(feed.id)
    }
    return this.getSnapshot()
  }

  async discoverFromActiveTab(tabId?: string): Promise<Array<{ title: string; url: string }>> {
    const id = tabId || this.browser.getStateSnapshot().activeTabId
    if (!id) return []
    const wc = this.windows().find(m => m.getTabInfo(id))?.getTabWebContents(id)
    if (!wc || wc.isDestroyed()) return []
    return (await wc
      .executeJavaScript(`(() => {
        const links = Array.from(document.querySelectorAll('link[rel="alternate"][type*="rss"], link[rel="alternate"][type*="atom"], link[rel="alternate"][type*="xml"]'));
        const out = links.map((l) => ({
          title: l.getAttribute('title') || document.title || 'RSS Feed',
          url: new URL(l.getAttribute('href') || '', location.href).href
        })).filter((x) => x.url);
        if (out.length === 0 && /^https?:\\/\\/github\\.com\\/[^/]+\\/[^/]+/i.test(location.href)) {
          const m = location.href.match(/^(https?:\\/\\/github\\.com\\/[^/]+\\/[^/]+)/i);
          if (m) out.push({ title: document.title + ' Releases', url: m[1] + '/releases.atom' });
        }
        return out.slice(0, 6);
      })()`)
      .catch(() => [])) as Array<{ title: string; url: string }>
  }

  private async refreshFeed(feedId: string): Promise<void> {
    const feed = this.feeds.find((f) => f.id === feedId)
    if (!feed) return
    try {
      const res = await lucentFetch(feed.url, {
        headers: { 'User-Agent': 'Lucent-Browser-RSS/1.2' },
        timeoutMs: 14_000
      })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const xml = await res.text()
      const parsed = parseRssOrAtom(xml, feed)
      if (parsed.feedTitle && feed.title.includes('/')) {
        feed.title = parsed.feedTitle.slice(0, 40)
      }
      feed.lastFetchedAt = Date.now()
      feed.lastError = undefined

      const readSet = new Set(this.items.filter((i) => i.isRead).map((i) => i.id))
      const others = this.items.filter((i) => i.feedId !== feed.id)
      const fresh = parsed.items.map((it) => ({
        ...it,
        isRead: readSet.has(it.id)
      }))
      this.items = [...fresh, ...others].slice(0, 220)
    } catch (err) {
      feed.lastError = err instanceof Error ? err.message : String(err)
    }
    this.save()
  }

  async refreshAll(feedId?: string): Promise<RssSnapshot> {
    if (feedId) {
      await this.refreshFeed(feedId)
    } else {
      await Promise.all(this.feeds.map((f) => this.refreshFeed(f.id)))
    }
    return this.getSnapshot()
  }

  deleteFeed(feedId: string): RssSnapshot {
    this.feeds = this.feeds.filter((f) => f.id !== feedId)
    this.items = this.items.filter((i) => i.feedId !== feedId)
    this.save()
    return this.getSnapshot()
  }

  markRead(itemId?: string): RssSnapshot {
    if (itemId) {
      const target = this.items.find((i) => i.id === itemId)
      if (target) target.isRead = true
    } else {
      for (const it of this.items) it.isRead = true
    }
    this.save()
    return this.getSnapshot()
  }

  async generateMorningBrief(): Promise<string> {
    if (this.items.length === 0) {
      await this.refreshAll()
    }
    const recent = [...this.items]
      .sort((a, b) => b.publishedAt - a.publishedAt)
      .slice(0, 24)
    if (recent.length === 0) {
      return '当前订阅源暂无最新条目，请点击刷新或添加订阅源后再生成晨报。'
    }

    const settings = this.browser.settings.get()
    if (!hasConfiguredLlm(settings)) {
      // Clean deterministic fallback morning digest
      const lines = recent.slice(0, 10).map((it, i) => `${i + 1}. **[${it.feedTitle}]** [${it.title}](${it.link})\n   ${it.summary.slice(0, 90)}`)
      return `### 今日订阅速览（免 Key 聚合模式）\n\n${lines.join('\n\n')}\n\n> 配置 DeepSeek 或 OpenAI API Key 后可生成深度提炼版 AI 3 分钟晨报。`
    }

    const digestInput = recent
      .map((it, i) => `${i + 1}. [${it.feedTitle}] ${it.title} (${it.link})\n   ${it.summary}`)
      .join('\n')

    const { content } = await completeLlmText(
      settings,
      [
        {
          role: 'system',
          content:
            '你是 Lucent 浏览器的今日晨报主编。将用户订阅的最新全网动态提炼成一份 3 分钟可读完的高质量中文晨报：包含「今日头条 3 条」「按主题分组速览」「值得立刻点开的链接（保留 Markdown 链接）」。简洁有洞察。'
        },
        { role: 'user', content: `以下是最新的 ${recent.length} 条订阅更新：\n\n${digestInput}` }
      ],
      { preferFast: false, temperature: 0.35, timeoutMs: 55_000 }
    )
    return content
  }
}
