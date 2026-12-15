const { test } = require('node:test')
const assert = require('node:assert/strict')
const { fixture } = require('./load-main.cjs')
const fs = require('node:fs')
const path = require('node:path')

test('coalesces writes, backs up, quarantines bad JSON and restores', async t => {
  const { root, load } = fixture(t)
  const store = load('storage/atomic-json-store')
  const file = path.join(root, 'state')
  assert.equal(store.writeJsonSync(file, [1]).ok, true)
  const results = await Promise.all([store.queueJson(file, [2]), store.queueJson(file, [3])])
  assert.ok(results.every(result => result.ok))
  assert.deepEqual(store.readJson(file, null), [3])
  fs.writeFileSync(file, '{')
  assert.deepEqual(store.readJson(file, null), [1])
  assert.ok(fs.readdirSync(root).some(name => name.startsWith('state.corrupt.')))
  assert.deepEqual(JSON.parse(fs.readFileSync(file)), [1])
})

test('temporary read failure suspends writes until successful reload, including exit flush', async t => {
  const { root, load } = fixture(t)
  const store = load('storage/atomic-json-store')
  const file = path.join(root, 'history')
  const failures = []
  store.onPersistenceFailure(error => failures.push(error.path))
  fs.mkdirSync(file)
  fs.writeFileSync(file + '.bak', '[1]')
  assert.deepEqual(store.readJson(file, []), [1])
  fs.rmdirSync(file)
  fs.writeFileSync(file, '[2]')
  assert.equal((await store.queueJson(file, [])).ok, false)
  assert.equal(store.writeJsonSync(file, []).ok, false)
  assert.deepEqual(store.readJson(file, []), [2])
  const job = store.queueJson(file, [3], 0)
  store.flushAllSync()
  assert.ok((await job).ok)
  assert.deepEqual(store.readJson(file, []), [3])
  assert.ok(failures.length >= 3)
})

test('a synchronous final snapshot supersedes an in-flight write', async t => {
  const { root, load } = fixture(t)
  const s = load('storage/atomic-json-store')
  const file = path.join(root, 'snap')
  const pending = s.queueJson(file, 'old', 0)
  await new Promise(resolve => setTimeout(resolve, 1))
  s.persistOrThrow(file, 'new')
  await pending
  await new Promise(resolve => setTimeout(resolve, 40))
  assert.equal(s.readJson(file, null), 'new')
})

test('handoff crash before commit, after commit and before ACK never duplicates the session', t => {
  const { load } = fixture(t)
  const { SessionStore } = load('data/session-store')
  const sessions = new SessionStore()
  const data = { spaces: [{ id: 's' }], tabs: [] }
  const apply = () => data.tabs.push({ id: 't' })
  assert.throws(() => sessions.commitHandoff('id', () => { throw Error('interrupted') }, apply))
  assert.equal(new SessionStore().hasReceipt('id'), false)
  sessions.commitHandoff('id', () => data, apply)
  const restarted = new SessionStore()
  restarted.commitHandoff('id', () => data, apply)
  assert.equal(data.tabs.length, 1)
  assert.deepEqual(restarted.loadLastSession().receivedIds, ['id'])
  assert.equal(restarted.loadLastSession().tabs.length, 1)
})

const sources = [
  ['lucent-autofill-profiles', w => w.autofill.list(), (w, rows) => w.autofill.replaceAll(rows), w => w.autofill.remove('b')],
  ['lucent-ai-workflows', w => w.workflows.list(), (w, rows) => w.workflows.replaceAll(rows), w =>
    w.workflows.saveSkill({ id: 'b', name: 'bad edit', steps: [], startUrl: '' })],
  ['lucent-page-mods', w => w.pageMods.list(), (w, rows) => w.pageMods.replaceAll(rows), w => w.pageMods.toggleMod('b')],
  ['lucent-ai-watches', w => w.watchMonitor.list(), (w, rows) => w.watchMonitor.replaceAll(rows), w => w.watchMonitor.toggle('b')],
  ['lucent-rss-feeds', w => w.rssReader.getSnapshot().feeds, (w, rows) => w.rssReader.replaceFeeds(rows), w => w.rssReader.deleteFeed('b')]
]

for (const [name, list, replace, edit] of sources) {
  test(name + ' rejects failed commits without notifying success or leaking edits, recovers backup', async t => {
    const { root, load } = fixture(t)
    const { openStores } = require('./synced-fixture.cjs')
    const { onPersistenceFailure } = load('storage/atomic-json-store')
    const file = path.join(root, name + '.json')
    const failures = []
    t.after(onPersistenceFailure(ev => failures.push(ev.path)))
    const { windows: [a, b] } = openStores(t, load)
    const before = [{ id: 'a', enabled: false, history: [] }]
    const current = [{ id: 'b', enabled: false, history: [] }]
    replace(a, before)
    replace(b, current)
    assert.deepEqual(list(a), current)
    assert.deepEqual(JSON.parse(fs.readFileSync(file + '.bak')), before)
    const count = a.events.length
    fs.renameSync(file, file + '.saved')
    fs.mkdirSync(file)
    try {
      await assert.rejects(async () => edit(b))
      assert.ok(failures.includes(file))
      assert.equal(a.events.length, count)
      assert.deepEqual(list(a), current)
      assert.deepEqual(list(b), current)
    } finally {
      fs.rmdirSync(file)
      fs.renameSync(file + '.saved', file)
    }
    assert.deepEqual(list(openStores(t, load).windows[0]), current)
    fs.writeFileSync(file, '{')
    assert.deepEqual(list(openStores(t, load).windows[0]), before)
    assert.deepEqual(JSON.parse(fs.readFileSync(file)), before)
  })
}

test('failed RSS item commit keeps unread items and source intact', async t => {
  const { root, load } = fixture(t)
  const itemPath = path.join(root, 'lucent-rss-items.json')
  fs.writeFileSync(itemPath, JSON.stringify([{ id: 'article', feedId: 'feed-hn', isRead: false }]))
  const { rssReader } = require('./synced-fixture.cjs').openStores(t, load).stores
  const before = rssReader.getSnapshot()
  fs.renameSync(itemPath, itemPath + '.old')
  fs.mkdirSync(itemPath)
  assert.throws(() => rssReader.markRead('article'))
  assert.throws(() => rssReader.deleteFeed('feed-hn'))
  assert.deepEqual(rssReader.getSnapshot(), before)
})
