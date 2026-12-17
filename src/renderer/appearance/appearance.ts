import { glassSurface, parts, type Appearance } from '@shared/glass'
import { applyThemeVars, SPACE_THEMES } from '../styles/themes'
import { waterTexture } from './Water'
import { isEdition } from './Editions'

export function applyAppearance({ glass, theme, graphicsTier, systemActive }: Appearance): void {
  const root = document.documentElement
  const dark = SPACE_THEMES[theme].mode === 'dark'
  if (root.dataset.style !== theme) applyThemeVars(theme)
  const solid = glass.surfaceStyle === 'matte'
  const { alpha, panel, blur, water, finishes } = glassSurface(glass, dark)
  root.classList.add('lucent')
  root.dataset.craft = ''
  root.dataset.surfaceStyle = glass.surfaceStyle
  root.dataset.graphicsTier = graphicsTier
  root.toggleAttribute('data-solid', solid)
  root.toggleAttribute('data-scene', isEdition(theme) && !solid && !systemActive)
  root.toggleAttribute('data-water', water)
  root.toggleAttribute('data-system', systemActive)
  root.style.setProperty('--lucent-glass-alpha', String(alpha))
  root.style.setProperty('--glass', String(alpha))
  root.style.setProperty('--panel', String(panel))
  root.style.setProperty('--blur', blur + 'px')
  root.style.setProperty('--bg-surface', 'var(--sheet)')
  root.style.setProperty('--bg-glass', 'var(--sheet)')
  root.style.setProperty('--bg-glass-strong', 'var(--floating)')
  root.style.setProperty('--bg-surface-solid', 'var(--floating)')
  for (const [part] of parts) {
    const key = 'data-finish-' + part
    const finish = finishes[part]
    if (!finish) {
      root.removeAttribute(key)
      continue
    }
    root.setAttribute(key, finish)
    const small = ['buttons', 'tabs', 'inputs', 'cards'].includes(part)
    const floating = part === 'popup'
    const clear = finish === 'clear'
    const ripple = finish === 'water'
    const opacity = clear ? (floating ? .78 : small ? .26 : .42) : small ? .75 : .83
    const waterAlpha = floating ? panel : small ? .36 : alpha
    const amount = ripple ? waterAlpha : opacity
    const filter = clear || graphicsTier === 'software' ? 'none'
      : ripple ? (small ? 'none' : 'var(--frost)') : 'blur(max(18px, var(--blur))) saturate(140%)'
    root.style.setProperty('--' + part + '-fill', 'rgb(var(--base) / ' + amount + ')')
    root.style.setProperty('--' + part + '-filter', filter)
    root.style.setProperty('--' + part + '-size', small ? '320px 205px' : 'cover')
    root.style.setProperty('--' + part + '-image', ripple ? 'var(--water-wash), var(--water-map)' : 'none')
  }
  if ((water || Object.values(finishes).includes('water') || window.lucentOverlay) &&
      !root.style.getPropertyValue('--water-map')) {
    root.style.setProperty('--water-map', waterTexture())
  }
}
