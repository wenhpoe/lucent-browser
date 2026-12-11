import { app } from 'electron'
import { existsSync, readFileSync } from 'fs'
import { join } from 'path'
import type { EffectiveGraphicsTier, GraphicsRenderMode } from '@shared/types'

export interface GraphicsCapabilityState {
  detectedTier: EffectiveGraphicsTier
  reason: string
  hardwareAccelDisabledAtBoot: boolean
  gpuCrashCount: number
  adapterSummary: string
}

// Well-known PCI vendor IDs for software / virtualized / remote-desktop display adapters
const SOFTWARE_OR_VIRTUAL_VENDOR_IDS = new Set([
  0x1414, // Microsoft Basic Render Driver (WARP)
  0x15ad, // VMware SVGA
  0x80ee, // VirtualBox Graphics Adapter
  0x1b36, // Red Hat QXL / VirtIO
  0x1234, // QEMU / Bochs VGA
  0x1ab8, // Parallels Display Adapter
  0x1af4 // VirtIO GPU (software / para-virtualized)
])

const SOFTWARE_ADAPTER_REGEX =
  /swiftshader|basic render|basic display|llvmpipe|softpipe|vmware|virtualbox|qxl|parallels|remote desktop|rdpdd|citrix|hyper-v|microsoft basic|lavapipe|subzero/i

const state: GraphicsCapabilityState = {
  detectedTier: 'gpu',
  reason: '硬件 GPU 加速正常',
  hardwareAccelDisabledAtBoot: false,
  gpuCrashCount: 0,
  adapterSummary: ''
}

const listeners = new Set<(next: GraphicsCapabilityState) => void>()

function emitChange(): void {
  const snap = { ...state }
  for (const cb of listeners) {
    try {
      cb(snap)
    } catch {
      // Ignore listener errors
    }
  }
}

export function onGraphicsCapabilityChange(
  cb: (next: GraphicsCapabilityState) => void
): () => void {
  listeners.add(cb)
  return () => {
    listeners.delete(cb)
  }
}

export function getGraphicsCapability(): GraphicsCapabilityState {
  return { ...state }
}

export function resolveEffectiveGraphicsTier(mode?: GraphicsRenderMode): {
  tier: EffectiveGraphicsTier
  reason: string
} {
  if (mode === 'software') {
    return {
      tier: 'software',
      reason: state.hardwareAccelDisabledAtBoot
        ? '已手动开启无 GPU 极速模式（硬件加速进程已关闭）'
        : '已手动开启无 GPU 极速模式（已关闭高耗模糊与多余动效；重启后可彻底关闭 GPU 进程）'
    }
  }
  if (mode === 'gpu') {
    return {
      tier: 'gpu',
      reason: state.hardwareAccelDisabledAtBoot
        ? '已选择完整视觉模式（重启浏览器后恢复硬件 GPU 加速）'
        : '已手动开启完整视觉模式'
    }
  }
  return {
    tier: state.detectedTier,
    reason: state.reason
  }
}

function readSavedGraphicsModeSync(userDataDir: string): GraphicsRenderMode {
  try {
    const file = join(userDataDir, 'lucent-settings.json')
    if (!existsSync(file)) return 'auto'
    const parsed = JSON.parse(readFileSync(file, 'utf-8')) as {
      data?: { performance?: { graphicsMode?: string } }
    }
    const mode = parsed?.data?.performance?.graphicsMode
    if (mode === 'software' || mode === 'gpu' || mode === 'auto') {
      return mode
    }
  } catch {
    // Ignore read/parse errors at early boot
  }
  return 'auto'
}

/**
 * Must be called BEFORE `app.whenReady()`.
 * Disables Chromium's hardware GPU process upfront when the user selected `software` mode
 * or launched with `--disable-gpu` / `LUCENT_SOFTWARE_RENDER=1`, saving 120–180 MB RAM and
 * eliminating SwiftShader cold-start stalls on GPU-less machines & cloud VMs.
 */
export function applyEarlyGraphicsStartupPolicy(userDataDir: string): GraphicsRenderMode {
  const envForcedSoftware = process.env['LUCENT_SOFTWARE_RENDER'] === '1'
  const cliForcedSoftware =
    process.argv.includes('--disable-gpu') || process.argv.includes('--software-render')
  const savedMode = readSavedGraphicsModeSync(userDataDir)

  if (envForcedSoftware || cliForcedSoftware || savedMode === 'software') {
    app.disableHardwareAcceleration()
    state.hardwareAccelDisabledAtBoot = true
    state.detectedTier = 'software'
    state.reason = envForcedSoftware || cliForcedSoftware
      ? '通过启动参数启用了无 GPU 软件渲染模式'
      : '已启用无 GPU 极速模式（启动期未加载 GPU 进程）'
    return 'software'
  }
  return savedMode
}

