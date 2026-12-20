const { test } = require('node:test')
const assert = require('node:assert/strict')
const { readFileSync } = require('node:fs')
const { parseHTML } = require('linkedom')
const React = require('react')
const ts = require('typescript')

function loadToolbar(state) {
  const mocks = {
    '@renderer/store/use-browser-store': { useBrowserStore: state },
    '@renderer/chrome/BookmarksBar': {},
    '@renderer/components/LucentMark': { LucentMark: () => null },
    '@renderer/styles/group-colors': {},
    '@shared/types': {},
    'lucide-react': new Proxy({}, { get: () => () => null }),
    'framer-motion': {
      AnimatePresence: ({ children }) => children,
      motion: {
        form: 'form',
        button: ({ whileTap, ...props }) => React.createElement('button', props)
      }
    }
  }
  function load(path) {
    const code = ts.transpile(readFileSync(require.resolve(path), 'utf8'), {
      esModuleInterop: true,
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.ReactJSX
    })
    const output = {}
    new Function('exports', 'require', code)(output, id => mocks[id] ?? require(id))
    return output
  }
  mocks['@shared/address'] = load('../src/shared/address.ts')
  mocks['@renderer/styles/motion'] = load('../src/renderer/styles/motion.ts')
  mocks['./TabStripMotion'] = load('../src/renderer/chrome/TabStripMotion.tsx')
  mocks['./PageLoadProgress'] = load('../src/renderer/chrome/PageLoadProgress.tsx')
  return { ...load('../src/renderer/chrome/TopBar.tsx'), ...mocks['./TabStripMotion'] }
}

test('toolbar picks up a wide window restored between first render and media subscription', async t => {
  const { window } = parseHTML('<html><body><main></main></body></html>')
  const media = new EventTarget()
  Object.defineProperty(media, 'matches', { get: () => window.innerWidth <= 1080 })
  window.innerWidth = 0
  window.matchMedia = query => {
    assert.equal(query, '(max-width: 1080px)')
    return media
  }
  window.lucent = { platform: 'win32', hideOmniboxSuggest() {} }
  global.window = window
  global.document = window.document
  global.IS_REACT_ACT_ENVIRONMENT = true
  const { createRoot } = require('react-dom/client')
  const root = createRoot(document.querySelector('main'))
  t.after(async () => {
    await React.act(() => root.unmount())
    delete global.window
    delete global.document
    delete global.IS_REACT_ACT_ENVIRONMENT
  })

  const ids = ['ai', 'translate', 'downloads', 'extensions', 'bookmarks', 'memory', 'vertical-toggle']
  const ui = {
    headerMode: 'vertical',
    omniboxControls: [],
    toolbarItems: ids.map(id => ({ id, mode: 'pinned' }))
  }
  const tab = { id: 'settings', url: 'lucent://settings', isInternal: true }
  const store = require('zustand').create(() => ({
    browser: {
      layoutMode: 'vertical', activeTabId: tab.id, tabs: [tab], allTabs: [tab],
      tabGroups: [], spaces: [], activeDownloadsCount: 0
    },
    settings: { browser: {}, ui },
    bookmarks: []
  }))
  const { TopBar } = loadToolbar(store)
  let renders = 0
  function Shell() {
    React.useLayoutEffect(() => { window.innerWidth = 1920 }, [])
    return React.createElement(React.Profiler, { id: 'toolbar', onRender: () => { renders++ } },
      React.createElement(TopBar))
  }
  await React.act(() => root.render(React.createElement(Shell)))
  const titles = () => Array.from(document.querySelectorAll('button'), button => button.title)
  const pinned = ['打开/收起 Lucent AI', 'AI 沉浸双语', '下载悬浮', 'Chrome 扩展', '收藏夹悬浮', '性能与内存', '切回顶部']
  const visible = () => titles().map(title => pinned.find(prefix => title.startsWith(prefix))).filter(Boolean)
  assert.deepEqual(visible(), pinned)

  const progress = (state, steps) => React.act(() => {
    store.setState(({ browser }) => ({ browser: {
      ...browser, aiTasks: [{ title: 'job', url: 'local', state, steps }]
    } }))
  })
  await progress('running', [])
  const baseline = renders
  await progress('running', [{ label: 'step' }])
  assert.equal(renders, baseline)
  await progress('waiting', [])
  assert.ok(renders > baseline)
  assert.ok(document.querySelector('button[aria-label="AI 任务 1，等待处理 1"]'))

  for (const width of [1080, 1081]) {
    window.innerWidth = width
    await React.act(() => {
      media.dispatchEvent(new Event('change'))
    })
    assert.deepEqual(visible(), media.matches ? [pinned[0], pinned[2]] : pinned)
  }
})

test('tab motion measures only structural changes and cancels interrupted movement', () => {
  const { TabStripMotion } = loadToolbar()
  let measures = 0
  const calls = []
  const face = left => ({
    left,
    getBoundingClientRect() {
      measures++
      return { left: this.left, right: this.left + 105 }
    },
    animate([from]) {
      const animation = { from, canceled: false, cancel() { this.canceled = true } }
      calls.push(animation)
      return animation
    }
  })
  const nodes = [face(0), face(110), face(220), face(330)]
  const strip = { current: {
    getBoundingClientRect: () => ({ left: 0, right: 210 }),
    querySelectorAll: () => nodes
  } }
  const view = new TabStripMotion({ strip, enabled: true, count: 4, space: 'home' })
  function change(props, commit = () => {}) {
    const previous = view.props
    view.props = { ...previous, ...props }
    const snapshot = view.getSnapshotBeforeUpdate(previous)
    commit()
    view.componentDidUpdate(previous, null, snapshot)
  }
  change({ count: 4 })
  change({ space: 'other', count: 8 })
  change({ space: 'home', count: 4 })
  assert.equal(measures, 0)
  change({ count: 3 }, () => {
    nodes.splice(1, 1)
    nodes[1].left = 110
    nodes[2].left = 220
  })
  assert.equal(calls.length, 1)
  assert.equal(calls[0].from.translate, '110px 0')
  change({ count: 4 }, () => nodes.unshift(face(0)))
  assert.equal(calls.length, 2)
  assert.equal(calls[0].canceled, true)
  assert.equal(calls[1].from.opacity, 0)
  change({ enabled: false })
  assert.equal(calls[1].canceled, true)
  const baseline = measures
  change({ count: 3 })
  assert.equal(measures, baseline)
  assert.equal(calls.length, 2)
})
