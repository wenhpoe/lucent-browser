import type { BrowserStateSnapshot, SpaceInfo, TabGroupInfo, TabInfo, TileLayoutState } from '@shared/types'
import type { PersistedSession, PersistedSpace, PersistedTab } from '../data/session-store'

export interface ManagedSpace extends PersistedSpace {
  isAiTask?: boolean
  needsAttention: boolean
  attentionLabel?: string
  thumbnailDataUrl?: string
  thumbnailRev: number
  proxyConfig?: SpaceInfo['proxyConfig']
  tileLayout?: TileLayoutState
}

interface TabRecord {
  info: TabInfo
  lastActiveAt: number
}

export interface WindowModel {
  tabs: ReadonlyMap<string, TabRecord>
  tabOrder: readonly string[]
  spaces: ReadonlyMap<string, ManagedSpace>
  spaceOrder: readonly string[]
  tabGroups: ReadonlyMap<string, TabGroupInfo>
  tabGroupOrder: readonly string[]
  activeSpaceId: string
  activeTabId: string | null
}

interface Members {
  first: TabInfo
  count: number
  hibernated: number
}

function addMember(members: Members | undefined, info: TabInfo): Members {
  const group = members ?? { first: info, count: 0, hibernated: 0 }
  group.count++
  if (info.isHibernated) group.hibernated++
  return group
}

function describeSpace(model: WindowModel, space: ManagedSpace, members?: Members): SpaceInfo {
  const current = space.activeTabId ? model.tabs.get(space.activeTabId)?.info : undefined
  const active = current ?? members?.first
  const title = active?.title?.trim() || ''
  return {
    id: space.id,
    name: space.name,
    displayTitle: !space.customName && active && !active.isInternal && title ? title : space.name,
    isolated: space.isolated,
    isAiTask: Boolean(space.isAiTask),
    activeTabId: active?.id ?? null,
    activeTabUrl: active?.url ?? 'lucent://newtab',
    activeTabTitle: title || '新标签页',
    activeTabFavicon: active?.favicon,
    isActiveTabInternal: active ? active.isInternal : true,
    tabCount: members?.count ?? 0,
    hibernatedCount: members?.hibernated ?? 0,
    lastActiveAt: space.lastActiveAt,
    needsAttention: space.needsAttention,
    attentionLabel: space.attentionLabel,
    hasThumbnail: Boolean(space.thumbnailDataUrl),
    thumbnailRev: space.thumbnailRev,
    proxyConfig: space.proxyConfig
  }
}

export function spaceSnapshot(model: WindowModel, id: string): SpaceInfo | null {
  const space = model.spaces.get(id)
  if (!space || !model.spaceOrder.includes(id)) return null
  let members: Members | undefined
  for (const tabId of model.tabOrder) {
    const info = model.tabs.get(tabId)?.info
    if (info?.spaceId === id) members = addMember(members, info)
  }
  return describeSpace(model, space, members)
}

export function spaceList(model: WindowModel, counts?: Map<string, Members>): SpaceInfo[] {
  const members = counts ?? new Map<string, Members>()
  if (!counts) {
    for (const id of model.tabOrder) {
      const info = model.tabs.get(id)?.info
      if (info) members.set(info.spaceId, addMember(members.get(info.spaceId), info))
    }
  }
  const spaces: SpaceInfo[] = []
  for (const id of model.spaceOrder) {
    const space = model.spaces.get(id)
    if (space) spaces.push(describeSpace(model, space, members.get(id)))
  }
  return spaces
}

function orderedGroups(model: WindowModel): TabGroupInfo[] {
  const result: TabGroupInfo[] = []
  for (const id of model.tabGroupOrder) {
    const group = model.tabGroups.get(id)
    if (group) result.push(group)
  }
  return result
}

function layout(active: string | null, space?: ManagedSpace): TileLayoutState {
  const split = space?.splitTabId
  return space?.tileLayout ?? {
    mode: split ? '2-col' : 'single',
    tabIds: active ? (split ? [active, split] : [active]) : [],
    ratioX: space?.splitRatio ?? 0.5,
    ratioY: 0.5
  }
}

