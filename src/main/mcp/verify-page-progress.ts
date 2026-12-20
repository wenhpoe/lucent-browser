import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import type { BrowserManager } from '../window/browser-manager'
import { captureChrome } from './chrome-capture'

type VisibleStage = 'request' | 'committed' | 'interactive' | null

export async function checkProgress(
  owner: BrowserManager,
  active: string,
  current: VisibleStage,
  other: string,
  background: VisibleStage
): Promise<void> {
  const chrome = owner.chromeView.webContents
  const wc = owner.getTabWebContents(active)
  const view = owner.window.contentView.children.find(child => 'webContents' in child && child.webContents === wc)
  if (!view) throw Error('Missing native page during progress check')
  const mode = owner.settings.get().ui.headerMode
  const attr = mode === 'vertical' ? 'data-rail-tab-id' : 'data-tab-id'
  const expected = JSON.stringify([current, current, background])
  let actual = ''
  for (let i = 0; i < 55; i++) {
    actual = await chrome.executeJavaScript(`(() => {
      const line = node => {
        if (!node || !node.getClientRects().length) return null
        const box = node.getBoundingClientRect()
        if (box.width < 8 || getComputedStyle(node).pointerEvents !== 'none') return 'invalid'
        const header = node.dataset.loadProgress === 'header'
        if (header && (box.bottom > ${view.getBounds().y} || box.height !== 3 || box.width !== innerWidth - 24)) {
          return 'header outside toolbar'
        }
        const bands = document.querySelectorAll('.workspace-header > *')
        if (header && [...bands].some(band => band.getBoundingClientRect().bottom > box.top + 0.5)) {
          return 'header overlaps progress'
        }
        const scale = new DOMMatrix(getComputedStyle(node, '::before').transform).a
        const target = { request: .18, committed: .54, interactive: .84 }[node.dataset.stage]
        return Math.abs(scale - target) < .005 ? node.dataset.stage : 'transition'
      }
      const tab = id => {
        const row = document.querySelector('[${attr}="' + id + '"]')
        if (!row) return 'missing tab'
        return line(row.querySelector('[data-load-progress=tab]'))
      }
      return JSON.stringify([line(document.querySelector('[data-load-progress=header]')),
        tab(${JSON.stringify(active)}), tab(${JSON.stringify(other)})])
    })()`)
    if (actual === expected) return
    await wait(50)
  }
  throw Error('Progress ' + mode + ' expected ' + expected + ', got ' + actual)
}

export async function verifyProgressLayouts(
  owner: BrowserManager,
  current: string,
  background: string,
  directory: string
): Promise<void> {
  const initial = owner.settings.get()
  const collapsed = owner.getStateSnapshot().leftRailCollapsed
  const [width, height] = owner.window.getContentSize()
  const chrome = owner.chromeView.webContents
  try {
    for (const layout of ['single', 'dual', 'vertical', 'compact'] as const) {
      const headerMode = layout === 'compact' ? 'vertical' : layout
      owner.window.setContentSize(layout === 'single' ? 1440 : 1000, 740)
      owner.settings.save({
        ...initial,
        theme: layout === 'dual' || layout === 'compact' ? 'graphite' : 'alabaster',
        ui: { ...initial.ui, headerMode },
        browser: { ...initial.browser, showBookmarksBar: layout === 'dual' }
      })
      owner.broadcastSettings(false)
      owner.setLeftRailCollapsed(layout === 'compact')
      await checkProgress(owner, current, 'interactive', background, 'request')
      // Flush the previous hidden surface before capturing the new rail and theme.
      await captureChrome(chrome)
      await wait(450)
      await chrome.executeJavaScript(`for (const animation of document.getAnimations()) {
        if (animation instanceof CSSTransition && animation.transitionProperty.endsWith('color')) {
          animation.finish()
        }
      }`)
      await captureChrome(chrome)
      await wait(120)
      const image = await captureChrome(chrome)
      const size = image.getSize()
      const crop = image.crop({ x: 0, y: 0, width: size.width, height: Math.min(size.height, 360) })
      writeFileSync(join(directory, 'progress-' + layout + '.png'), crop.toPNG())
    }
  } finally {
    owner.window.setContentSize(width, height)
    owner.settings.save(initial)
    owner.broadcastSettings(false)
    owner.setLeftRailCollapsed(collapsed)
  }
}
