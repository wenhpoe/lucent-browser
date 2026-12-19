import type { TileLayoutState } from '@shared/types'
import type { PersistedTab } from '../data/session-store'

interface Layout {
  splitTabId: string | null
  splitRatio: number
  tileLayout?: TileLayoutState
}

export function visibleTabs(active: string | null, space?: Layout): Set<string> {
  const ids = new Set(space?.tileLayout?.tabIds ?? [])
  if (active) ids.add(active)
  if (space?.splitTabId) ids.add(space.splitTabId)
  return ids
}

export function applyLayout(space: Layout, layout?: TileLayoutState): void {
  space.tileLayout = layout
  space.splitTabId = layout?.mode === '2-col' ? layout.tabIds[1] ?? null : null
  if (layout) space.splitRatio = layout.ratioX
}

export function selectPane(space: Layout, id: string, internal: boolean): void {
  if (internal) return applyLayout(space)
  const tile = space.tileLayout
  if (!tile) {
    if (space.splitTabId && space.splitTabId !== id) splitColumns(space, id, space.splitTabId)
    else if (space.splitTabId) applyLayout(space)
    return
  }
  if (tile.tabIds.includes(id)) {
    if (tile.mode === '2-col' && tile.tabIds[1] === id) splitColumns(space, id, tile.tabIds[0])
    return
  }
  applyLayout(space, { ...tile, tabIds: [id, ...tile.tabIds.slice(1)] })
}

export function removePane(space: Layout | undefined, id: string): boolean {
  if (!space || (space.splitTabId !== id && !space.tileLayout?.tabIds.includes(id))) return false
  applyLayout(space)
  return true
}

interface Selection extends Layout {
  id: string
  activeTabId: string | null
}

// Restore only references owned by the space, including on sessions written by older builds.
export function restoreSelections(
  spaces: ReadonlyMap<string, Selection>,
  tabs: readonly PersistedTab[],
  activeSpaceId: string,
  selected: string | null
): void {
  const owners = new Map<string, string>()
  const first = new Map<string, string>()
  const internal = new Set<string>()
  for (const tab of tabs) {
    const owner = spaces.has(tab.spaceId) ? tab.spaceId : activeSpaceId
    owners.set(tab.id, owner)
    if (!first.has(owner)) first.set(owner, tab.id)
    if (tab.url.startsWith('lucent://')) internal.add(tab.id)
  }
  for (const space of spaces.values()) {
    const owns = (id: string | null): id is string => id !== null && owners.get(id) === space.id
    if (space.id === activeSpaceId && owns(selected)) space.activeTabId = selected
    if (!owns(space.activeTabId)) space.activeTabId = first.get(space.id) ?? null
    const active = space.activeTabId
    const partner = space.splitTabId
    if (active && owns(partner) && active !== partner && !internal.has(active) && !internal.has(partner)) {
      splitColumns(space, active, partner)
    } else {
      applyLayout(space)
    }
  }
}

export function splitColumns(space: Layout, active: string, second: string): void {
  applyLayout(space, {
    mode: '2-col', tabIds: [active, second], ratioX: space.splitRatio, ratioY: 0.5
  })
}
