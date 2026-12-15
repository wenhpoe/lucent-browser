import { app, type Session } from 'electron'
import { readJson, queueJson } from '@main/storage/atomic-json-store'
import { existsSync, readFileSync } from 'fs'
import { dirname, extname, join, resolve } from 'path'
import type { ChromeExtensionInfo } from '@shared/types'

interface PersistedExtensionRecord {
  id: string
  name: string
  version: string
  description: string
  path: string
  enabled: boolean
  popupPath?: string
  installedAt: number
}

interface ExtensionManifest {
  name?: string
  version?: string
  description?: string
  icons?: Record<string, string>
  action?: { default_popup?: string; default_icon?: string | Record<string, string> }
  browser_action?: { default_popup?: string; default_icon?: string | Record<string, string> }
}

function readIconDataUrl(extDir: string, manifest: ExtensionManifest): string | undefined {
  const candidates: string[] = []
  if (manifest.icons) {
    for (const size of ['128', '64', '48', '32', '16']) {
      if (manifest.icons[size]) candidates.push(manifest.icons[size])
    }
    candidates.push(...Object.values(manifest.icons))
  }
  const actionIcon = manifest.action?.default_icon ?? manifest.browser_action?.default_icon
  if (typeof actionIcon === 'string') candidates.push(actionIcon)
  else if (actionIcon && typeof actionIcon === 'object') {
    candidates.push(...Object.values(actionIcon))
  }

  for (const rel of candidates) {
    try {
      const full = join(extDir, rel)
      if (!existsSync(full)) continue
      const buf = readFileSync(full)
      const ext = extname(full).toLowerCase()
      const mime =
        ext === '.svg'
          ? 'image/svg+xml'
          : ext === '.jpg' || ext === '.jpeg'
            ? 'image/jpeg'
            : ext === '.webp'
              ? 'image/webp'
              : 'image/png'
      return `data:${mime};base64,${buf.toString('base64')}`
    } catch {
      // Try next candidate
    }
  }
  return undefined
}

function readManifestMeta(extDir: string): {
  name: string
  version: string
  description: string
  popupPath?: string
  iconDataUrl?: string
} | null {
  const manifestPath = join(extDir, 'manifest.json')
  if (!existsSync(manifestPath)) return null
  try {
    const raw = JSON.parse(readFileSync(manifestPath, 'utf-8')) as ExtensionManifest
    const popupPath = raw.action?.default_popup || raw.browser_action?.default_popup || undefined
    return {
      name: (raw.name && !raw.name.startsWith('__MSG_') ? raw.name : '') || extDir.split(/[\\/]/).pop() || 'Chrome Extension',
      version: raw.version || '1.0.0',
      description: raw.description && !raw.description.startsWith('__MSG_') ? raw.description : '',
      popupPath,
      iconDataUrl: readIconDataUrl(extDir, raw)
    }
  } catch {
    return null
  }
}

export class ExtensionManager {
  private filePath: string
  private records: PersistedExtensionRecord[]
  private loadedSessions = new Set<Session>()
  private runtimeIdByPath = new Map<string, string>()
  private listeners = new Set<() => void>()

  constructor() {
    this.filePath = join(app.getPath('userData'), 'lucent-extensions.json')
    this.records = this.load()
  }

  onChange(cb: () => void): () => void {
    this.listeners.add(cb)
    return () => {
      this.listeners.delete(cb)
    }
  }

  private emit(): void {
    for (const cb of this.listeners) {
      try {
        cb()
      } catch {
        // Ignore
      }
    }
  }

  private load(): PersistedExtensionRecord[] {
    return readJson(this.filePath, [], Array.isArray)
  }

  private save(): void {
    void queueJson(this.filePath, this.records)
  }

  private async loadExtOnSession(sess: Session, dirPath: string): Promise<{ id: string }> {
    const extApi = (sess as unknown as {
      extensions?: {
        loadExtension: (p: string, opts?: { allowFileAccess?: boolean }) => Promise<{ id: string }>
      }
    }).extensions
    if (extApi && typeof extApi.loadExtension === 'function') {
      return extApi.loadExtension(dirPath, { allowFileAccess: true })
    }
    return sess.loadExtension(dirPath, { allowFileAccess: true })
  }

  private removeExtFromSession(sess: Session, id: string): void {
    const extApi = (sess as unknown as {
      extensions?: { removeExtension: (extId: string) => void }
    }).extensions
    if (extApi && typeof extApi.removeExtension === 'function') {
      extApi.removeExtension(id)
      return
    }
    sess.removeExtension(id)
  }

  private failures = new Map<string, string>()

