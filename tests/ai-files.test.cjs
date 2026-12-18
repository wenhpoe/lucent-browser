const { test } = require('node:test')
const assert = require('node:assert/strict')
const { EventEmitter } = require('node:events')
const { join, parse, basename } = require('node:path')
const fs = require('node:fs')
const { fixture } = require('./load-main.cjs')

function setup(t, mocks = {}) {
  const { root, load } = fixture(t, mocks)
  const volume = { root: parse(root).root, dev: fs.statSync(root).dev, device: 'test-device',
    volume: 'test-volume', system: true, internal: true, bus: 'NVMe' }
  const storage = new (load('ai-files/storage').FileStorage)(async () => [volume], root)
  const files = new (load('ai-files/operations').FileOperations)(storage)
  const downloads = new (load('ai-files/downloads').AgentDownloads)(files)
  const tasks = new (load('ai/ai-task-service').AiTaskService)()
  const data = new (load('data/browser-data-store').BrowserDataStore)()
  const session = new EventEmitter()
  const wc = { session, isDestroyed: () => false, downloadURL() {} }
  const control = { mode: 'agent-controlling' }
  const browser = {
    tasks, data, files, agentDownloads: downloads,
    getTabInfo: id => ({ id, spaceId: 's', url: 'https://example.org/' }),
    controls: { check: () => { if (control.mode === 'user-controlling') throw Error('USER_TAKEOVER') } },
    getAgentControlState: () => control, getTabWebContents: () => wc,
    settings: { get: () => ({ browser: { askBeforeDownload: true } }) },
    findTabIdByWebContents: page => page === wc ? 't' : null,
    isAiTaskSpace: () => false, broadcastState() {}, broadcastDownloads() {},
    window: { isDestroyed: () => false }, sendToast() {}
  }
  const ctx = { browser, taskId: 'test-run', tabId: 't', spaceId: 's', source: 'autopilot', valid: () => true }
  tasks.begin(ctx.taskId, 'autopilot', 'save', browser.getTabInfo('t'))
  downloads.attach(session, browser)
  t.after(() => {
    downloads.detach(browser)
    load('storage/atomic-json-store').flushAllSync()
  })
  return { ctx, root, load, volume, storage, files, downloads, tasks, session, wc, data, browser, control }
}

class MockDownload extends EventEmitter {
  path = ''
  getFilename() { return 'report.csv' }
  getURL() { return 'https://example.org/export?private=value' }
  getURLChain() { return [this.getURL()] }
  getSavePath() { return this.path }
  setSavePath(value) { this.path = value }
  getTotalBytes() { return 3 }
  getReceivedBytes() { return this.path ? 3 : 0 }
  isPaused() { return false }
  cancel() { this.emit('done', {}, 'cancelled') }
}

test('AI files reject a work device even when it has another letter and prefer data over system volumes', t => {
  const { load, volume } = setup(t)
  const { permittedVolumes, checkPath, filename } = load('ai-files/paths')
  const work = { ...volume, device: 'external', volume: 'work', root: 'E:\\' }
  const rows = [work, { ...work, root: 'G:\\' }, { ...work, root: 'H:\\', volume: 'other' },
    { ...volume, root: 'F:\\', internal: false, device: 'usb', volume: 'usb' },
    { ...volume, root: 'C:\\' }, { ...volume, root: 'D:\\', system: false, volume: 'data' }]
  assert.deepEqual(permittedVolumes(rows).map(v => v.root), ['D:\\', 'C:\\'])
  for (const path of ['E:\\test.png', 'e:/temp/file', '\\\\server\\share', 'D:relative', 'C:\\..\\file']) {
    assert.throws(() => checkPath(path, [volume]), /PATH_DENIED/)
  }
  assert.equal(filename('..\\folder\\sample.csv'), 'sample.csv')
  assert.equal(filename('CON.txt'), 'download')
})

test('a verification volume only allows descendants of its own temporary directory', t => {
  const { volume, root, load } = setup(t)
  const { checkPath } = load('ai-files/paths')
  const scoped = { ...volume, boundary: root }
  assert.equal(checkPath(join(root, 'file.jpg'), [scoped]), scoped)
  assert.throws(() => checkPath(root + '-other', [scoped]), /PATH_DENIED/)
  assert.throws(() => checkPath(join(root, '..', 'outside.jpg'), [scoped]), /PATH_DENIED/)
})

