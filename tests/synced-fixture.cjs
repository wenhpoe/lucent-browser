exports.openStores = (t, load) => {
  const { createSyncedStores } = load('storage/synced-stores')
  const { WorkflowEngine } = load('ai/workflow-engine')
  const { PageVibeModEngine } = load('ai/page-mods')
  const { AccountContainerStore } = load('session/container-store')
  const containers = new AccountContainerStore()
  const windows = []
  const stores = createSyncedStores(() => windows)
  t.after(() => stores.watchMonitor.dispose())
  for (const id of ['A', 'B']) {
    const events = []
    const owner = {
      ...stores, id, events, sendToast() {}, broadcastBookmarks() {},
      chromeView: { webContents: { isDestroyed: () => false, send: (key, value) => events.push({ key, value }) } },
      data: { replaceBookmarks() {}, listBookmarks: () => [], bookmarkDeletions: () => ({}) },
      vault: { getStatus: () => ({ isLocked: true }) }, containers,
      getStateSnapshot: () => ({ tabs: [] })
    }
    owner.workflows = new WorkflowEngine(owner, stores.workflowStore)
    owner.pageMods = new PageVibeModEngine(owner, stores.modStore)
    windows.push(owner)
  }
  return { windows, stores }
}
