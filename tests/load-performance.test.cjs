const { test } = require('node:test')
const assert = require('node:assert/strict')
const { EventEmitter } = require('node:events')
const { fixture } = require('./load-main.cjs')

function setup(t) {
  const hooks = {}
  const webRequest = new Proxy({}, {
    get: (_, name) => (_filter, callback) => { hooks[name] = callback }
  })
  const { load } = fixture(t, {
    '@main/session/session-manager': { initBrowserSession: () => ({ webRequest }) },
    '@main/window/app-icon': { getLucentAppIcon() {} }
  })
  const { BrowserManager } = load('window/browser-manager')
  const { SettingsStore } = load('settings/settings-store')
  const { CdpManager } = load('cdp/cdp-manager')
  const { AdBlockEngine } = load('session/adblock-engine')
  const events = []
  const cdp = new CdpManager(() => {}, event => events.push(event))
  const wc = Object.assign(new EventEmitter(), {
    id: 1, isDestroyed: () => false, isLoadingMainFrame: () => true,
    getURL: () => 'https://example.test/', getTitle: () => 'Example'
  })
  cdp.registerTab('t', wc)
  const settings = Object.assign(Object.create(SettingsStore.prototype), {
    cached: { browser: { adBlockEnabled: true, adBlockAllowlist: [] } },
    get() { assert.fail('Request handling must not clone settings') }
  })
  const tab = { view: { webContents: wc }, info: { url: wc.getURL(), isLoading: true } }
  const browser = Object.assign(Object.create(BrowserManager.prototype), {
    settings, adblock: new AdBlockEngine(), cdp, activity: { upload() {} },
    wiredPartitions: new Set(), extensions: { attachToSession() {} },
    agentDownloads: { attach() {} }, tabs: new Map([['t', tab]]),
    wcIdToTabId: new Map([[1, 't']]), broadcastState() {}
  })
  browser.ensurePartitionWired('test')
  return { hooks, settings, cdp, events, wc, browser }
}

function request(hooks, id, url = 'https://example.test/app.js') {
  const details = {
    webContentsId: 1, id, url, method: 'GET', resourceType: 'script', timestamp: Date.now(),
    requestHeaders: { Accept: '*/*' }, responseHeaders: { 'content-type': ['application/javascript'] },
    statusCode: 200, statusLine: 'HTTP/2 200', fromCache: false
  }
  let result
  hooks.onBeforeRequest(details, value => { result = value })
  if (result.cancel) return false
  hooks.onSendHeaders(details)
  hooks.onResponseStarted(details)
  hooks.onCompleted(details)
  return true
}

test('ordinary requests preserve the passive network snapshot without streaming events', t => {
  const { hooks, settings, cdp, events } = setup(t)
  for (let id = 0; id < 200; id++) assert.ok(request(hooks, id))
  assert.equal(events.length, 0)
  const { network } = cdp.getDevToolsSnapshot('t')
  assert.equal(network.length, 50)
  assert.ok(network.every(entry => entry.finished && entry.status === 200))
  assert.ok(cdp.getNetworkActivityStats('t').lastActivityAt > 0)
  const ad = 'https://ads.example.org/pagead/ads.js'
  assert.equal(request(hooks, 201, ad), false)
  settings.cached.browser.adBlockAllowlist = ['www.example.test']
  assert.ok(request(hooks, 202, ad))
  settings.cached.browser = { adBlockEnabled: false }
  assert.ok(request(hooks, 203, ad))
  const state = cdp.states.get('t')
  state.devtoolsEnabled = true
  request(hooks, 204)
  assert.equal(events.length, 4)
  state.devtoolsEnabled = false
  state.xRayEnabled = true
  request(hooks, 205)
  assert.equal(events.length, 8)
})

