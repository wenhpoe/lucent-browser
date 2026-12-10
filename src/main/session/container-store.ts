import { app } from 'electron'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs'
import { dirname, join } from 'path'
import type { AccountContainer } from '@shared/types'

const DEFAULT_CONTAINERS: AccountContainer[] = [
  { id: 'work', name: '工作号', color: '#3b82f6', icon: '💼', createdAt: 1 },
  { id: 'alt', name: '小号 / 测试', color: '#a855f7', icon: '🧪', createdAt: 2 },
  { id: 'client', name: '客户 / 运维', color: '#10b981', icon: '🛡️', createdAt: 3 },
  { id: 'shop', name: '购物 / 社交', color: '#f59e0b', icon: '🛍️', createdAt: 4 }
]

export function getContainerPartition(containerId: string): string {
  const safe = containerId.replace(/[^a-zA-Z0-9_-]/g, '')
  return `persist:lucent-container-${safe || 'default'}`
}

export class AccountContainerStore {
  private filePath: string
  private items: AccountContainer[]

  constructor() {
    this.filePath = join(app.getPath('userData'), 'lucent-account-containers.json')
    this.items = this.load()
  }

  private load(): AccountContainer[] {
    try {
      if (!existsSync(this.filePath)) return DEFAULT_CONTAINERS.map((c) => ({ ...c }))
      const parsed = JSON.parse(readFileSync(this.filePath, 'utf-8'))
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed as AccountContainer[]
      }
      return DEFAULT_CONTAINERS.map((c) => ({ ...c }))
    } catch {
      return DEFAULT_CONTAINERS.map((c) => ({ ...c }))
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

  list(): AccountContainer[] {
    return this.items.map((c) => ({ ...c }))
  }

  getById(id: string): AccountContainer | null {
    return this.items.find((c) => c.id === id) ?? null
  }

  upsert(input: { id?: string; name: string; color?: string; icon?: string }): AccountContainer {
    const existing = input.id ? this.items.find((c) => c.id === input.id) : undefined
    if (existing) {
      existing.name = input.name.trim() || existing.name
      if (input.color) existing.color = input.color
      if (input.icon) existing.icon = input.icon
      this.save()
      return { ...existing }
    }
    const created: AccountContainer = {
      id: `cnt-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
      name: input.name.trim() || '自定义容器',
      color: input.color || '#06b6d4',
      icon: input.icon || '🏷️',
      createdAt: Date.now()
    }
    this.items.push(created)
    this.save()
    return { ...created }
  }

  remove(id: string): AccountContainer[] {
    this.items = this.items.filter((c) => c.id !== id)
    this.save()
    return this.list()
  }

  replaceAll(next: AccountContainer[]): void {
    if (!Array.isArray(next) || next.length === 0) return
    this.items = next.map((c) => ({ ...c }))
    this.save()
  }
}
