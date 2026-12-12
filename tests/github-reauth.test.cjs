const { test } = require('node:test')
const assert = require('node:assert/strict')
const { readFileSync } = require('node:fs')
const ts = require('typescript')

function fixture(fetch, clipboard) {
  const source = readFileSync(require.resolve('../src/main/sync/cloud-sync.ts'), 'utf8')
  const code = ts.transpile(source, { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 })
  const output = {}
  new Function('exports', 'require', code)(output, (id) => {
    if (id === 'electron') return { clipboard }
    if (id.startsWith('@')) return { lucentFetch: fetch }
    return require(id)
  })
  return Object.assign(Object.create(output.CloudSyncEngine.prototype), {
    config: {
      backend: 'github', githubUser: { id: 1, login: 'demo' }, githubToken: 'fixture',
      githubOAuthClientId: 'example', githubRepo: 'demo/sync', passphrase: 'fixture',
      autoReceiveHandoff: false, syncSettings: false, syncTabsAndDevices: false, autoSync: false
    },
    devicesCache: [],
    authAttempt: 0,
    browser: { sendToast() {} },
    collectLocalBundle: () => ({}),
    saveConfigFile() { this.saved = structuredClone(this.config) },
    emitStatus() {}
  })
}

test('401 pauses requests and preserves the original account and policies through reauthorization', async (t) => {
  let calls = 0
  let id = 2
  const engine = fixture(async (url) => {
    calls++
    if (url.endsWith('/user')) return Response.json({ id, login: 'demo' })
    return new Response(null, { status: url.includes('/contents/') ? 401 : 200 })
  })
  t.after(() => engine.dispose())
  assert.equal((await engine.syncNow()).ok, false)
  assert.equal(engine.saved.githubAuthExpired, true)
  assert.equal(engine.saved.githubOAuthClientId, 'example')
  await engine.syncNow()
  await engine.listDevices(true)
  assert.equal(calls, 1)
  assert.equal((await engine.loginWithGithubToken('fixture2')).ok, false)
  assert.equal(engine.config.githubAuthExpired, true)
  id = 1
  let resumed = 0
  engine.syncNow = async () => { resumed++ }
  assert.equal((await engine.loginWithGithubToken('fixture3')).ok, true)
  assert.equal(engine.config.githubAuthExpired, false)
  assert.equal(engine.config.autoSync, false)
  assert.equal(engine.config.syncSettings, false)
  assert.equal(resumed, 1)
})

test('a delayed device code cannot restart authorization after cancellation', async () => {
  const response = Promise.withResolvers()
  const engine = fixture(() => response.promise)
  const started = engine.startGithubDeviceAuth('example')
  engine.cancelGithubDeviceAuth()
  response.resolve(Response.json({
    device_code: 'fixture',
    user_code: 'example',
    verification_uri: 'https://example.invalid'
  }))
  assert.equal((await started).status, 'idle')
  assert.ok(!engine.deviceAuthPollTimer)
})

test('remote login leaves this device untouched and expires without another request', async (t) => {
  const effects = []
  let requests = 0
  const engine = fixture(async () => {
    requests++
    return Response.json({
      device_code: 'fixture',
      user_code: 'example',
      verification_uri: 'https://github.com/login/device',
      expires_in: 1
    })
  }, { writeText: () => effects.push('clipboard') })
  t.after(() => engine.dispose())
  engine.browser.createTab = () => effects.push('tab')
  const session = await engine.startGithubDeviceAuth('example', 'remote')
  assert.equal(session.status, 'pending')
  assert.equal(session.mode, 'remote')
  assert.deepEqual(effects, [])
  await new Promise(resolve => setTimeout(resolve, 1100))
  assert.equal(requests, 1)
  assert.deepEqual(engine.getGithubAuthStatus(), { status: 'expired', mode: 'remote' })
  await engine.startGithubDeviceAuth('example')
  assert.deepEqual(effects, ['clipboard', 'tab'])
})

test('403 is not treated as expired authorization', async () => {
  const engine = fixture(async () => new Response(null, { status: 403 }))
  assert.match((await engine.syncNow()).message, /403/)
  assert.ok(!engine.config.githubAuthExpired)
})
