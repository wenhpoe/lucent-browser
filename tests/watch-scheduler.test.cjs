const { test } = require('node:test')
const assert = require('node:assert/strict')
const { fixture } = require('./load-main.cjs')

function setup(t, count) {
  const { load } = fixture(t)
  const { AiWatchMonitor } = load('ai/watch-monitor')
  let now = 10_000_000
  let tick
  t.mock.method(Date, 'now', () => now)
  t.mock.method(global, 'setInterval', (callback, interval) => {
    tick = () => {
      callback()
      now += interval
    }
    return { interval }
  })
  const owner = { chromeView: { webContents: { isDestroyed: () => true } } }
  const watch = new AiWatchMonitor(owner)
  t.after(() => watch.dispose())
  watch.replaceAll(Array.from({ length: count }, (_, i) => ({
    id: String(i), enabled: true, intervalMinutes: 5, lastCheckedAt: now - 600_000, history: []
  })))
  return { watch, tick }
}

test('a long overdue queue gives every watch a turn, with no catch-up bursts', t => {
  const { watch, tick } = setup(t, 12)
  const counts = Array(12).fill(0)
  watch.schedule = id => {
    counts[id]++
    watch.rules.find(r => r.id === id).lastCheckedAt = Date.now() + 1000
  }
  for (let i = 0; i < 60; i++) tick()
  assert.ok(Math.min(...counts) >= 5, counts.join(','))
  assert.ok(Math.max(...counts) - Math.min(...counts) <= 1)
})

test('scheduler bounds concurrent checks, skips disabled rows and prevents duplicates', t => {
  const { watch, tick } = setup(t, 6)
  watch.rules[0].enabled = false
  const started = []
  watch.schedule = id => {
    started.push(id)
    watch.inFlight.add(id)
  }
  for (let i = 0; i < 5; i++) tick()
  assert.deepEqual(started, ['1', '2'])
  watch.inFlight.delete('1')
  watch.rules[1].lastCheckedAt = Date.now()
  tick()
  assert.deepEqual(started, ['1', '2', '3'])
})

test('repeated hits on the same page content are muted, distinct content is delivered', async t => {
  const { watch } = setup(t, 1)
  let text = 'first'
  const notifications = []
  watch.notify = rule => notifications.push(rule.lastSnapshotText)
  watch.evaluate = async rule => {
    rule.lastStatus = 'triggered'
    rule.lastSnapshotText = text
    rule.lastCheckedAt = Date.now()
  }
  await watch.checkNow('0')
  await watch.checkNow('0')
  text = 'second'
  await watch.checkNow('0')
  assert.deepEqual(notifications, ['first', 'second'])
})

test('repeated failures back off, a manual check can recover and reset the delay', async t => {
  const { watch, tick } = setup(t, 1)
  watch.evaluate = async () => { throw Error('offline') }
  await watch.checkNow('0')
  await watch.checkNow('0')
  const scheduled = []
  watch.schedule = id => scheduled.push(id)
  for (let i = 0; i < 12; i++) tick()
  assert.deepEqual(scheduled, [])
  watch.evaluate = async rule => {
    rule.lastCheckedAt = Date.now()
    rule.lastStatus = 'ok'
  }
  await watch.checkNow('0')
  for (let i = 0; i < 11; i++) tick()
  assert.deepEqual(scheduled, ['0'])
})
