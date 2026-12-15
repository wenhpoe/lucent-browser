import type { TileLayoutState } from '@shared/types'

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

export function splitColumns(space: Layout, active: string, second: string): void {
  applyLayout(space, {
    mode: '2-col', tabIds: [active, second], ratioX: space.splitRatio, ratioY: 0.5
  })
}