  async attachToSession(sess: Session): Promise<void> {
    if (this.loadedSessions.has(sess)) return
    this.loadedSessions.add(sess)
    for (const rec of this.records) {
      if (!rec.enabled || !existsSync(rec.path)) continue
      try {
        const ext = await this.loadExtOnSession(sess, rec.path)
        rec.id = ext.id
        this.runtimeIdByPath.set(rec.path, ext.id)
      } catch (error) {
        this.failures.set(rec.path, '加载失败 · ' + String(error))
      }
    }
  }

  list(): ChromeExtensionInfo[] {
    return this.records.map((rec) => {
      const meta = readManifestMeta(rec.path)
      return {
        id: this.runtimeIdByPath.get(rec.path) || rec.id,
        name: meta?.name || rec.name,
        version: meta?.version || rec.version,
        description: meta?.description || rec.description,
        path: rec.path,
        enabled: rec.enabled && Boolean(meta) && !this.failures.has(rec.path),
        loadError: !meta ? '扩展目录或清单不可用' : this.failures.get(rec.path),
        iconDataUrl: meta?.iconDataUrl,
        popupPath: meta?.popupPath || rec.popupPath,
        installedAt: rec.installedAt
      }
    })
  }

  getEnabledCount(): number {
    return this.records.filter(r => r.enabled && this.runtimeIdByPath.has(r.path) && !this.failures.has(r.path)).length
  }

  getPopupUrl(extensionId: string): string | null {
    const item = this.list().find((e) => e.id === extensionId && e.enabled && e.popupPath)
    if (!item || !item.popupPath) return null
    const cleanPopup = item.popupPath.replace(/^\/+/, '')
    return `chrome-extension://${item.id}/${cleanPopup}`
  }

  async installFromDirectory(
    dirPath: string
  ): Promise<{ ok: boolean; extension?: ChromeExtensionInfo; error?: string }> {
    const absPath = resolve(dirPath)
    const meta = readManifestMeta(absPath)
    if (!meta) {
      return { ok: false, error: '所选目录未找到有效的 manifest.json（请先解压 CRX 扩展包）' }
    }

    let loadedId = `ext-${Date.now()}`
    for (const sess of this.loadedSessions) {
      try {
        const loaded = await this.loadExtOnSession(sess, absPath)
        loadedId = loaded.id
      } catch (err) {
        return {
          ok: false,
          error: `加载扩展失败：${err instanceof Error ? err.message : String(err)}`
        }
      }
    }

    this.failures.delete(absPath)
    this.runtimeIdByPath.set(absPath, loadedId)
    const existingIdx = this.records.findIndex((r) => r.path.toLowerCase() === absPath.toLowerCase())
    const rec: PersistedExtensionRecord = {
      id: loadedId,
      name: meta.name,
      version: meta.version,
      description: meta.description,
      path: absPath,
      enabled: true,
      popupPath: meta.popupPath,
      installedAt: Date.now()
    }
    if (existingIdx !== -1) {
      this.records[existingIdx] = rec
    } else {
      this.records.unshift(rec)
    }
    this.save()
    this.emit()
    const info = this.list().find((e) => e.path === absPath)
    return { ok: true, extension: info }
  }

  async setEnabled(idOrPath: string, enabled: boolean): Promise<ChromeExtensionInfo[]> {
    const rec = this.records.find((r) => r.id === idOrPath || r.path === idOrPath)
    if (!rec) return this.list()
    if (enabled && !readManifestMeta(rec.path)) return this.list()
    this.failures.delete(rec.path)
    rec.enabled = enabled

    for (const sess of this.loadedSessions) {
      try {
        if (enabled && existsSync(rec.path)) {
          const loaded = await this.loadExtOnSession(sess, rec.path)
          rec.id = loaded.id
          this.runtimeIdByPath.set(rec.path, loaded.id)
        } else {
          const rid = this.runtimeIdByPath.get(rec.path) || rec.id
          this.removeExtFromSession(sess, rid)
        }
      } catch (error) {
        this.failures.set(rec.path, '扩展状态变更失败 · ' + String(error))
      }
    }

    this.save()
    this.emit()
    return this.list()
  }

  remove(idOrPath: string): ChromeExtensionInfo[] {
    const rec = this.records.find((r) => r.id === idOrPath || r.path === idOrPath)
    if (!rec) return this.list()
    for (const sess of this.loadedSessions) {
      try {
        this.removeExtFromSession(sess, this.runtimeIdByPath.get(rec.path) || rec.id)
      } catch {
        // Ignore
      }
    }
    this.runtimeIdByPath.delete(rec.path)
    this.records = this.records.filter((r) => r !== rec)
    this.save()
    this.emit()
    return this.list()
  }
}
