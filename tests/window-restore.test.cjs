const { test } = require('node:test')
const assert = require('node:assert/strict')
const { EventEmitter } = require('node:events')
const { readFileSync } = require('node:fs')
const ts = require('typescript')

class WindowStub extends EventEmitter {
  contentView = { addChildView() {}, removeChildView() {} }
  size = [1440, 948]
  minimized = false
  getContentSize() { return this.size }
  isMinimized() { return this.minimized }
  isDestroyed() { return false }
}

class ViewStub {
  webContents = Object.assign(new EventEmitter(), {
    isDestroyed: () => false,
    loadURL: async () => {}
  })
  setBackgroundColor() {}
  setBounds(bounds) { this.bounds = bounds }
  getBounds() { return this.bounds }
}

// Run the real constructor and window listeners without starting unrelated browser services.
function loadManager() {
  class ServiceStub {
    onChange() {}
    clearAgentEmulation() {}
  }
  const services = new Proxy({
    getLucentAppIcon() {},
    onGraphicsCapabilityChange() {}
  }, { get: (target, key) => target[key] ?? ServiceStub })
  const source = readFileSync(require.resolve('../src/main/window/browser-manager.ts'), 'utf8')
  const code = ts.transpile(source, { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 })
  const output = {}
  new Function('exports', 'require', '__dirname', code)(output, (id) => {
    if (id === 'electron') return { BaseWindow: WindowStub, WebContentsView: ViewStub }
    if (id === './tab-lifecycle') {
      const path = require.resolve('../src/main/window/tab-lifecycle.ts')
      const js = ts.transpile(readFileSync(path, 'utf8'), {
        module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022
      })
      const lifecycle = {}
      new Function('exports', js)(lifecycle)
      return lifecycle
    }
    return id.startsWith('@') || id.startsWith('.') ? services : require(id)
  }, __dirname)
  return output.BrowserManager
}

const BrowserManager = loadManager()

function fixture(t) {
  class Manager extends BrowserManager {
    ensurePartitionWired() {}
    hideOverlay() {}
    broadcastState() {}
  }
  const manager = new Manager({ get: () => ({ layout: 'vertical', browser: {} }) }, {})
  t.after(() => clearInterval(manager.memorySweepTimer))
  const page = new ViewStub()
  const info = { id: 'active', spaceId: manager.activeSpaceId }
  manager.tabs.set(info.id, { info, view: page })
  manager.activeTabId = info.id
  manager.layoutViews()
  return { manager, win: manager.window, chrome: manager.chromeView, page }
}

test('navigation while minimized preserves both views even when Windows reports zero size', (t) => {
  const { manager, win, chrome, page } = fixture(t)
  const before = [chrome.bounds, page.bounds]
  win.minimized = true
  win.size = [0, 0]
  manager.navigate('active', 'https://example.invalid/')
  assert.equal(manager.getTabInfo('active').isLoading, true)
  assert.deepEqual([chrome.bounds, page.bounds], before)
})

test('invalid content sizes are ignored even outside the minimized state', (t) => {
  const { manager, win, chrome, page } = fixture(t)
  const before = [chrome.bounds, page.bounds]
  for (const size of [[0, 948], [1440, 0], [-1, 948]]) {
    win.size = size
    manager.layoutViews()
    assert.deepEqual([chrome.bounds, page.bounds], before)
  }
})

test('restore without resize lays out the current page using the new window size', (t) => {
  const { win, chrome, page } = fixture(t)
  win.size = [1280, 800]
  win.emit('restore')
  assert.deepEqual(chrome.bounds, { x: 0, y: 0, width: 1280, height: 800 })
  assert.deepEqual(page.bounds, { x: 241, y: 55, width: 1026, height: 732 })
})
