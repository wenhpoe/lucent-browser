const { test } = require('node:test')
const assert = require('node:assert/strict')
const { fixture } = require('./load-main.cjs')
const { windowFixture } = require('./window-fixture.cjs')

test('idle and LRU eviction share one broadcast and protect visible and busy pages', t => {
  const browser = windowFixture(t, 1, 10)
  const released = []
  let broadcasts = 0
  for (const tab of browser.tabs.values()) {
    tab.info.isHibernated = false
    tab.view = {}
    tab.lastActiveAt = Date.now() - Number(tab.info.id.slice(1)) * 10_000
  }
  browser.spaces.get('s0').splitTabId = 't9'
  browser.tabs.get('t7').info.isPinned = true
  browser.tabs.get('t6').info.isAudible = true
  browser.activity = { protected: id => id === 't8' }
  browser.settings.get = () => ({ performance: {
    memorySaverEnabled: true, maxActiveTabs: 7, idleHibernateMinutes: 0.75
  } })
  browser.destroyPageView = tab => {
    released.push(tab.info.id)
    tab.view = null
  }
  browser.broadcastState = () => { broadcasts++ }
  assert.equal(browser.enforceMemoryLimits(), 3)
  assert.deepEqual(released, ['t5', 't4', 't3'])
  assert.equal(broadcasts, 1)
  assert.equal(browser.hibernateBackgroundTabs(), 2)
  assert.equal(broadcasts, 2)
  assert.equal(browser.hibernateBackgroundTabs(), 0)
  assert.equal(broadcasts, 2)
})

test('loadURL rejection without a Chromium failure event settles waiters and removes listeners', async t => {
  const { EventEmitter } = require('node:events')
  const { beginLoad, waitForPage } = fixture(t).load('window/tab-lifecycle')
  const wc = Object.assign(new EventEmitter(), {
    isDestroyed: () => false,
    isLoadingMainFrame: () => true,
    loadURL: async () => { throw Object.assign(Error('failed'), { code: 'ERR_FAILED' }) }
  })
  const tab = { info: {}, view: { webContents: wc } }
  beginLoad(tab, 'https://example.invalid/', () => {})
  await assert.rejects(waitForPage(tab, 1000), /NAVIGATION_FAILED: ERR_FAILED/)
  assert.equal(tab.loadFailures.size, 0)
  assert.deepEqual(wc.eventNames(), [])
})

test('selection retries a transient first load once and never replays active, stopped or unsafe requests', async t => {
  const { beginLoad, retryInitialLoad, setLoadStage } = fixture(t).load('window/tab-lifecycle')
  const url = 'https://example.invalid/'
  const requests = []
  const wc = {
    isDestroyed: () => false,
    isLoadingMainFrame: () => false,
    loadURL: async value => {
      requests.push(value)
      throw Object.assign(Error('empty'), { code: 'ERR_EMPTY_RESPONSE' })
    }
  }
  const tab = { info: { url }, view: { webContents: wc } }
  const changed = () => {}
  beginLoad(tab, url, changed, true)
  assert.equal(tab.info.loadStage, 'request')
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(tab.info.loadStage, 'failed')
  wc.isLoadingMainFrame = () => true
  assert.equal(retryInitialLoad(tab, changed), false)
  wc.isLoadingMainFrame = () => false
  assert.equal(retryInitialLoad(tab, changed), true)
  assert.equal(retryInitialLoad(tab, changed), false)
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(retryInitialLoad(tab, changed), false)
  assert.deepEqual(requests, [url, url])
  for (const code of ['ERR_ABORTED', 'ERR_CERT_AUTHORITY_INVALID', 'ERR_BLOCKED_BY_CLIENT']) {
    wc.loadURL = async () => { throw Object.assign(Error(code), { code }) }
    beginLoad(tab, url, changed, true)
    await new Promise(resolve => setImmediate(resolve))
    assert.equal(retryInitialLoad(tab, changed), false)
    assert.equal(tab.info.isLoading, false)
  }
  for (const stage of ['stopped', 'committed', 'interactive', 'complete']) {
    tab.initialRequestUrl = url
    setLoadStage(tab, stage)
    setLoadStage(tab, 'failed')
    tab.lastLoadError = 'NAVIGATION_FAILED: ERR_EMPTY_RESPONSE'
    assert.equal(retryInitialLoad(tab, changed), false)
  }
})

test('wake rollback releases the failed view, old load failures cannot replace a new navigation', async t => {
  const { beginLoad, resumePage, sleepPage } = fixture(t).load('window/tab-lifecycle')
  const tab = { info: { isHibernated: true, url: 'https://example.invalid' }, view: null }
  const destroy = row => { row.view = null }
  assert.throws(() => resumePage(tab, () => {
    tab.view = {}
    throw Error('attach failed')
  }, destroy, 1), /attach failed/)
  assert.equal(tab.info.isHibernated, true)
  assert.equal(tab.view, null)
  const gate = Promise.withResolvers()
  let updates = 0
  const attach = () => {
    tab.view = { webContents: { isDestroyed: () => false, loadURL: () => gate.promise } }
    beginLoad(tab, tab.info.url, () => { updates++ })
  }
  assert.equal(resumePage(tab, attach, destroy, 2), true)
  assert.equal(resumePage(tab, attach, destroy, 3), false)
  assert.equal(tab.info.isHibernated, false)
  assert.equal(sleepPage(tab, destroy), true)
  assert.equal(sleepPage(tab, destroy), false)
  gate.reject(Error('late failure'))
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(updates, 0)
  assert.equal(tab.lastLoadError, undefined)
})
