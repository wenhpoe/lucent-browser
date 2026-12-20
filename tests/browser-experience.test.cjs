const { test } = require('node:test')
const assert = require('node:assert/strict')
const { fixture } = require('./load-main.cjs')
const { windowFixture } = require('./window-fixture.cjs')

test('recovery stops explicitly, clears on paint and keeps browser security interstitials visible', t => {
  const { setLoadStage, recordNetworkFailure } = fixture(t).load('window/tab-lifecycle')
  const tab = { info: { pageCover: 'restore' } }
  setLoadStage(tab, 'request')
  setLoadStage(tab, 'stopped')
  assert.equal(tab.info.pageCover, 'stopped')
  setLoadStage(tab, 'request')
  recordNetworkFailure(tab, 'ERR_EMPTY_RESPONSE')
  assert.equal(tab.info.pageCover, 'network')
  setLoadStage(tab, 'request')
  assert.equal(tab.info.networkError, undefined)
  setLoadStage(tab, 'interactive')
  assert.equal(tab.info.pageCover, undefined)
  recordNetworkFailure(tab, 'ERR_CERT_AUTHORITY_INVALID')
  assert.equal(tab.info.pageCover, undefined)
})

test('an undo action belongs to its own toast and can be consumed only once', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const { UtilityOverlay } = fixture(t).load('window/utility-overlay')
  const overlay = new UtilityOverlay({})
  overlay.render = () => {}
  let n = 0
  overlay.show('a', () => n += 10)
  overlay.show('b', () => n++)
  overlay.runUndo(1)
  overlay.runUndo(2)
  overlay.runUndo(2)
  assert.equal(n, 1)
  overlay.show('c', () => n++)
  t.mock.timers.tick(5600)
  overlay.runUndo(3)
  assert.equal(n, 1)
})

test('address calculations stay local and reject invalid expressions', async t => {
  const { addressCalculation } = fixture(t).load('../shared/address')
  assert.equal(addressCalculation('1280 × 0.85').title, '1088')
  assert.equal(addressCalculation('0 ÷ 2').title, '0')
  assert.equal(addressCalculation('(-3 + 4) * 7').title, '7')
  for (const input of ['', '4/0', '1 2+3', 'https://example.org/3-2', '4+'.repeat(200)]) {
    assert.equal(addressCalculation(input), undefined)
  }
  const b = windowFixture(t, 1, 4)
  b.data.listBookmarks = () => []
  b.data.listHistory = () => []
  b.searchRecommendations = () => assert.fail('calculation should stay local')
  const items = await b.getOmniboxSuggestions('1+1')
  assert.deepEqual(items.map(row => row.kind), ['calculation', 'search', 'ask'])
})

test('weather waits for a city, combines duplicate requests and handles service outages', async t => {
  const { createWeatherLookup } = fixture(t).load('session/city-weather')
  let calls = 0
  const lookup = createWeatherLookup(async (url, options) => {
    calls++
    assert.ok(options.signal)
    return Response.json(url.includes('geocoding') ? { results: [{ latitude: 31, longitude: 121 }] } :
      { current: { temperature_2m: 0, weather_code: 0 } })
  })
  await lookup(' ')
  assert.equal(calls, 0)
  const results = await Promise.all([lookup('上海'), lookup('上海')])
  assert.equal(results[0], '上海 · 晴 0°C')
  assert.equal(results[1], results[0])
  assert.equal(calls, 2)
  assert.equal(await createWeatherLookup(async () => { throw Error('offline') })('上海'), '天气暂不可用')
})

test('a delayed preview cannot wake a sleeping tab or replace an active menu', t => {
  const b = windowFixture(t, 1, 4)
  let mount
  let payload
  b.overlayMode = 'hidden'
  b.openOverlay = fn => { mount = fn }
  b.mountOverlayTop = mode => { b.overlayMode = mode }
  b.window.getContentSize = () => [1000, 740]
  b.tabThumbnails = new Map([['t3', 'saved']])
  b.previewTab({ id: 't3', x: 930, y: 718 })
  mount({ setBorderRadius() {}, setBounds(rect) {
    assert.ok(rect.x + rect.width <= 1000 && rect.y + rect.height <= 740)
  }, webContents: { send(_, next) { payload = next } } })
  assert.equal(payload.image, 'saved')
  assert.equal(payload.status, '已休眠')
  assert.equal(b.tabs.get('t3').info.isHibernated, true)
  b.overlayMode = 'app-menu'
  mount = null
  b.previewTab({ id: 't3', x: 100, y: 50 })
  assert.equal(mount, null)
})
