const { test } = require('node:test')
const assert = require('node:assert/strict')
const { fixture } = require('./load-main.cjs')
test('history restores interrupted runs without replaying actions and keeps first/last evidence', async t => {
  const { load } = fixture(t)
  const { AiTaskService } = load('ai/ai-task-service')
  const { flushAllSync } = load('storage/atomic-json-store')
  const service = new AiTaskService()
  const target = { id: 'a', source: 'mcp', tabId: 'tab', spaceId: 'space', title: 'verify', url: 'https://example.org/a?private=1' }
  for (const frame of ['before', 'middle', 'after']) service.record(target, frame, 'running', frame)
  assert.equal(service.list()[0].url, 'https://example.org/a')
  assert.deepEqual(service.list()[0].evidence, [])
  assert.ok(flushAllSync().every(r => r.ok))
  const restored = new AiTaskService()
  assert.equal(restored.list()[0].state, 'interrupted')
  assert.deepEqual(restored.evidence('a'), ['before', 'after'])
})

test('takeover, handback and stop are scoped and late progress cannot revive a stopped task', t => {
  const { load } = fixture(t)
  const { AiTaskService } = load('ai/ai-task-service')
  const service = new AiTaskService()
  const state = id => service.list().find(row => row.id === id).state
  for (const id of ['A', 'B']) service.begin(id, 'autopilot', 'test', { id, spaceId: id, url: '' })
  service.control('A', 'takeover')
  assert.equal(state('A'), 'waiting')
  assert.equal(state('B'), 'running')
  service.control('A', 'handback')
  assert.equal(state('A'), 'running')
  service.control('A', 'stop')
  service.progress('A', 'done', 'late')
  assert.equal(state('A'), 'stopped')
  load('storage/atomic-json-store').flushAllSync()
})

test('another window stops the owning research controller and receives a single terminal event', async t => {
  const plan = Promise.withResolvers()
  let signal
  const { load } = fixture(t, { '@main/ai/llm-client': {
    completeLlmJson: (_settings, _prompt, _topic, opts) => {
      signal = opts.signal
      return plan.promise
    }
  } })
  const { DeepResearchEngine } = load('ai/deep-research')
  const { AiTaskService } = load('ai/ai-task-service')
  const { stopTaskRun } = load('ipc/stop-task-run')
  const tasks = new AiTaskService()
  const windows = ['A', 'B'].map(id => {
    const events = []
    return { tasks, events, settings: { get: () => ({}) }, getStateSnapshot: () => ({ activeTabId: id }),
      getTabInfo: () => ({ id, spaceId: id, url: '' }),
      chromeView: { webContents: { isDestroyed: () => false, send: (_key, ev) => events.push(ev) } } }
  })
  const [owner, other] = windows
  for (const w of windows) w.deepResearch = new DeepResearchEngine(w, () => windows)
  const { runId } = await owner.deepResearch.start('demo')
  const stop = id => stopTaskRun({ getAll: () => [other, owner] }, other, 'research', id)
  assert.ok(owner.deepResearch.hasRun(runId))
  assert.equal(stop('unknown'), false)
  assert.equal(stop(undefined), false)
  assert.equal(signal.aborted, false)
  assert.equal(stop(runId), true)
  assert.ok(signal.aborted)
  assert.equal(owner.deepResearch.hasRun(runId), false)
  assert.equal(tasks.list()[0].state, 'stopped')
  assert.equal(stop(runId), false)
  plan.resolve({ queries: ['late'] })
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(tasks.list()[0].state, 'stopped')
  for (const owner of windows) assert.equal(owner.events.filter(ev => ev.status === 'stopped').length, 1)
  load('storage/atomic-json-store').flushAllSync()
})

test('manual A/B/A and out-of-order screenshot responses invalidate earlier evidence', async t => {
  const { EvidenceRequests } = fixture(t).load('../renderer/sidebar/task-evidence')
  const requests = new EvidenceRequests()
  const a = Promise.withResolvers()
  const b = Promise.withResolvers()
  const first = requests.load('A', () => a.promise)
  requests.invalidate()
  const second = requests.load('B', () => b.promise)
  requests.invalidate()
  assert.deepEqual(await requests.load('A', async () => ['fresh']), { taskId: 'A', images: ['fresh'] })
  b.resolve(['B'])
  a.resolve(['stale A'])
  assert.equal(await first, undefined)
  assert.equal(await second, undefined)
})

