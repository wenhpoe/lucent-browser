const { test } = require('node:test')
const assert = require('node:assert/strict')
const { fixture } = require('./load-main.cjs')

test('window creation awaits initialization without sending a native manager over IPC', async t => {
  const commands = new Map()
  const { load } = fixture(t, { electron: { ipcMain: { on() {}, handle: (key, fn) => commands.set(key, fn) } } })
  const { IPC } = load('../shared/ipc-channels')
  const options = []
  load('ipc/window-ipc').registerWindowIpc({ async createWindow(opts) {
    options.push(opts)
    return { nativeMethod() {} }
  } })
  for (const key of [IPC.WINDOW_NEW, IPC.WINDOW_NEW_INCOGNITO]) {
    assert.equal(await commands.get(key)({}, 'lucent://newtab'), undefined)
  }
  assert.deepEqual(options.map(opt => opt.incognito), [false, true])
})

test('IPC modules register each channel once per delivery method and route selection to the sending window', t => {
  const commands = new Map()
  const events = new Map()
  const register = table => (name, fn) => {
    assert.ok(name && !table.has(name), 'duplicate or missing IPC channel ' + name)
    assert.equal(typeof fn, 'function')
    table.set(name, fn)
  }
  const { load } = fixture(t, {
    electron: { ipcMain: { handle: register(commands), on: register(events) } },
    '@main/ai/tri-brain-router': {}, '@main/data/password-vault': {}, '@main/ai/translation-cache': {}
  })
  const { IPC } = load('../shared/ipc-channels')
  const { registerIpcHandlers } = load('ipc/register-ipc')
  const sender = {}
  registerIpcHandlers({ resolve(wc) {
    assert.equal(wc, sender)
    return { getStateSnapshot: () => ({ activeTabId: 'local' }) }
  } })
  assert.equal(commands.size, 288)
  assert.ok(commands.has('chrome:city-weather'))
  assert.equal(events.size, 32)
  assert.ok(events.has('chrome:reveal-header'))
  assert.ok(events.has('chrome:preview-tab'))
  assert.deepEqual([...events.keys()].filter(key => commands.has(key)), [IPC.PEEK_OPEN])
  assert.deepEqual(commands.get(IPC.STATE_GET)({ sender }), { activeTabId: 'local' })
})
