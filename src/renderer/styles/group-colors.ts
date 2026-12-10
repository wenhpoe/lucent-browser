import type { TabGroupColorId } from '@shared/types'

export interface TabGroupPalette {
  id: TabGroupColorId
  label: string
  dot: string
  badgeBg: string
  badgeText: string
  softBg: string
  border: string
  text: string
}

/**
 * Curated Velvet Mineral & Lacquer Enamel Palette (Apple Titanium / Ceramic calibrated).
 * Deep, refined saturation that harmonizes with translucent silk glass while maintaining crisp AAA contrast.
 */
export const TAB_GROUP_COLORS: Record<TabGroupColorId, TabGroupPalette> = {
  blue: {
    id: 'blue',
    label: '冰川蓝',
    dot: '#2563eb',
    badgeBg: '#1e4ea8',
    badgeText: '#ffffff',
    softBg: 'rgba(30, 78, 168, 0.11)',
    border: 'rgba(30, 78, 168, 0.28)',
    text: '#1e40af'
  },
  indigo: {
    id: 'indigo',
    label: '星海靛',
    dot: '#4f46e5',
    badgeBg: '#3d369c',
    badgeText: '#ffffff',
    softBg: 'rgba(61, 54, 156, 0.11)',
    border: 'rgba(61, 54, 156, 0.28)',
    text: '#3730a3'
  },
  violet: {
    id: 'violet',
    label: '暮光紫',
    dot: '#7c3aed',
    badgeBg: '#5e359c',
    badgeText: '#ffffff',
    softBg: 'rgba(94, 53, 156, 0.11)',
    border: 'rgba(94, 53, 156, 0.28)',
    text: '#5b21b6'
  },
  rose: {
    id: 'rose',
    label: '绯樱粉',
    dot: '#be185d',
    badgeBg: '#9f2654',
    badgeText: '#ffffff',
    softBg: 'rgba(159, 38, 84, 0.11)',
    border: 'rgba(159, 38, 84, 0.28)',
    text: '#9d174d'
  },
  amber: {
    id: 'amber',
    label: '琥珀金',
    dot: '#b45309',
    badgeBg: '#9a541a',
    badgeText: '#ffffff',
    softBg: 'rgba(154, 84, 26, 0.11)',
    border: 'rgba(154, 84, 26, 0.28)',
    text: '#92400e'
  },
  emerald: {
    id: 'emerald',
    label: '松翠绿',
    dot: '#15803d',
    badgeBg: '#1d6b52',
    badgeText: '#ffffff',
    softBg: 'rgba(29, 107, 82, 0.11)',
    border: 'rgba(29, 107, 82, 0.28)',
    text: '#166534'
  },
  cyan: {
    id: 'cyan',
    label: '清泉青',
    dot: '#0f766e',
    badgeBg: '#17697a',
    badgeText: '#ffffff',
    softBg: 'rgba(23, 105, 122, 0.11)',
    border: 'rgba(23, 105, 122, 0.28)',
    text: '#115e59'
  },
  slate: {
    id: 'slate',
    label: '钛灰银',
    dot: '#334155',
    badgeBg: '#3b4456',
    badgeText: '#ffffff',
    softBg: 'rgba(59, 68, 86, 0.11)',
    border: 'rgba(59, 68, 86, 0.28)',
    text: '#334155'
  }
}

export const TAB_GROUP_COLOR_LIST: TabGroupPalette[] = [
  TAB_GROUP_COLORS.blue,
  TAB_GROUP_COLORS.indigo,
  TAB_GROUP_COLORS.violet,
  TAB_GROUP_COLORS.rose,
  TAB_GROUP_COLORS.amber,
  TAB_GROUP_COLORS.emerald,
  TAB_GROUP_COLORS.cyan,
  TAB_GROUP_COLORS.slate
]