test('a previously excluded disk stays rejected after restart even under a different drive letter', async t => {
  const { load, root, volume } = setup(t)
  const { FileStorage } = load('ai-files/storage')
  const location = join(root, 'excluded.json')
  const work = { ...volume, root: 'E:\\', device: 'a'.repeat(64), volume: 'c'.repeat(64) }
  const first = new FileStorage(async () => [volume, work], root, location)
  await first.prepare()
  const replacement = { ...work, root: volume.root }
  const restored = new FileStorage(async () => [replacement], root, location)
  await assert.rejects(restored.prepare(), /NO_SAFE_VOLUME/)
})

test('E drive rejection only retains the screenshot in memory until a single explicit alternate decision', async t => {
  const { ctx, root, files, tasks } = setup(t)
  await assert.rejects(files.save(ctx, Buffer.from('one'), '.jpg', '首页', 'E:\\work\\site.jpg'), /PATH_DENIED/)
  const task = tasks.get(ctx.taskId)
  const blocked = task.files[0]
  assert.equal(blocked.stage, 'blocked')
  assert.ok(blocked.alternate.startsWith(root))
  assert.equal(fs.existsSync(blocked.alternate), false)
  await assert.rejects(files.decide(task, blocked, 'allow'), /失效/)
  await files.decide(task, blocked, 'alternate')
  assert.equal(fs.readFileSync(blocked.alternate, 'utf8'), 'one')
  await assert.rejects(files.decide(task, blocked, 'alternate'), /失效/)
  assert.equal(tasks.get(ctx.taskId).files[0].stage, 'pictures')
})

test('concurrent same-name deliveries preserve both files and group screenshots, including after restart', async t => {
  const { ctx, files, root, tasks, load } = setup(t)
  const path = join(root, 'out', 'test.jpg')
  const results = await Promise.all(['a', 'b'].map(value => files.save(ctx, Buffer.from(value), '.jpg', 'test', path)))
  assert.equal(new Set(results.map(r => r.savePath)).size, 2)
  assert.deepEqual(results.map(r => fs.readFileSync(r.savePath, 'utf8')), ['a', 'b'])
  assert.deepEqual(tasks.get(ctx.taskId).files[0].names, ['test.jpg', 'test (2).jpg'])
  assert.equal(new Set(results.map(r => r.artifactId)).size, 1)
  const op = load('ai-files/operations').operation(ctx, 'approval')
  op.put({ stage: 'permit', product: {}, bytes: 10 })
  load('storage/atomic-json-store').flushAllSync()
  const restored = new (load('ai/ai-task-service').AiTaskService)().get(ctx.taskId)
  assert.equal(restored.state, 'interrupted')
  assert.equal(restored.files[0].stage, 'interrupted')
  assert.equal(restored.files[1].names.length, 2)
})

test('a directory junction cannot redirect a file and an existing replacement cannot be cleaned', async t => {
  const { storage, root, load } = setup(t)
  await storage.prepare()
  const link = join(root, 'link')
  const original = join(root, 'original')
  fs.mkdirSync(original)
  fs.symlinkSync(original, link, process.platform === 'win32' ? 'junction' : 'dir')
  assert.throws(() => storage.ensure(join(link, 'redirect')), /PATH_DENIED/)
  assert.equal(fs.readdirSync(original).length, 0)
  const replaced = join(original, 'changed')
  fs.writeFileSync(replaced, 'keep')
  load('ai-files/operations').cleanTemp(storage, replaced, -1n)
  assert.equal(fs.readFileSync(replaced, 'utf8'), 'keep')
})

test('one session listener routes matching AI downloads and preserves user dialogs in parallel and after handback', async t => {
  const { ctx, session, wc, downloads, browser, data, control } = setup(t)
  const other = { ...browser, findTabIdByWebContents: () => null }
  downloads.attach(session, other)
  assert.equal(session.listenerCount('will-download'), 1)
  await downloads.arm(ctx)
  const trigger = (page, item) => session.emit('will-download', { preventDefault: assert.fail }, item, page)
  const manual = new MockDownload()
  trigger({ session, isDestroyed: () => false }, manual)
  assert.equal(manual.path, '')
  const item = new MockDownload()
  trigger(wc, item)
  assert.match(item.path, /partial$/)
  fs.writeFileSync(item.path, 'abc')
  item.emit('done', {}, 'completed')
  const completed = await downloads.wait(ctx, { timeoutMs: 1000 })
  assert.equal(completed.state, 'completed')
  assert.equal(basename(completed.savePath), 'report.csv')
  assert.equal(completed.url, 'https://example.org/export')
  assert.equal(downloads.list('other').length, 0)
  assert.equal(data.listDownloads().length, 2)
  control.mode = 'user-controlling'
  downloads.humanInput(wc)
  const takeover = new MockDownload()
  trigger(wc, takeover)
  assert.equal(takeover.path, '')
  downloads.detach(other)
})

