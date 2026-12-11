import { app } from 'electron'
import { createHash } from 'crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'fs'
import { dirname, join } from 'path'

export type TranslationEngineTag = 'llm' | 'free'

export interface TranslationCacheEntry {
  tr: string
  engine: TranslationEngineTag
  ts: number
}

export interface TranslationCacheStats {
  entries: number
  bytes: number
}

const MAX_ENTRIES = 8000
const TTL_MS = 30 * 24 * 60 * 60 * 1000 // 30 days
const SAVE_DEBOUNCE_MS = 1500

interface DiskPayload {
  version: 1
  entries: Record<string, TranslationCacheEntry>
}

export class BilingualTranslationCache {
  private map = new Map<string, TranslationCacheEntry>()
  private loaded = false
  private dirty = false
  private saveTimer: NodeJS.Timeout | null = null
  private customPath?: string

  constructor(customPath?: string) {
    this.customPath = customPath
  }

  private getFilePath(): string {
    if (this.customPath) return this.customPath
    return join(app.getPath('userData'), 'lucent-translation-cache.json')
  }

  static makeKey(text: string, targetCode: 'zh-CN' | 'en'): string {
    const normalized = text.replace(/\s+/g, ' ').trim()
    const hash = createHash('sha1').update(normalized).digest('hex').slice(0, 20)
    return `${targetCode}:${hash}`
  }

  private ensureLoaded(): void {
    if (this.loaded) return
    this.loaded = true
    const filePath = this.getFilePath()
    if (!existsSync(filePath)) return
    try {
      const raw = readFileSync(filePath, 'utf-8')
      const parsed = JSON.parse(raw) as Partial<DiskPayload>
      const entries = parsed?.entries
      if (!entries || typeof entries !== 'object') return
      const now = Date.now()
      const validPairs: Array<[string, TranslationCacheEntry]> = []
      for (const [k, v] of Object.entries(entries)) {
        if (
          v &&
          typeof v.tr === 'string' &&
          v.tr.trim().length > 0 &&
          typeof v.ts === 'number' &&
          now - v.ts < TTL_MS
        ) {
          validPairs.push([
            k,
            {
              tr: v.tr,
              engine: v.engine === 'llm' ? 'llm' : 'free',
              ts: v.ts
            }
          ])
        }
      }
      // Sort oldest -> newest so Map insertion order reflects true LRU recency
      validPairs.sort((a, b) => a[1].ts - b[1].ts)
      const trimmed =
        validPairs.length > MAX_ENTRIES ? validPairs.slice(validPairs.length - MAX_ENTRIES) : validPairs
      for (const [k, v] of trimmed) {
        this.map.set(k, v)
      }
      if (trimmed.length !== Object.keys(entries).length) {
        this.scheduleSave()
      }
    } catch {
      // Corrupt or unreadable cache file — start fresh silently
      this.map.clear()
    }
  }

  get(text: string, targetCode: 'zh-CN' | 'en'): TranslationCacheEntry | null {
    this.ensureLoaded()
    const key = BilingualTranslationCache.makeKey(text, targetCode)
    const entry = this.map.get(key)
    if (!entry) return null
    const now = Date.now()
    if (now - entry.ts >= TTL_MS) {
      this.map.delete(key)
      this.scheduleSave()
      return null
    }
    // Touch LRU position
    entry.ts = now
    this.map.delete(key)
    this.map.set(key, entry)
    return entry
  }

  set(text: string, targetCode: 'zh-CN' | 'en', tr: string, engine: TranslationEngineTag): void {
    const cleanTr = tr.trim()
    if (!cleanTr) return
    this.ensureLoaded()
    const key = BilingualTranslationCache.makeKey(text, targetCode)
    const entry: TranslationCacheEntry = {
      tr: cleanTr,
      engine,
      ts: Date.now()
    }
    if (this.map.has(key)) {
      this.map.delete(key)
    }
    this.map.set(key, entry)

    // Evict oldest LRU entries when exceeding capacity
    while (this.map.size > MAX_ENTRIES) {
      const oldestKey = this.map.keys().next().value
      if (oldestKey === undefined) break
      this.map.delete(oldestKey)
    }
    this.scheduleSave()
  }

  private scheduleSave(): void {
    this.dirty = true
    if (this.saveTimer) clearTimeout(this.saveTimer)
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null
      this.flushSync()
    }, SAVE_DEBOUNCE_MS)
  }

  flushSync(): void {
    if (this.saveTimer) {
      clearTimeout(this.saveTimer)
      this.saveTimer = null
    }
    if (!this.dirty && !this.loaded) return
    if (!this.dirty) return
    const filePath = this.getFilePath()
    try {
      mkdirSync(dirname(filePath), { recursive: true })
      const entriesObj: Record<string, TranslationCacheEntry> = {}
      for (const [k, v] of this.map.entries()) {
        entriesObj[k] = v
      }
      const payload: DiskPayload = {
        version: 1,
        entries: entriesObj
      }
      const tmpPath = `${filePath}.tmp`
      writeFileSync(tmpPath, JSON.stringify(payload), 'utf-8')
      renameSync(tmpPath, filePath)
      this.dirty = false
    } catch {
      // Ignore disk write failure
    }
  }

  getStats(): TranslationCacheStats {
    this.ensureLoaded()
    if (this.dirty) {
      this.flushSync()
    }
    const filePath = this.getFilePath()
    let bytes = 0
    try {
      if (existsSync(filePath)) {
        bytes = statSync(filePath).size
      }
    } catch {
      bytes = 0
    }
    return {
      entries: this.map.size,
      bytes
    }
  }

  clear(): { cleared: number } {
    this.ensureLoaded()
    const cleared = this.map.size
    this.map.clear()
    this.dirty = true
    this.flushSync()
    return { cleared }
  }
}

export const translationCache = new BilingualTranslationCache()

export function getTranslationCacheStats(): TranslationCacheStats {
  return translationCache.getStats()
}

export function clearTranslationCache(): { cleared: number } {
  return translationCache.clear()
}

export function flushTranslationCacheSync(): void {
  translationCache.flushSync()
}
