import { app } from 'electron'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs'
import { dirname, join } from 'path'
import type { LucentSettings, MemoryRecallMatch, SemanticMemoryItem } from '@shared/types'

const MAX_MEMORY_ENTRIES = 400
const HASH_DIMS = 192

interface StoredMemoryRecord {
  id: string
  url: string
  title: string
  snippet: string
  keywords: string
  visitedAt: number
  /** Local fast 192-dim semantic hash vector (always available offline, ~1 KB/page) */
  hashVec: number[]
  /** Optional dense Ollama embedding vector when Ollama provider is active */
  denseVec?: number[]
  denseModel?: string
}

function fnv1aHash(str: string): number {
  let h = 2166136261
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

/**
 * Extracts CJK characters + CJK bigrams + lowercase English/number tokens + 3-char subwords
 * so Chinese & English semantic/fuzzy queries match accurately even completely offline!
 */
function tokenizeForSemanticHash(raw: string): string[] {
  const text = raw.toLowerCase().replace(/https?:\/\/(www\.)?/g, ' ')
  const tokens: string[] = []

  // English / alphanumeric words + 3-char trigrams for fuzzy morphology
  const latinMatches = text.match(/[a-z0-9][a-z0-9_-]{1,28}/g) ?? []
  for (const w of latinMatches) {
    tokens.push(w)
    if (w.length >= 5) {
      for (let i = 0; i <= w.length - 3 && i < 8; i++) {
        tokens.push(`~${w.slice(i, i + 3)}`)
      }
    }
  }

  // CJK unigrams + bigrams (strong Chinese semantic signal without external tokenizer)
  const cjkRuns = text.match(/[\u4e00-\u9fff]+/g) ?? []
  for (const run of cjkRuns) {
    for (let i = 0; i < run.length; i++) {
      tokens.push(run[i])
      if (i + 1 < run.length) {
        tokens.push(run.slice(i, i + 2))
        // Extra weight for 2-char Chinese words
        tokens.push(`@${run.slice(i, i + 2)}`)
      }
    }
  }
  return tokens
}

function computeHashVector(text: string): number[] {
  const vec = new Float32Array(HASH_DIMS)
  const tokens = tokenizeForSemanticHash(text)
  for (const tok of tokens) {
    const h = fnv1aHash(tok)
    const idx = h % HASH_DIMS
    const sign = (h & 0x80000000) !== 0 ? -1 : 1
    vec[idx] += sign * (tok.startsWith('@') ? 1.6 : 1.0)
  }
  let normSq = 0
  for (let i = 0; i < HASH_DIMS; i++) normSq += vec[i] * vec[i]
  const norm = Math.sqrt(normSq) || 1
  const out: number[] = new Array(HASH_DIMS)
  for (let i = 0; i < HASH_DIMS; i++) {
    out[i] = Math.round((vec[i] / norm) * 1000) / 1000
  }
  return out
}

function cosineSimilarity(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length)
  if (len === 0) return 0
  let dot = 0
  let na = 0
  let nb = 0
  for (let i = 0; i < len; i++) {
    dot += a[i] * b[i]
    na += a[i] * a[i]
    nb += b[i] * b[i]
  }
  const denom = Math.sqrt(na) * Math.sqrt(nb)
  return denom > 0 ? dot / denom : 0
}

