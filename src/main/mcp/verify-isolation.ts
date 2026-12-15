import type { WindowRegistry } from '@main/window/window-registry'
import { LucentAgentRuntime } from './agent-runtime'

export async function verifyIsolation(registry: WindowRegistry, url: string) {
  const owner = registry.normalWindows()[0]
  const claims = new Map<string, LucentAgentRuntime>()
  const a = new LucentAgentRuntime(registry, true, claims)
  const b = new LucentAgentRuntime(registry, true, claims)
  const other = await registry.createWindow({ initialUrl: url })
  const incognito = await registry.createWindow({ incognito: true, initialUrl: url + 'private' })
  const tabId = other.getStateSnapshot().activeTabId!
  const open = 'lucent_use_or_create_task_space'
  const args = { name: '同名任务', url }
  const original = owner.getStateSnapshot().activeTabId
  const before = new Set(owner.listAiTaskSpaceIds())
  try {
    await other.waitForTabLoad(tabId, 5000)
    const snapshot = await a.executeTool('lucent_snapshot', { tabId })
    const noLock = !other.getAgentControlState(other.getStateSnapshot().activeSpaceId)
    const [first, second] = await Promise.all([a.executeTool(open, args), b.executeTool(open, args)])
    if (!first.tabId || !second.tabId) throw Error('任务隔离验证未能打开两个后台页')
    const blocked = await b.executeTool('lucent_click', { tabId: first.tabId, target: '#go' })
    const personal = owner.deviceSession()
    const included = new Set(personal.tabs.map(t => t.id))
    return {
      sessionIsolationOk: first.spaceId !== second.spaceId && first.tabId !== second.tabId &&
        blocked.isError === true && blocked.content.some(item => item.type === 'text' && item.text === 'SPACE_OWNED'),
      crossWindowOk: original !== tabId && snapshot.tabId === tabId && !snapshot.isError && noLock &&
        owner.cloudSync === other.cloudSync && owner.tasks === other.tasks,
      normalSessionOnly: included.has(tabId) && included.has(original!) && !included.has(first.tabId) &&
        !included.has(second.tabId) && !included.has(incognito.getStateSnapshot().activeTabId!)
    }
  } finally {
    a.disconnect()
    b.disconnect()
    for (const window of [other, incognito]) {
      window.disposeAllResources()
      window.window.destroy()
    }
    for (const id of owner.listAiTaskSpaceIds()) if (!before.has(id)) owner.closeSpace(id)
  }
}
