import { animeScene } from './anime'
import type { ThemeId } from './types'

export const parts = [
  ['toolbar', '工具栏'],
  ['address', '地址栏'],
  ['rail', '标签栏'],
  ['tabs', '标签与分组'],
  ['search', '新标签页搜索框'],
  ['dock', '底部快捷栏'],
  ['page', '内置页面'],
  ['cards', '列表与卡片'],
  ['assistant', 'AI 侧栏'],
  ['popup', '菜单与弹窗'],
  ['buttons', '按钮'],
  ['inputs', '输入框']
] as const

export const choices = [
  ['auto', '跟随全局'],
  ['clear', '透明'],
  ['frosted', '磨砂'],
  ['water', '水波纹']
] as const

export type Part = typeof parts[number][0]
export type Choice = typeof choices[number][0]
export type Overrides = Partial<Record<Part, Exclude<Choice, 'auto'>>>

export function withChoice(current: Overrides, part: Part, choice: Choice): Overrides {
  const next = { ...current }
  if (choice === 'auto') delete next[part]
  else next[part] = choice
  return next
}

export function resolveParts(current: Overrides, enabled: boolean, globalWater: boolean): Overrides {
  if (!enabled) return {}
  if (!globalWater) return current
  const result: Overrides = { ...current }
  for (const [id] of parts) result[id] ??= 'water'
  return result
}

export interface GlassSettings {
  surfaceStyle: 'matte' | 'liquid-glass' | 'system-glass'
  glassOpacity: number
  glassBlur: number
  glassTexture: 'smooth' | 'water'
  glassParts: Overrides
  sceneMotion: 'auto' | 'on' | 'off'
}

export const DEFAULT_GLASS: GlassSettings = {
  surfaceStyle: 'liquid-glass',
  glassOpacity: 68,
  glassBlur: 55,
  glassTexture: 'smooth',
  glassParts: {},
  sceneMotion: 'auto'
}

type ThemeFinish = Pick<GlassSettings, 'glassOpacity' | 'glassBlur' | 'glassParts'>

function themeFinish(theme: ThemeId): ThemeFinish {
  const scene = animeScene(theme)
  if (!scene) return DEFAULT_GLASS
  return {
    glassOpacity: 100 - scene.transparency,
    glassBlur: 62,
    glassParts: { popup: 'frosted', assistant: 'frosted', page: 'frosted', dock: 'water' }
  }
}

// Only follow the collection while the user is still using the previous theme's defaults.
export function switchThemeFinish<T extends GlassSettings>(ui: T, from: ThemeId, to: ThemeId): T {
  if (from === to || (!animeScene(from) && !animeScene(to))) return ui
  const previous = themeFinish(from)
  if (ui.glassTexture !== 'smooth' || ui.glassOpacity !== previous.glassOpacity ||
      ui.glassBlur !== previous.glassBlur ||
      parts.some(([id]) => ui.glassParts[id] !== previous.glassParts[id])) return ui
  const { glassOpacity, glassBlur, glassParts } = themeFinish(to)
  return { ...ui, glassOpacity, glassBlur, glassParts: { ...glassParts } }
}

export interface Appearance {
  glass: GlassSettings
  theme: ThemeId
  graphicsTier: 'gpu' | 'software'
  systemActive: boolean
  staticBackdrop: boolean
}

function percent(input: unknown, fallback: number): number {
  return typeof input === 'number' && Number.isFinite(input)
    ? Math.round(Math.max(0, Math.min(100, input))) : fallback
}

export function normalizeGlass(input: Partial<GlassSettings> = {}): GlassSettings {
  const glassParts: Overrides = {}
  for (const [id] of parts) {
    const chosen = input.glassParts?.[id]
    if (chosen === 'clear' || chosen === 'frosted' || chosen === 'water') glassParts[id] = chosen
  }
  const { surfaceStyle, sceneMotion } = input
  return {
    surfaceStyle: surfaceStyle === 'matte' || surfaceStyle === 'system-glass' ? surfaceStyle : 'liquid-glass',
    glassOpacity: percent(input.glassOpacity, DEFAULT_GLASS.glassOpacity),
    glassBlur: percent(input.glassBlur, DEFAULT_GLASS.glassBlur),
    glassTexture: input.glassTexture === 'water' ? 'water' : 'smooth',
    glassParts,
    sceneMotion: sceneMotion === 'on' || sceneMotion === 'off' ? sceneMotion : 'auto'
  }
}

// Keep the on-disk opacity field compatible with v1 presets. Only the slider uses transparency.
export function glassSurface(glass: GlassSettings, dark: boolean) {
  const enabled = glass.surfaceStyle !== 'matte'
  const amount = enabled ? (100 - glass.glassOpacity) / 100 : 0
  const alpha = 1 - amount + Math.max(0, amount - .32) * (dark ? .5 : .58)
  return {
    alpha,
    panel: 1 - (1 - alpha) * .56,
    blur: enabled ? glass.glassBlur * .4 : 0,
    water: enabled && glass.glassTexture === 'water',
    finishes: resolveParts(glass.glassParts, enabled, glass.glassTexture === 'water')
  }
}
