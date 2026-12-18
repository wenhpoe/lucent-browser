import { app, shell, type DownloadItem } from 'electron'
import { access } from 'node:fs/promises'
import type { DownloadTarget } from '@main/ai-files/downloads'
import { readJson, queueJson as writeJsonSafe } from '@main/storage/atomic-json-store'
import { dirname, join } from 'path'
import type { BookmarkItem, ClipNoteItem, DownloadItemInfo, HistoryItem } from '@shared/types'

const MAX_HISTORY_ITEMS = 2000
const MAX_DOWNLOAD_HISTORY = 200

function readJsonArray<T>(filePath: string): T[] {
  return readJson<T[]>(filePath, [], Array.isArray)
}

export class BrowserDataStore {
  private historyPath: string
  private bookmarksPath: string
  private downloadsPath: string
  private notesPath: string

  private history: HistoryItem[]
  private bookmarks: BookmarkItem[]
  private readonly deletedPath = join(app.getPath('userData'), 'lucent-bookmark-deletions.json')
  private deleted = readJson<Record<string, number>>(this.deletedPath, {})

  bookmarkDeletions(): Record<string, number> {
    return { ...this.deleted }
  }

  replaceBookmarks(items: BookmarkItem[], deleted: Record<string, number>): void {
    this.deleted = deleted
    this.bookmarks = items
    void writeJsonSafe(this.deletedPath, this.deleted)
    void writeJsonSafe(this.bookmarksPath, this.bookmarks)
  }

  private markDeleted(id: string): void {
    this.deleted[id] = Date.now()
    void writeJsonSafe(this.deletedPath, this.deleted)
  }
  private downloads: DownloadItemInfo[]
  private notes: ClipNoteItem[]
  private liveDownloads = new Map<string, DownloadItem>()

  constructor() {
    const userData = app.getPath('userData')
    this.historyPath = join(userData, 'lucent-history.json')
    this.bookmarksPath = join(userData, 'lucent-bookmarks.json')
    this.downloadsPath = join(userData, 'lucent-downloads.json')
    this.notesPath = join(userData, 'lucent-notes.json')

    this.history = readJsonArray<HistoryItem>(this.historyPath)
    this.bookmarks = readJsonArray<BookmarkItem>(this.bookmarksPath)
    this.downloads = readJsonArray<DownloadItemInfo>(this.downloadsPath).map((d) =>
      d.state === 'progressing' ? { ...d, state: 'interrupted', isPaused: false } : d
    )
    this.notes = readJsonArray<ClipNoteItem>(this.notesPath)
  }

