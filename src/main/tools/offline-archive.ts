import { app } from 'electron'
import { assertActive, type Context } from '@main/ai-files/operations'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'fs'
import { dirname, join } from 'path'
import { pathToFileURL } from 'url'
import type { OfflineArchiveItem } from '@shared/types'
import type { BrowserManager } from '@main/window/browser-manager'
import { extractPageContent } from '@main/ai/page-extractor'

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

/**
 * Captures the current article DOM + inlines visible content images (<= 450KB each)
 * as base64 data URLs inside the page so the saved HTML stays 100% readable offline
 * even if the original URL 404s or gets deleted!
 */
const CAPTURE_OFFLINE_HTML_SCRIPT = `(async () => {
  const root = document.querySelector('article, main, [role="main"], .article, .post-content, .markdown-body') || document.body;
  const clone = root.cloneNode(true);
  clone.querySelectorAll('script, style, iframe, noscript, nav, footer, #__lucent_agent_hud__, #__lucent_ghost_writer__, #__lucent_workflow_rec__').forEach((n) => n.remove());

  const imgs = Array.from(clone.querySelectorAll('img')).slice(0, 24);
  for (const img of imgs) {
    try {
      const src = img.getAttribute('src') || img.getAttribute('data-src') || '';
      if (!src || src.startsWith('data:')) continue;
      const absUrl = new URL(src, location.href).href;
      const res = await fetch(absUrl, { credentials: 'include' });
      if (!res.ok) continue;
      const blob = await res.blob();
      if (blob.size > 450 * 1024) continue;
      const dataUrl = await new Promise((resolve) => {
        const reader = new FileReader();
        reader.onloadend = () => resolve(String(reader.result || ''));
        reader.onerror = () => resolve('');
        reader.readAsDataURL(blob);
      });
      if (dataUrl) {
        img.setAttribute('src', dataUrl);
        img.removeAttribute('srcset');
      }
    } catch {}
  }

  return {
    title: document.title || location.hostname,
    url: location.href,
    html: clone.innerHTML.slice(0, 1_800_000)
  };
})()`

export class OfflineArchiveManager {
  private dirPath: string
  private indexPath: string
  private items: OfflineArchiveItem[]

  constructor(private browser: BrowserManager) {
    this.dirPath = join(app.getPath('userData'), 'lucent-offline-archive')
    this.indexPath = join(this.dirPath, 'index.json')
    this.items = this.load()
  }

  private load(): OfflineArchiveItem[] {
    try {
      if (!existsSync(this.indexPath)) return []
      const parsed = JSON.parse(readFileSync(this.indexPath, 'utf-8'))
      return Array.isArray(parsed) ? (parsed as OfflineArchiveItem[]) : []
    } catch {
      return []
    }
  }

  private saveIndex(): void {
    try {
      mkdirSync(dirname(this.indexPath), { recursive: true })
      writeFileSync(this.indexPath, JSON.stringify(this.items, null, 2), 'utf-8')
    } catch {
      // Ignore
    }
  }

  list(query?: string): OfflineArchiveItem[] {
    const q = (query || '').trim().toLowerCase()
    if (!q) return this.items.map((i) => ({ ...i }))
    return this.items
      .filter(
        (i) =>
          i.title.toLowerCase().includes(q) ||
          i.domain.toLowerCase().includes(q) ||
          i.excerpt.toLowerCase().includes(q) ||
          i.tags.some((t) => t.toLowerCase().includes(q))
      )
      .map((i) => ({ ...i }))
  }

