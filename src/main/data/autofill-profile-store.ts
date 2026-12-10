import { app } from 'electron'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs'
import { dirname, join } from 'path'
import type { AutofillProfileItem } from '@shared/types'

export class AutofillProfileStore {
  private filePath: string
  private profiles: AutofillProfileItem[]

  constructor() {
    this.filePath = join(app.getPath('userData'), 'lucent-autofill-profiles.json')
    this.profiles = this.load()
  }

  private load(): AutofillProfileItem[] {
    try {
      if (!existsSync(this.filePath)) return []
      const parsed = JSON.parse(readFileSync(this.filePath, 'utf-8'))
      return Array.isArray(parsed) ? (parsed as AutofillProfileItem[]) : []
    } catch {
      return []
    }
  }

  private save(): void {
    try {
      mkdirSync(dirname(this.filePath), { recursive: true })
      writeFileSync(this.filePath, JSON.stringify(this.profiles, null, 2), 'utf-8')
    } catch {
      // Ignore disk errors
    }
  }

  list(): AutofillProfileItem[] {
    return [...this.profiles]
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
    const idx = this.profiles.findIndex((p) => p.id === clean.id)
    if (idx !== -1) {
      this.profiles[idx] = clean
    } else {
      this.profiles.unshift(clean)
    }
    this.save()
    return clean
  }

  remove(id: string): AutofillProfileItem[] {
    this.profiles = this.profiles.filter((p) => p.id !== id)
    this.save()
    return this.list()
  }
}