interface RawGpuDevice {
  vendorId?: number
  deviceId?: number
  active?: boolean
  vendorString?: string
  deviceString?: string
  description?: string
}

/**
 * Runs asynchronously after `app.whenReady()` to inspect Chromium's live GPU feature status
 * and adapter list. Automatically switches to `'software'` tier on machines without a hardware GPU,
 * blacklisted drivers, cloud VMs, RDP sessions, or SwiftShader/WARP/llvmpipe fallback.
 */
export async function detectGraphicsCapability(): Promise<GraphicsCapabilityState> {
  if (state.hardwareAccelDisabledAtBoot) {
    return getGraphicsCapability()
  }

  let softwareDetected = false
  let reason = '硬件 GPU 加速正常'
  let adapterSummary = ''

  try {
    const features = app.getGPUFeatureStatus()
    const compositing = String(features?.gpu_compositing || '').toLowerCase()
    const raster = String(features?.rasterization || '').toLowerCase()

    if (
      compositing &&
      !compositing.startsWith('enabled') &&
      compositing !== 'unavailable_off_ok'
    ) {
      softwareDetected = true
      reason = `未检测到可用硬件 GPU 合成（${compositing}），已自动启用无 GPU 极速兼容模式`
    } else if (raster && raster.includes('software')) {
      softwareDetected = true
      reason = `当前处于 CPU 软件光栅化模式（${raster}），已自动关闭高耗模糊与多余动效`
    }
  } catch {
    // Ignore feature status read errors
  }

  try {
    const info = (await app.getGPUInfo('basic')) as { gpuDevice?: RawGpuDevice[] } | null
    const devices = Array.isArray(info?.gpuDevice) ? info.gpuDevice : []
    if (devices.length === 0) {
      softwareDetected = true
      reason = '未检测到物理显卡设备，已自动启用无 GPU 极速兼容模式'
    } else {
      const names: string[] = []
      let hasHardwareAdapter = false
      for (const dev of devices) {
        const label = [dev.vendorString, dev.deviceString, dev.description]
          .filter(Boolean)
          .join(' ')
          .trim()
        if (label) names.push(label)
        const isSoftVendor =
          typeof dev.vendorId === 'number' && SOFTWARE_OR_VIRTUAL_VENDOR_IDS.has(dev.vendorId)
        const isSoftName = label ? SOFTWARE_ADAPTER_REGEX.test(label) : false
        if (!isSoftVendor && !isSoftName && (dev.vendorId || label)) {
          hasHardwareAdapter = true
        }
      }
      adapterSummary = names.slice(0, 2).join(' / ')
      if (!hasHardwareAdapter) {
        softwareDetected = true
        reason = adapterSummary
          ? `检测到软件/虚拟显示适配器（${adapterSummary}），已自动启用无 GPU 极速兼容模式`
          : '检测到无硬件 GPU 适配器，已自动启用无 GPU 极速兼容模式'
      } else if (!softwareDetected && adapterSummary) {
        reason = `硬件 GPU 加速正常（${adapterSummary}）`
      }
    }
  } catch {
    // Ignore GPU info query errors
  }

  const nextTier: EffectiveGraphicsTier = softwareDetected ? 'software' : 'gpu'
  const changed =
    state.detectedTier !== nextTier ||
    state.reason !== reason ||
    state.adapterSummary !== adapterSummary

  state.detectedTier = nextTier
  state.reason = reason
  state.adapterSummary = adapterSummary

  if (changed) {
    emitChange()
  }
  return getGraphicsCapability()
}

/**
 * Live self-healing fallback when Chromium's GPU child process crashes or OOMs at runtime.
 */
export function reportGpuProcessCrash(crashReason: string): boolean {
  state.gpuCrashCount += 1
  const shouldDowngrade =
    state.detectedTier !== 'software' &&
    (state.gpuCrashCount >= 2 || crashReason === 'oom' || crashReason === 'launch-failed')

  if (shouldDowngrade) {
    state.detectedTier = 'software'
    state.reason = `检测到 GPU 进程异常退出（${crashReason}），已自动切换无 GPU 极速兼容模式`
    emitChange()
    return true
  }
  return false
}
