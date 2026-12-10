import { app } from 'electron'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs'
import { dirname, join } from 'path'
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

function readJsonSafe<T>(filePath: string, fallback: T): T {
  try {
    if (!existsSync(filePath)) return fallback
    return JSON.parse(readFileSync(filePath, 'utf-8')) as T
  } catch {
    return fallback
  }
}

function writeJsonSafe(filePath: string, data: unknown): void {
  try {
    mkdirSync(dirname(filePath), { recursive: true })
    writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf-8')
  } catch {
    // Ignore disk write errors cleanly
  }
}

export class SessionStore {
  private sessionPath: string
  private templatesPath: string
  private templates: StoredSessionTemplate[]
  private saveTimer: ReturnType<typeof setTimeout> | null = null

  constructor() {
    const userData = app.getPath('userData')
    this.sessionPath = join(userData, 'lucent-session.json')
    this.templatesPath = join(userData, 'lucent-session-templates.json')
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

  scheduleSave(snapshot: PersistedSession): void {
    if (this.saveTimer) clearTimeout(this.saveTimer)
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null
      writeJsonSafe(this.sessionPath, snapshot)
    }, 600)
  }

  saveImmediate(snapshot: PersistedSession): void {
    if (this.saveTimer) {
      clearTimeout(this.saveTimer)
      this.saveTimer = null
    }
    writeJsonSafe(this.sessionPath, snapshot)
  }

  dispose(): void {
    if (this.saveTimer) {
      clearTimeout(this.saveTimer)
      this.saveTimer = null
    }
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
    writeJsonSafe(this.templatesPath, this.templates)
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
    writeJsonSafe(this.templatesPath, this.templates)
    return this.listTemplates()
  }
}
