import { ipcMain } from 'electron'
import { IPC } from '@shared/ipc-channels'
import type { WindowRegistry } from '@main/window/window-registry'
import { stopTaskRun } from './stop-task-run'

export function registerAutomationIpc(registry: WindowRegistry): void {
  // ==================== AI Power Suite (v1.1.0) ====================

  // 1. Deep Research
  ipcMain.handle(
    IPC.DEEP_RESEARCH_START,
    (e, topic: string, opts?: { includeOpenTabs?: boolean; maxSources?: number }) =>
      registry.resolve(e.sender).deepResearch.start(String(topic ?? ''), opts)
  )
  ipcMain.handle(IPC.DEEP_RESEARCH_STOP, (e, runId?: string) => {
    return stopTaskRun(registry, registry.resolve(e.sender), 'research', runId)
  })
  ipcMain.handle(
    IPC.DEEP_RESEARCH_EXPORT_MD,
    (e, title: string, markdown: string, sources: import('@shared/types').DeepResearchSource[]) =>
      registry.resolve(e.sender).deepResearch.exportMarkdown(title, markdown, sources)
  )

  // 2. Universal Webpage Data Extractor
  ipcMain.handle(
    IPC.DATA_EXTRACT_RUN,
    async (e, opts: { tabId?: string; instruction?: string; maxPages?: number; includeXRay?: boolean }) => {
      const owner = registry.resolve(e.sender)
      const result = await owner.dataExtractor.extract(opts || {})
      if (!owner.isIncognito && result.rows.length) {
        owner.data.createNote({ title: '提取表格 · ' + result.title, sourceUrl: result.sourceUrl,
          content: [result.columns.join('\t'), ...result.rows.map(row => result.columns.map(c => row[c]).join('\t'))].join('\n') })
        registry.broadcastAll(m => m.broadcastNotes())
      }
      return result
    }
  )
  ipcMain.handle(
    IPC.DATA_EXTRACT_EXPORT,
    (
      e,
      table: import('@shared/types').ExtractedTableResult,
      format: 'csv' | 'excel' | 'json' | 'markdown'
    ) => registry.resolve(e.sender).dataExtractor.exportTable(table, format)
  )

  // 3. Background AI Watch & Monitor
  ipcMain.handle(IPC.WATCH_LIST, (e) => registry.services.watchMonitor.list())
  ipcMain.handle(
    IPC.WATCH_UPSERT,
    (
      e,
      input: {
        id?: string
        name: string
        url: string
        condition: string
        intervalMinutes: number
        enabled?: boolean
      }
    ) => registry.services.watchMonitor.upsert(input)
  )
  ipcMain.handle(IPC.WATCH_DELETE, (e, id: string) =>
    registry.services.watchMonitor.remove(id)
  )
  ipcMain.handle(IPC.WATCH_TOGGLE, (e, id: string, enabled?: boolean) =>
    registry.services.watchMonitor.toggle(id, enabled)
  )
  ipcMain.handle(IPC.WATCH_CHECK_NOW, (e, id: string) =>
    registry.services.watchMonitor.checkNow(id)
  )

  // 4. AI Workflow Recorder & Skill Replay
  ipcMain.handle(IPC.WORKFLOW_LIST, () => registry.services.workflowStore.list())
  ipcMain.handle(
    IPC.WORKFLOW_SAVE,
    (
      e,
      input: {
        id?: string
        name: string
        description?: string
        startUrl: string
        steps: import('@shared/types').WorkflowStep[]
      }
    ) => registry.resolve(e.sender).workflows.saveSkill(input)
  )
  ipcMain.handle(IPC.WORKFLOW_DELETE, (e, id: string) =>
    registry.resolve(e.sender).workflows.deleteSkill(id)
  )
  ipcMain.handle(IPC.WORKFLOW_RECORD_START, (e, tabId?: string) =>
    registry.resolve(e.sender).workflows.startRecording(tabId)
  )
  ipcMain.handle(
    IPC.WORKFLOW_RECORD_STOP,
    (e, opts?: { save?: boolean; name?: string; description?: string }) =>
      registry.resolve(e.sender).workflows.stopRecording(opts)
  )
  ipcMain.handle(IPC.WORKFLOW_SAVE_LAST_AUTOPILOT, (e, name?: string) =>
    registry.resolve(e.sender).workflows.saveFromLastAutopilot(name)
  )
  ipcMain.handle(
    IPC.WORKFLOW_RUN,
    (e, workflowId: string, params?: Record<string, string>, tabId?: string) =>
      registry.resolve(e.sender).workflows.runSkill(workflowId, params || {}, tabId)
  )
  ipcMain.handle(IPC.WORKFLOW_STOP, (e, runId?: string) => {
    return stopTaskRun(registry, registry.resolve(e.sender), 'workflow', runId)
  })
  ipcMain.on(
    IPC.PAGE_WORKFLOW_RECORD_STEP,
    (event, step: Partial<import('@shared/types').WorkflowStep>) => {
      registry.resolve(event.sender).workflows.handleRecordedStepFromPage(event.sender, step || {})
    }
  )

  // 5. Inline Ghost Writer & AI Smart Form Fill
  ipcMain.handle(
    IPC.INLINE_WRITER_GENERATE,
    (e, req: import('@shared/types').InlineWriterRequest) =>
      registry.resolve(e.sender).inlineWriter.generate(req)
  )
  ipcMain.handle(
    IPC.SMART_FORM_FILL,
    (e, opts?: { tabId?: string; profileId?: string; customContext?: string }) =>
      registry.resolve(e.sender).inlineWriter.smartFillActiveForm(opts)
  )
  ipcMain.on(
    IPC.PAGE_GHOST_WRITER_REQUEST,
    (event, req: import('@shared/types').InlineWriterRequest) => {
      const browser = registry.resolve(event.sender)
      void browser.inlineWriter.generate(req).then((res) => {
        if (!event.sender.isDestroyed()) {
          event.sender.send(IPC.PAGE_GHOST_WRITER_RESULT, {
            requestId: req.requestId,
            text: res.text,
            error: res.error
          })
        }
      })
    }
  )
  ipcMain.on(
    IPC.PAGE_GHOST_WRITER_SMART_FILL,
    (event, payload?: { requestId?: string; customContext?: string }) => {
      const browser = registry.resolve(event.sender)
      const tabId = browser.findTabIdByWebContents(event.sender) ?? undefined
      void browser.inlineWriter
        .smartFillActiveForm({ tabId, customContext: payload?.customContext })
        .then((res) => {
          if (!event.sender.isDestroyed()) {
            event.sender.send(IPC.PAGE_GHOST_WRITER_RESULT, {
              requestId: payload?.requestId || 'smart-fill',
              text: '',
              smartFillMessage: res.message,
              filledCount: res.filledCount
            })
          }
        })
        .catch((err) => {
          if (!event.sender.isDestroyed()) {
            event.sender.send(IPC.PAGE_GHOST_WRITER_RESULT, {
              requestId: payload?.requestId || 'smart-fill',
              text: '',
              error: err instanceof Error ? err.message : String(err)
            })
          }
        })
    }
  )

  // 6. Video / Podcast AI Subtitle Digest & Timestamp Seek
  ipcMain.handle(IPC.VIDEO_DIGEST_RUN, (e, tabId?: string) =>
    registry.resolve(e.sender).videoDigest.digestActiveVideo(tabId)
  )
  ipcMain.handle(IPC.VIDEO_DIGEST_ASK, (e, question: string, tabId?: string) =>
    registry.resolve(e.sender).videoDigest.askQuestion(question, tabId)
  )
  ipcMain.handle(IPC.VIDEO_SEEK, (e, seconds: number, tabId?: string) =>
    registry.resolve(e.sender).videoDigest.seekVideo(seconds, tabId)
  )

  // 7. AI Page Vibe-Mods (Persistent Per-Domain Enhancers)
  ipcMain.handle(IPC.PAGE_MOD_LIST, (e, domain?: string) =>
    registry.resolve(e.sender).pageMods.list(domain)
  )
  ipcMain.handle(IPC.PAGE_MOD_GENERATE, (e, prompt: string, tabId?: string) =>
    registry.resolve(e.sender).pageMods.generateMod(prompt, tabId)
  )
  ipcMain.handle(IPC.PAGE_MOD_TOGGLE, (e, modId: string) =>
    registry.resolve(e.sender).pageMods.toggleMod(modId)
  )
  ipcMain.handle(IPC.PAGE_MOD_DELETE, (e, modId: string) =>
    registry.resolve(e.sender).pageMods.deleteMod(modId)
  )

  // 8. Proactive Semantic Memory Recall
  ipcMain.handle(IPC.MEMORY_RECALL_GET, (e, tabId?: string) =>
    registry.resolve(e.sender).getMemoryRecall(tabId)
  )
}
