import { app, clipboard, nativeImage } from 'electron'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs'
import { dirname, join } from 'path'
import type { DropShelfItem } from '@shared/types'
import { IPC } from '@shared/ipc-channels'
import type { BrowserManager } from '@main/window/browser-manager'

const MAX_SHELF_ITEMS = 45

export class DropShelfManager {
  private filePath: string
  private items: DropShelfItem[]
  private pollTimer: ReturnType<typeof setInterval> | null = null
  private lastClipHash = ''

  constructor(private browser: BrowserManager) {
    this.filePath = join(app.getPath('userData'), 'lucent-drop-shelf.json')
    this.items = this.load()
    this.seedClipboardHash()
    this.startClipboardWatcher()
  }

  private load(): DropShelfItem[] {
    try {
      if (!existsSync(this.filePath)) return []
      const parsed = JSON.parse(readFileSync(this.filePath, 'utf-8'))
      return Array.isArray(parsed) ? (parsed as DropShelfItem[]) : []
    } catch {
      return []
    }
  }

  private save(): void {
    try {
      mkdirSync(dirname(this.filePath), { recursive: true })
      writeFileSync(this.filePath, JSON.stringify(this.items, null, 2), 'utf-8')
    } catch {
      // Ignore
    }
  }

  private emitUpdated(): void {
    if (!this.browser.chromeView.webContents.isDestroyed()) {
      this.browser.chromeView.webContents.send(IPC.SHELF_UPDATED, this.list())
    }
  }

  private seedClipboardHash(): void {
    try {
      const txt = clipboard.readText().trim()
      if (txt) this.lastClipHash = `t:${txt.slice(0, 120)}:${txt.length}`
    } catch {
      // Ignore
    }
  }

  private startClipboardWatcher(): void {
    if (this.pollTimer) clearInterval(this.pollTimer)
    this.pollTimer = setInterval(() => {
      if (this.browser.isIncognito || this.browser.window.isDestroyed()) return
      try {
        const txt = clipboard.readText().trim()
        if (txt && txt.length >= 2 && txt.length <= 4000) {
          const hash = `t:${txt.slice(0, 120)}:${txt.length}`
          if (hash !== this.lastClipHash) {
            this.lastClipHash = hash
            const isUrl = /^https?:\/\/\S+$/i.test(txt)
            this.add({
              kind: isUrl ? 'url' : 'text',
              content: txt,
              title: isUrl ? txt.replace(/^https?:\/\/(www\.)?/i, '').slice(0, 42) : txt.slice(0, 38),
              fromClipboard: true
            })
          }
        }
      } catch {
        // Ignore transient clipboard lock on Windows
      }
    }, 1800)
  }

  dispose(): void {
    if (this.pollTimer) {
      clearInterval(this.pollTimer)
      this.pollTimer = null
    }
  }

  list(): DropShelfItem[] {
    return this.items.map((it) => ({ ...it }))
  }

  add(input: {
    kind: 'text' | 'url' | 'image'
    content: string
    title?: string
    sourceUrl?: string
    fromClipboard?: boolean
  }): DropShelfItem {
    const cleanContent = input.content.trim()
    // Deduplicate identical recent content by bumping it to top
    const existingIdx = this.items.findIndex(
      (x) => x.kind === input.kind && x.content === cleanContent
    )
    if (existingIdx !== -1) {
      const [existing] = this.items.splice(existingIdx, 1)
      existing.createdAt = Date.now()
      this.items.unshift(existing)
      this.save()
      this.emitUpdated()
      return existing
    }

    const item: DropShelfItem = {
      id: `sh-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
      kind: input.kind,
      content: cleanContent,
      title: input.title?.trim() || cleanContent.slice(0, 40),
      sourceUrl: input.sourceUrl,
      fromClipboard: Boolean(input.fromClipboard),
      createdAt: Date.now()
    }
    this.items.unshift(item)
    if (this.items.length > MAX_SHELF_ITEMS) {
      // Keep pinned items while trimming oldest unpinned
      const pinned = this.items.filter((i) => i.pinned)
      const unpinned = this.items.filter((i) => !i.pinned).slice(0, Math.max(10, MAX_SHELF_ITEMS - pinned.length))
      this.items = [...pinned, ...unpinned]
    }
    this.save()
    this.emitUpdated()
    return item
  }

  remove(id: string): DropShelfItem[] {
    this.items = this.items.filter((i) => i.id !== id)
    this.save()
    this.emitUpdated()
    return this.list()
  }

  clear(onlyClipboard = false): DropShelfItem[] {
    this.items = onlyClipboard ? this.items.filter((i) => !i.fromClipboard || i.pinned) : []
    this.save()
    this.emitUpdated()
    return this.list()
  }

  copyItem(id: string): boolean {
    const item = this.items.find((i) => i.id === id)
    if (!item) return false
    try {
      if (item.kind === 'image' && item.content.startsWith('data:image/')) {
        const img = nativeImage.createFromDataURL(item.content)
        clipboard.writeImage(img)
      } else {
        this.lastClipHash = `t:${item.content.slice(0, 120)}:${item.content.length}`
        clipboard.writeText(item.content)
      }
      this.browser.sendToast('已复制到剪贴板', 'info')
      return true
    } catch {
      return false
    }
  }
}
