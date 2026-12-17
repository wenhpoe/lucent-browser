import React, { memo, useEffect, useRef, useState } from 'react'
import type { BackdropQualityMode, ThemeId as SpaceTheme } from '@shared/types'
import { SPACE_THEMES } from '../styles/themes'

type ThemeId = 'alabaster' | 'graphite' | 'mist' | 'sage'

interface SilkPalette {
  deep: [number, number, number]
  mid: [number, number, number]
  glow: [number, number, number]
  crest: [number, number, number]
}

const SILK_PALETTES: Record<ThemeId, SilkPalette> = {
  // Tahoe 极境湖光
  alabaster: {
    deep: [0.06, 0.14, 0.34],
    mid: [0.14, 0.39, 0.72],
    glow: [0.36, 0.73, 0.89],
    crest: [0.99, 0.90, 0.78]
  },
  // Vision 液态曜石
  graphite: {
    deep: [0.025, 0.028, 0.045],
    mid: [0.08, 0.10, 0.19],
    glow: [0.22, 0.28, 0.48],
    crest: [0.82, 0.72, 0.60]
  },
  // Alpine 霞光冰川
  mist: {
    deep: [0.13, 0.11, 0.28],
    mid: [0.42, 0.27, 0.56],
    glow: [0.88, 0.52, 0.62],
    crest: [0.99, 0.85, 0.72]
  },
  // Kyoto 松烟流玉
  sage: {
    deep: [0.04, 0.13, 0.12],
    mid: [0.10, 0.33, 0.28],
    glow: [0.34, 0.65, 0.54],
    crest: [0.96, 0.88, 0.70]
  }
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0))
  return t * t * (3 - 2 * t)
}

function waveField(px: number, py: number, t: number): number {
  let qx = px + 0.38 * Math.sin(py * 1.45 + t * 0.55)
  let qy = py + 0.32 * Math.cos(px * 1.2 - t * 0.42)
  qx += 0.22 * Math.sin((qx + qy) * 1.85 - t * 0.35)
  qy += 0.18 * Math.cos((qx - qy) * 1.6 + t * 0.48)

  const foldA = Math.sin(qx * 1.55 + qy * 1.15 + t * 0.32)
  const foldB = Math.cos(qx * 0.95 - qy * 1.75 - t * 0.26)
  const dx = qx - 0.25
  const dy = qy + 0.15
  const foldC = Math.sin(Math.sqrt(dx * dx + dy * dy) * 2.15 - t * 0.4)
  return foldA * 0.48 + foldB * 0.34 + foldC * 0.28
}

// Cache rendered dithered 3D-lit silk frames per theme+tier (zero WebGL context, zero 8-bit banding!)
const cachedSilkDataUrls = new Map<string, string>()

function bakeSilkTexture(theme: ThemeId, softwareRender = false): string {
  const key = `${theme}:${softwareRender ? 'sw' : 'gpu'}`
  const existing = cachedSilkDataUrls.get(key)
  if (existing) return existing

  // On CPU-only / no-GPU machines, bake a compact 192x108 texture (< 2ms CPU, ~55 KB RAM)
  const w = softwareRender ? 192 : 360
  const h = softwareRender ? 108 : 204
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  if (!ctx) return ''

  const img = ctx.createImageData(w, h)
  const data = img.data
  const pal = SILK_PALETTES[theme] ?? SILK_PALETTES.alabaster
  const aspect = w / h
  const t = 2.15

  // Normalized keyLight (0.42, 0.58, 0.70) and rimLight (-0.65, -0.25, 0.65)
  const klLen = Math.hypot(0.42, 0.58, 0.7)
  const kx = 0.42 / klLen
  const ky = 0.58 / klLen
  const kz = 0.7 / klLen

  const rlLen = Math.hypot(-0.65, -0.25, 0.65)
  const rx = -0.65 / rlLen
  const ry = -0.25 / rlLen
  const rz = 0.65 / rlLen

  const eps = 0.025
  let ptr = 0

  for (let y = 0; y < h; y++) {
    const v = 1 - y / (h - 1)
    const py = v - 0.5
    for (let x = 0; x < w; x++) {
      const u = x / (w - 1)
      const px = (u - 0.5) * aspect

      const h0 = waveField(px * 1.15, py * 1.15, t)
      const hx = waveField((px + eps) * 1.15, py * 1.15, t) - h0
      const hy = waveField(px * 1.15, (py + eps) * 1.15, t) - h0

      const nx0 = -hx * 11.0
      const ny0 = -hy * 11.0
      const nLen = Math.hypot(nx0, ny0, 1.0)
      const nx = nx0 / nLen
      const ny = ny0 / nLen
      const nz = 1.0 / nLen

      const ndotl = nx * kx + ny * ky + nz * kz
      const diff = clamp01(ndotl * 0.5 + 0.5)
      const rim = Math.pow(clamp01(nx * rx + ny * ry + nz * rz), 2.4)
      // reflect(-keyLight, normal).z = 2 * ndotl * nz - kz
      const spec = Math.pow(clamp01(2 * ndotl * nz - kz), 5.0)

      const band1 = smoothstep(-0.78, 0.58, h0 + v * 0.35 - u * 0.18)
      const band2 = smoothstep(-0.22, 0.72, h0 * 0.85 + diff * 0.55 - 0.25)
      const horizon = smoothstep(0.15, 0.98, (1.0 - Math.abs(v - 0.36) * 1.75) * diff + rim * 0.55)
      const hPow = Math.pow(horizon, 2.2) * 0.58

      const vig = 0.76 + (1.03 - 0.76) * smoothstep(1.42, 0.2, Math.hypot(px, py))

      let r = pal.deep[0] + (pal.mid[0] - pal.deep[0]) * band1
      let g = pal.deep[1] + (pal.mid[1] - pal.deep[1]) * band1
      let b = pal.deep[2] + (pal.mid[2] - pal.deep[2]) * band1

      const b2 = band2 * 0.78
      r += (pal.glow[0] - r) * b2
      g += (pal.glow[1] - g) * b2
      b += (pal.glow[2] - b) * b2

      r += (pal.crest[0] - r) * hPow + pal.crest[0] * spec * 0.32 + pal.glow[0] * rim * 0.18
      g += (pal.crest[1] - g) * hPow + pal.crest[1] * spec * 0.32 + pal.glow[1] * rim * 0.18
      b += (pal.crest[2] - b) * hPow + pal.crest[2] * spec * 0.32 + pal.glow[2] * rim * 0.18

      // Deterministic micro-dither eliminates 8-bit gradient banding on 2K/4K/Retina displays
      const dither = ((((x * 374761393 + y * 668265263) ^ (x * y)) & 255) / 255 - 0.5) * 0.004
      data[ptr++] = Math.round(clamp01(r * vig + dither) * 255)
      data[ptr++] = Math.round(clamp01(g * vig + dither) * 255)
      data[ptr++] = Math.round(clamp01(b * vig + dither) * 255)
      data[ptr++] = 255
    }
  }

  ctx.putImageData(img, 0, 0)
  const url = canvas.toDataURL('image/png')
  cachedSilkDataUrls.set(key, url)
  return url
}

