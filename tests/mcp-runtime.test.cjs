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
    getTabInfo: () => null, getStateSnapshot: () => ({ spaces }),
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
