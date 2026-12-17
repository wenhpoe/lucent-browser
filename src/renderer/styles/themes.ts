import { THEMES, type ThemeId } from '@shared/types'
import { animeScene } from '@shared/anime'
import { editions } from '../appearance/Editions'

export interface SpaceThemeMeta {
  id: ThemeId
  name: string
  subtitle: string
  mode: 'light' | 'dark'
  swatch: [string, string, string]
  vars: Record<string, string>
}

const silk: Record<'alabaster' | 'graphite' | 'mist' | 'sage', SpaceThemeMeta> = {
  alabaster: {
    id: 'alabaster',
    name: '极境湖光',
    subtitle: 'Tahoe Liquid Glass',
    mode: 'light',
    swatch: ['#2d6cb5', '#7cb3df', '#f6e4d0'],
    vars: {
      '--bg-canvas': '#1c3b73',
      '--bg-chassis': 'linear-gradient(180deg, #eceff5 0%, #e5eaf2 100%)',
      '--bg-surface': 'rgba(255, 255, 255, 0.66)',
      '--bg-surface-solid': 'rgba(255, 255, 255, 0.88)',
      '--bg-glass': 'rgba(255, 255, 255, 0.56)',
      '--bg-glass-strong': 'rgba(255, 255, 255, 0.82)',
      '--bg-glass-tile': 'rgba(255, 255, 255, 0.58)',
      '--bg-subtle': 'rgba(15, 23, 42, 0.055)',
      '--bg-hover': 'rgba(15, 23, 42, 0.085)',
      '--bg-active': 'rgba(255, 255, 255, 0.88)',
      '--border': 'rgba(255, 255, 255, 0.48)',
      '--border-strong': 'rgba(255, 255, 255, 0.72)',
      '--border-hairline': 'rgba(15, 23, 42, 0.09)',
      '--glass-divider': 'rgba(15, 23, 42, 0.14)',
      '--specular': 'rgba(255, 255, 255, 0.92)',
      '--specular-soft': 'rgba(255, 255, 255, 0.45)',
      '--hero-text': '#ffffff',
      '--hero-text-sub': 'rgba(255, 255, 255, 0.86)',
      '--text-primary': '#0f172a',
      '--text-secondary': '#475569',
      '--text-muted': '#64748b',
      '--accent': '#0f172a',
      '--accent-fg': '#ffffff',
      '--accent-soft': 'rgba(15, 23, 42, 0.08)',
      '--accent-text': '#0f172a',
      '--tint': '#1d4ed8',
      '--tint-soft': 'rgba(29, 78, 216, 0.12)',
      '--tint-border': 'rgba(29, 78, 216, 0.30)',
      '--irid-1': '#60a5fa',
      '--irid-2': '#a78bfa',
      '--irid-3': '#f5b097',
      '--irid-4': '#5eead4',
      '--shadow-glass': '0 12px 36px rgba(10, 26, 58, 0.18), 0 2px 8px rgba(10, 26, 58, 0.08)',
      '--shadow-tab': '0 2px 8px rgba(10, 26, 58, 0.12)',
      '--shadow-float': '0 24px 64px rgba(10, 26, 58, 0.28), 0 4px 16px rgba(10, 26, 58, 0.12)',
      '--code-bg': 'rgba(15, 23, 42, 0.06)',
      '--code-text': '#1e293b'
    }
  },
  graphite: {
    id: 'graphite',
    name: '液态曜石',
    subtitle: 'visionOS Midnight',
    mode: 'dark',
    swatch: ['#0b0d14', '#262f47', '#aba294'],
    vars: {
      '--bg-canvas': '#090b10',
      '--bg-chassis': 'linear-gradient(180deg, #14161e 0%, #101218 100%)',
      '--bg-surface': 'rgba(24, 26, 34, 0.62)',
      '--bg-surface-solid': 'rgba(22, 24, 31, 0.88)',
      '--bg-glass': 'rgba(28, 30, 40, 0.50)',
      '--bg-glass-strong': 'rgba(22, 24, 32, 0.82)',
      '--bg-glass-tile': 'rgba(255, 255, 255, 0.09)',
      '--bg-subtle': 'rgba(255, 255, 255, 0.075)',
      '--bg-hover': 'rgba(255, 255, 255, 0.12)',
      '--bg-active': 'rgba(255, 255, 255, 0.16)',
      '--border': 'rgba(255, 255, 255, 0.16)',
      '--border-strong': 'rgba(255, 255, 255, 0.28)',
      '--border-hairline': 'rgba(255, 255, 255, 0.10)',
      '--glass-divider': 'rgba(255, 255, 255, 0.16)',
      '--specular': 'rgba(255, 255, 255, 0.28)',
      '--specular-soft': 'rgba(255, 255, 255, 0.10)',
      '--hero-text': '#f8fafc',
      '--hero-text-sub': 'rgba(241, 245, 249, 0.76)',
      '--text-primary': '#f8fafc',
      '--text-secondary': '#cbd5e1',
      '--text-muted': '#94a3b8',
      '--accent': '#f8fafc',
      '--accent-fg': '#090b10',
      '--accent-soft': 'rgba(255, 255, 255, 0.12)',
      '--accent-text': '#f8fafc',
      '--tint': '#e2cfa8',
      '--tint-soft': 'rgba(226, 207, 168, 0.16)',
      '--tint-border': 'rgba(226, 207, 168, 0.38)',
      '--irid-1': '#e2cfa8',
      '--irid-2': '#c4d4f2',
      '--irid-3': '#b4a7e8',
      '--irid-4': '#8fc9d8',
      '--shadow-glass': '0 16px 44px rgba(0, 0, 0, 0.45), 0 2px 10px rgba(0, 0, 0, 0.30)',
      '--shadow-tab': '0 2px 10px rgba(0, 0, 0, 0.40)',
      '--shadow-float': '0 28px 72px rgba(0, 0, 0, 0.68), 0 4px 18px rgba(0, 0, 0, 0.40)',
      '--code-bg': 'rgba(255, 255, 255, 0.08)',
      '--code-text': '#e2e8f0'
    }
  },
  mist: {
    id: 'mist',
    name: '霞光冰川',
    subtitle: 'Alpine Rose Glass',
    mode: 'light',
    swatch: ['#4b3d7a', '#d49aa6', '#fae0c8'],
    vars: {
      '--bg-canvas': '#372e63',
      '--bg-chassis': 'linear-gradient(180deg, #f2edf4 0%, #ece6f0 100%)',
      '--bg-surface': 'rgba(255, 252, 253, 0.68)',
      '--bg-surface-solid': 'rgba(255, 252, 253, 0.90)',
      '--bg-glass': 'rgba(255, 252, 253, 0.56)',
      '--bg-glass-strong': 'rgba(255, 252, 253, 0.84)',
      '--bg-glass-tile': 'rgba(255, 255, 255, 0.58)',
      '--bg-subtle': 'rgba(42, 28, 64, 0.06)',
      '--bg-hover': 'rgba(42, 28, 64, 0.09)',
      '--bg-active': 'rgba(255, 255, 255, 0.90)',
      '--border': 'rgba(255, 255, 255, 0.50)',
      '--border-strong': 'rgba(255, 255, 255, 0.74)',
      '--border-hairline': 'rgba(42, 28, 64, 0.10)',
      '--glass-divider': 'rgba(42, 28, 64, 0.14)',
      '--specular': 'rgba(255, 255, 255, 0.94)',
      '--specular-soft': 'rgba(255, 255, 255, 0.48)',
      '--hero-text': '#ffffff',
      '--hero-text-sub': 'rgba(255, 255, 255, 0.88)',
      '--text-primary': '#211936',
      '--text-secondary': '#574c70',
      '--text-muted': '#7a6f92',
      '--accent': '#2c214a',
      '--accent-fg': '#ffffff',
      '--accent-soft': 'rgba(44, 33, 74, 0.09)',
      '--accent-text': '#2c214a',
      '--tint': '#6d44a6',
      '--tint-soft': 'rgba(109, 68, 166, 0.12)',
      '--tint-border': 'rgba(109, 68, 166, 0.30)',
      '--irid-1': '#c084fc',
      '--irid-2': '#f472b6',
      '--irid-3': '#fbbf24',
      '--irid-4': '#818cf8',
      '--shadow-glass': '0 12px 36px rgba(32, 18, 56, 0.22), 0 2px 8px rgba(32, 18, 56, 0.10)',
      '--shadow-tab': '0 2px 8px rgba(32, 18, 56, 0.14)',
      '--shadow-float': '0 24px 64px rgba(32, 18, 56, 0.30), 0 4px 16px rgba(32, 18, 56, 0.14)',
      '--code-bg': 'rgba(44, 33, 74, 0.06)',
      '--code-text': '#2c214a'
    }
  },
  sage: {
    id: 'sage',
    name: '松烟流玉',
    subtitle: 'Kyoto Celadon',
    mode: 'light',
    swatch: ['#17362e', '#588c79', '#ebdcb8'],
    vars: {
      '--bg-canvas': '#15302a',
      '--bg-chassis': 'linear-gradient(180deg, #ebf1ee 0%, #e4ece8 100%)',
      '--bg-surface': 'rgba(252, 253, 250, 0.68)',
      '--bg-surface-solid': 'rgba(252, 253, 250, 0.90)',
      '--bg-glass': 'rgba(252, 253, 250, 0.56)',
      '--bg-glass-strong': 'rgba(252, 253, 250, 0.84)',
      '--bg-glass-tile': 'rgba(255, 255, 255, 0.58)',
      '--bg-subtle': 'rgba(18, 44, 34, 0.06)',
      '--bg-hover': 'rgba(18, 44, 34, 0.09)',
      '--bg-active': 'rgba(255, 255, 253, 0.90)',
      '--border': 'rgba(255, 255, 255, 0.50)',
      '--border-strong': 'rgba(255, 255, 255, 0.74)',
      '--border-hairline': 'rgba(18, 44, 34, 0.10)',
      '--glass-divider': 'rgba(18, 44, 34, 0.14)',
      '--specular': 'rgba(255, 255, 252, 0.94)',
      '--specular-soft': 'rgba(255, 255, 252, 0.46)',
      '--hero-text': '#ffffff',
      '--hero-text-sub': 'rgba(255, 255, 255, 0.88)',
      '--text-primary': '#13281f',
      '--text-secondary': '#415c50',
      '--text-muted': '#678075',
      '--accent': '#1c4233',
      '--accent-fg': '#ffffff',
      '--accent-soft': 'rgba(28, 66, 51, 0.09)',
      '--accent-text': '#1c4233',
      '--tint': '#1d6b52',
      '--tint-soft': 'rgba(29, 107, 82, 0.12)',
      '--tint-border': 'rgba(29, 107, 82, 0.30)',
      '--irid-1': '#34d399',
      '--irid-2': '#67e8f9',
      '--irid-3': '#fcd34d',
      '--irid-4': '#6ee7b7',
      '--shadow-glass': '0 12px 36px rgba(10, 32, 24, 0.22), 0 2px 8px rgba(10, 32, 24, 0.10)',
      '--shadow-tab': '0 2px 8px rgba(10, 32, 24, 0.14)',
      '--shadow-float': '0 24px 64px rgba(10, 32, 24, 0.30), 0 4px 16px rgba(10, 32, 24, 0.14)',
      '--code-bg': 'rgba(18, 44, 34, 0.06)',
      '--code-text': '#18362a'
    }
  }
}

