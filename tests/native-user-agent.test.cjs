const { test } = require('node:test')
const assert = require('node:assert/strict')
const { fixture } = require('./load-main.cjs')

test('browser sessions omit the Electron product before the first page, independently per partition', t => {
  const desktop = 'Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 Lucent/1.10.2 Chrome/142.0.7444.265'
  const native = `${desktop} Electron/39.8.10 Safari/537.36`
  const expected = `${desktop} Safari/537.36`
  const writes = []
  let failSetup = true
  const { load } = fixture(t, {
    electron: {
      session: {
        fromPartition(partition) {
          let ua = partition === 'custom' ? 'QA-Electron/1.0 Test/2' : native
          return {
            getUserAgent: () => ua,
            setUserAgent(value, ...options) {
              if (failSetup) throw Error('UA setup failed')
              writes.push([partition, value, ...options])
              ua = value
            },
            setPermissionCheckHandler() {},
            setPermissionRequestHandler() {},
            setSpellCheckerEnabled() {},
            availableSpellCheckerLanguages: []
          }
        }
      }
    }
  })
  const sessions = load('session/session-manager')
  assert.throws(() => sessions.initBrowserSession(), /UA setup failed/)
  assert.equal(sessions.readySession(sessions.LUCENT_PARTITION), undefined)
  failSetup = false
  const partitions = [
    sessions.LUCENT_PARTITION,
    sessions.getSpacePartition('test', true),
    sessions.getIncognitoPartition('test')
  ]
  for (const partition of partitions) {
    const current = sessions.initBrowserSession(partition)
    assert.equal(current.getUserAgent(), expected)
    assert.equal(sessions.initBrowserSession(partition), current)
  }
  assert.equal(sessions.getCleanUserAgent(), expected)
  assert.equal(sessions.initBrowserSession('custom').getUserAgent(), 'QA-Electron/1.0 Test/2')
  assert.deepEqual(writes, partitions.map(partition => [partition, expected]))
})

test('background search leaves browser identity and language to the network stack', async t => {
  const requests = []
  const { load } = fixture(t, {
    '@main/ai/llm-client': {
      async lucentFetch(url, init) {
        requests.push({ url, init })
        return new Response('<a class="result__a" href="https://example.test/">Example</a>')
      }
    }
  })
  const { quickBackgroundWebSearch } = load('ai/deep-research')
  const { signal } = new AbortController()
  const results = await quickBackgroundWebSearch('a & b', 1, signal)
  assert.equal(results[0].title, 'Example')
  assert.equal(requests.length, 1)
  const [{ url, init }] = requests
  assert.equal(new URL(url).searchParams.get('q'), 'a & b')
  assert.equal(init.signal, signal)
  assert.equal(init.timeoutMs, 9000)
  const headers = new Headers(init.headers)
  assert.equal(headers.has('User-Agent'), false)
  assert.equal(headers.has('Accept-Language'), false)
})

test('free translation uses the native user agent', async t => {
  const requests = []
  const { load } = fixture(t, {
    '@main/ai/llm-client': {
      hasConfiguredLlm: () => false,
      async lucentFetch(url, init) {
        requests.push(init)
        return Response.json([[['翻译结果']]])
      }
    }
  })
  const { toggleBilingualTranslate } = load('ai/reader-translate')
  const wc = {
    id: 1,
    isDestroyed: () => false,
    async executeJavaScript(script) {
      if (script.includes('const STYLE_CSS')) return { action: 'scan', idOffset: 0, restoredCount: 0 }
      if (script.includes('const idOffset')) return [{ id: '1', text: 'Translation result' }]
    }
  }
  const result = await toggleBilingualTranslate(wc, { triBrain: {} }, { forceRefresh: true })
  assert.equal(result.translatedCount, 1)
  assert.equal(requests.length, 1)
  assert.equal(new Headers(requests[0].headers).has('User-Agent'), false)
})

function emulationTab(t) {
  const { load } = fixture(t)
  const { DevPowerLab } = load('tools/dev-power-lab')
  const { LucentAgentRuntime } = load('mcp/agent-runtime')
  const commands = []
  const wc = {
    isDestroyed: () => false,
    debugger: {
      isAttached: () => true,
      async sendCommand(method, params) {
        commands.push({ method, params })
      }
    }
  }
  const browser = {
    devPowerLab: new DevPowerLab(),
    getTabInfo: id => ({ id, spaceId: 'task' }),
    isAiTaskSpace: () => true,
    activity: { acquire: () => () => {} },
    ensureTabReadyForAgent: () => ({ wc, isBackground: false }),
    cdp: { setColorSchemeEmulation: async () => true }
  }
  const runtime = new LucentAgentRuntime({
    services: { settings: { get: () => ({ mcp: {} }) } }
  }, true)
  const emulate = args => runtime.runTool(browser, 'lucent_emulate_device', { tabId: 'tab', ...args })
  const overrides = () => commands.filter(c => c.method === 'Emulation.setUserAgentOverride')
    .map(c => c.params.userAgent)
  return { wc, commands, emulate, overrides }
}

test('desktop, a blank custom UA and reset clear the previous device override', async t => {
  const { emulate, overrides } = emulationTab(t)
  assert.deepEqual(overrides(), [])
  await emulate({ preset: 'android' })
  assert.match(overrides()[0], /Android/)
  await emulate({ preset: 'desktop' })
  await emulate({ userAgent: ' QA-device ' })
  await emulate({ userAgent: '  ' })
  const reset = await emulate({ preset: 'reset' })
  assert.equal(reset.status, 'ok')
  assert.deepEqual(overrides().slice(1), ['', 'QA-device', '', ''])
})

test('a pending mobile switch cannot restore its UA after a later reset', async t => {
  const { wc, emulate, overrides } = emulationTab(t)
  const started = Promise.withResolvers()
  const finish = Promise.withResolvers()
  const send = wc.debugger.sendCommand
  wc.debugger.sendCommand = async (method, params) => {
    if (method === 'Emulation.setDeviceMetricsOverride') {
      started.resolve()
      await finish.promise
    }
    return send(method, params)
  }
  const switching = emulate({ preset: 'android' })
  await started.promise
  const reset = emulate({ preset: 'reset' })
  await new Promise(resolve => setImmediate(resolve))
  finish.resolve()
  await Promise.all([switching, reset])
  assert.equal(overrides().at(-1), '')
})

test('failed UA reset is reported and other device settings still get cleared', async t => {
  const { wc, commands, emulate } = emulationTab(t)
  const send = wc.debugger.sendCommand
  wc.debugger.sendCommand = async (method, params) => {
    if (method === 'Emulation.setUserAgentOverride') throw Error('reset rejected')
    return send(method, params)
  }
  const reset = await emulate({ preset: 'reset' })
  assert.equal(reset.isError, true)
  assert.equal(JSON.parse(reset.content[0].text).ok, false)
  assert.ok(commands.some(c => c.method === 'Emulation.clearDeviceMetricsOverride'))
  assert.ok(commands.some(c => c.method === 'Network.emulateNetworkConditions' && !c.params.offline))
})
