import { IPC } from '@shared/ipc-channels'
import type { PageVibeMod, WorkflowSkill } from '@shared/types'
import type { BrowserManager } from '@main/window/browser-manager'
import { AiWatchMonitor } from '@main/ai/watch-monitor'
import { AutofillProfileStore } from '@main/data/autofill-profile-store'
import { RssReaderEngine } from '@main/tools/rss-reader'
import { StoredList } from './stored-list'

export function createSyncedStores(windows: () => BrowserManager[]) {
  const notify = (channel: string) => (items: unknown) => {
    for (const owner of windows()) {
      const wc = owner.chromeView.webContents
      if (!wc.isDestroyed()) wc.send(channel, items)
    }
  }
  return {
    autofill: new AutofillProfileStore(notify(IPC.AUTOFILL_UPDATED)),
    workflowStore: new StoredList<WorkflowSkill>('lucent-ai-workflows.json', notify(IPC.WORKFLOW_UPDATED)),
    modStore: new StoredList<PageVibeMod>('lucent-page-mods.json', notify(IPC.PAGE_MOD_UPDATED)),
    watchMonitor: new AiWatchMonitor(windows),
    rssReader: new RssReaderEngine(windows, notify(IPC.RSS_UPDATED))
  }
}

export type SyncedStores = ReturnType<typeof createSyncedStores>
