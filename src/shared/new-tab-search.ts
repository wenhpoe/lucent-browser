export type NewTabMatch =
  | { kind: 'bookmark' | 'history'; title: string; url: string; address: string }
  | { kind: 'tab'; title: string; url: string; address: string; tabId: string }
  | { kind: 'past' | 'suggestion'; title: string }
  | { kind: 'direct'; title: string; action: string }

export type SearchPhase = 'local' | 'online' | 'cancel'

export function combineMatches(local: NewTabMatch[], online: NewTabMatch[]): NewTabMatch[] {
  const seen = new Set(local.map(row => row.title.toLowerCase()))
  const additions = online.filter(row => {
    const key = row.title.toLowerCase()
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
  if (!additions.length) return local
  return local.concat(additions).slice(0, 7)
}