function sceneTheme(id: 'moonlight' | typeof editions[number]['id']): SpaceThemeMeta {
  const item = editions.find(e => e.id === id)
  const light = item?.mode === 'light'
  const base = light ? silk.alabaster : silk.graphite
  const swatch: SpaceThemeMeta['swatch'] = item ? [...item.colors] : ['#061e2b', '#327674', '#ffe7b8']
  return {
    id, name: item?.name ?? '月照青屿', subtitle: item?.sub ?? 'Moonlit Isle',
    mode: base.mode, swatch,
    vars: {
      ...base.vars,
      '--bg-canvas': animeScene(id)?.background ?? (light ? swatch[2] : swatch[0]),
      '--irid-1': swatch[0], '--irid-2': swatch[1], '--irid-3': swatch[2],
      '--text-primary': 'var(--ink)', '--text-secondary': 'var(--secondary)',
      '--text-muted': 'var(--secondary)', '--bg-subtle': 'var(--subtle)',
      '--accent': 'var(--selection)', '--accent-fg': 'var(--contrast)',
      '--accent-text': 'var(--selection)', '--accent-soft': 'var(--subtle)',
      '--border-hairline': 'var(--line)', '--glass-divider': 'var(--line)',
      '--tint-soft': 'var(--subtle)', '--tint-border': 'var(--edge)',
      '--tint': animeScene(id)?.tint ?? (id === 'dawn' ? '#a44829' : id === 'moonlight' ? '#ffdfa6' : swatch[2])
    }
  }
}