type Enrich = (info: TabInfo, lastActiveAt: number, id: string) => TabInfo
type TabList = Pick<BrowserStateSnapshot, 'tabs' | 'tabGroups' | 'activeTabId'>

// Both overlay menus only need the current space. Skip enrichment for all hidden tabs.
export function activeTabList(model: WindowModel, enrich: Enrich): TabList {
  const tabs: TabInfo[] = []
  const used = new Set<string>()
  for (const id of model.tabOrder) {
    const tab = model.tabs.get(id)
    if (!tab || tab.info.spaceId !== model.activeSpaceId) continue
    tabs.push(enrich(tab.info, tab.lastActiveAt, id))
    if (tab.info.groupId) used.add(tab.info.groupId)
  }
  return { tabs, tabGroups: orderedGroups(model).filter(g => used.has(g.id)), activeTabId: model.activeTabId }
}

export function windowSnapshot(model: WindowModel, enrich: Enrich) {
  const members = new Map<string, Members>()
  const allTabs: TabInfo[] = []
  const tabs: TabInfo[] = []
  const used = new Set<string>()
  for (const id of model.tabOrder) {
    const tab = model.tabs.get(id)
    if (!tab) continue
    const { info, lastActiveAt } = tab
    const row = enrich(info, lastActiveAt, id)
    allTabs.push(row)
    members.set(info.spaceId, addMember(members.get(info.spaceId), info))
    if (info.spaceId !== model.activeSpaceId) continue
    tabs.push(row)
    if (info.groupId) used.add(info.groupId)
  }
  const spaces = spaceList(model, members)
  const active = model.spaces.get(model.activeSpaceId)
  const allTabGroups = orderedGroups(model)
  return {
    tabs, tabGroups: allTabGroups.filter(g => used.has(g.id)), allTabs, allTabGroups, spaces,
    activeSpaceId: model.activeSpaceId,
    activeTabId: model.activeTabId,
    splitTabId: active?.splitTabId ?? null,
    splitRatio: active?.splitRatio ?? 0.5,
    tileLayout: layout(model.activeTabId, active)
  }
}

export function sessionSnapshot(model: WindowModel, savedAt: number): PersistedSession {
  const spaces: PersistedSpace[] = []
  const ids = new Set<string>()
  for (const id of model.spaceOrder) {
    const space = model.spaces.get(id)
    if (!space || space.isAiTask) continue
    ids.add(id)
    const { name, customName, isolated, activeTabId, splitRatio, lastActiveAt } = space
    const partner = space.splitTabId ? model.tabs.get(space.splitTabId)?.info : undefined
    const splitTabId = partner && partner.spaceId === id && !partner.isInternal && partner.id !== activeTabId
      ? partner.id : null
    spaces.push({ id, name, customName, isolated, activeTabId, splitTabId, splitRatio, lastActiveAt })
  }
  const activeSpaceId = ids.has(model.activeSpaceId) ? model.activeSpaceId : spaces[0]?.id ?? model.activeSpaceId
  const active = model.activeTabId
  const activeTabId = active && ids.has(model.tabs.get(active)?.info.spaceId ?? '')
    ? active : spaces.find(space => space.id === activeSpaceId)?.activeTabId ?? null
  const tabs: PersistedTab[] = []
  for (const key of model.tabOrder) {
    const tab = model.tabs.get(key)
    if (!tab || !ids.has(tab.info.spaceId)) continue
    const { id, spaceId, url, title, favicon, groupId, isPinned, zoomFactor } = tab.info
    tabs.push({ id, spaceId, url, title, favicon, groupId, isPinned, zoomFactor, lastActiveAt: tab.lastActiveAt })
  }
  return {
    version: 1, savedAt, activeSpaceId, activeTabId, spaces,
    tabGroups: orderedGroups(model).map(group => ({ ...group })), tabs
  }
}