  // ==================== History ====================
  recordVisit(url: string, title: string, favicon?: string): void {
    if (!url || !/^https?:\/\//i.test(url)) return
    const now = Date.now()
    const cleanTitle = title?.trim() || url

    // Dedupe if same URL was visited within last 5 minutes; otherwise insert/update top
    const existingIdx = this.history.findIndex((h) => h.url === url)
    if (existingIdx !== -1) {
      const existing = this.history[existingIdx]
      const updated: HistoryItem = {
        ...existing,
        title: cleanTitle,
        favicon: favicon || existing.favicon,
        visitedAt: now,
        visitCount: existing.visitCount + 1
      }
      this.history.splice(existingIdx, 1)
      this.history.unshift(updated)
    } else {
      this.history.unshift({
        id: `hist-${now}-${Math.random().toString(36).slice(2, 6)}`,
        url,
        title: cleanTitle,
        favicon,
        visitedAt: now,
        visitCount: 1
      })
    }

    if (this.history.length > MAX_HISTORY_ITEMS) {
      this.history.length = MAX_HISTORY_ITEMS
    }
    writeJsonSafe(this.historyPath, this.history)
  }

  listHistory(query?: string): HistoryItem[] {
    if (!query?.trim()) return [...this.history]
    const q = query.trim().toLowerCase()
    return this.history.filter(
      (h) => h.title.toLowerCase().includes(q) || h.url.toLowerCase().includes(q)
    )
  }

  removeHistory(id: string): void {
    this.history = this.history.filter((h) => h.id !== id)
    writeJsonSafe(this.historyPath, this.history)
  }

  clearHistory(): void {
    this.history = []
    writeJsonSafe(this.historyPath, this.history)
  }

  // ==================== Bookmarks ====================
  listBookmarks(): BookmarkItem[] {
    return [...this.bookmarks]
  }

  isBookmarked(url: string): boolean {
    return this.bookmarks.some((b) => b.url === url)
  }

  toggleBookmark(url: string, title: string, favicon?: string, folder = '默认收藏'): {
    bookmarked: boolean
    items: BookmarkItem[]
  } {
    const idx = this.bookmarks.findIndex((b) => b.url === url)
    if (idx !== -1) {
      this.markDeleted(this.bookmarks[idx].id)
      this.bookmarks.splice(idx, 1)
      writeJsonSafe(this.bookmarksPath, this.bookmarks)
      return { bookmarked: false, items: this.listBookmarks() }
    }

    this.bookmarks.unshift({
      id: `bm-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      url,
      title: title?.trim() || url,
      favicon,
      folder,
      createdAt: Date.now()
    })
    writeJsonSafe(this.bookmarksPath, this.bookmarks)
    return { bookmarked: true, items: this.listBookmarks() }
  }

  removeBookmark(id: string): BookmarkItem[] {
    if (this.bookmarks.some(b => b.id === id)) this.markDeleted(id)
    this.bookmarks = this.bookmarks.filter((b) => b.id !== id)
    writeJsonSafe(this.bookmarksPath, this.bookmarks)
    return this.listBookmarks()
  }

  updateBookmark(
    id: string,
    patch: { title?: string; url?: string; folder?: string }
  ): BookmarkItem[] {
    const target = this.bookmarks.find((b) => b.id === id)
    if (!target) return this.listBookmarks()
    if (typeof patch.title === 'string' && patch.title.trim()) {
      target.title = patch.title.trim()
    }
    if (typeof patch.url === 'string' && patch.url.trim()) {
      target.url = patch.url.trim()
    }
    if (typeof patch.folder === 'string' && patch.folder.trim()) {
      target.folder = patch.folder.trim()
    }
    target.updatedAt = Date.now()
    writeJsonSafe(this.bookmarksPath, this.bookmarks)
    return this.listBookmarks()
  }

  /**
   * Imports standard Chrome / Edge / Firefox Netscape Bookmark HTML files while preserving folders.
   */
  importBookmarksHtml(html: string): { imported: number; skipped: number; items: BookmarkItem[] } {
    const existingUrls = new Set(this.bookmarks.map((b) => b.url))
    let imported = 0
    let skipped = 0
    const folderStack: string[] = []
    const tokenRe = /<H3[^>]*>([\s\S]*?)<\/H3>|<A\s+([^>]*)>([\s\S]*?)<\/A>|<\/DL>/gi
    const decodeEntities = (s: string): string =>
      s
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'")
        .replace(/<[^>]+>/g, '')
        .trim()

    let match: RegExpExecArray | null
    while ((match = tokenRe.exec(html)) !== null) {
      if (match[0].toUpperCase() === '</DL>') {
        if (folderStack.length > 0) folderStack.pop()
        continue
      }
      if (typeof match[1] === 'string') {
        const folderName = decodeEntities(match[1])
        if (folderName) folderStack.push(folderName)
        continue
      }
      const attrs = match[2] || ''
      const title = decodeEntities(match[3] || '')
      const hrefMatch = /HREF\s*=\s*"([^"]+)"/i.exec(attrs)
      const url = hrefMatch?.[1]?.trim() || ''
      if (!url || !/^https?:\/\//i.test(url)) {
        skipped++
        continue
      }
      if (existingUrls.has(url)) {
        skipped++
        continue
      }
      const iconMatch = /ICON\s*=\s*"([^"]+)"/i.exec(attrs)
      const folder = folderStack[folderStack.length - 1] || '导入书签'
      this.bookmarks.push({
        id: `bm-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        url,
        title: title || url,
        favicon: iconMatch?.[1],
        folder,
        createdAt: Date.now()
      })
      existingUrls.add(url)
      imported++
    }

    if (imported > 0) {
      writeJsonSafe(this.bookmarksPath, this.bookmarks)
    }
    return { imported, skipped, items: this.listBookmarks() }
  }

  exportBookmarksHtml(): string {
    const esc = (s: string): string =>
      s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
    const byFolder = new Map<string, BookmarkItem[]>()
    for (const bm of this.bookmarks) {
      const f = bm.folder || '默认收藏'
      const arr = byFolder.get(f) ?? []
      arr.push(bm)
      byFolder.set(f, arr)
    }
    const lines = [
      '<!DOCTYPE NETSCAPE-Bookmark-file-1>',
      '<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">',
      '<TITLE>Lucent Bookmarks</TITLE>',
      '<H1>Lucent Bookmarks</H1>',
      '<DL><p>'
    ]
    for (const [folder, items] of byFolder.entries()) {
      lines.push(`  <DT><H3>${esc(folder)}</H3>`)
      lines.push('  <DL><p>')
      for (const item of items) {
        const iconAttr = item.favicon ? ` ICON="${esc(item.favicon)}"` : ''
        lines.push(
          `    <DT><A HREF="${esc(item.url)}" ADD_DATE="${Math.floor(item.createdAt / 1000)}"${iconAttr}>${esc(item.title)}</A>`
        )
      }
      lines.push('  </DL><p>')
    }
    lines.push('</DL><p>')
    return lines.join('\n')
  }

  // ==================== Downloads ====================
  listDownloads(): DownloadItemInfo[] {
    return [...this.downloads]
  }

  async inspectDownloads(): Promise<DownloadItemInfo[]> {
    return Promise.all(this.downloads.map(async item => {
      if (item.state !== 'completed') return item
      try {
        await access(item.savePath)
        return { ...item, missing: false }
      } catch {
        return { ...item, missing: true }
      }
    }))
  }

  getActiveDownloadCount(): number {
    return this.downloads.filter((d) => d.state === 'progressing').length
  }