test('task center hides prior images on automatic reorder and drops late responses after switching', async t => {
  const React = require('react')
  const ts = require('typescript')
  const { readFileSync } = require('node:fs')
  const { window } = require('linkedom').parseHTML('<html><body><main></main></body></html>')
  const { load } = fixture(t)
  const service = new (load('ai/ai-task-service').AiTaskService)()
  const pending = []
  window.lucent = {
    getMcpStatus: async () => ({}), onMcpStatusUpdated: () => () => {},
    getAiTaskEvidence: id => {
      const gate = Promise.withResolvers()
      pending.push({ id, ...gate })
      return gate.promise
    }
  }
  global.window = window
  global.document = window.document
  global.IS_REACT_ACT_ENVIRONMENT = true
  const root = require('react-dom/client').createRoot(document.querySelector('main'))
  t.after(async () => {
    await React.act(() => root.unmount())
    load('storage/atomic-json-store').flushAllSync()
    delete global.window
    delete global.document
    delete global.IS_REACT_ACT_ENVIRONMENT
  })
  const mocks = {
    './task-evidence': load('../renderer/sidebar/task-evidence'),
    '@renderer/store/use-browser-store': { useBrowserStore: () => assert.fail },
    'lucide-react': new Proxy({}, { get: () => () => null })
  }
  const source = readFileSync(require.resolve('../src/renderer/sidebar/TaskCenter.tsx'), 'utf8')
  const js = ts.transpile(source, {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX
  })
  const api = {}
  new Function('exports', 'require', js)(api, id => mocks[id] ?? require(id))
  const display = async id => {
    service.record({ id, source: 'mcp', title: id, tabId: id, spaceId: id, url: '' }, 'step', 'running', id)
    await React.act(async () => root.render(React.createElement(api.TaskCenter, { tasks: service.list() })))
  }
  const click = async text => React.act(async () => {
    Array.from(document.querySelectorAll('button')).find(b => b.textContent.startsWith(text)).click()
  })
  const image = () => document.querySelector('article img')?.src
  await display('alpha')
  await click('查看截图')
  await React.act(async () => pending[0].resolve(['first']))
  assert.match(image(), /first$/)
  await display('beta')
  assert.equal(image(), undefined)
  await click('查看截图')
  await click('alpha')
  await click('查看截图')
  assert.deepEqual(pending.map(r => r.id), ['alpha', 'beta', 'alpha'])
  await React.act(async () => pending[2].resolve(['correct']))
  await React.act(async () => pending[1].resolve(['late']))
  assert.match(image(), /correct$/)
  await click('收起截图')
  assert.equal(image(), undefined)
})

test('autopilot and workflow cancellation target only the matching controller', t => {
  const { load } = fixture(t)
  const { stopTaskRun } = load('ipc/stop-task-run')
  const { AutopilotAgent } = load('ai/autopilot-agent')
  const { WorkflowEngine } = load('ai/workflow-engine')
  const tasks = new (load('ai/ai-task-service').AiTaskService)()
  const windows = ['A', 'B'].map(id => {
    const w = { id, tasks, chromeView: { webContents: { isDestroyed: () => true } } }
    w.autopilot = new AutopilotAgent(w)
    w.workflows = new WorkflowEngine(w)
    return w
  })
  for (const source of ['autopilot', 'workflow']) {
    const controllers = windows.map(w => {
      const ctrl = new AbortController()
      const map = source === 'autopilot' ? w.autopilot.activeControllers : w.workflows.activeRunControllers
      map.set(source + w.id, ctrl)
      tasks.begin(source + w.id, source, 'test')
      return ctrl
    })
    const stop = id => stopTaskRun({ getAll: () => windows }, windows[1], source, id)
    assert.equal(stop(''), false)
    assert.equal(stop(source + 'A'), true)
    assert.equal(controllers[0].signal.aborted, true)
    assert.equal(controllers[1].signal.aborted, false)
    assert.equal(tasks.list().find(row => row.id === source + 'A').state, 'stopped')
    assert.equal(stop(source + 'A'), false)
    assert.equal(stop(undefined), true)
    assert.equal(controllers[1].signal.aborted, true)
  }
  load('storage/atomic-json-store').flushAllSync()
})
