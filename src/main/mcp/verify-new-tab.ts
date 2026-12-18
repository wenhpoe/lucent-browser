import { app } from 'electron'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import type { BrowserManager } from '../window/browser-manager'
import type { WindowRegistry } from '../window/window-registry'
import { suggestedTerms } from '../data/search-matches'
import { captureChrome } from './chrome-capture'

function controls(owner: BrowserManager, directory: string) {
  const wc = owner.chromeView.webContents
  wc.setBackgroundThrottling(false)
  const run = (code: string) => wc.executeJavaScript('(() => { const input = document.querySelector(".isle-search input");' +
    'const rows = [...document.querySelectorAll(".new-tab-options [role=option]")];' + code + '})()', true)
  const expect = async (condition: string, name: string) => {
    for (let i = 0; i < 50; i++) {
      if (await run('return ' + condition)) return
      await wait(60)
    }
    const shape = await run('return [innerWidth, innerHeight, rows.length, rows[0]?.parentElement.clientHeight]')
    throw Error('New tab check failed: ' + name + ' ' + JSON.stringify(shape))
  }
  const type = (text: string) => run(`
    input.focus();
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, ${JSON.stringify(text)});
    input.dispatchEvent(new Event('input', { bubbles: true }));
  `)
  const key = (name: string) => run(`input.dispatchEvent(new KeyboardEvent('keydown', {
    key: ${JSON.stringify(name)}, bubbles: true, cancelable: true
  }));`)
  const capture = async (name: string, width: number, height: number) => {
    owner.chromeView.setBounds({ x: 0, y: 0, width, height })
    await captureChrome(wc)
    await expect('innerWidth === ' + width + ' && innerHeight === ' + height, name + ' size')
    await wait(450)
    await run('input.closest(".isle-search").getAnimations().forEach(animation => animation.finish())')
    await wait(100)
    await expect(`!rows.length || (rows[0].parentElement.getBoundingClientRect().bottom <
      document.querySelector('.isle-dock').getBoundingClientRect().top)`, name + ' dock clearance')
    const image = await captureChrome(wc)
    if (image.isEmpty()) throw Error('Empty new tab capture')
    writeFileSync(join(directory, name + '.png'), image.toPNG())
  }
  return { run, expect, type, key, capture }
}

