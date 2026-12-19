const { test } = require('node:test')
const assert = require('node:assert/strict')
const { fixture } = require('./load-main.cjs')
const { spawnSync } = require('node:child_process')
const { once } = require('node:events')
const { createServer } = require('node:http')
const { connect } = require('node:net')

test('offline stdio lists the complete catalog with listChanged', t => {
  const { root } = fixture(t)
  const run = spawnSync(process.execPath, ['mcp/lucent-mcp.mjs'], {
    input: ['initialize', 'tools/list'].map((method, id) => JSON.stringify({ id, method })).join('\n'),
    env: { ...process.env, LUCENT_MCP_CONN_FILE: '', LUCENT_MCP_TOKEN: '', LUCENT_MCP_URL: '',
      HOME: root, USERPROFILE: root, XDG_CONFIG_HOME: root, APPDATA: root }, timeout: 10000, encoding: 'utf8'
  })
  assert.equal(run.status, 0)
  const [init, list] = run.stdout.trim().split('\n').map(line => JSON.parse(line).result)
  assert.ok(init.capabilities.tools.listChanged)
  assert.deepEqual(list.tools, require('../mcp/tool-catalog.json'))
})

test('MCP filters local capabilities and closes long-lived streams', async t => {
  const { load } = fixture(t)
  const { LucentMcpServer } = load('mcp/mcp-server')
  const cfg = { exposeXRayAndConsole: false, exposeMemoryAndBookmarks: false }
  const server = new LucentMcpServer({ services: { settings: { get: () => ({ mcp: cfg }) } }, normalWindows: () => [] })
  assert.equal(server.getAvailableTools().length, 28)
  cfg.exposeMemoryAndBookmarks = true
  assert.equal(server.getAvailableTools().length, 30)
  server.server = createServer((_, res) => res.write('stream'))
  server.emitStatus = () => {}
  server.server.listen(0, '127.0.0.1')
  await once(server.server, 'listening')
  const socket = connect(server.server.address().port, '127.0.0.1')
  socket.write('GET / HTTP/1.1\r\nHost: localhost\r\n\r\n')
  await once(socket, 'data')
  const closed = once(socket, 'close')
  await server.stop()
  await closed
  assert.equal(server.server, null)
})

test('default task selection stays private, explicit tab routes across windows and reads do not lock', t => {
  const { LucentAgentRuntime } = fixture(t).load('mcp/agent-runtime')
  const spaces = []
  const first = {
    getTabInfo: () => null, hasSpace: id => spaces.some(s => s.id === id),
    createSpace: options => {
      const id = 's' + spaces.length
      spaces.push({ id, ...options })
      return id
    },
    isAgentTaskStopped: () => false,
    getAgentControlState: () => null,
    beginAgentControl: () => assert.fail('read locked page')
  }
  const second = { getTabInfo: id => id === 'other' }
  const registry = { normalWindows: () => [first, second] }
  const claims = new Map()
  const a = new LucentAgentRuntime(registry, false, claims)
  const b = new LucentAgentRuntime(registry, false, claims)
  const id = a.ensureDefaultTaskSpace(first)
  assert.equal(b.accessible(id), false)
  assert.equal(a.accessible(id), true)
  assert.notEqual(id, b.ensureDefaultTaskSpace(first))
  assert.equal(a.ensureDefaultTaskSpace(first), id)
  assert.equal(b.getPrimaryBrowser({ tabId: 'other' }), second)
  assert.equal(a.guardAgentControl(first, id, { mutate: false }), null)
})

test('a read error and a mutation on a foreign AI tab both fail closed', async t => {
  const { LucentAgentRuntime } = fixture(t).load('mcp/agent-runtime')
  const tab = { id: 'other', spaceId: 'foreign' }
  const browser = { getTabInfo: id => id === tab.id ? tab : null, activity: { acquire: () => () => {} } }
  const registry = { normalWindows: () => [browser] }
  const claims = new Map()
  const a = new LucentAgentRuntime(registry, false, claims)
  const b = new LucentAgentRuntime(registry, false, claims)
  a.claim(tab.spaceId)
  const foreign = await b.executeTool('lucent_click', { tabId: tab.id, target: '#go' })
  assert.equal(foreign.isError, true)
  assert.equal(foreign.content[0].text, 'SPACE_OWNED')
  const closed = await b.executeTool('lucent_snapshot', { tabId: 'missing' })
  assert.equal(closed.isError, true)
  assert.match(closed.content[0].text, /TAB_DESTROYED/)
})

test('control state blocks mutation after stop or takeover and permits handback', t => {
  const { AgentControlCoordinator } = fixture(t).load('window/agent-control-coordinator')
  const control = new AgentControlCoordinator()
  control.sessions.set('task', { mode: 'user-controlling' })
  assert.throws(() => control.check('task'), /USER_TAKEOVER/)
  control.sessions.set('task', { mode: 'agent-controlling' })
  assert.doesNotThrow(() => control.check('task'))
  control.stopped.add('task')
  assert.throws(() => control.check('task'), /AGENT_STOPPED/)
})

