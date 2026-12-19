import { StoredList } from '@main/storage/stored-list'
import { markRemoved } from '@main/storage/collection-file'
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

export class AccountContainerStore extends StoredList<AccountContainer> {
  constructor() {
    super('lucent-account-containers.json', undefined, DEFAULT_CONTAINERS)
  }

  getById(id: string): AccountContainer | null {
    return this.rows.find((c) => c.id === id) ?? null
  }

  upsert(input: { id?: string; name: string; color?: string; icon?: string }): AccountContainer {
    const items = this.list()
    const existing = input.id ? items.find((c) => c.id === input.id) : undefined
    if (existing) {
      existing.name = input.name.trim() || existing.name
      if (input.color) existing.color = input.color
      if (input.icon) existing.icon = input.icon
      existing.updatedAt = Date.now()
      this.replaceAll(items)
      return existing
    }
    const created: AccountContainer = {
      id: `cnt-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
      name: input.name.trim() || '自定义容器',
      color: input.color || '#06b6d4',
      icon: input.icon || '🏷️',
      createdAt: Date.now()
    }
    this.replaceAll([...items, created])
    return { ...created }
  }

  remove(id: string): AccountContainer[] {
    this.replaceAll(this.rows.filter(c => c.id !== id), markRemoved(this.getById(id) ?? undefined))
    return this.list()
  }
}
