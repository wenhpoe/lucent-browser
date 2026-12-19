const { test } = require('node:test')
const assert = require('node:assert/strict')
const { windowFixture } = require('./window-fixture.cjs')

function trackReads(map) {
  const get = map.get.bind(map)
  let reads = 0
  map.get = id => {
    reads++
    return get(id)
  }
  return () => reads
}

test('500 tabs use one ordered pass plus at most one active lookup per space', t => {
  const browser = windowFixture(t)
  const reads = trackReads(browser.tabs)
  browser.settings.get = () => assert.fail('snapshot cloned all settings')
  const snap = browser.getStateSnapshot()
  assert.equal(snap.allTabs.length, 500)
  assert.equal(snap.tabs.length, 25)
  assert.equal(snap.spaces.length, 20)
  assert.ok(reads() <= 520)
  assert.equal(snap.tabs[0], snap.allTabs[0])
  assert.equal(snap.tabs[0].hasPendingPasswordSave, true)
  assert.equal(snap.tabs[0].volumePercent, 75)
  assert.equal(snap.tabs[0].savedPasswordCount, 2)
  assert.equal(snap.tabs[0].lastActiveAt, 1)
  assert.deepEqual(snap.tabGroups.map(g => g.id), ['g0'])
  assert.equal(snap.allTabGroups[0].id, 'g19')
  assert.equal(snap.spaces[0].displayTitle, 'Tab 0')
  assert.equal(snap.spaces[1].displayTitle, 'Space 1')
  assert.equal(snap.spaces[0].hibernatedCount, 9)
  const before = reads()
  assert.equal(browser.isSpaceIsolated('s1'), true)
  assert.equal(browser.isSpaceIsolated('missing'), false)
  assert.equal(browser.getSpaceInfoById('missing'), null)
  assert.equal(reads(), before)
  assert.deepEqual(browser.getSpaceInfoById('s12'), snap.spaces[12])
  assert.ok(reads() - before <= 501)
})

test('missing ids, empty spaces, split layouts and overlays retain their ordering and fallbacks', t => {
  const browser = windowFixture(t, 3, 7)
  browser.spaces.get('s0').splitTabId = 't6'
  browser.spaces.get('s1').activeTabId = 'gone'
  browser.spaceOrder.unshift('gone')
  browser.tabGroupOrder.push('gone')
  browser.tabs.delete('t1')
  browser.tabs.delete('t2')
  browser.tabs.delete('t5')
  browser.tabs.get('t4').info.isInternal = true
  const snap = browser.getStateSnapshot()
  assert.deepEqual(snap.tileLayout, { mode: '2-col', tabIds: ['t0', 't6'], ratioX: 0.6, ratioY: 0.5 })
  assert.equal(snap.spaces[1].activeTabId, 't4')
  assert.equal(snap.allTabs.find(tab => tab.id === 't4').savedPasswordCount, 0)
  assert.equal(snap.spaces[2].tabCount, 0)
  assert.equal(snap.spaces[2].activeTabUrl, 'lucent://newtab')
  assert.equal(snap.spaces[2].activeTabId, null)
  assert.equal(snap.allTabGroups.length, 3)
  const payloads = []
  const view = { webContents: {
    isDestroyed: () => false, focus() {}, send: (_, payload) => payloads.push(payload)
  } }
  Object.assign(browser, {
    _overlayView: view, lastPopoverAnchor: { x: 0, y: 0 }, window: { getContentSize: () => [800, 600] },
    openOverlay: fn => fn(view), mountOverlayTop() {}, positionFullOverlay() {},
    getStateSnapshot: () => assert.fail('overlay requested an entire window')
  })
  browser.pushTabsPopoverPayload()
  browser.showCommandPalette()
  assert.deepEqual(payloads.map(p => p.mode), ['tabs-popover', 'command'])
  for (const payload of payloads) {
    assert.deepEqual(payload.tabs, snap.tabs)
    assert.deepEqual(payload.tabGroups, snap.tabGroups)
    assert.equal(payload.activeTabId, snap.activeTabId)
  }
})

test('session snapshots omit task spaces and private windows and copy only persisted fields', t => {
  const browser = windowFixture(t, 3, 6)
  browser.activeSpaceId = 's2'
  browser.activeTabId = 't2'
  browser.windows = () => [browser, { isIncognito: true, buildPersistedSession: () => assert.fail() }]
  const session = browser.deviceSession()
  assert.equal(session.activeSpaceId, 's0')
  assert.equal(session.activeTabId, 't0')
  assert.deepEqual(session.tabs.map(tab => tab.id), ['t0', 't1', 't3', 't4'])
  assert.deepEqual(session.spaces.map(space => space.id), ['s0', 's1'])
  assert.equal('thumbnailRev' in session.spaces[0], false)
  assert.equal('isHibernated' in session.tabs[0], false)
  session.tabGroups[0].name = 'changed'
  assert.equal(browser.tabGroups.get('g2').name, 'Group 2')
})
