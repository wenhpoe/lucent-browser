// One dwell timer for the entire browser surface, including virtualized rows.
export function installNavigationHints(send: (kind: 'url' | 'tab', value: string) => void): void {
  let current: HTMLElement | null = null
  let timer: ReturnType<typeof setTimeout> | undefined
  const cancel = (): void => {
    clearTimeout(timer)
    current = null
  }
  window.addEventListener('pointerover', event => {
    if (!event.isTrusted || event.pointerType !== 'mouse' || event.buttons) return
    const row = event.target instanceof Element
      ? event.target.closest<HTMLElement>('[data-warm-url], [data-tab-id], [data-rail-tab-id]')
      : null
    if (current === row) return
    cancel()
    if (!row) return
    current = row
    timer = setTimeout(() => {
      if (!row.isConnected || !row.matches(':hover') || document.hidden) return
      const { warmUrl, tabId, railTabId } = row.dataset
      if (warmUrl) send('url', warmUrl)
      else if (tabId || railTabId) send('tab', tabId || railTabId!)
    }, 120)
  })
  window.addEventListener('pointerout', event => {
    if (!(event.relatedTarget instanceof Node) || !current?.contains(event.relatedTarget)) cancel()
  })
  window.addEventListener('pointerdown', cancel, true)
  window.addEventListener('blur', cancel)
}
