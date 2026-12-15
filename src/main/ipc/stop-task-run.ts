import type { BrowserManager } from '@main/window/browser-manager'
import type { WindowRegistry } from '@main/window/window-registry'

export function stopTaskRun(
  registry: Pick<WindowRegistry, 'getAll'>,
  sender: BrowserManager,
  source: 'research' | 'workflow' | 'autopilot',
  runId?: string
): boolean {
  if (runId !== undefined && (typeof runId !== 'string' || !runId.trim())) return false
  const candidates = runId === undefined || sender.isIncognito ? [sender] : registry.getAll()
  return candidates.some(owner => {
    if (owner.isIncognito !== sender.isIncognito) return false
    if (source === 'workflow') return owner.workflows.stopRun(runId)
    if (source === 'autopilot') return owner.autopilot.stop(runId)
    return owner.deepResearch.stop(runId)
  })
}
