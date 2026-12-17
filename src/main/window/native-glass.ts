import type { BaseWindow, WebContentsView } from 'electron'

export type SystemGlass = 'acrylic' | 'vibrancy' | 'none'

export function supportedGlass(
  platform: string, release: string, reduced: boolean
): SystemGlass {
  if (reduced) return 'none'
  if (platform === 'darwin') return 'vibrancy'
  const build = Number(release.split('.')[2])
  return platform === 'win32' && build >= 22621 ? 'acrylic' : 'none'
}

export class NativeGlass {
  private current: SystemGlass = 'none'

  get active(): boolean {
    return this.current !== 'none'
  }

  apply(window: BaseWindow, chrome: WebContentsView, target: SystemGlass, fallback: string): void {
    if (target !== this.current) {
      try {
        if (target === 'acrylic') window.setBackgroundMaterial('acrylic')
        else if (target === 'vibrancy') window.setVibrancy('under-window')
        else if (this.current === 'acrylic') window.setBackgroundMaterial('none')
        else window.setVibrancy(null)
        this.current = target
      } catch (error) {
        console.warn('System glass unavailable, using internal surfaces', error)
        this.current = 'none'
      }
    }
    const color = this.active ? '#00000000' : fallback
    window.setBackgroundColor(color)
    chrome.setBackgroundColor(color)
  }
}