  async saveActiveTab(tabId?: string, ctx?: Context): Promise<OfflineArchiveItem> {
    const id = tabId || this.browser.getStateSnapshot().activeTabId
    if (!id) throw new Error('没有可归档的活动标签页。')
    const info = this.browser.getTabInfo(id)
    const wc = this.browser.getTabWebContents(id)
    if (!info || !wc || info.isInternal || wc.isDestroyed()) {
      throw new Error('请先打开一篇真实网页再保存离线归档。')
    }

    const [captured, extracted] = await Promise.all([
      wc.executeJavaScript(CAPTURE_OFFLINE_HTML_SCRIPT) as Promise<{
        title: string
        url: string
        html: string
      }>,
      extractPageContent(id, wc).catch(() => ({ markdown: '', title: info.title, url: info.url }))
    ])

    const archiveId = `arc-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`
    const domain = (() => {
      try {
        return new URL(info.url).hostname.replace(/^www\./i, '')
      } catch {
        return ''
      }
    })()

    const savedAt = Date.now()
    let filePath = join(this.dirPath, `${archiveId}.html`)
    const standaloneDoc = `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(captured.title)} · Lucent 离线归档</title>
  <style>
    body { margin:0; background:#0e131f; color:#e2e8f0; font-family:-apple-system,BlinkMacSystemFont,"PingFang SC","Segoe UI",sans-serif; line-height:1.78; }
    .banner { position:sticky; top:0; z-index:99; padding:10px 22px; background:rgba(15,23,42,0.92); border-bottom:1px solid rgba(255,255,255,0.1); backdrop-filter:blur(14px); display:flex; align-items:center; justify-content:space-between; font-size:12.5px; color:#94a3b8; }
    .banner a { color:#60a5fa; text-decoration:none; }
    .article { max-width:860px; margin:32px auto 96px; padding:0 24px; }
    .article img { max-width:100%; height:auto; border-radius:10px; }
    .article a { color:#60a5fa; }
    .article pre, .article code { background:rgba(255,255,255,0.08); border-radius:6px; padding:2px 6px; overflow-x:auto; }
    .article pre { padding:14px; }
  </style>
</head>
<body>
  <div class="banner">
    <span>📦 Lucent 本地防 404 离线快照 · 存档于 ${new Date(savedAt).toLocaleString('zh-CN')}</span>
    <a href="${escapeHtml(info.url)}" target="_blank">访问原链接 (${escapeHtml(domain)})</a>
  </div>
  <main class="article">
    <h1>${escapeHtml(captured.title)}</h1>
    ${captured.html}
  </main>
</body>
</html>`

    if (ctx) {
      const { files } = this.browser
      await files.ready(ctx)
      files.storage.validate(this.indexPath)
      const result = await files.save(ctx, Buffer.from(standaloneDoc), '.html', captured.title || archiveId)
      assertActive(ctx)
      files.storage.validate(this.indexPath)
      filePath = result.savePath
    } else {
      mkdirSync(this.dirPath, { recursive: true })
      writeFileSync(filePath, standaloneDoc, 'utf-8')
    }

    const item: OfflineArchiveItem = {
      id: archiveId,
      url: info.url,
      title: captured.title || info.title || info.url,
      domain,
      excerpt: (extracted.markdown || '').replace(/\s+/g, ' ').trim().slice(0, 260),
      filePath,
      byteSize: Buffer.byteLength(standaloneDoc, 'utf-8'),
      savedAt,
      isRead: false,
      tags: domain ? [domain] : []
    }
    if (ctx) {
      this.browser.files.storage.ensure(this.dirPath)
      writeFileSync(this.indexPath, JSON.stringify([item, ...this.items], null, 2), 'utf-8')
      this.items.unshift(item)
    } else {
      this.items.unshift(item)
      this.saveIndex()
    }
    this.browser.sendToast(`已离线归档「${item.title.slice(0, 24)}」（含内嵌图片，防 404）`, 'success')
    return item
  }

  openArchive(id: string): boolean {
    const item = this.items.find((i) => i.id === id)
    if (!item || !existsSync(item.filePath)) return false
    item.isRead = true
    this.saveIndex()
    const fileUrl = pathToFileURL(item.filePath).href
    this.browser.createTab(fileUrl, true)
    return true
  }

  toggleRead(id: string): OfflineArchiveItem[] {
    const item = this.items.find((i) => i.id === id)
    if (item) {
      item.isRead = !item.isRead
      this.saveIndex()
    }
    return this.list()
  }

  remove(id: string): OfflineArchiveItem[] {
    const item = this.items.find((i) => i.id === id)
    if (item && existsSync(item.filePath)) {
      try {
        rmSync(item.filePath, { force: true })
      } catch {
        // Ignore
      }
    }
    this.items = this.items.filter((i) => i.id !== id)
    this.saveIndex()
    return this.list()
  }
}