export const SPACE_THEMES: Record<ThemeId, SpaceThemeMeta> = {
  ...silk,
  moonlight: sceneTheme('moonlight'),
  aurora: sceneTheme('aurora'),
  dawn: sceneTheme('dawn'),
  neon: sceneTheme('neon'),
  coast: sceneTheme('coast'),
  meadow: sceneTheme('meadow'),
  whale: sceneTheme('whale'),
  abyss: sceneTheme('abyss'),
  festival: sceneTheme('festival')
}

export const THEME_LIST = THEMES.map(id => SPACE_THEMES[id])
export const CLASSIC_THEMES = THEME_LIST.filter(theme => !animeScene(theme.id))
export const ANIME_THEMES = THEME_LIST.filter(theme => animeScene(theme.id))

export function applyThemeVars(themeId: ThemeId): void {
  const theme = SPACE_THEMES[themeId] ?? SPACE_THEMES.alabaster
  const root = document.documentElement
  root.setAttribute('data-theme-mode', theme.mode)
  root.dataset.style = theme.id
  root.toggleAttribute('data-dark', theme.mode === 'dark')
  root.toggleAttribute('data-anime', Boolean(animeScene(theme.id)))
  root.toggleAttribute('data-isle', theme.id === 'moonlight')
  for (const [key, value] of Object.entries(theme.vars)) {
    root.style.setProperty(key, value)
  }
}
