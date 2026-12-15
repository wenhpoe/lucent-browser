import { app } from 'electron'
import { readJson, persistOrThrow } from '@main/storage/atomic-json-store'
import { join } from 'path'
import type { AutofillProfileItem } from '@shared/types'

export class AutofillProfileStore {
  private filePath: string
  private profiles: AutofillProfileItem[]

  constructor(private changed: (items: AutofillProfileItem[]) => void = () => {}) {
    this.filePath = join(app.getPath('userData'), 'lucent-autofill-profiles.json')
    this.profiles = readJson<AutofillProfileItem[]>(this.filePath, [], Array.isArray)
  }

  replaceAll(items: AutofillProfileItem[]): void {
    const next = structuredClone(items)
    for (const item of next) {
      for (const key of Object.keys(item) as (keyof AutofillProfileItem)[]) {
        if (item[key] === undefined) delete item[key]
      }
    }
    persistOrThrow(this.filePath, next)
    this.profiles = next
    this.changed(this.list())
  }

  list(): AutofillProfileItem[] {
    return structuredClone(this.profiles)
  }

  getById(id: string): AutofillProfileItem | null {
    return this.profiles.find((p) => p.id === id) ?? null
  }

  upsert(input: Omit<AutofillProfileItem, 'id' | 'updatedAt'> & { id?: string }): AutofillProfileItem {
    const now = Date.now()
    const clean: AutofillProfileItem = {
      id: input.id || `af-${now}-${Math.random().toString(36).slice(2, 6)}`,
      label: input.label.trim() || input.fullName.trim() || '常用资料',
      fullName: input.fullName.trim(),
      email: input.email.trim(),
      phone: input.phone.trim(),
      company: input.company?.trim() || undefined,
      address: input.address?.trim() || undefined,
      city: input.city?.trim() || undefined,
      postalCode: input.postalCode?.trim() || undefined,
      taxId: input.taxId?.trim() || undefined,
      updatedAt: now
    }
    const exists = this.profiles.some(p => p.id === clean.id)
    this.replaceAll(exists ? this.profiles.map(p => p.id === clean.id ? { ...p, ...clean } : p) : [clean, ...this.profiles])
    return clean
  }

  remove(id: string): AutofillProfileItem[] {
    this.replaceAll(this.profiles.filter(p => p.id !== id))
    return this.list()
  }
}
