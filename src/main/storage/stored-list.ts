import { CollectionFile, type Deletions } from './collection-file'

// Shared by window-local engines. Only publish a new revision after the rename succeeds.
export class StoredList<T> {
  private readonly file: CollectionFile<T>
  protected rows: T[]

  constructor(filename: string, private changed: (items: T[]) => void = () => {}, defaults: T[] = []) {
    this.file = new CollectionFile(filename)
    this.rows = this.file.load(defaults)
  }

  list(): T[] {
    return structuredClone(this.rows)
  }

  deletions(): Deletions {
    return this.file.deletions()
  }

  replaceAll(rows: T[], deleted?: Deletions): void {
    const next = structuredClone(rows)
    this.file.save(next, deleted)
    this.rows = next
    this.changed(this.list())
  }
}