async function verifySearch(owner: BrowserManager, directory: string, other: string) {
  const { run, expect, type, key, capture } = controls(owner, directory)
  await expect('!!input', 'input ready')
  await wait(700)
  await run('input.dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true }))')
  await type('git')
  await wait(250)
  await expect('!rows.length', 'composition hidden')
  await capture('before', 1440, 900)
  await run('input.dispatchEvent(new CompositionEvent("compositionend", { bubbles: true }))')
  await expect('rows.length === 5', 'local bookmarks, visits, tabs and past searches')
  await capture('offline', 1280, 800)
  // Rehearse delayed suggestions without sending any test input to a public service.
  const matches = owner.newTabMatches.bind(owner)
  owner.newTabMatches = async (tab, query, phase) => {
    if (phase !== 'online') return matches(tab, query, phase)
    await wait(80)
    return query === 'git' ? suggestedTerms([query, ['git 下载', 'github copilot']], query) : []
  }
  await type('星图坐标系')
  await expect('rows.length === 1 && rows[0].dataset.source === "direct"', 'fallback')
  await capture('empty', 1120, 740)
  await type('git')
  await expect('rows.length === 7', 'online append')
  await capture('suggest', 1440, 900)
  await expect('rows[0].parentElement.scrollHeight === rows[0].parentElement.clientHeight', 'seven visible')
  await key('ArrowDown')
  await key('ArrowDown')
  await capture('compact', 980, 640)
  await expect('rows[0].parentElement.scrollHeight > rows[0].parentElement.clientHeight', 'scroll')
  owner.settings.save({ ...owner.settings.get(), theme: 'graphite' })
  owner.broadcastSettings()
  await key('ArrowDown')
  await key('ArrowDown')
  await expect('rows[3]?.ariaSelected === "true" && document.documentElement.dataset.themeMode === "dark"', 'selection')
  await capture('night', 1440, 900)
  await key('Escape')
  await expect('!rows.length && input.value === "git"', 'escape')
  owner.settings.save({ ...owner.settings.get(), theme: 'alabaster' })
  owner.broadcastSettings()
  await run('document.querySelectorAll(".isle-search button")[1].click()')
  await expect('input.placeholder.includes("AI") && !rows.length', 'AI')
  await capture('ask', 1280, 800)
  await run('document.querySelector(".isle-search button").click()')
  await expect('rows.length === 7', 'reopen')
  await run('document.body.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }))')
  await expect('!rows.length', 'outside click')
  await run('input.click()')
  await expect('rows.length === 7', 'reopen on click')
  // A hidden WebContents has no OS focus. Dispatch the bubbling event consumed by React.
  await run('input.dispatchEvent(new FocusEvent("focusout", { bubbles: true }))')
  await expect('!rows.length', 'dismiss on blur')
  await run('input.dispatchEvent(new FocusEvent("focusin", { bubbles: true }))')
  await expect('rows.length === 7', 'focus')
  await key('ArrowUp')
  await expect('rows[6].ariaSelected === "true"', 'wrap backwards')
  const home = owner.getStateSnapshot().activeTabId
  if (!home) throw Error('Missing home tab')
  await key('ArrowDown')
  await key('ArrowDown')
  await key('ArrowDown')
  await expect('rows[2].ariaSelected === "true" && rows[2].dataset.source === "tab"', 'selected tab')
  await run('input.form.requestSubmit()')
  await expect('!input', 'submit selected tab')
  if (owner.getStateSnapshot().activeTabId !== other) throw Error('Wrong submit target')
  owner.switchTab(home)
  await expect('!!input', 'new tab restored')
  await type('git')
  await expect('rows.some(row => row.dataset.source === "tab")', 'tab available')
  await run('rows.find(row => row.dataset.source === "tab").click()')
  await expect('!input', 'switch tab')
  if (owner.getStateSnapshot().activeTabId !== other) throw Error('Wrong tab selected')
}

export async function verifyNewTab(owner: BrowserManager, registry: WindowRegistry, directory: string) {
  if (directory !== app.getPath('temp') || process.env.LUCENT_MCP_VERIFY !== '1') throw Error('Isolation required')
  const server = createServer((_req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html' })
    res.end('<title>GitHub Issues</title>')
  })
  server.listen(0, '127.0.0.1')
  try {
    await once(server, 'listening', { signal: AbortSignal.timeout(5000) })
    const address = server.address()
    if (!address || typeof address === 'string') throw Error('No fixture server')
    const other = owner.createTab('http://127.0.0.1:' + address.port + '/issues', false)
    await owner.waitForTabLoad(other)
    owner.data.toggleBookmark('https://github.com/', 'GitHub')
    owner.data.recordVisit('https://git-scm.com/docs', 'Git 官方文档')
    owner.data.recordVisit('https://www.bing.com/search?q=git+常用命令', 'Bing')
    owner.data.recordVisit('https://www.google.com/search?q=git+如何撤销提交', 'Google')
    await verifySearch(owner, directory, other)
    owner.settings.save({ ...owner.settings.get(), theme: 'graphite' })
    const privateWindow = await registry.createWindow({ incognito: true })
    const { type, expect, capture } = controls(privateWindow, directory)
    await expect('!!input', 'private input')
    await type('git')
    await expect('rows.length === 1 && rows[0].dataset.source === "bookmark"', 'private history hidden')
    await capture('private', 1120, 740)
  } finally {
    server.close()
    server.closeAllConnections()
  }
}
