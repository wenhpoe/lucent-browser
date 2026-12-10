import { app, nativeImage, type NativeImage } from 'electron'
import { existsSync, readFileSync } from 'fs'
import { join } from 'path'

let cachedAppIcon: NativeImage | null = null
let cachedTrayIcon: NativeImage | null = null

function resolveIconAsset(filename: string): string | null {
  const candidates = [
    join(app.getAppPath(), 'assets', 'icons', filename),
    join(__dirname, '../../assets/icons', filename),
    join(process.cwd(), 'assets', 'icons', filename)
  ]
  for (const p of candidates) {
    if (existsSync(p)) return p
  }
  return null
}

function buildMultiDpiIcon(
  specs: Array<{ file: string; width: number; height: number; scaleFactor: number }>
): NativeImage | null {
  const img = nativeImage.createEmpty()
  let added = 0
  for (const spec of specs) {
    const filePath = resolveIconAsset(spec.file)
    if (!filePath) continue
    try {
      const buffer = readFileSync(filePath)
      img.addRepresentation({
        scaleFactor: spec.scaleFactor,
        width: spec.width,
        height: spec.height,
        buffer
      })
      added++
    } catch {
      // Skip unreadable candidate cleanly
    }
  }
  return added > 0 && !img.isEmpty() ? img : null
}

export function getLucentAppIcon(): NativeImage {
  if (!cachedAppIcon) {
    cachedAppIcon =
      buildMultiDpiIcon([
        { file: 'lucent-icon-64.png', width: 64, height: 64, scaleFactor: 1.0 },
        { file: 'lucent-icon-256.png', width: 256, height: 256, scaleFactor: 2.0 }
      ]) ??
      (() => {
        const fallback = resolveIconAsset('lucent-icon-256.png')
        return fallback ? nativeImage.createFromPath(fallback) : nativeImage.createEmpty()
      })()
  }
  return cachedAppIcon
}

export function getLucentDockIcon(): NativeImage {
  const highRes =
    buildMultiDpiIcon([
      { file: 'lucent-icon-512.png', width: 512, height: 512, scaleFactor: 1.0 },
      { file: 'lucent-icon-1024.png', width: 1024, height: 1024, scaleFactor: 2.0 }
    ]) ?? getLucentAppIcon()
  return highRes
}

export function getLucentTrayIcon(): NativeImage {
  if (!cachedTrayIcon) {
    if (process.platform === 'darwin') {
      // macOS Menu Bar icons look crispest at 18x18 logical points (@2x 36px)
      const base =
        buildMultiDpiIcon([
          { file: 'lucent-icon-32.png', width: 18, height: 18, scaleFactor: 1.0 },
          { file: 'lucent-icon-64.png', width: 36, height: 36, scaleFactor: 2.0 }
        ]) ?? getLucentAppIcon().resize({ width: 18, height: 18, quality: 'best' })
      cachedTrayIcon = base
    } else {
      cachedTrayIcon =
        buildMultiDpiIcon([
          { file: 'lucent-icon-16.png', width: 16, height: 16, scaleFactor: 1.0 },
          { file: 'lucent-icon-32.png', width: 32, height: 32, scaleFactor: 2.0 }
        ]) ?? getLucentAppIcon().resize({ width: 32, height: 32, quality: 'best' })
    }
  }
  return cachedTrayIcon
}
