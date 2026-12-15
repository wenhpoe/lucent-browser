const { test } = require('node:test')
const assert = require('node:assert/strict')
const { fixture } = require('./load-main.cjs')
const { execFileSync } = require('node:child_process')

test('SemVer prerelease ordering, metadata, and strict Mac architecture', t => {
  const { compareSemver, pickPlatformAsset } = fixture(t).load('updater/auto-updater')
  const ordered = ['alpha', 'alpha.1', 'alpha.beta', 'beta', 'beta.2', 'beta.11', 'rc.1']
  for (let i = 1; i < ordered.length; i++) {
    assert.equal(compareSemver('v1.0.0-' + ordered[i - 1], '1.0.0-' + ordered[i]), -1)
  }
  assert.equal(compareSemver('1.0.0+abc', '1.0.0+def'), 0)
  assert.equal(compareSemver('1.0.0', '1.0.0-rc.9'), 1)
  const wrong = { name: 'app-arm64.dmg' }
  const universal = { name: 'app-universal.dmg' }
  assert.equal(pickPlatformAsset([wrong], 'darwin', 'x64'), null)
  assert.equal(pickPlatformAsset([wrong, universal], 'darwin', 'x64'), universal)
  assert.throws(() => compareSemver('1.0.0-01', '1.0.0'))
})

test('old repo responses cannot overwrite a new repo or release channel', async t => {
  const { LucentAutoUpdater } = fixture(t).load('updater/auto-updater')
  const updates = { githubRepo: 'user/old' }
  const updater = new LucentAutoUpdater({ get: () => ({ updates }) })
  let resolve
  updater.fetchReleaseViaCdnManifest = () => new Promise(done => { resolve = done })
  const pending = updater.checkForUpdates()
  const old = updater.getState().taskId
  updates.githubRepo = 'user/new'
  resolve({ tag_name: 'v9.0.0', assets: [] })
  const state = await pending
  assert.equal(state.repo, 'user/new')
  assert.equal(state.latestVersion, undefined)
  assert.ok(state.taskId > old)
  updates.includePrerelease = true
  assert.ok(updater.getState().taskId > state.taskId)
})

test('truncated downloads remove the partial file and do not expose an installer', async t => {
  const fs = require('node:fs')
  const { load, root } = fixture(t, {
    electron: { app: { getVersion: () => '1.0.0' }, net: { fetch: async () => new Response('short') } }
  })
  const { LucentAutoUpdater } = load('updater/auto-updater')
  const updates = { githubRepo: 'user/repo' }
  const updater = new LucentAutoUpdater({ get: () => ({ updates }) })
  updater.updatesDirectory = () => root
  Object.assign(updater.state, { status: 'available', assetSizeBytes: 100,
    assetName: 'setup.exe', assetUrl: 'https://example.invalid/setup.exe' })
  const state = await updater.downloadUpdate()
  assert.equal(state.status, 'error')
  assert.match(state.error, /大小校验/)
  assert.deepEqual(fs.readdirSync(root), [])
})

test('versions and catalog are reproducible', () => {
  for (const script of ['sync-version', 'sync-mcp-docs']) {
    execFileSync(process.execPath, ['scripts/' + script + '.mjs', '--check'])
  }
})
