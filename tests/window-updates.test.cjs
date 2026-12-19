const { test } = require('node:test')
const assert = require('node:assert/strict')
const { fixture } = require('./load-main.cjs')
const { windowFixture } = require('./window-fixture.cjs')

test('unchanged IPC rows retain their identity and real changes stay visible', t => {
  const { reconcileWindow } = fixture(t).load('../renderer/store/reconcile-window')
  const tab = { id: 'a', title: 'before', favicon: undefined }
  const other = { id: 'b', title: 'stable' }
  const before = { tabs: [tab], allTabs: [tab, other], tabGroups: [], allTabGroups: [], spaces: [{ id: 's' }] }
  const copy = structuredClone(before)
  copy.isMaximized = true
  const next = reconcileWindow(before, copy)
  assert.equal(next.tabs, before.tabs)
  assert.equal(next.allTabs, before.allTabs)
  assert.equal(next.isMaximized, true)
  delete copy.tabs[0].favicon
  copy.allTabs[0].title = 'changed'
  const changed = reconcileWindow(next, copy)
  assert.notEqual(changed.tabs, next.tabs)
  assert.equal(changed.allTabs[1], other)
  assert.equal(changed.allTabs[0].title, 'changed')
  assert.equal(tab.title, 'before')
  assert.notEqual(copy.allTabs[1], other)
  const reordered = reconcileWindow(changed, { ...copy, allTabs: [other, tab] })
  assert.deepEqual(reordered.allTabs.map(row => row.id), ['b', 'a'])
})

test('task bursts skip window snapshots and full updates win in either order', t => {
  const browser = windowFixture(t, 2, 4)
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const events = []
  let destroyed = false
  browser.chromeView = { webContents: {
    isDestroyed: () => destroyed, send: (channel, value) => events.push([channel, value])
  } }
  const snapshot = t.mock.method(browser, 'getStateSnapshot')
  for (let i = 0; i < 30; i++) browser.broadcastTasks()
  browser.tasks.list = () => [{ id: 'latest' }]
  t.mock.timers.tick(16)
  assert.equal(snapshot.mock.callCount(), 0)
  assert.deepEqual(events.pop(), ['ai:tasks-updated', [{ id: 'latest' }]])
  for (const order of ['tasks-first', 'full-first', 'immediate']) {
    if (order !== 'full-first') browser.broadcastTasks()
    browser.broadcastState(order === 'immediate', false)
    if (order === 'full-first') browser.broadcastTasks()
    assert.equal(events.length, order === 'immediate' ? 1 : 0)
    t.mock.timers.tick(16)
    assert.equal(events.length, 1)
    const [channel, payload] = events.pop()
    assert.equal(channel, 'state:updated')
    assert.deepEqual(payload.aiTasks, [{ id: 'latest' }])
  }
  browser.isIncognito = true
  browser.broadcastTasks()
  t.mock.timers.tick(16)
  assert.deepEqual(browser.getStateSnapshot().aiTasks, [])
  browser.isIncognito = false
  browser.broadcastTasks()
  destroyed = true
  t.mock.timers.tick(16)
  destroyed = false
  browser.broadcastTasks()
  browser.cancelBroadcast()
  t.mock.timers.tick(16)
  browser.disposed = true
  browser.broadcastTasks()
  t.mock.timers.tick(16)
  assert.deepEqual(events, [])
})

test('late initial IPC responses never replace newer tasks or a complete window update', async t => {
  const { subscribeWindow } = fixture(t).load('../renderer/store/window-updates')
  for (const mode of ['tasks', 'full', 'closed']) {
    let state, tasks, resolve
    const received = []
    const source = {
      getState: () => new Promise(done => { resolve = done }),
      onStateUpdated(fn) {
        state = fn
        return () => { state = null }
      },
      onAiTasksUpdated(fn) {
        tasks = fn
        return () => { tasks = null }
      }
    }
    const stop = subscribeWindow(source, row => received.push(row), rows => received.push(rows))
    tasks(['one'])
    tasks(['two'])
    if (mode === 'full') state({ tabs: [2], aiTasks: ['three'] })
    if (mode === 'closed') stop()
    resolve({ tabs: [1], aiTasks: ['old'] })
    await Promise.resolve()
    if (mode === 'closed') assert.deepEqual(received, [])
    else {
      const expected = mode === 'tasks' ? { tabs: [1], aiTasks: ['two'] } : { tabs: [2], aiTasks: ['three'] }
      tasks([])
      assert.deepEqual(received, [expected, []])
      stop()
    }
    assert.equal(state, null)
    assert.equal(tasks, null)
  }
})
