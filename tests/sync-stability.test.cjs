const { test } = require('node:test')
const assert = require('node:assert/strict')
const { fixture } = require('./load-main.cjs')
const { openStores } = require('./synced-fixture.cjs')

function device(t, load = fixture(t).load) {
  const { windows } = openStores(t, load)
  const browser = windows[0]
  const { CloudSyncEngine } = load('sync/cloud-sync')
  const engine = Object.assign(Object.create(CloudSyncEngine.prototype), {
    browser, consumedHandoffIds: [],
    config: { backend: 'folder', folderPath: 'mock', passphrase: 'fixture', autoReceiveHandoff: true },
    saveConfigFile() {}, emitStatus() {},
    readRemoteJsonFile: async () => ({}), writeRemoteJsonFile: async () => {},
    listRemoteDirectory: async () => ({ entries: [] })
  })
  return { browser, engine, load }
}

test('explicit deletions survive offline restart, stale uploads and another device syncing', async t => {
  const { browser: b, engine, load } = device(t)
  const id = 'item'
  const rows = [{ id, createdAt: 1, enabled: false, history: [] }]
  b.autofill.replaceAll(rows)
  b.workflows.replaceAll(rows)
  b.pageMods.replaceAll(rows)
  b.watchMonitor.replaceAll(rows)
  b.containers.replaceAll(rows)
  b.rssReader.replaceFeeds([{ id, url: 'https://example.invalid' }])
  const stale = engine.collectLocalBundle()
  stale.tombstones = { future: { retained: 1 } }
  b.autofill.remove(id)
  b.workflows.deleteSkill(id)
  await b.pageMods.deleteMod(id)
  b.watchMonitor.remove(id)
  b.containers.remove(id)
  b.rssReader.deleteFeed(id)
  const restarted = device(t, load).engine
  const result = restarted.applyMergedBundle(restarted.collectLocalBundle(), stale)
  const other = device(t).engine
  other.applyMergedBundle(stale, result)
  const persisted = other.collectLocalBundle()
  const keys = ['watches', 'rssFeeds', 'containers', 'autofillProfiles', 'workflows', 'pageMods']
  for (const key of keys) {
    assert.deepEqual(result[key], [], key)
    assert.deepEqual(persisted[key], [], key)
    assert.ok(persisted.tombstones[key][id] > 1, key)
  }
  assert.equal(result.tombstones.future.retained, 1)
  const at = result.tombstones.watches[id]
  const newer = { ...stale, watches: [{ ...rows[0], updatedAt: at + 1 }] }
  assert.equal(other.applyMergedBundle(persisted, newer).watches.length, 1)
})

test('inbox failures are partial, share concurrent work and recover without re-uploading', async t => {
  const { engine } = device(t)
  let uploads = 0
  let reads = 0
  engine.writeRemoteJsonFile = async () => { uploads++ }
  engine.listRemoteDirectory = async () => {
    reads++
    throw Error('fixture-inbox-unavailable')
  }
  const outcome = await engine.syncNow({ silent: true })
  assert.equal(outcome.ok, false)
  assert.equal(outcome.partial, true)
  assert.equal(engine.config.lastStatus, '部分成功')
  assert.match(engine.config.lastError, /fixture-inbox-unavailable/)
  const retries = await Promise.all([engine.checkHandoffInboxNow(), engine.checkHandoffInboxNow()])
  assert.deepEqual(retries[0], retries[1])
  assert.equal(reads, 2)
  engine.listRemoteDirectory = async () => ({ entries: [] })
  assert.equal((await engine.checkHandoffInboxNow()).ok, true)
  assert.equal(engine.config.lastError, undefined)
  assert.equal(engine.config.lastStatus, '同步成功')
  assert.equal(uploads, 1)
})

test('unreadable push remains pending and never produces an all-clear', async t => {
  const { engine, browser } = device(t)
  browser.sessions = { hasReceipt: () => false }
  engine.listRemoteDirectory = async () => ({ entries: [{ name: 'a.enc.json', path: 'a' }] })
  engine.readRemoteJsonFile = async path => path === 'a' ? { envelope: {} } : {}
  const result = await engine.syncNow({ silent: true })
  assert.equal(result.partial, true)
  assert.match(engine.config.lastError, /解密/)
})

test('disabled inbox does not run on full sync and manual receive still works', async t => {
  const { engine } = device(t)
  engine.config.autoReceiveHandoff = false
  let calls = 0
  engine.listRemoteDirectory = async () => { calls++; return { entries: [] } }
  assert.equal((await engine.syncNow({ silent: true })).ok, true)
  assert.equal(calls, 0)
  await engine.checkHandoffInboxNow()
  assert.equal(calls, 1)
})
