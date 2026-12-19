export class PageActivity {
  private edits = new Map<string, number>()
  private uploads = new Map<number, string>()
  private busy = new Map<string, number>()

  edit(tab: string, time = Date.now()): void {
    this.edits.set(tab, time)
  }

  upload(request: number, tab?: string): void {
    if (tab) this.uploads.set(request, tab)
    else this.uploads.delete(request)
  }

  acquire(tab: string): () => void {
    this.busy.set(tab, (this.busy.get(tab) ?? 0) + 1)
    let released = false
    return () => {
      if (released) return
      released = true
      const count = (this.busy.get(tab) ?? 1) - 1
      if (count) this.busy.set(tab, count)
      else this.busy.delete(tab)
    }
  }

  running(tab: string): boolean {
    return this.busy.has(tab)
  }

  protected(tab: string, now = Date.now()): boolean {
    return this.running(tab) || [...this.uploads.values()].includes(tab) ||
      now - (this.edits.get(tab) ?? -Infinity) < 120_000
  }

  forget(tab: string): void {
    this.edits.delete(tab)
    this.busy.delete(tab)
    for (const [id, value] of this.uploads) if (value === tab) this.uploads.delete(id)
  }
}