  trackDownload(
    item: DownloadItem,
    askBeforeDownload: boolean,
    onChange: (items: DownloadItemInfo[], justCompleted?: DownloadItemInfo) => void,
    target?: DownloadTarget
  ): void {
    const id = target?.id ?? `dl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
    const filename = target?.filename ?? (item.getFilename() || 'download')

    if (!target && !askBeforeDownload) {
      const downloadsDir = app.getPath('downloads')
      item.setSavePath(join(downloadsDir, filename))
    }

    const entry: DownloadItemInfo = {
      id,
      filename,
      taskId: target?.taskId,
      operationId: target?.operationId,
      url: target ? item.getURL().split(/[?#]/)[0].replace(/^(https?:\/\/)[^/]*@/, '$1').slice(0, 512) : item.getURL(),
      savePath: target ? '' : item.getSavePath(),
      totalBytes: item.getTotalBytes(),
      receivedBytes: item.getReceivedBytes(),
      state: 'progressing',
      isPaused: item.isPaused(),
      startedAt: Date.now()
    }

    this.liveDownloads.set(id, item)
    this.downloads.unshift(entry)
    if (this.downloads.length > MAX_DOWNLOAD_HISTORY) {
      this.downloads = this.downloads.filter((d, i) => i < MAX_DOWNLOAD_HISTORY || this.liveDownloads.has(d.id))
    }
    writeJsonSafe(this.downloadsPath, this.downloads)
    target?.progress(entry)
    onChange(this.listDownloads())

    item.on('updated', (_e, state) => {
      if (!target) entry.savePath = item.getSavePath() || entry.savePath
      entry.totalBytes = item.getTotalBytes()
      entry.receivedBytes = item.getReceivedBytes()
      entry.isPaused = item.isPaused()
      entry.state = state === 'interrupted' ? 'interrupted' : 'progressing'
      target?.progress(entry)
      onChange(this.listDownloads())
    })

    item.once('done', (_e, state) => {
      this.liveDownloads.delete(id)
      if (!target) entry.savePath = item.getSavePath() || entry.savePath
      entry.totalBytes = item.getTotalBytes()
      entry.receivedBytes = item.getReceivedBytes()
      entry.isPaused = false
      entry.state =
        state === 'completed'
          ? 'completed'
          : state === 'cancelled'
            ? 'cancelled'
            : 'interrupted'
      target?.finish(entry)
      writeJsonSafe(this.downloadsPath, this.downloads)
      onChange(this.listDownloads(), entry.state === 'completed' ? entry : undefined)
    })
  }

  togglePauseDownload(id: string): void {
    const live = this.liveDownloads.get(id)
    if (!live) return
    if (live.isPaused()) {
      live.resume()
    } else {
      live.pause()
    }
  }

  cancelDownload(id: string): void {
    const live = this.liveDownloads.get(id)
    if (live) {
      live.cancel()
    }
  }

  openDownloadedFile(savePath: string): void {
    if (savePath) {
      void shell.openPath(savePath)
    }
  }

  showDownloadInFolder(savePath: string): void {
    if (savePath) {
      shell.showItemInFolder(savePath)
    }
  }

  openDownloadsFolder(): void {
    void shell.openPath(app.getPath('downloads'))
  }

  clearFinishedDownloads(): DownloadItemInfo[] {
    this.downloads = this.downloads.filter((d) => this.liveDownloads.has(d.id))
    writeJsonSafe(this.downloadsPath, this.downloads)
    return this.listDownloads()
  }

  // ==================== Clip Notes & Side Scratchpad ====================
  listNotes(): ClipNoteItem[] {
    return [...this.notes].sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1
      return b.updatedAt - a.updatedAt
    })
  }

  createNote(input: {
    title: string
    content: string
    sourceUrl?: string
    sourceTitle?: string
  }): ClipNoteItem {
    const now = Date.now()
    const item: ClipNoteItem = {
      id: `note-${now}-${Math.random().toString(36).slice(2, 6)}`,
      title: input.title.trim().slice(0, 80) || '未命名便签',
      content: input.content,
      sourceUrl: input.sourceUrl,
      sourceTitle: input.sourceTitle,
      pinned: false,
      createdAt: now,
      updatedAt: now
    }
    this.notes.unshift(item)
    if (this.notes.length > 300) this.notes.length = 300
    writeJsonSafe(this.notesPath, this.notes)
    return item
  }

  updateNote(
    id: string,
    patch: { title?: string; content?: string; pinned?: boolean }
  ): ClipNoteItem | null {
    const target = this.notes.find((n) => n.id === id)
    if (!target) return null
    if (typeof patch.title === 'string') target.title = patch.title.slice(0, 80)
    if (typeof patch.content === 'string') target.content = patch.content
    if (typeof patch.pinned === 'boolean') target.pinned = patch.pinned
    target.updatedAt = Date.now()
    writeJsonSafe(this.notesPath, this.notes)
    return { ...target }
  }

  deleteNote(id: string): ClipNoteItem[] {
    this.notes = this.notes.filter((n) => n.id !== id)
    writeJsonSafe(this.notesPath, this.notes)
    return this.listNotes()
  }
}
