const { test } = require('node:test')
const assert = require('node:assert/strict')
const { readFileSync } = require('node:fs')
const ts = require('typescript')

function fixture(fetch, clipboard) {
  const source = readFileSync(require.resolve('../src/main/sync/cloud-sync.ts'), 'utf8')
  const code = ts.transpile(source, { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 })
  const health = {}
  const healthSource = readFileSync(require.resolve('../src/main/sync/github-auth-health.ts'), 'utf8')
  const healthCode = ts.transpile(healthSource, { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 })
  new Function('exports', 'require', healthCode)(health, () => ({ LUCENT_APP_VERSION: 'test' }))
  const output = {}
  new Function('exports', 'require', code)(output, (id) => {
    if (id === './github-auth-health') return health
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
  let id = 0
  const engine = fixture(async (url) => {
    calls++
    if (url.endsWith('/user')) {
      return id ? Response.json({ id, login: 'demo' }) : new Response(null, { status: 401 })
    }
    return new Response(null, { status: url.includes('/contents/') ? 401 : 200 })
  })
  t.after(() => engine.dispose())
  assert.equal((await engine.syncNow()).ok, false)
  assert.equal(engine.saved.githubAuthHealth.status, 'expired')
  assert.equal(engine.saved.githubToken, 'fixture')
  assert.equal(engine.saved.githubOAuthClientId, 'example')
  await engine.syncNow()
  await engine.listDevices(true)
  assert.equal(calls, 2)
  id = 2
  assert.equal((await engine.loginWithGithubToken('fixture2')).ok, false)
  assert.equal(engine.config.githubAuthHealth.status, 'expired')
  id = 1
  let resumed = 0
  engine.syncNow = async () => { resumed++ }
  assert.equal((await engine.loginWithGithubToken('fixture3')).ok, true)
  assert.equal(engine.config.githubAuthHealth.status, 'valid')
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
  assert.ok(!engine.config.githubAuthHealth)
})

test('a single 401 verifies the account and replays only the rejected request', async () => {
  const responses = [new Response(null, { status: 401 }), Response.json({ id: 1 }), Response.json({})]
  const engine = fixture(async () => responses.shift())
  const result = await engine.githubFileRequest('https://example.invalid', { method: 'GET' })
  assert.equal(result.status, 200)
  assert.equal(responses.length, 0)
  assert.equal(engine.saved.githubToken, 'fixture')
  assert.equal(engine.saved.githubAuthHealth.status, 'valid')
  assert.match(engine.saved.githubAuthHealth.incident.operation, /401/)
  assert.equal(engine.saved.githubAuthHealth.incident.version, 'test')
})

test('concurrent checks share one request and late results cannot undo logout', async () => {
  const pending = Promise.withResolvers()
  let calls = 0
  const engine = fixture(() => {
    calls++
    return pending.promise
  })
  const checks = [engine.checkGithubAuth(), engine.checkGithubAuth()]
  assert.equal(calls, 1)
  engine.logoutGithub()
  pending.resolve(Response.json({ id: 1 }))
  await Promise.all(checks)
  assert.equal(engine.config.githubAuthHealth, undefined)
  assert.equal(engine.config.githubToken, '')
})

test('temporary failures stop after three retries and manual verification restores sync', async t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1000 })
  let calls = 0
  const engine = fixture(async () => {
    if (++calls <= 4) throw new Error('network')
    return Response.json({ id: 1 })
  })
  await engine.checkGithubAuth()
  for (const delay of [30000, 60000, 120000]) {
    assert.equal(engine.config.githubAuthHealth.status, 'retry')
    t.mock.timers.tick(delay)
    await new Promise(resolve => setImmediate(resolve))
  }
  assert.equal(engine.config.githubAuthHealth.status, 'offline')
  t.mock.timers.tick(3600000)
  assert.equal(calls, 4)
  await engine.checkGithubAuth()
  assert.equal(engine.config.githubAuthHealth.status, 'valid')
  assert.equal(engine.supportsMultiDeviceFiles(), true)
})

test('startup verifies the retained credential even after a previous 401', async () => {
  const engine = fixture(async () => Response.json({ id: 1 }))
  engine.config.lastError = 'GitHub 读取 profile/data.enc.json 失败 HTTP 401'
  engine.initializeGithubHealth()
  assert.equal(engine.config.githubAuthHealth.status, 'checking')
  assert.equal(engine.supportsMultiDeviceFiles(), false)
  await engine.checkGithubAuth()
  assert.equal(engine.saved.githubAuthHealth.status, 'valid')
  assert.equal(engine.saved.githubToken, 'fixture')
  assert.equal(engine.saved.lastError, undefined)
})

test('repository rejection after successful verification does not cause a retry loop', async () => {
  let calls = 0
  const engine = fixture(async url => {
    calls++
    return url.endsWith('/user') ? Response.json({ id: 1 }) : new Response(null, { status: 401 })
  })
  assert.equal((await engine.syncNow()).ok, false)
  assert.equal(calls, 3)
  assert.equal(engine.saved.githubAuthHealth.status, 'valid')
  assert.equal(engine.saved.githubToken, 'fixture')
})

test('old installations with no credential do not call GitHub', async () => {
  let calls = 0
  const engine = fixture(() => { calls++ })
  engine.config.githubToken = ''
  engine.initializeGithubHealth()
  await engine.checkGithubAuth()
  assert.equal(engine.config.githubAuthHealth.status, 'missing')
  assert.equal(calls, 0)
})
