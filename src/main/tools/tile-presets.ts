import { app } from 'electron'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs'
import { dirname, join } from 'path'
import type { TileLayoutMode, TileLayoutPreset } from '@shared/types'

export class TilePresetStore {
  private filePath: string
  private presets: TileLayoutPreset[]

  constructor() {
    this.filePath = join(app.getPath('userData'), 'lucent-tile-presets.json')
    this.presets = this.load()
  }

  private load(): TileLayoutPreset[] {
    try {
      if (!existsSync(this.filePath)) return []
      const parsed = JSON.parse(readFileSync(this.filePath, 'utf-8'))
      return Array.isArray(parsed) ? (parsed as TileLayoutPreset[]) : []
    } catch {
      return []
    }
  }

  private save(): void {
    try {
      mkdirSync(dirname(this.filePath), { recursive: true })
      writeFileSync(this.filePath, JSON.stringify(this.presets, null, 2), 'utf-8')
    } catch {
      // Ignore
    }
  }

  list(): TileLayoutPreset[] {
    return this.presets.map((p) => ({ ...p, urls: [...p.urls] }))
  }

  savePreset(input: {
    name: string
    mode: TileLayoutMode
    urls: string[]
    ratioX: number
    ratioY: number
  }): TileLayoutPreset {
    const preset: TileLayoutPreset = {
      id: `tile-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
      name: input.name.trim() || `多屏工作台 (${input.mode})`,
      mode: input.mode,
      urls: input.urls.filter(Boolean).slice(0, 4),
      ratioX: input.ratioX,
      ratioY: input.ratioY,
      createdAt: Date.now()
    }
    this.presets.unshift(preset)
    this.save()
    return preset
  }

  remove(id: string): TileLayoutPreset[] {
    this.presets = this.presets.filter((p) => p.id !== id)
    this.save()
    return this.list()
  }
}
