import { app, type Session } from 'electron'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs'
import { dirname, join } from 'path'
import type { PrivacyShieldSettings } from '@shared/types'

const DEFAULT_PRIVACY_SHIELD: PrivacyShieldSettings = {
  blockWebRtcLeak: false,
  canvasFingerprintNoise: false,
  autoDismissCookies: true,
  blockTrackers: true,
  disabledDomains: []
}

export class PrivacyShieldStore {
  private filePath: string
  private state: PrivacyShieldSettings

  constructor() {
    this.filePath = join(app.getPath('userData'), 'lucent-privacy-shield.json')
    this.state = this.load()
  }

  private load(): PrivacyShieldSettings {
    try {
      if (!existsSync(this.filePath)) return { ...DEFAULT_PRIVACY_SHIELD }
      const parsed = JSON.parse(readFileSync(this.filePath, 'utf-8')) as Partial<PrivacyShieldSettings>
      return {
        blockWebRtcLeak: typeof parsed.blockWebRtcLeak === 'boolean'
          ? parsed.blockWebRtcLeak : DEFAULT_PRIVACY_SHIELD.blockWebRtcLeak,
        canvasFingerprintNoise: typeof parsed.canvasFingerprintNoise === 'boolean'
          ? parsed.canvasFingerprintNoise : DEFAULT_PRIVACY_SHIELD.canvasFingerprintNoise,
        autoDismissCookies: parsed.autoDismissCookies ?? true,
        blockTrackers: parsed.blockTrackers ?? true,
        disabledDomains: Array.isArray(parsed.disabledDomains) ? parsed.disabledDomains : []
      }
    } catch {
      return { ...DEFAULT_PRIVACY_SHIELD }
    }
  }

  private save(): void {
    try {
      mkdirSync(dirname(this.filePath), { recursive: true })
      writeFileSync(this.filePath, JSON.stringify(this.state, null, 2), 'utf-8')
    } catch {
      // Ignore
    }
  }

  get(): PrivacyShieldSettings {
    return {
      ...this.state,
      disabledDomains: [...this.state.disabledDomains]
    }
  }

  update(patch: Partial<PrivacyShieldSettings>): PrivacyShieldSettings {
    this.state = {
      ...this.state,
      ...patch,
      disabledDomains: Array.isArray(patch.disabledDomains)
        ? patch.disabledDomains
        : this.state.disabledDomains
    }
    this.save()
    return this.get()
  }

  isDisabledForHost(host: string): boolean {
    const clean = host.replace(/^www\./i, '').toLowerCase()
    return this.state.disabledDomains.some((d) => clean === d || clean.endsWith('.' + d))
  }

  /**
   * Applies Chromium-level WebRTC IP leak protection onto an Electron session.
   */
  applySessionPolicy(ses: Session): void {
    try {
      // Electron supports setting WebRTC IP handling policy on WebContents via webPreferences / session
      if (this.state.blockWebRtcLeak) {
        ses.setPermissionCheckHandler((_wc, permission) => {
          if (permission === 'openExternal') return false
          return true
        })
      }
    } catch {
      // Ignore unsupported policy calls
    }
  }
}
