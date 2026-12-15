import { app } from 'electron'
import { readJson as readJsonSafe, persistOrThrow as writeJsonAtomicSync, queueJson, reportFailure } from '@main/storage/atomic-json-store'
import { join } from 'path'
import type { SessionTemplateSummary, TabGroupColorId } from '@shared/types'

export interface PersistedSpace {
  id: string
  name: string
  customName: boolean
  isolated: boolean
  activeTabId: string | null
  splitTabId: string | null
  splitRatio: number
  lastActiveAt: number
}

export interface PersistedTabGroup {
  id: string
  name: string
  color: TabGroupColorId
  collapsed: boolean
}

export interface PersistedTab {
  id: string
  spaceId: string
  url: string
  title: string
  favicon?: string
  groupId?: string
  isPinned: boolean
  zoomFactor: number
  lastActiveAt: number
}

export interface PersistedSession {
  receivedIds?: string[]
  version: 1
  savedAt: number
  activeSpaceId: string
  activeTabId: string | null
  spaces: PersistedSpace[]
  tabGroups: PersistedTabGroup[]
  tabs: PersistedTab[]
}

export interface StoredSessionTemplate {
  id: string
  name: string
  createdAt: number
  snapshot: PersistedSession
}


export class SessionStore {
  private sessionPath: string
  private templatesPath: string
  private templates: StoredSessionTemplate[]
  private saveTimer: ReturnType<typeof setTimeout> | null = null
  private pendingFactory: (() => PersistedSession) | null = null
  private writeInFlight = false
  private needsRewrite = false

  private received = new Set<string>()
  private pendingReceipt = new Set<string>()

  hasReceipt(id: string): boolean {
    return this.received.has(id)
  }

  commitHandoff(id: string, snapshot: () => PersistedSession, apply: () => void): void {
    if (this.received.has(id)) return
    if (!this.pendingReceipt.has(id)) {
      apply()
      this.pendingReceipt.add(id)
    }
    this.saveImmediate(snapshot())
  }

  private withReceipts(snapshot: PersistedSession): PersistedSession {
    return { ...snapshot, receivedIds: [...this.received, ...this.pendingReceipt] }
  }

  constructor() {
    const userData = app.getPath('userData')
    this.sessionPath = join(userData, 'lucent-session.json')
    this.templatesPath = join(userData, 'lucent-session-templates.json')
    const previous = readJsonSafe<PersistedSession | null>(this.sessionPath, null)
    this.received = new Set(previous?.receivedIds ?? [])
    const raw = readJsonSafe<StoredSessionTemplate[]>(this.templatesPath, [])
    this.templates = Array.isArray(raw) ? raw : []
  }

  loadLastSession(): PersistedSession | null {
    const data = readJsonSafe<PersistedSession | null>(this.sessionPath, null)
    if (!data || !Array.isArray(data.spaces) || !Array.isArray(data.tabs) || data.tabs.length === 0) {
      return null
    }
    return data
  }

  /**
   * Lazy debounced async atomic persistence:
   * Never serializes 80+ tabs on every 16ms state broadcast and never blocks the Electron main event loop.
   */
  scheduleSave(snapshotOrFactory: PersistedSession | (() => PersistedSession)): void {
    this.pendingFactory =
      typeof snapshotOrFactory === 'function' ? snapshotOrFactory : () => snapshotOrFactory
    if (this.saveTimer) clearTimeout(this.saveTimer)
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null
      void this.flushAsync()
    }, 1400)
  }

  private async flushAsync(): Promise<void> {
    if (this.writeInFlight) {
      this.needsRewrite = true
      return
    }
    const factory = this.pendingFactory
    if (!factory) return
    this.pendingFactory = null
    this.writeInFlight = true
    try {
      const snapshot = factory()
      await queueJson(this.sessionPath, this.withReceipts(snapshot), 0)
    } catch (error) {
      reportFailure(this.sessionPath, error)
    } finally {
      this.writeInFlight = false
      if (this.needsRewrite && this.pendingFactory) {
        this.needsRewrite = false
        void this.flushAsync()
      }
    }
  }

  saveImmediate(snapshot: PersistedSession): void {
    if (this.saveTimer) {
      clearTimeout(this.saveTimer)
      this.saveTimer = null
    }
    this.pendingFactory = null
    this.needsRewrite = false
    const next = this.withReceipts(snapshot)
    writeJsonAtomicSync(this.sessionPath, next)
    this.received = new Set(next.receivedIds)
    this.pendingReceipt.clear()
  }

  dispose(): void {
    if (this.saveTimer) {
      clearTimeout(this.saveTimer)
      this.saveTimer = null
    }
    this.pendingFactory = null
    this.needsRewrite = false
  }

  listTemplates(): SessionTemplateSummary[] {
    return this.templates.map((t) => ({
      id: t.id,
      name: t.name,
      createdAt: t.createdAt,
      spaceCount: t.snapshot.spaces.length,
      tabCount: t.snapshot.tabs.length
    }))
  }

  saveTemplate(name: string, snapshot: PersistedSession): SessionTemplateSummary {
    const cleanName = name.trim().slice(0, 40) || `工作场景 ${this.templates.length + 1}`
    const tpl: StoredSessionTemplate = {
      id: `tpl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: cleanName,
      createdAt: Date.now(),
      snapshot
    }
    this.templates.unshift(tpl)
    if (this.templates.length > 30) this.templates.length = 30
    writeJsonAtomicSync(this.templatesPath, this.templates)
    return {
      id: tpl.id,
      name: tpl.name,
      createdAt: tpl.createdAt,
      spaceCount: tpl.snapshot.spaces.length,
      tabCount: tpl.snapshot.tabs.length
    }
  }

  getTemplate(id: string): StoredSessionTemplate | null {
    return this.templates.find((t) => t.id === id) ?? null
  }

  deleteTemplate(id: string): SessionTemplateSummary[] {
    this.templates = this.templates.filter((t) => t.id !== id)
    writeJsonAtomicSync(this.templatesPath, this.templates)
    return this.listTemplates()
  }
}
