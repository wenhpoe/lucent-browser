import type { LucentChromeAPI } from '../preload/chrome-preload'
import type { LucentInstallerAPI } from '../preload/installer-preload'
import type { LucentOverlayAPI } from '../preload/overlay-preload'

declare global {
  interface Window {
    lucent: LucentChromeAPI
    lucentOverlay: LucentOverlayAPI
    lucentInstaller: LucentInstallerAPI
    __setInstallerDemoState?: (state: string) => void
  }
}

export {}