test('load completion skips artificial delay, ignores stale stops and preserves failures', async t => {
  const { browser, wc } = setup(t)
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const pending = browser.waitForTabLoad('t')
  wc.emit('did-stop-loading')
  wc.emit('did-fail-load', {}, -7, 'timeout', '', true)
  await assert.rejects(pending, /NAVIGATION_FAILED/)
  const next = browser.waitForTabLoad('t')
  wc.isLoadingMainFrame = () => false
  wc.emit('did-stop-loading')
  // Drain microtasks without advancing the mocked clock.
  const immediate = await Promise.race([next, new Promise(resolve => setImmediate(resolve))])
  assert.equal(immediate?.url, wc.getURL())
  const timeout = browser.waitForTabLoad('t', 500)
  t.mock.timers.tick(500)
  await assert.rejects(timeout, /NAVIGATION_TIMEOUT/)
  const closed = browser.waitForTabLoad('t')
  wc.emit('destroyed')
  await assert.rejects(closed, /TAB_DESTROYED/)
  assert.equal(wc.listenerCount('did-stop-loading'), 0)
  assert.equal(wc.listenerCount('did-fail-load'), 0)
  assert.equal(wc.listenerCount('destroyed'), 0)
})

test('navigation hints stay in the selected session and never prefetch documents', t => {
  const { NavigationWarmup, warmOrigin } = fixture(t).load('session/navigation-warmup')
  for (const raw of [
    '', 'not a url', 'lucent://settings', 'file:///etc/', 'https://localhost/',
    'http://127.0.0.1/', 'http://[::1]/', 'https://intranet.local/', 'http://host.lan/',
    'https://x@example.org/', 'https://example.org:8080', 'https://example.org/a b'
  ]) assert.equal(warmOrigin(raw), null, raw)
  const origin = warmOrigin('https://example.org/a?q=abc#fragment')
  assert.equal(origin, 'https://example.org')
  const warm = new NavigationWarmup()
  const first = []
  const second = []
  const a = { preconnect: opts => first.push(opts) }
  const b = { preconnect: opts => second.push(opts) }
  warm.connect(a, origin, 0)
  warm.connect(a, 'https://another.org', 100)
  warm.connect(a, origin, 400)
  warm.connect(b, origin, 500)
  assert.deepEqual(first, [{ url: origin, numSockets: 1 }])
  assert.deepEqual(second, first)
  warm.connect(a, origin, 10_001)
  assert.equal(first.length, 2)
  let closed = 0
  const create = () => ({ webContents: { isDestroyed: () => false, close: () => closed++ } })
  warm.prepare('sleeping', 'work', create)
  assert.equal(warm.take('other', 'work'), undefined)
  assert.equal(warm.take('sleeping', 'personal'), undefined)
  assert.equal(closed, 1)
  const next = new NavigationWarmup()
  const view = create()
  next.prepare('sleeping', 'work', () => view)
  assert.equal(next.take('sleeping', 'work'), view)
  assert.equal(next.take('sleeping', 'work'), undefined)
  assert.equal(closed, 1)
})

test('speculation skips switching, failed and mismatched proxies, and reuses an applied one', async t => {
  const applied = []
  const session = {
    getUserAgent: () => 'test', setPermissionCheckHandler() {}, setPermissionRequestHandler() {},
    setSpellCheckerEnabled() {}, availableSpellCheckerLanguages: [],
    async setProxy(config) {
      applied.push(config)
      if (config.proxyRules === 'fail') throw Error('failed')
    }
  }
  const { load } = fixture(t, { electron: { session: { fromPartition: () => session } } })
  const { readySession, applySpaceProxyOverride } = load('session/session-manager')
  const config = { mode: 'custom', proxyRules: 'http://localhost:8001' }
  const pending = applySpaceProxyOverride('space', config)
  assert.equal(readySession('space', config), undefined)
  await pending
  assert.equal(readySession('space', config), session)
  assert.equal(readySession('space'), undefined)
  await applySpaceProxyOverride('space', { ...config })
  assert.equal(applied.length, 1)
  const failed = { mode: 'custom', proxyRules: 'fail' }
  await assert.rejects(applySpaceProxyOverride('space', failed), /failed/)
  assert.equal(readySession('space', failed), undefined)
  await applySpaceProxyOverride('space', config)
  assert.equal(readySession('space', config), session)
})
