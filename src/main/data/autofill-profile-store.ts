import { StoredList } from '@main/storage/stored-list'
import { markRemoved, type Deletions } from '@main/storage/collection-file'
import type { AutofillProfileItem } from '@shared/types'

export class AutofillProfileStore extends StoredList<AutofillProfileItem> {
  constructor(changed?: (items: AutofillProfileItem[]) => void) {
    super('lucent-autofill-profiles.json', changed)
  }

  override replaceAll(items: AutofillProfileItem[], deleted?: Deletions): void {
    const next = structuredClone(items)
    for (const item of next) {
      for (const key of Object.keys(item) as (keyof AutofillProfileItem)[]) {
        if (item[key] === undefined) delete item[key]
      }
    }
    super.replaceAll(next, deleted)
  }

  getById(id: string): AutofillProfileItem | null {
    return this.rows.find((p) => p.id === id) ?? null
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
    const exists = this.rows.some(p => p.id === clean.id)
    this.replaceAll(exists ? this.rows.map(p => p.id === clean.id ? { ...p, ...clean } : p) : [clean, ...this.rows])
    return clean
  }

  remove(id: string): AutofillProfileItem[] {
    this.replaceAll(this.rows.filter(p => p.id !== id), markRemoved(this.getById(id) ?? undefined))
    return this.list()
  }
}
