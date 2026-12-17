export const ANIME_SCENES = [
  {
    id: 'coast', name: '潮汐电车', sub: 'Seaside Line', mode: 'light',
    colors: ['#0a4962', '#39b9c3', '#ffec9c'],
    tint: '#075e69', background: '#effcfb', transparency: 43
  },
  {
    id: 'meadow', name: '风起麦田', sub: 'Harvest Breeze', mode: 'light',
    colors: ['#854025', '#e9a63d', '#fff3c2'],
    tint: '#93401e', background: '#fff7de', transparency: 34
  },
  {
    id: 'whale', name: '星海鲸航', sub: 'Whale of the Stars', mode: 'dark',
    colors: ['#181848', '#6764c8', '#cbe6ff'],
    tint: '#b0e4ff', background: '#15163d', transparency: 43
  },
  {
    id: 'abyss', name: '深海流灯', sub: 'Pelagic Lights', mode: 'dark',
    colors: ['#061538', '#1178a2', '#a8f9ff'],
    tint: '#8ff3fa', background: '#041833', transparency: 40
  },
  {
    id: 'festival', name: '花火天台', sub: 'Rooftop Hanabi', mode: 'dark',
    colors: ['#28153f', '#bf4978', '#ffbabb'],
    tint: '#ffb7af', background: '#1e1535', transparency: 43
  }
] as const

export type AnimeSceneId = typeof ANIME_SCENES[number]['id']

export function animeScene(id: string) {
  return ANIME_SCENES.find(scene => scene.id === id)
}