async function tryOllamaEmbed(text: string, settings: LucentSettings): Promise<number[] | null> {
  if (settings.embedding.provider !== 'ollama') return null
  const baseUrl = (settings.embedding.ollamaBaseUrl || 'http://localhost:11434').replace(/\/+$/, '')
  const model = settings.embedding.ollamaModel.trim() || 'bge-m3'
  try {
    const ctrl = new AbortController()
    const timer = setTimeout(() => ctrl.abort(), 2200)
    const res = await fetch(`${baseUrl}/api/embeddings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model, prompt: text.slice(0, 2000) }),
      signal: ctrl.signal
    })
    clearTimeout(timer)
    if (!res.ok) return null
    const json = (await res.json()) as { embedding?: number[] }
    if (!Array.isArray(json.embedding) || json.embedding.length < 32) return null
    return json.embedding
  } catch {
    return null
  }
}

export class SemanticMemoryEngine {
  private filePath: string
  private records: StoredMemoryRecord[]
  private saveTimer: ReturnType<typeof setTimeout> | null = null

  constructor() {
    this.filePath = join(app.getPath('userData'), 'lucent-semantic-memory.json')
    this.records = this.load()
  }

  private load(): StoredMemoryRecord[] {
    try {
      if (!existsSync(this.filePath)) return []
      const parsed = JSON.parse(readFileSync(this.filePath, 'utf-8'))
      return Array.isArray(parsed) ? (parsed as StoredMemoryRecord[]) : []
    } catch {
      return []
    }
  }

  private schedulePersist(): void {
    if (this.saveTimer) clearTimeout(this.saveTimer)
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null
      try {
        mkdirSync(dirname(this.filePath), { recursive: true })
        writeFileSync(this.filePath, JSON.stringify(this.records), 'utf-8')
      } catch {
        // Ignore disk errors
      }
    }, 900)
  }

  async indexPage(
    url: string,
    title: string,
    bodyText: string,
    settings: LucentSettings
  ): Promise<void> {
    if (!settings.browser.semanticMemoryEnabled) return
    if (!url || !/^https?:\/\//i.test(url)) return

    const cleanTitle = title.trim() || url
    const cleanBody = bodyText.replace(/\s+/g, ' ').trim().slice(0, 1600)
    if (cleanBody.length < 24 && cleanTitle.length < 4) return

    const combined = `${cleanTitle} ${cleanTitle} ${url} ${cleanBody}`
    const hashVec = computeHashVector(combined)
    const denseVec = await tryOllamaEmbed(combined, settings)

    const snippet = cleanBody.slice(0, 220) || cleanTitle
    const keywords = `${cleanTitle} ${url} ${cleanBody.slice(0, 600)}`.toLowerCase()
    const now = Date.now()

    const existingIdx = this.records.findIndex((r) => r.url === url)
    const rec: StoredMemoryRecord = {
      id: existingIdx !== -1 ? this.records[existingIdx].id : `mem-${now}-${Math.random().toString(36).slice(2, 6)}`,
      url,
      title: cleanTitle,
      snippet,
      keywords,
      visitedAt: now,
      hashVec,
      denseVec: denseVec ?? undefined,
      denseModel: denseVec ? settings.embedding.ollamaModel : undefined
    }

    if (existingIdx !== -1) {
      this.records.splice(existingIdx, 1)
    }
    this.records.unshift(rec)
    if (this.records.length > MAX_MEMORY_ENTRIES) {
      this.records.length = MAX_MEMORY_ENTRIES
    }
    this.schedulePersist()
  }

  async search(
    query: string,
    settings: LucentSettings,
    limit = 12
  ): Promise<SemanticMemoryItem[]> {
    const q = query.trim()
    if (!q) {
      return this.records.slice(0, limit).map((r) => ({
        id: r.id,
        url: r.url,
        title: r.title,
        snippet: r.snippet,
        visitedAt: r.visitedAt
      }))
    }

    const qHash = computeHashVector(q)
    const qDense = await tryOllamaEmbed(q, settings)
    const qLower = q.toLowerCase()
    const qParts = qLower.split(/\s+/).filter((p) => p.length >= 2)

    const scored = this.records
      .map((rec) => {
        let sim = cosineSimilarity(qHash, rec.hashVec)
        if (qDense && rec.denseVec && rec.denseVec.length === qDense.length) {
          const denseSim = cosineSimilarity(qDense, rec.denseVec)
          sim = denseSim * 0.72 + sim * 0.28
        }

        // Exact & partial keyword recall boost for Chinese/English phrases
        let lexicalBoost = 0
        if (rec.title.toLowerCase().includes(qLower)) lexicalBoost += 0.35
        else if (rec.keywords.includes(qLower)) lexicalBoost += 0.22
        else if (qParts.length > 0) {
          let hits = 0
          for (const part of qParts) {
            if (rec.keywords.includes(part)) hits++
          }
          lexicalBoost += (hits / qParts.length) * 0.25
        }

        const total = Math.min(0.99, Math.max(0, sim + lexicalBoost))
        return { rec, score: total }
      })
      .filter((x) => x.score >= 0.14)
      .sort((a, b) => b.score - a.score)
      .slice(0, limit)

    return scored.map(({ rec, score }) => ({
      id: rec.id,
      url: rec.url,
      title: rec.title,
      snippet: rec.snippet,
      visitedAt: rec.visitedAt,
      score: Math.round(score * 100)
    }))
  }

  /**
   * Proactive Memory Recall: given the currently open webpage, discovers semantically related
   * past pages stored in local memory (excluding the exact current URL).
   */
  findRelatedPages(
    currentUrl: string,
    title: string,
    bodyText: string,
    settings: LucentSettings,
    limit = 3
  ): MemoryRecallMatch[] {
    if (!settings.browser.semanticMemoryEnabled) return []
    if (!currentUrl || !/^https?:\/\//i.test(currentUrl) || this.records.length === 0) return []

    const normalize = (u: string): string => u.replace(/#.*$/, '').replace(/\/+$/, '').toLowerCase()
    const currentNorm = normalize(currentUrl)
    const querySeed = `${title.trim()} ${title.trim()} ${bodyText.replace(/\s+/g, ' ').trim().slice(0, 800)}`
    if (querySeed.trim().length < 10) return []

    const qHash = computeHashVector(querySeed)
    const scored = this.records
      .filter((rec) => normalize(rec.url) !== currentNorm)
      .map((rec) => ({
        rec,
        sim: cosineSimilarity(qHash, rec.hashVec)
      }))
      .filter((x) => x.sim >= 0.23)
      .sort((a, b) => b.sim - a.sim)
      .slice(0, limit)

    return scored.map(({ rec, sim }) => ({
      id: rec.id,
      url: rec.url,
      title: rec.title,
      snippet: rec.snippet,
      visitedAt: rec.visitedAt,
      score: Math.round(sim * 100)
    }))
  }

  getStats(settings: LucentSettings): { count: number; provider: string } {
    const denseCount = this.records.filter((r) => Boolean(r.denseVec)).length
    const provider =
      settings.embedding.provider === 'ollama' && denseCount > 0
        ? `Ollama (${settings.embedding.ollamaModel})`
        : '本地语义向量引擎 (离线零上传)'
    return { count: this.records.length, provider }
  }

  clear(): void {
    this.records = []
    this.schedulePersist()
  }
}
