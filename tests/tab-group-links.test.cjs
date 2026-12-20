const { test } = require('node:test')
const assert = require('node:assert/strict')
const { EventEmitter } = require('node:events')
const { fixture } = require('./load-main.cjs')

class PageView {
  webContents = Object.assign(new EventEmitter(), {
    setWindowOpenHandler(handler) { this.open = handler },
    loadURL: async () => {},
    isDestroyed: () => false,
    setBackgroundThrottling() {},
    navigationHistory: { canGoBack: () => false, canGoForward: () => false }
  })
  setBackgroundColor() {}
  setBorderRadius() {}
  getBounds() { return { x: 0, y: 0 } }
}

function setup(t) {
  const { BrowserManager } = fixture(t, {
    electron: { WebContentsView: PageView },
    '@main/session/session-manager': { getSpacePartition: () => 'test' },
    '@main/window/app-icon': { getLucentAppIcon() {} }
  }).load('window/browser-manager')
  const browser = Object.assign(Object.create(BrowserManager.prototype), {
    tabs: new Map(), tabOrder: [], tabSeq: 1, idPrefix: 'test',
    tabGroups: new Map([['group', { collapsed: false }]]),
    spaces: new Map([['home', {}], ['other', {}]]), activeSpaceId: 'home',
    settings: { get: () => ({ browser: {} }), readsImmersively: () => false },
    tabThumbnails: new Map(),
    wcIdToTabId: new Map(), agentControlSessions: new Map(),
    cdp: { registerTab() {} },
    ensurePartitionWired() {},
    hideOverlay() {},
    syncAttachedPageView() {},
    layoutViews() {},
    broadcastState() {},
    enforceMemoryLimits() {},
    openCustomContextMenu(x, y, entries) { this.menu = entries }
  })
  const page = id => browser.tabs.get(id).view.webContents
  const info = id => browser.tabs.get(id).info
  const a = browser.createTab('https://example.invalid/a')
  const c = browser.createTab('https://example.invalid/c')
  const d = browser.createTab('https://example.invalid/d', false)
  info(c).groupId = info(d).groupId = 'group'
  return { browser, a, c, d, page, info }
}

const url = 'https://example.invalid/e'

test('direct navigation wakes a sleeping tab and ignores events from the retired view', t => {
  const { browser, info, page, d } = setup(t)
  const old = page(d)
  browser.tabs.get(d).view = null
  info(d).isHibernated = true
  browser.navigate(d, url)
  const fresh = page(d)
  assert.notEqual(fresh, old)
  assert.equal(info(d).isHibernated, false)
  assert.equal(info(d).isLoading, true)
  old.emit('did-fail-load', {}, -7, 'old view', 'https://old.invalid', true)
  old.emit('page-title-updated', {}, 'old title')
  old.emit('render-process-gone', {}, { reason: 'crashed' })
  assert.equal(info(d).url, url)
  assert.notEqual(info(d).title, 'old title')
  assert.equal(page(d), fresh)
})

test('foreground links and window.open descendants follow their opener in the group', t => {
  const { browser, a, c, d, page, info } = setup(t)
  page(c).open({ url, disposition: 'foreground-tab' })
  const e = browser.activeTabId
  assert.equal(info(e).groupId, 'group')
  assert.deepEqual(browser.tabOrder, [a, c, e, d])
  page(e).open({ url, disposition: 'new-window', features: '' })
  const f = browser.activeTabId
  assert.equal(info(f).groupId, 'group')
  assert.deepEqual(browser.tabOrder, [a, c, e, f, d])
  const blank = browser.createTab()
  assert.equal(info(blank).groupId, undefined)
  assert.equal(browser.tabOrder.at(-1), blank)
})

test('background links keep focus and use the actual opener even when it is ungrouped', t => {
  const { browser, a, c, d, page, info } = setup(t)
  page(c).open({ url, disposition: 'background-tab' })
  const e = browser.tabOrder[2]
  assert.equal(info(e).url, url)
  assert.equal(info(e).groupId, 'group')
  page(a).open({ url, disposition: 'background-tab' })
  const f = browser.tabOrder[1]
  assert.equal(info(f).groupId, undefined)
  assert.deepEqual(browser.tabOrder, [a, f, c, e, d])
  assert.equal(browser.activeTabId, c)
  assert.equal(browser.spaces.get('home').activeTabId, c)
})

test('context menu uses the source space and group if focus changes before opening', t => {
  const { browser, a, c, d, page, info } = setup(t)
  page(c).emit('context-menu', {}, { x: 0, y: 0, linkURL: url })
  const other = browser.createTab('https://example.invalid/other', false, 'other')
  browser.switchTab(other)
  browser.menu.find(entry => entry.item.id === 'open-link').action()
  const e = browser.tabOrder[2]
  assert.equal(info(e).url, url)
  assert.equal(info(e).spaceId, 'home')
  assert.equal(info(e).groupId, 'group')
  assert.deepEqual(browser.tabOrder, [a, c, e, d, other])
  assert.equal(browser.activeTabId, other)
})

test('links from pinned tabs keep the pinned block together and sized popups stay separate', t => {
  const { browser, a, c, d, page, info } = setup(t)
  info(a).isPinned = true
  info(c).groupId = undefined
  info(c).isPinned = true
  const popup = page(a).open({ url, disposition: 'new-window', features: 'width=500' })
  assert.equal(popup.action, 'allow')
  page(a).open({ url, disposition: 'foreground-tab' })
  const e = browser.activeTabId
  assert.equal(info(e).isPinned, false)
  assert.equal(info(e).groupId, undefined)
  assert.deepEqual(browser.tabOrder, [a, c, e, d])
})
