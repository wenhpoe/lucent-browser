import { ANIME_SCENES } from '@shared/anime'

export const editions = [
  { id: 'aurora', name: '极光雪湾', sub: 'Aurora', mode: 'dark', colors: ['#091c45', '#3599b4', '#9bffe1'] },
  { id: 'dawn', name: '云海日出', sub: 'Sunrise', mode: 'light', colors: ['#945d58', '#fba885', '#fff3cd'] },
  { id: 'neon', name: '雨夜霓虹', sub: 'After Rain', mode: 'dark', colors: ['#1b1643', '#8641a9', '#ff9aad'] },
  ...ANIME_SCENES
] as const

export type Edition = typeof editions[number]['id']

export function isEdition(theme: string): theme is Edition {
  return editions.some(item => item.id === theme)
}
