const { test } = require('node:test')
const assert = require('node:assert/strict')
const { fixture } = require('./load-main.cjs')
const profile = bookmarks => ({ version: 1, bookmarks, workflows: [], pageMods: [], containers: [],
  rssFeeds: [], watches: [], autofillProfiles: [] })

test('deletion dominates stale edits, later edits keep unknown fields', t => {
  const { load } = fixture(t)
  const { mergeBookmarks } = load('sync/cloud-sync')
  const local = profile([{ id: 'a', updatedAt: 4 }, { id: 'b', updatedAt: 9 }])
  const remote = { ...profile([{ id: 'b', updatedAt: 8, future: 1 }]), tombstones: { bookmarks: { a: 5 }, extra: 2 } }
  const result = mergeBookmarks(local, remote)
  assert.deepEqual(result.bookmarks, [{ id: 'b', updatedAt: 9, future: 1 }])
  assert.equal(result.tombstones.extra, 2)
})

test('409 and 422 re-read, decrypt, merge, re-encrypt and broadcast to both windows', async t => {
  const { load } = fixture(t)
  const { encryptEnvelope, decryptEnvelope } = load('sync/crypto-worker')
  const { CloudSyncEngine } = load('sync/cloud-sync')
  const pass = 'fixture'
  const engine = Object.create(CloudSyncEngine.prototype)
  let current = [{ id: 'local', createdAt: 1 }]
  const { windows } = require('./synced-fixture.cjs').openStores(t, load)
  const calls = [0, 0]
  windows.forEach((owner, i) => { owner.broadcastBookmarks = () => calls[i]++ })
  let reads = 0
  let writes = 0
  let result
  Object.assign(engine, {
    config: { backend: 'github', githubRepo: 'example/test', githubToken: 'fixture', passphrase: pass },
    browser: Object.assign(windows[0], { data: { replaceBookmarks: items => { current = items } } }),
    windows: () => windows, saveConfigFile() {}, emitStatus() {},
    collectLocalBundle: () => profile(current),
    githubFileRequest: async (_, init) => {
      if (init.method === 'GET') {
        const remote = { ...profile([{ id: 'remote' + ++reads, createdAt: 2 }]), future: reads }
        const enc = await encryptEnvelope(remote, pass)
        return Response.json({ content: Buffer.from(JSON.stringify(enc)).toString('base64'), sha: String(reads) })
      }
      const body = JSON.parse(init.body)
      assert.equal(body.sha, String(reads))
      result = await decryptEnvelope(JSON.parse(Buffer.from(body.content, 'base64')), pass)
      return new Response(null, { status: [409, 422, 200][writes++] })
    }
  })
  const outcome = await engine.syncNow({ silent: true })
  assert.ok(outcome.ok, outcome.message)
  assert.equal(result.future, 3)
  assert.deepEqual(calls, [3, 3])
  assert.ok(result.bookmarks.some(row => row.id === 'local'))
  assert.ok(result.bookmarks.some(row => row.id === 'remote3'))
})

test('WebDAV creates folders, uses If-Match and refuses stale ETags', async t => {
  const requests = []
  const { load } = fixture(t, { '@main/ai/llm-client': { lucentFetch: async (url, req) => {
    requests.push(req)
    if (req.method === 'GET') return Response.json({ v: 1 }, { headers: { etag: '"r2"' } })
    return new Response(null, { status: req.method === 'PUT' ? 412 : 201 })
  } } })
  const { CloudSyncEngine, SyncConflict } = load('sync/cloud-sync')
  const engine = Object.create(CloudSyncEngine.prototype)
  engine.config = { backend: 'webdav', webdavUrl: 'https://example.invalid' }
  const path = 'profile/a.enc.json'
  const { envelope, sha } = await engine.readRemoteJsonFile(path)
  await assert.rejects(engine.writeRemoteJsonFile(path, envelope, '', sha), SyncConflict)
  assert.deepEqual(requests.map(r => r.method), ['GET', 'MKCOL', 'PUT'])
  assert.equal(requests.at(-1).headers['If-Match'], '"r2"')
})