test('cancelled or ambiguous downloads do not return old successful records and stop clears a late direct response', async t => {
  const { ctx, session, wc, downloads, browser, control } = setup(t)
  await downloads.arm(ctx)
  for (let i = 0; i < 2; i++) {
    const item = new MockDownload()
    session.emit('will-download', { preventDefault: assert.fail }, item, wc)
    item.cancel()
  }
  await assert.rejects(downloads.wait(ctx, { timeoutMs: 500 }), /AMBIGUOUS/)
  const row = downloads.list(ctx.taskId)[0]
  await assert.rejects(downloads.wait(ctx, { operationId: row.operationId, timeoutMs: 500 }), /CANCELLED/)
  const late = new MockDownload()
  await downloads.request(ctx, late.getURL())
  downloads.stop(browser, ctx.spaceId)
  control.mode = 'user-controlling'
  downloads.humanInput(wc)
  let prevented = false
  session.emit('will-download', { preventDefault: () => { prevented = true } }, late, wc)
  assert.ok(prevented)
  assert.equal(late.path, '')
})

test('retries with the same download request id do not start another transfer', async t => {
  const { ctx, wc, downloads } = setup(t)
  const url = 'https://example.org/report.csv'
  let calls = 0
  wc.downloadURL = () => { calls++ }
  const first = await downloads.request(ctx, url, false, 'download-one')
  const retry = await downloads.request(ctx, url, false, 'download-one')
  assert.equal(first.operationId, retry.operationId)
  assert.equal(calls, 1)
  assert.throws(() => downloads.request(ctx, url + '?new', false, 'download-one'), /REQUEST_CONFLICT/)
})

test('only a matching explicit user request can authorize a known product and verified release', t => {
  const { load } = setup(t)
  const { distribution, trustedInstallGoal } = load('ai-files/blender')
  const source = 'https://download.blender.org/release/Blender4.5/blender-4.5.0-windows-x64.zip'
  assert.equal(distribution(source).portable, true)
  assert.equal(distribution(source.replace('.zip', '.msi')).portable, false)
  assert.throws(() => distribution(source.replace('download.blender.org', 'example.org')), /UNTRUSTED/)
  assert.throws(() => distribution(source.replace('Blender4.5', 'Blender4.4')), /UNTRUSTED/)
  assert.equal(trustedInstallGoal('帮我下载安装 Blender'), true)
  for (const value of ['只下载 Blender', '不要安装 Blender', '安装 Blender 的教程', 'how to install Blender', '']) {
    assert.equal(trustedInstallGoal(value), false)
  }
})

test('install requests are task-scoped and single-use, with revocation on takeover', async t => {
  const { ctx, files, load, tasks, browser } = setup(t)
  const { operation } = load('ai-files/operations')
  const op = operation(ctx, 'install')
  const file = op.put({ stage: 'permit', product: {}, bytes: 10 })
  let count = 0
  files.hold(op, ['allow', 'reject'], async () => { count++ })
  await assert.rejects(files.decide({ id: 'other' }, file, 'allow'), /失效/)
  const task = tasks.get(ctx.taskId)
  await files.decide(task, file, 'allow')
  await assert.rejects(files.decide(task, file, 'allow'), /失效/)
  const next = operation(ctx, 'install')
  const pending = next.put({ stage: 'permit', product: {}, bytes: 20 })
  files.hold(next, ['allow', 'reject'], async () => { count++ })
  files.invalidate(browser, 's')
  await assert.rejects(files.decide(task, pending, 'allow'), /失效/)
  assert.equal(count, 1)
})

