import { app } from 'electron'
import { join } from 'node:path'
import { persistOrThrow, readJson } from './atomic-json-store'

// Shared by window-local engines. Only publish a new revision after the rename succeeds.
export class StoredList<T> {
  private readonly path: string
  private rows: T[]

  constructor(filename: string, private changed: (items: T[]) => void = () => {}) {
    this.path = join(app.getPath('userData'), filename)
    this.rows = readJson<T[]>(this.path, [], Array.isArray)
  }

  list(): T[] {
    return structuredClone(this.rows)
  }

  replaceAll(rows: T[]): void {
    const next = structuredClone(rows)
    persistOrThrow(this.path, next)
    this.rows = next
    this.changed(this.list())
  }
}
