const { test } = require('node:test')
const assert = require('node:assert/strict')
const { fixture } = require('./load-main.cjs')

function api(t) {
  const { load } = fixture(t)
  return { ...load('../shared/glass'), ...load('../shared/types') }
}

test('only approved part keys and finite levels survive settings normalization', t => {
  const { normalizeGlass, DEFAULT_GLASS, parts, choices, withChoice } = api(t)
  assert.deepEqual(normalizeGlass({ glassOpacity: NaN, glassBlur: Infinity,
    glassParts: { unknown: 'water', popup: 'auto', rail: 'invalid' } }), DEFAULT_GLASS)
  assert.equal(normalizeGlass({ glassOpacity: -1 }).glassOpacity, 0)
  assert.equal(normalizeGlass({ glassBlur: 150 }).glassBlur, 100)
  assert.equal(normalizeGlass({ glassBlur: 0 }).glassBlur, 0)
  assert.equal(parts.length, 12)
  for (const [part] of parts) {
    for (const [value] of choices) {
      const changed = withChoice({}, part, value)
      const actual = normalizeGlass({ glassParts: changed })
      assert.equal(actual.glassParts[part], value === 'auto' ? undefined : value)
    }
  }
})

test('opacity retains the original 68% default and all 101 transparency stops are distinct', t => {
  const { glassSurface, DEFAULT_GLASS } = api(t)
  for (const dark of [true, false]) {
    for (const surfaceStyle of ['liquid-glass', 'system-glass']) {
      let previous = 2
      for (let value = 0; value <= 100; value++) {
        const data = glassSurface({ ...DEFAULT_GLASS, surfaceStyle, glassOpacity: 100 - value }, dark)
        assert.ok(data.alpha < previous && data.alpha >= .33)
        assert.ok(data.panel >= data.alpha)
        if (value === 32) assert.ok(Math.abs(data.alpha - .68) < 1e-8)
        previous = data.alpha
      }
    }
  }
})

test('solid suspends independent finishes, inherited water and blur without losing them', t => {
  const { glassSurface, normalizeGlass } = api(t)
  const glass = normalizeGlass({ glassTexture: 'water', glassParts: { popup: 'clear', tabs: 'frosted' } })
  const solid = glassSurface({ ...glass, surfaceStyle: 'matte' }, true)
  assert.deepEqual(solid, { alpha: 1, blur: 0, panel: 1, water: false, finishes: {} })
  const active = glassSurface(glass, false)
  assert.equal(active.finishes.rail, 'water')
  assert.equal(active.finishes.tabs, 'frosted')
  assert.equal(active.finishes.popup, 'clear')
  assert.equal(active.blur, 22)
  assert.deepEqual(glass.glassParts, { popup: 'clear', tabs: 'frosted' })
})

test('scene settings, independent finishes and migrated user presets survive restart', t => {
  const { load } = fixture(t)
  const { SettingsStore } = load('settings/settings-store')
  const first = new SettingsStore()
  const previous = first.get()
  const preset = { name: 'Legacy', id: 'p1', config: { ...previous.ui, glassOpacity: 61 } }
  delete preset.config.glassParts
  delete preset.config.glassBlur
  const ui = { ...previous.ui, sceneMotion: 'off', glassTexture: 'water',
    glassParts: { rail: 'water', address: 'clear' }, customPresets: [preset] }
  first.save({ ...previous, theme: 'neon', ui })
  const restored = new SettingsStore().get()
  assert.equal(restored.theme, 'neon')
  assert.equal(restored.ui.sceneMotion, 'off')
  assert.deepEqual(restored.ui.glassParts, ui.glassParts)
  assert.equal(restored.ui.customPresets[0].config.glassOpacity, 61)
  assert.equal(restored.ui.customPresets[0].config.glassBlur, 55)
  assert.deepEqual(restored.ui.customPresets[0].config.glassParts, {})
  assert.equal(first.save({ ...restored, theme: 'unknown' }).theme, 'alabaster')
})

test('slider bursts update all views but only flush the latest shared values once', t => {
  const { load } = fixture(t)
  const { SettingsStore } = load('settings/settings-store')
  const { BrowserManager } = load('window/browser-manager')
  const store = new SettingsStore()
  const writes = t.mock.method(store, 'save')
  const samples = []
  const view = { webContents: { isDestroyed: () => false, send(channel, visual) {
    assert.equal(channel, 'ui:appearance')
    assert.deepEqual(Object.keys(visual).sort(), ['glass', 'graphicsTier', 'staticBackdrop', 'systemActive', 'theme'])
    samples.push(visual.glass.glassOpacity)
  } } }
  const windows = [0, 1].map(() => Object.assign(Object.create(BrowserManager.prototype), {
    settings: store, chromeView: view, _overlayView: view, utility: { syncAppearance() {} },
    getEffectiveGraphicsInfo: () => ({ tier: 'gpu' }), windowGlass: { active: false },
    onBroadcastGlobal: fn => windows.forEach(fn)
  }))
  for (const value of [50, 3, 0, 0, NaN]) {
    windows[0].handleOverlayPopoverAction({ type: 'ui-level', field: 'glassOpacity', value })
  }
  assert.equal(writes.mock.callCount(), 0)
  assert.equal(samples.length, 12)
  assert.deepEqual(samples.slice(-4), [0, 0, 0, 0])
  store.flushGlassLevels()
  store.flushGlassLevels()
  assert.equal(writes.mock.callCount(), 1)
  assert.equal(new SettingsStore().get().ui.glassOpacity, 0)
})

test('native glass respects platform, accessibility, failure, and opaque restoration', t => {
  const { load } = fixture(t)
  const { NativeGlass, supportedGlass } = load('window/native-glass')
  assert.equal(supportedGlass('win32', '10.0.22620', false), 'none')
  assert.equal(supportedGlass('win32', '10.0.22621', false), 'acrylic')
  assert.equal(supportedGlass('win32', '10.0.26100', true), 'none')
  assert.equal(supportedGlass('darwin', '24', false), 'vibrancy')
  assert.equal(supportedGlass('linux', '6.6', false), 'none')
  const effects = []
  const win = {
    setBackgroundMaterial: x => effects.push(x), setVibrancy: x => effects.push(x),
    setBackgroundColor(color) { this.color = color }
  }
  const view = { setBackgroundColor(color) { this.color = color } }
  const native = new NativeGlass()
  const apply = value => native.apply(win, view, value, '#111111')
  apply('acrylic')
  apply('acrylic')
  assert.equal(view.color, '#00000000')
  assert.equal(win.color, view.color)
  apply('none')
  assert.equal(view.color, '#111111')
  apply('vibrancy')
  apply('none')
  assert.deepEqual(effects, ['acrylic', 'none', 'under-window', null])
  win.setBackgroundMaterial = () => { throw new Error('unsupported') }
  const warn = t.mock.method(console, 'warn', () => {})
  apply('acrylic')
  assert.equal(warn.mock.callCount(), 1)
  assert.equal(native.active, false)
  assert.equal(win.color, '#111111')
  assert.equal(view.color, win.color)
})
