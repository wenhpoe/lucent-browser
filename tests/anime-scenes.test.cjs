const { test } = require('node:test')
const assert = require('node:assert/strict')
const { existsSync } = require('node:fs')
const { join } = require('node:path')
const { fixture } = require('./load-main.cjs')

const collection = [
  ['coast', '潮汐电车', 'light', 57],
  ['meadow', '风起麦田', 'light', 66],
  ['whale', '星海鲸航', 'dark', 57],
  ['abyss', '深海流灯', 'dark', 60],
  ['festival', '花火天台', 'dark', 57]
]

test('each reviewed scene has a matching local poster, movie and theme entry', t => {
  const { load } = fixture(t)
  const { THEME_LIST, CLASSIC_THEMES, ANIME_THEMES } = load('../renderer/styles/themes')
  assert.equal(THEME_LIST.length, 13)
  assert.equal(new Set(THEME_LIST.map(theme => theme.id)).size, 13)
  assert.equal(CLASSIC_THEMES.length, 8)
  assert.deepEqual(ANIME_THEMES.map(theme => theme.id), collection.map(item => item[0]))
  for (const [id, name, mode] of collection) {
    const theme = ANIME_THEMES.find(candidate => candidate.id === id)
    assert.equal(theme.name, name)
    assert.equal(theme.mode, mode)
    for (const ext of ['jpg', 'mp4']) {
      assert.ok(existsSync(join(__dirname, '../src/renderer/assets/scenes', id + '.' + ext)))
    }
  }
})

test('changing collections updates untouched glass, persists it and preserves playback choice', t => {
  const { load } = fixture(t)
  const { SettingsStore } = load('settings/settings-store')
  const settings = new SettingsStore()
  const initial = settings.get()
  const ui = { ...initial.ui, sceneMotion: 'off', headerMode: 'vertical' }
  settings.save({ ...initial, ui })
  for (const [theme, , , opacity] of collection) {
    settings.save({ ...settings.get(), theme })
    const restored = new SettingsStore().get()
    assert.equal(restored.theme, theme)
    assert.equal(restored.ui.glassOpacity, opacity)
    assert.equal(restored.ui.glassBlur, 62)
    assert.equal(restored.ui.sceneMotion, 'off')
    assert.equal(restored.layout, 'vertical')
    assert.deepEqual(restored.ui.glassParts, {
      page: 'frosted', assistant: 'frosted', popup: 'frosted', dock: 'water'
    })
  }
  assert.deepEqual(settings.save({ ...settings.get(), theme: 'graphite' }).ui, ui)
})

test('user glass adjustments and explicit reset survive changing anime themes', t => {
  const { load } = fixture(t)
  const { SettingsStore } = load('settings/settings-store')
  const settings = new SettingsStore()
  const before = settings.get()
  const custom = { ...before.ui, surfaceStyle: 'system-glass', glassOpacity: 0, glassBlur: 97,
    glassParts: { rail: 'water', tabs: 'clear' } }
  settings.save({ ...before, ui: custom })
  assert.deepEqual(settings.save({ ...settings.get(), theme: 'abyss' }).ui, custom)
  const follow = { ...custom, glassOpacity: 60, glassBlur: 62, glassParts: {} }
  settings.save({ ...settings.get(), ui: follow })
  assert.deepEqual(settings.save({ ...settings.get(), theme: 'whale' }).ui, follow)
})

test('editing an existing bookmark checks both ID and URL and never creates or removes it', t => {
  const { load } = fixture(t)
  const { BrowserManager } = load('window/browser-manager')
  const saved = { id: 'one', url: 'https://example.invalid/read', title: 'Original' }
  const edits = []
  const manager = Object.assign(Object.create(BrowserManager.prototype), {
    data: { listBookmarks: () => [saved], updateBookmark: (id, patch) => edits.push({ id, patch }) },
    overlayMode: 'bookmarks-popover', editingBookmark: false,
    hideOverlay() { this.overlayMode = 'hidden' }, broadcastBookmarks() {}
  })
  const save = overrides => manager.handleOverlayPopoverAction({
    type: 'bookmark-save', ...saved, title: ' Edited ', folder: '开发参考', ...overrides
  })
  save({ id: 'deleted' })
  save({ url: 'https://example.invalid/other' })
  save({ title: '  ' })
  assert.equal(edits.length, 0)
  save({})
  save({})
  assert.deepEqual(edits, [{id: 'one', patch: {title:'Edited', folder:'开发参考'}}])
})
