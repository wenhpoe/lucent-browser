const { fixture } = require('./load-main.cjs')

// Use the production snapshot and settings paths, without creating native windows or pages.
exports.windowFixture = (t, spaceCount = 20, tabCount = 500) => {
  const { load } = fixture(t, {
    '@main/session/session-manager': { LUCENT_PARTITION: 'test', getSpacePartition: id => 'test-' + id }
  })
  const { BrowserManager } = load('window/browser-manager')
  const { SettingsStore } = load('settings/settings-store')
  const browser = Object.assign(Object.create(BrowserManager.prototype), {
    activeSpaceId: 's0', activeTabId: 't0', overviewMode: 'closed', isIncognito: false,
    spaces: new Map(), tabs: new Map(), spaceOrder: [], tabOrder: [],
    tabGroups: new Map(), tabGroupOrder: [], closedTabsStack: [], agentControlSessions: new Map(),
    pendingPasswordSaves: new Map([['t0', {}]]), settings: new SettingsStore(),
    vault: { countMatchesForSite: () => 2, isLocked: () => false, hasMasterPassword: () => false },
    mediaController: { getTabVolume: () => 75 }, adblock: { getTotalBlocked: () => 3 },
    window: { isMaximized: () => false, isMinimized: () => false }, windowGlass: { active: false },
    extensions: { getEnabledCount: () => 0 }, isActiveDevToolsOpen: () => false,
    data: { getActiveDownloadCount: () => 1 }, tasks: { list: () => [{ id: 'job' }] },
    containers: { list: () => [] }, focusGuard: { getState: () => ({}) },
    utility: { render() {}, show() {} }, windows: () => [browser]
  })
  for (let i = 0; i < spaceCount; i++) {
    const id = 's' + i
    browser.spaceOrder.push(id)
    browser.spaces.set(id, {
      id, name: 'Space ' + i, activeTabId: i < tabCount ? 't' + i : null,
      isolated: i === 1, customName: i === 1, isAiTask: i === 2,
      splitTabId: null, splitRatio: 0.6, lastActiveAt: 99, needsAttention: false, thumbnailRev: 0
    })
    const group = { id: 'g' + i, name: 'Group ' + i, color: 'blue', collapsed: i % 2 === 0 }
    browser.tabGroupOrder.unshift(group.id)
    browser.tabGroups.set(group.id, group)
  }
  for (let i = 0; i < tabCount; i++) {
    const id = 't' + i
    const info = {
      id, spaceId: 's' + (i % spaceCount), groupId: 'g' + (i % spaceCount), title: ' Tab ' + i + ' ',
      url: 'https://example.invalid/' + i, favicon: 'icon', isHibernated: i % 3 === 0,
      isInternal: false, isLoading: false, isPinned: false, isMuted: false, isAudible: false,
      canGoBack: true, canGoForward: false, zoomFactor: 1, xRayEnabled: false, xRayCount: 0
    }
    browser.tabOrder.push(id)
    browser.tabs.set(id, { info, lastActiveAt: i + 1, view: null })
  }
  return browser
}
