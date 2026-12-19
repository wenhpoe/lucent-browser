import type { BrowserStateSnapshot } from '@shared/types'

// IPC creates new objects even when a row has not changed. Only reuse rows whose
// own fields still match. Nested changes and removed optional fields invalidate them.
function sameFields<T extends object>(a: T, b: T): boolean {
  if (a === b) return true
  for (const key in a) {
    if (!Object.hasOwn(b, key) || !Object.is(a[key], b[key])) return false
  }
  for (const key in b) if (!Object.hasOwn(a, key)) return false
  return true
}

function shareRows<T extends object>(previous: T[], incoming: T[]): T[] {
  if (previous === incoming) return previous
  let changed = previous.length !== incoming.length
  let result: T[] | undefined
  for (let i = 0; i < incoming.length; i++) {
    const old = previous[i]
    if (!old || !sameFields(old, incoming[i])) {
      changed = true
      continue
    }
    if (old === incoming[i]) continue
    result ??= incoming.slice()
    result[i] = old
  }
  return changed ? result ?? incoming : previous
}

export function reconcileWindow(previous: BrowserStateSnapshot, next: BrowserStateSnapshot): BrowserStateSnapshot {
  return {
    ...next,
    allTabs: shareRows(previous.allTabs, next.allTabs),
    tabs: shareRows(previous.tabs, next.tabs),
    allTabGroups: shareRows(previous.allTabGroups, next.allTabGroups),
    tabGroups: shareRows(previous.tabGroups, next.tabGroups),
    spaces: shareRows(previous.spaces, next.spaces)
  }
}
