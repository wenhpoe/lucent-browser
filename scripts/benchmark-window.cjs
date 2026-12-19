// Run with node scripts/benchmark-window.cjs. Timings exclude IPC and page rendering.
const { windowFixture } = require('../tests/window-fixture.cjs')
const { performance } = require('node:perf_hooks')

function medianTime(run) {
  for (let i = 0; i < 40; i++) run()
  const samples = []
  for (let i = 0; i < 9; i++) {
    const start = performance.now()
    for (let j = 0; j < 100; j++) run()
    samples.push((performance.now() - start) / 100)
  }
  return Number(samples.sort((a, b) => a - b)[4].toFixed(4))
}

const cleanup = []
try {
  const browser = windowFixture({ after: fn => cleanup.push(fn) })
  const measure = {
    full: () => browser.getStateSnapshot(),
    space: () => browser.getSpaceInfoById('s12'),
    session: () => browser.buildPersistedSession()
  }
  console.log(browser.spaceOrder.length, 'spaces,', browser.tabOrder.length, 'tabs')
  for (const [name, run] of Object.entries(measure)) {
    const ms = medianTime(run)
    const get = browser.tabs.get.bind(browser.tabs)
    let reads = 0
    browser.tabs.get = id => {
      reads++
      return get(id)
    }
    run()
    delete browser.tabs.get
    console.log(name, ms, 'ms,', reads, 'tab lookups')
  }
} finally {
  for (const release of cleanup.reverse()) release()
}