test('target lookup and filtered listings bypass full snapshots and respect space ownership', async t => {
  const { LucentAgentRuntime } = fixture(t).load('mcp/agent-runtime')
  const { windowFixture } = require('./window-fixture.cjs')
  const browser = windowFixture(t, 4, 12)
  browser.getStateSnapshot = () => assert.fail('full snapshot')
  browser.spaces.get('s2').activeTabId = 't1'
  const runtime = new LucentAgentRuntime({
    normalWindows: () => [browser], services: { settings: { get: () => ({ mcp: {} }) } }
  }, true)
  runtime.claim('s2')
  assert.deepEqual(runtime.resolveTargetTab(browser, undefined, 's2'), { spaceId: 's2', tabId: 't2' })
  assert.throws(() => runtime.resolveTargetTab(browser, 't1'), /严格/)
  const tabs = await runtime.runTool(browser, 'lucent_list_tabs', { spaceId: 's2' })
  assert.deepEqual(tabs.data.tabs.map(tab => tab.id), ['t2', 't6', 't10'])
  const spaces = await runtime.runTool(browser, 'lucent_list_spaces', {})
  assert.deepEqual(spaces.data.spaces.map(space => space.id), ['s2'])
})

function pendingNavigation(load, mode) {
  const { LucentAgentRuntime } = load('mcp/agent-runtime')
  const { AgentControlCoordinator } = load('window/agent-control-coordinator')
  const controls = new AgentControlCoordinator()
  const space = { id: 's', activeTabId: 't', name: 'test', isAiTask: true }
  const tab = { id: 't', spaceId: 's' }
  const started = Promise.withResolvers()
  const loadGate = Promise.withResolvers()
  const events = []
  const browser = {
    controls, getTabInfo: id => id === tab.id ? tab : null, getTabInfoById: () => tab,
    getSpaceInfoById: id => id === space.id ? space : null,
    getStateSnapshot: () => assert.fail('unexpected full snapshot'),
    hasSpace: id => id === space.id, listAiTaskSpaceIds: () => [space.id],
    spaceTarget: id => id === space.id ? space : null,
    getAgentControlState: id => controls.sessions.get(id), isAiTaskSpace: () => true,
    isAgentTaskStopped: id => controls.stopped.has(id), clearAgentControl: id => controls.sessions.delete(id),
    tasks: { progress() {} }, activity: { acquire: () => () => {} },
    createSpace: () => 's', createTab: () => 't', navigate() {},
    beginAgentControl(id, options) {
      events.push(options.forceResetStopped ? 'reset' : 'begin')
      controls.sessions.set(id, { mode: 'agent-controlling' })
    },
    waitForTabLoad() { started.resolve(); return loadGate.promise },
    ensureTabReadyForAgent: () => ({ wc: {}, isBackground: false }),
    emitAgentCursor: () => events.push('cursor')
  }
  const runtime = new LucentAgentRuntime({
    normalWindows: () => [browser], services: { settings: { get: () => ({ mcp: {} }) } }
  }, true)
  if (mode !== 'new') runtime.claim('s')
  const args = { url: 'https://example.org/', name: 'test' }
  if (mode === 'open_tab') args.spaceId = 's'
  if (mode === 'navigate') args.tabId = 't'
  const name = ['new', 'reuse'].includes(mode) ? 'use_or_create_task_space' : mode
  const pending = runtime.executeTool('lucent_' + name, args)
  return { runtime, controls, events, started, loadGate, pending }
}

for (const reason of ['AGENT_STOPPED', 'USER_TAKEOVER', 'SESSION_CLOSED']) {
  test('navigation cannot regain control after ' + reason, async t => {
    const { load } = fixture(t)
    for (const mode of ['new', 'reuse', 'open_tab', 'navigate']) {
      const run = pendingNavigation(load, mode)
      const { controls, events } = run
      await Promise.race([run.started.promise, run.pending.then(reply => assert.fail(reply.summary))])
      assert.deepEqual(events, ['begin'], mode)
      if (reason === 'AGENT_STOPPED') {
        controls.sessions.delete('s')
        controls.stopped.add('s')
      } else if (reason === 'USER_TAKEOVER') {
        controls.sessions.set('s', { mode: 'user-controlling' })
      } else run.runtime.disconnect()
      run.loadGate.resolve({ url: 'https://example.org/', title: 'loaded' })
      const result = await run.pending
      assert.equal(result.isError, true, mode)
      assert.match(result.content[0].text, new RegExp(reason))
      assert.deepEqual(events, ['begin'], mode)
      assert.equal(controls.sessions.get('s')?.mode, reason === 'USER_TAKEOVER' ? 'user-controlling' : undefined)
      assert.equal(controls.stopped.has('s'), reason === 'AGENT_STOPPED')
    }
  })
}
