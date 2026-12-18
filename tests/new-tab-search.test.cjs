const { test } = require('node:test')
const assert = require('node:assert/strict')
const { fixture } = require('./load-main.cjs')

function sources() {
  return { engine: 'bing', history: [], bookmarks: [], tabs: [] }
}

function visit(url, title, visitedAt = 1, visitCount = 1) {
  return { url, title, visitedAt, visitCount }
}

test('new tab decodes actual provider search URLs and respects cleared history', t => {
  const { load } = fixture(t)
  const { localMatches, buildSearchUrl } = load('data/search-matches')
  const { BrowserDataStore } = load('data/browser-data-store')
  const store = new BrowserDataStore()
  const data = sources()
  const term = '怎么用 git + 中文'
  data.history = ['baidu', 'google', 'bing'].map(engine => visit(buildSearchUrl(term, engine), '搜索'))
  data.history.push(visit('https://www.google.com.example.org/search?q=git', 'Other'))
  data.history.push(visit('https://example.org/search?q=git', 'Site search'))
  const rows = localMatches('中文', data)
  assert.deepEqual(rows, [{ kind: 'past', title: term }])
  assert.equal(localMatches('git', data).filter(row => row.kind === 'past').length, 1)
  assert.equal(localMatches('git', data).filter(row => row.kind === 'history').length, 2)
  store.recordVisit(buildSearchUrl(term, 'bing'), '搜索')
  assert.equal(localMatches('中文', { ...data, history: store.listHistory() })[0].kind, 'past')
  store.clearHistory()
  data.history = store.listHistory()
  assert.equal(localMatches('中文', data)[0].action, '使用 Bing 搜索')
  assert.equal(localMatches('example.org', data)[0].action, '直接访问')
  assert.deepEqual(localMatches('  ', data), [])
})

test('tabs win exact duplicates and noisy categories cannot crowd out other sources', t => {
  const { load } = fixture(t)
  const { localMatches } = load('data/search-matches')
  const { combineMatches } = load('../shared/new-tab-search')
  const data = sources()
  data.tabs = [{ id: '7', url: 'https://github.com/', title: 'GitHub' }]
  data.bookmarks = [visit('https://github.com', 'GitHub'), visit('javascript:alert(1)', 'git')]
  for (let i = 0; i < 30; i++) data.bookmarks.push(visit('https://git.example.com/' + i, 'site ' + i))
  data.history = [
    visit('https://github.com', 'GitHub'), visit('https://git.example.com/1', 'Git'),
    visit('https://example.org/a', 'Git guide', 5000), visit('https://example.org/b', 'Git docs', 4900, 40),
    visit('https://www.bing.com/search?q=git+log', 'Bing')
  ]
  const rows = localMatches('Git', data)
  assert.deepEqual(rows.map(row => row.kind), ['bookmark', 'history', 'tab', 'past', 'bookmark'])
  assert.equal(rows[1].title, 'Git docs')
  assert.equal(rows[2].tabId, '7')
  assert.equal(rows.filter(row => row.url?.includes('github.com')).length, 1)
  const online = ['Git Log', 'git status', 'git add', 'git reset'].map(title => ({ kind: 'suggestion', title }))
  const merged = combineMatches(rows, online)
  assert.deepEqual(merged.slice(0, 5), rows)
  assert.deepEqual(merged.slice(5).map(row => row.title), ['git status', 'git add'])
})

test('new tab enforces privacy, partition boundaries, stale response cancellation and offline fallback', async t => {
  const calls = []
  const session = {
    fetch: (url, options) => new Promise(resolve => calls.push({ url, options, resolve }))
  }
  const { load } = fixture(t, {
    '@main/window/app-icon': { getLucentAppIcon() {} },
    '@main/session/session-manager': {
      getSpacePartition: id => id,
      readySession: partition => partition === 'default' ? session : undefined
    }
  })
  const { BrowserManager } = load('window/browser-manager')
  const home = { info: { id: 'home', spaceId: 'default', url: 'lucent://newtab' } }
  const browser = Object.assign(Object.create(BrowserManager.prototype), {
    activeTabId: 'home', spaces: new Map(), wiredPartitions: new Set(['default']),
    tabs: new Map([
      ['home', home],
      ['other', { info: { spaceId: 'other', title: 'GitLab', url: 'https://gitlab.com/' } }],
      ['work', { info: { spaceId: 'default', containerId: 'work', title: 'Git', url: 'https://git.example/' } }]
    ]),
    isIncognito: true, isAutomatedTestMode: () => false, isAiTaskSpace: () => false,
    settings: { get: () => ({ searchEngine: 'bing', browser: { recordHistory: true } }) },
    data: {
      listBookmarks: () => [visit('https://github.com', 'GitHub')],
      listHistory: () => { throw Error('Private history read') }
    }
  })
  const query = (phase, term = 'git') => browser.newTabMatches('home', term, phase)
  assert.deepEqual((await query('local')).map(row => row.kind), ['bookmark'])
  assert.deepEqual(await query('online'), [])
  assert.equal(calls.length, 0)
  browser.isIncognito = false
  browser.data.listHistory = () => []
  assert.deepEqual((await query('local')).map(row => row.kind), ['bookmark'])
  const stale = query('online')
  const recent = query('online', 'gith')
  assert.equal(calls.length, 2)
  assert.equal(calls[0].options.signal.aborted, true)
  assert.equal(calls[1].options.credentials, 'omit')
  calls[1].resolve({ ok: true, json: async () => ['gith', ['github']] })
  calls[0].resolve({ ok: true, json: async () => ['git', ['git docs']] })
  assert.deepEqual(await recent, [{ kind: 'suggestion', title: 'github' }])
  assert.deepEqual(await stale, [])
  const failed = query('online')
  calls[2].resolve({ ok: false })
  assert.deepEqual(await failed, [])
  assert.deepEqual(await browser.newTabMatches('other', 'git', 'online'), [])
  assert.equal(calls.length, 3)
})

test('only search terms reach the selected provider and invalid completions are ignored', t => {
  const { suggestionUrl, suggestedTerms } = fixture(t).load('data/search-matches')
  for (const input of ['a', '/ask hello', 'https://example.com/path', 'localhost:3000',
    'user@example.com', 'example.com:443/abc', 'lucent://history', 'file:///tmp', '10.0.0.1', 'x'.repeat(161)]) {
    assert.equal(suggestionUrl(input, 'bing'), undefined)
  }
  for (const [engine, host, param] of [['bing', 'api.bing.com', 'query'], ['baidu', 'suggestion.baidu.com', 'wd'],
    ['google', 'suggestqueries.google.com', 'q']]) {
    const url = new URL(suggestionUrl('搜索 a&b', engine))
    assert.equal(url.hostname, host)
    assert.equal(url.searchParams.get(param), '搜索 a&b')
  }
  assert.deepEqual(suggestedTerms({}, 'git'), [])
  assert.deepEqual(suggestedTerms(['git', ['GIT', 4, '', null, ' Git 教程 ', 'git 教程']], 'git'), [
    { kind: 'suggestion', title: 'Git 教程' }
  ])
})