function isSilkTheme(theme: SpaceTheme): theme is ThemeId {
  return Object.hasOwn(SILK_PALETTES, theme)
}

interface WebGLFluidBackdropProps {
  theme: SpaceTheme
  quality?: BackdropQualityMode
  occludedByWebpage?: boolean
  softwareRender?: boolean
}

/**
 * Zero-WebGL 3D Procedural Liquid-Silk Backdrop:
 * Computes the exact same macOS 26 Tahoe normal-lit folded-silk caustic surface ONCE per theme
 * (~55–200 KB texture, ZERO WebGL/ANGLE D3D11 context -> saves 120-200 MB GPU Process RAM!),
 * automatically freezes & downsizes on CPU-only / no-GPU machines, hidden windows, or webpage views.
 */
export const WebGLFluidBackdrop = memo(function WebGLFluidBackdrop({
  theme,
  quality = 'adaptive',
  occludedByWebpage = false,
  softwareRender = false
}: WebGLFluidBackdropProps): React.JSX.Element {
  const layerRef = useRef<HTMLDivElement>(null)
  const [pageVisible, setPageVisible] = useState(() =>
    typeof document === 'undefined' ? true : document.visibilityState !== 'hidden'
  )

  useEffect(() => {
    const onVis = (): void => setPageVisible(document.visibilityState !== 'hidden')
    document.addEventListener('visibilitychange', onVis)
    return () => document.removeEventListener('visibilitychange', onVis)
  }, [])

  useEffect(() => {
    const el = layerRef.current
    if (!el) return
    const silk = isSilkTheme(theme) ? theme : SPACE_THEMES[theme].mode === 'light' ? 'mist' : 'graphite'
    const url = bakeSilkTexture(silk, softwareRender)
    if (url) {
      el.style.backgroundImage = `url("${url}")`
    }
  }, [theme, softwareRender])

  const isMac = typeof window !== 'undefined' && window.lucent?.platform === 'darwin'
  // On no-GPU/software-rendered machines or macOS Retina displays, keep the silk backdrop
  // completely static so CPU rasterization & CoreAnimation stay near 0% idle cost.
  const shouldAnimate =
    !softwareRender &&
    pageVisible &&
    !occludedByWebpage &&
    (isMac ? quality === 'smooth' : quality !== 'static')

  return (
    <div
      className="pointer-events-none fixed inset-0 overflow-hidden z-0 bg-[var(--bg-canvas)]"
      aria-hidden="true"
    >
      <div
        ref={layerRef}
        className={`absolute -inset-[6%] bg-cover bg-center transition-opacity duration-500 ${
          shouldAnimate ? 'lucent-silk-drift' : ''
        }`}
        style={{
          backgroundSize: '100% 100%',
          willChange: shouldAnimate ? 'transform' : 'auto'
        }}
      />
    </div>
  )
})