test('device snapshots are serialized and retry conflicts', async t => {
  const { load } = fixture(t)
  const { CloudSyncEngine, SyncConflict } = load('sync/cloud-sync')
  const engine = Object.create(CloudSyncEngine.prototype)
  engine.snapshotQueue = Promise.resolve()
  const order = []
  engine.pushSnapshot = async flag => {
    order.push(flag)
    await new Promise(resolve => setImmediate(resolve))
    if (order.length === 1) throw new SyncConflict()
  }
  await Promise.all([engine.pushMyDeviceSnapshot(false), engine.pushMyDeviceSnapshot(true)])
  assert.deepEqual(order, [false, false, true])
})

test('encrypted merge, sibling edits and offline restart preserve all five collections', async t => {
  const { load } = fixture(t, { '@main/ai/llm-client': { lucentFetch: async () => new Response('<rss/>') } })
  const { openStores } = require('./synced-fixture.cjs')
  const { windows, stores } = openStores(t, load)
  const [a, b] = windows
  const { encryptEnvelope, decryptEnvelope } = load('sync/crypto-worker')
  const { CloudSyncEngine } = load('sync/cloud-sync')
  const engine = Object.create(CloudSyncEngine.prototype)
  const remote = { ...profile([]),
    autofillProfiles: [{ id: 'remote', fullName: 'remote', label: 'profile' }],
    workflows: [{ id: 'remote', params: [], steps: [], name: 'remote' }],
    pageMods: [{ id: 'remote', domain: 'remote.test', enabled: true }],
    watches: [{ id: 'remote', history: [], enabled: false }],
    rssFeeds: [{ id: 'remote', title: 'remote', url: 'https://remote.test/rss' }]
  }
  const encrypted = await encryptEnvelope(remote, 'passphrase')
  let uploaded
  Object.assign(engine, {
    browser: () => windows, config: { backend: 'github', passphrase: 'passphrase' },
    saveConfigFile() {}, emitStatus() {},
    readRemoteJsonFile: async () => ({ envelope: encrypted, sha: 'sha' }),
    writeRemoteJsonFile: async (_path, value) => { uploaded = await decryptEnvelope(value, 'passphrase') }
  })
  const result = await engine.syncNow({ silent: true })
  assert.ok(result.ok, result.message)
  const read = w => [w.autofill.list(), w.workflows.list(), w.pageMods.list(), w.watchMonitor.list(), w.rssReader.getSnapshot().feeds]
  for (const owner of windows) {
    assert.ok(read(owner).every(rows => rows.some(row => row.id === 'remote')))
    assert.equal(new Set(owner.events.map(ev => ev.key)).size, 5)
  }
  assert.ok(uploaded.rssFeeds.some(f => f.id === 'remote'))
  b.autofill.upsert({ label: 'local', fullName: 'local', phone: '', email: '' })
  b.workflows.saveSkill({ name: 'local', steps: [], startUrl: '' })
  await b.pageMods.toggleMod('remote')
  a.pageMods.replaceAll([...a.pageMods.list(), { id: 'local', domain: 'local.test', enabled: false }])
  b.watchMonitor.upsert({ name: 'local', url: 'local.test', condition: '', enabled: false, intervalMinutes: 5 })
  await a.rssReader.addFeed('https://local.test/rss', 'local')
  const saved = read(a)
  assert.deepEqual(read(b), saved)
  for (const rows of saved) {
    assert.ok(rows.some(item => item.id === 'remote'))
    assert.ok(rows.some(item => [item.name, item.title, item.label, item.id].includes('local')))
  }
  assert.equal(saved[2].find(m => m.id === 'remote').enabled, false)
  stores.watchMonitor.dispose()
  const restarted = openStores(t, load)
  for (const owner of restarted.windows) assert.deepEqual(read(owner), saved)
})