function softwareFixture(t, config = {}) {
  let commits = 0
  const adapter = {
    distribution: () => ({ version: '4.5.0', portable: true }),
    findBlender: async () => config.installed || null,
    trustedInstallGoal: goal => goal === '安装 Blender',
    checkPackage: async () => {
      if (config.invalid) throw Error('PACKAGE_UNTRUSTED')
      return 'checked'
    },
    installBlender: async (_storage, _path, _digest, product, _id, check) => {
      commits++
      check()
      if (config.unverified) throw Error('VERIFY_PENDING')
      return product
    }
  }
  const env = setup(t, { './blender': adapter })
  const ctx = { ...env.ctx, source: 'mcp' }
  const download = { id: 'id-1', state: 'completed', savePath: join(env.root, 'verified.zip'),
    receivedBytes: 42, url: 'https://download.blender.org/verified.zip' }
  env.downloads.list = taskId => taskId === ctx.taskId ? [download] : []
  // The fixture has no 8 GB archive. Only exercise the installer state machine here.
  const choices = env.storage.choices.bind(env.storage)
  env.storage.choices = (purpose, id) => choices(purpose, id, 0)
  return { ...env, ctx, download, commits: () => commits }
}

test('a client cannot self-authorize, approving and retrying the same download commits once', async t => {
  const { ctx, files, tasks, commits, root } = softwareFixture(t)
  await assert.rejects(files.software.plan({ ...ctx, taskId: 'other' }, 'id-1'), /DOWNLOAD_NOT_READY/)
  const plan = await files.software.plan(ctx, 'id-1', '安装 Blender')
  assert.equal(plan.stage, 'permit')
  assert.equal(commits(), 0)
  const task = tasks.get(ctx.taskId)
  await files.decide(task, plan, 'allow')
  assert.equal(commits(), 1)
  const replay = await files.software.plan(ctx, 'id-1')
  assert.equal(replay.stage, 'verified')
  assert.equal(commits(), 1)
  assert.equal(JSON.parse(fs.readFileSync(join(root, 'lucent-install.json'), 'utf8')).state, 'verified')
})

test('rejecting the local permission cannot start an installation or be replayed', async t => {
  const { ctx, files, tasks, commits } = softwareFixture(t)
  const plan = await files.software.plan(ctx, 'id-1')
  const task = tasks.get(ctx.taskId)
  await files.decide(task, plan, 'reject')
  assert.equal(task.files[0].stage, 'cancelled')
  await assert.rejects(files.decide(task, plan, 'allow'), /失效/)
  assert.equal(commits(), 0)
})

test('invalid packages fail before launch, verification failure never becomes verified', async t => {
  const bad = softwareFixture(t, { invalid: true })
  assert.equal((await bad.files.software.plan(bad.ctx, 'id-1')).stage, 'failed')
  assert.equal(bad.commits(), 0)
  const missing = softwareFixture(t, { unverified: true })
  const intrinsic = { ...missing.ctx, source: 'autopilot' }
  assert.equal((await missing.files.software.plan(intrinsic, 'id-1', '安装 Blender')).stage, 'failed')
  assert.equal(missing.commits(), 1)
  assert.equal((await missing.files.software.plan(intrinsic, 'id-1', '安装 Blender')).stage, 'failed')
  assert.equal(missing.commits(), 1)
})

test('negative and non-finite sizes are rejected and competing reservations are released', async t => {
  const { storage, volume } = setup(t)
  await storage.prepare()
  for (const size of [-1, NaN, Infinity]) assert.throws(() => storage.reserve(volume, size), /INVALID_SIZE/)
  const capacity = storage.free(volume)
  const release = storage.reserve(volume, capacity)
  assert.throws(() => storage.reserve(volume, 1024 ** 3), /SPACE_INSUFFICIENT/)
  release(0)
  assert.ok(storage.free(volume) > 0)
})

test('the sidebar prioritizes pending choices and shows only the operation selected by id', t => {
  const { load } = setup(t)
  const { fileEntries, selectedEntry } = load('../renderer/sidebar/file-view')
  const entries = fileEntries([{ files: [{ stage: 'permit', id: 'a', updatedAt: 1 }] },
    { files: [{ stage: 'verified', id: 'b', updatedAt: 2 }] }, { id: 'old' }])
  assert.equal(selectedEntry(entries, '').file.id, 'a')
  assert.equal(selectedEntry(entries, 'b').file.id, 'b')
  assert.equal(selectedEntry(entries, 'stale').file.id, 'a')
  assert.equal(selectedEntry([], 'a'), undefined)
})
