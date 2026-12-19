import { app } from 'electron'
import { join } from 'node:path'
import { persistOrThrow, readJson } from './atomic-json-store'

export type Deletions = Record<string, number>
type Collection<T> = { rows: T[]; deleted: Deletions }
type TimedRow = { id: string; updatedAt?: number; createdAt?: number }

export function mergeDeletions(local: Deletions = {}, remote: unknown = {}): Deletions {
  const result = new Map(Object.entries(local))
  if (!remote || typeof remote !== 'object' || Array.isArray(remote)) return { ...local }
  for (const [id, at] of Object.entries(remote)) {
    if (id && typeof at === 'number' && Number.isSafeInteger(at) && at > 0) {
      result.set(id, Math.max(result.get(id) ?? 0, at))
    }
  }
  return Object.fromEntries(result)
}

export function markRemoved(row?: TimedRow): Deletions {
  return row ? { [row.id]: Math.max(Date.now(), row.updatedAt ?? row.createdAt ?? 0) } : {}
}

// Keep the original array format until the first deletion. A single rename then commits both parts.
export class CollectionFile<T> {
  private path: string
  private deleted: Deletions = {}

  constructor(filename: string) {
    this.path = join(app.getPath('userData'), filename)
  }

  load(fallback: T[] = []): T[] {
    const data = readJson<T[] | Collection<T>>(this.path, structuredClone(fallback), value =>
      Array.isArray(value) || (Array.isArray(value?.rows) && !!value.deleted &&
        typeof value.deleted === 'object' && !Array.isArray(value.deleted)))
    if (Array.isArray(data)) return data
    this.deleted = mergeDeletions({}, data.deleted)
    return data.rows
  }

  deletions(): Deletions {
    return { ...this.deleted }
  }

  save(rows: T[], changes?: Deletions): void {
    const deleted = changes ? mergeDeletions(this.deleted, changes) : this.deleted
    persistOrThrow(this.path, Object.keys(deleted).length ? { rows, deleted } : rows)
    this.deleted = deleted
  }
}
