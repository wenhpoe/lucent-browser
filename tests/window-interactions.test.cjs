const { test } = require('node:test')
const assert = require('node:assert/strict')
const { windowFixture } = require('./window-fixture.cjs')

function setup(t) {
  const b = windowFixture(t, 2, 12)
  const noop = () => {}
  const view = () => ({ webContents: {
    isDestroyed: () => false, setBackgroundThrottling: noop, close: noop
  } })
  for (const tab of b.tabs.values()) {
    tab.view = view()
    tab.info.isHibernated = false
    tab.lastActiveAt = Date.now()
  }
  Object.assign(b, {
    chromeView: { webContents: { isDestroyed: () => false, focus: noop } },
    cdp: { unregisterTab: noop }, wcIdToTabId: new Map(), warmup: { clear: noop },
    semanticTimers: new Map(), memoryRecallByTab: new Map(), tabThumbnails: new Map(),
    activity: { protected: () => false, forget: noop }, window: { ...b.window, contentView: { removeChildView: noop } },
    hideOverlay: noop, layoutViews: noop, syncAttachedPageView: noop, sendToast: noop,
    broadcastState: noop, closePeek: noop, ensurePartitionWired: noop, captureTabThumbnail: async () => null,
    attachPageViewForTab(tab) {
      tab.view = view()
      tab.info.isHibernated = false
    },
    destroyPageView(tab) { tab.view = null }
  })
  t.after(() => clearTimeout(b.memoryCheckTimer))
  return b
}

test('native input waits for paint, rechecks control, and restores the shield on timeout', async t => {
  const b = setup(t)
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const wc = b.tabs.get('t2').view.webContents
  let paused = false
  b.controls = { check() { if (paused) throw Error('USER_TAKEOVER') } }
  const events = []
  wc.send = (_, bypass) => events.push(bypass)
  let paint
  wc.executeJavaScript = () => new Promise(resolve => { paint = resolve })
  const click = () => b.withAgentShieldBypass('t2', async () => events.push('click'), true)
  const first = click()
  t.mock.timers.tick(50)
  assert.deepEqual(events, [true])
  paused = true
  paint()
  await assert.rejects(first, /USER_TAKEOVER/)
  paused = false
  const timeout = click()
  t.mock.timers.tick(2500)
  await assert.rejects(timeout, /INPUT_FRAME_TIMEOUT/)
  const resumed = click()
  paint()
  await resumed
  assert.deepEqual(events, [true, false, true, false, true, 'click', false])
})

test('idle agent pages detach after a burst and can be reused without detaching a visible pane', t => {
  const b = setup(t)
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const root = b.window.contentView
  root.children = []
  root.addChildView = v => root.children.push(v)
  root.removeChildView = v => { root.children = root.children.filter(x => x !== v) }
  b.window.isDestroyed = () => false
  const page = b.tabs.get('t2').view
  page.getBounds = () => ({ width: 1280, height: 860 })
  const throttle = []
  page.webContents.setBackgroundThrottling = enabled => throttle.push(enabled)
  let busy = true
  b.activity.running = () => busy
  b.ensureTabReadyForAgent('t2')
  t.mock.timers.tick(3000)
  assert.ok(root.children.includes(page))
  busy = false
  t.mock.timers.tick(3000)
  assert.deepEqual(root.children, [])
  assert.equal(throttle.at(-1), true)
  assert.equal(b.ensureTabReadyForAgent('t2').wc, page.webContents)
  assert.equal(throttle.at(-1), false)
  b.setSplitView({ tabId: 't2' })
  t.mock.timers.tick(3000)
  assert.ok(root.children.includes(page))
  assert.equal(throttle.at(-1), true)
})

test('closing the selected tab activates and wakes its sleeping successor', t => {
  const b = setup(t)
  b.batchHibernateTabs(['t2'])
  b.closeTab('t0')
  assert.equal(b.activeTabId, 't2')
  assert.ok(b.tabs.get('t2').view)
  assert.equal(b.tabs.get('t2').info.isHibernated, false)
})

test('switching outside tiled layouts replaces only the main pane and internal pages exit tiles', t => {
  const b = setup(t)
  for (const mode of ['2-col', '2-row', '3-left', '4-grid']) {
    const ids = ['t0', 't2', 't4', 't6'].slice(0, mode === '4-grid' ? 4 : mode === '3-left' ? 3 : 2)
    b.setTileLayout({ mode, tabIds: ids })
    b.switchTab('t8')
    assert.deepEqual(b.getStateSnapshot().tileLayout.tabIds, ['t8', ...ids.slice(1)])
    b.switchTab('t2')
    assert.equal(new Set(b.getStateSnapshot().tileLayout.tabIds).size, ids.length)
  }
  b.tabs.get('t10').info.isInternal = true
  b.switchTab('t10')
  assert.equal(b.getStateSnapshot().tileLayout.mode, 'single')
})

test('moving a pane clears stale layout, rejects foreign partners and repairs legacy session data', t => {
  const b = setup(t)
  b.setSplitView({ tabId: 't2' })
  b.batchMoveTabsToSpace(['t2'], 's1')
  assert.equal(b.getStateSnapshot().tileLayout.mode, 'single')
  b.setSplitView({ tabId: 't2' })
  assert.equal(b.getTabInfo('t2').spaceId, 's1')
  b.spaces.get('s0').splitTabId = 't2'
  const disk = b.deviceSession()
  assert.equal(disk.spaces[0].splitTabId, null)
  disk.spaces[0].splitTabId = 't2'
  disk.spaces[1].activeTabId = 't0'
  b.restoreFromPersistedSession(disk)
  assert.equal(b.spaces.get('s0').splitTabId, null)
  assert.equal(b.spaces.get('s1').activeTabId, 't1')
  assert.equal(b.tabs.get('t2').view, null)
})

test('leaving overview wakes every visible pane and only those panes', async t => {
  const b = setup(t)
  b.setSplitView({ tabId: 't2' })
  await b.setOverviewMode('tabs')
  b.batchHibernateTabs(['t0','t2','t4'])
  await b.setOverviewMode('closed')
  assert.ok(b.tabs.get('t0').view)
  assert.ok(b.tabs.get('t2').view)
  assert.equal(b.tabs.get('t4').view, null)
})

test('a wake burst coalesces memory checks and preserves the foreground and edited tabs', async t => {
  const b = setup(t)
  b.settings.get = () => ({ performance: { memorySaverEnabled: true, maxActiveTabs: 3, idleHibernateMinutes: 0 } })
  b.activity.protected = id => id === 't2'
  b.batchHibernateTabs(['t4','t6','t8'])
  let checks = 0
  const enforce = b.enforceMemoryLimits.bind(b)
  b.enforceMemoryLimits = () => { checks++; return enforce() }
  for (const id of ['t4','t6','t8']) b.switchTab(id)
  await new Promise(resolve => setTimeout(resolve, 350))
  assert.equal(checks, 1)
  assert.equal([...b.tabs.values()].filter(tab => tab.view).length, 3)
  assert.ok(b.tabs.get('t2').view)
  assert.ok(b.tabs.get('t8').view)
})

test('late thumbnail completion cannot override a close or tab selection', async t => {
  const b = setup(t)
  for (const cancel of [() => b.setOverviewMode('closed'), () => b.switchTab('t2')]) {
    const gate = Promise.withResolvers()
    b.captureTabThumbnail = () => gate.promise
    const pending = b.setOverviewMode('tabs')
    await cancel()
    gate.resolve()
    await pending
    assert.equal(b.overviewMode, 'closed')
  }
})
