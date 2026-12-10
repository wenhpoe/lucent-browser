import { app } from 'electron'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs'
import { dirname, join } from 'path'
import type { SitePermissionDecision, SitePermissionType } from '@shared/types'

export const ALL_SITE_PERMISSIONS: SitePermissionType[] = [
  'camera',
  'microphone',
  'notifications',
  'geolocation',
  'clipboard',
  'popups'
]

export const PERMISSION_LABELS: Record<SitePermissionType, string> = {
  camera: '摄像头',
  microphone: '麦克风',
  notifications: '桌面通知',
  geolocation: '地理位置',
  clipboard: '剪贴板读取',
  popups: '弹出窗口'
}

export function normalizeOriginSafe(rawUrl: string): string | null {
  try {
    const u = new URL(rawUrl)
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null
    return u.origin
  } catch {
    return null
  }
}

export function mapElectronPermission(
  permission: string,
  details?: { mediaTypes?: Array<'video' | 'audio'> }
): SitePermissionType | 'auto-allow' | null {
  if (
    permission === 'fullscreen' ||
    permission === 'pointerLock' ||
    permission === 'clipboard-sanitized-write' ||
    permission === 'mediaKeySystem' ||
    permission === 'storage-access' ||
    permission === 'top-level-storage-access' ||
    permission === 'screen-wake-lock' ||
    permission === 'background-sync'
  ) {
    return 'auto-allow'
  }
  if (permission === 'notifications') return 'notifications'
  if (permission === 'geolocation') return 'geolocation'
  if (permission === 'clipboard-read') return 'clipboard'
  if (permission === 'openExternal' || permission === 'window-management') return 'popups'
  if (permission === 'media') {
    const types = details?.mediaTypes ?? []
    if (types.includes('video')) return 'camera'
    if (types.includes('audio')) return 'microphone'
    return 'camera'
  }
  return null
}

type PersistedPermissions = Record<string, Partial<Record<SitePermissionType, SitePermissionDecision>>>

export class SitePermissionsStore {
  private filePath: string
  private rules: PersistedPermissions

  constructor() {
    this.filePath = join(app.getPath('userData'), 'lucent-site-permissions.json')
    this.rules = this.load()
  }

  private load(): PersistedPermissions {
    try {
      if (!existsSync(this.filePath)) return {}
      const parsed = JSON.parse(readFileSync(this.filePath, 'utf-8'))
      return parsed && typeof parsed === 'object' ? (parsed as PersistedPermissions) : {}
    } catch {
      return {}
    }
  }

  private save(): void {
    try {
      mkdirSync(dirname(this.filePath), { recursive: true })
      writeFileSync(this.filePath, JSON.stringify(this.rules, null, 2), 'utf-8')
    } catch {
      // Ignore disk errors
    }
  }

  getDecision(origin: string, permission: SitePermissionType): SitePermissionDecision {
    return this.rules[origin]?.[permission] ?? 'ask'
  }

  getForOrigin(origin: string): Record<SitePermissionType, SitePermissionDecision> {
    const existing = this.rules[origin] ?? {}
    return {
      camera: existing.camera ?? 'ask',
      microphone: existing.microphone ?? 'ask',
      notifications: existing.notifications ?? 'ask',
      geolocation: existing.geolocation ?? 'ask',
      clipboard: existing.clipboard ?? 'ask',
      popups: existing.popups ?? 'ask'
    }
  }

  setDecision(origin: string, permission: SitePermissionType, decision: SitePermissionDecision): void {
    if (!origin) return
    if (!this.rules[origin]) this.rules[origin] = {}
    if (decision === 'ask') {
      delete this.rules[origin][permission]
      if (Object.keys(this.rules[origin]).length === 0) {
        delete this.rules[origin]
      }
    } else {
      this.rules[origin][permission] = decision
    }
    this.save()
  }

  clearOrigin(origin: string): void {
    if (this.rules[origin]) {
      delete this.rules[origin]
      this.save()
    }
  }
}
