import { create } from 'zustand'
import { reconcileWindow } from './reconcile-window'
import {
  DEFAULT_SETTINGS,
  type AppUpdateState,
  type AutopilotStepEvent,
  type BookmarkItem,
  type BrowserStateSnapshot,
  type ChatMessage,
  type ChatStreamEvent,
  type ClipNoteItem,
  type DownloadItemInfo,
  type LayoutMode,
  type LucentSettings,
  type SelectionActionEvent,
  type SelectionPayload,
  type TabInfo,
  type ThemeId,
  type TriBrainModelId
} from '@shared/types'
import { applyThemeVars, SPACE_THEMES } from '@renderer/styles/themes'

export interface ToastItem {
  id: string
  message: string
  tone?: 'info' | 'success' | 'warn'
}

interface BrowserStoreState {
  browser: BrowserStateSnapshot
  settings: LucentSettings
  bookmarks: BookmarkItem[]
  downloads: DownloadItemInfo[]
  selectedFileId: string
  selectFile: (id: string) => void
  notes: ClipNoteItem[]
  updateState: AppUpdateState | null
  sidebarTab: 'ai' | 'tasks' | 'tools' | 'notes'
  autopilotSteps: AutopilotStepEvent[]
  autopilotRunning: boolean
  activeAutopilotRunId: string | null
  messages: ChatMessage[]
  activeRequestId: string | null
  activeRequestSpaceId: string | null
  modelPreference: TriBrainModelId
  pinnedContextTabIds: string[]
  attachCurrentTab: boolean
  includeScreenshot: boolean
  includeXRay: boolean
  pendingSelection: SelectionPayload | null
  omniboxFocusTick: number
  altCycleTick: number
  altReleaseTick: number
  toasts: ToastItem[]

  setBrowserState: (next: BrowserStateSnapshot) => void
  setSettings: (next: LucentSettings) => void
  setBookmarks: (items: BookmarkItem[]) => void
  setDownloads: (items: DownloadItemInfo[]) => void
  setNotes: (items: ClipNoteItem[]) => void
  setUpdateState: (next: AppUpdateState) => void
  setSidebarTab: (tab: 'ai' | 'tasks' | 'tools' | 'notes') => void
  handleAutopilotEvent: (ev: AutopilotStepEvent) => void
  startAutopilot: (goal: string, tabId?: string) => Promise<void>
  stopAutopilot: () => Promise<void>
  clearAutopilot: () => void
  compareTabsWithAi: (tabs: TabInfo[]) => Promise<void>
  switchTheme: (theme: ThemeId) => Promise<void>
  switchLayout: (mode: LayoutMode) => Promise<void>
  setOverviewModeOptimistic: (mode: BrowserStateSnapshot['overviewMode']) => void
  toggleTabGroupCollapsedOptimistic: (groupId: string) => void
  setModelPreference: (m: TriBrainModelId) => void
  toggleAttachCurrentTab: () => void
  togglePinnedContextTab: (tabId: string) => void
  clearPinnedContextTabs: () => void
  setIncludeScreenshot: (v: boolean) => void
  setIncludeXRay: (v: boolean) => void
  setPendingSelection: (sel: SelectionPayload | null) => void
  triggerOmniboxFocus: () => void
  bumpAltCycle: () => void
  bumpAltRelease: () => void
  pushToast: (message: string, tone?: ToastItem['tone']) => void
  dismissToast: (id: string) => void

  sendMessage: (
    prompt: string,
    opts?: {
      forceScreenshot?: boolean
      forceXRay?: boolean
      selectionOverride?: SelectionPayload | null
    }
  ) => Promise<void>
  handleStreamEvent: (ev: ChatStreamEvent) => void
  handleSelectionAction: (ev: SelectionActionEvent) => void
  stopStreaming: () => Promise<void>
  clearChat: () => void
}

function makeId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
}

// Frame-coalesced AI stream buffer: batches rapid token chunks into <= 1 React commit per frame
const pendingStreamText = new Map<string, { content: string; reasoning: string }>()
let streamFlushHandle: number | ReturnType<typeof setTimeout> | null = null
let streamFlushUsingRaf = false

function cancelScheduledStreamFlush(): void {
  if (streamFlushHandle === null) return
  if (streamFlushUsingRaf && typeof cancelAnimationFrame === 'function') {
    cancelAnimationFrame(streamFlushHandle as number)
  } else {
    clearTimeout(streamFlushHandle as ReturnType<typeof setTimeout>)
  }
  streamFlushHandle = null
  streamFlushUsingRaf = false
}

export const useBrowserStore = create<BrowserStoreState>((set, get) => ({
  browser: {
    tabs: [],
    tabGroups: [],
    allTabs: [],
    allTabGroups: [],
    spaces: [],
    activeSpaceId: 'space-1',
    overviewMode: 'closed',
    spacesOverviewOpen: false,
    activeTabId: null,
    splitTabId: null,
    splitRatio: 0.5,
    peekUrl: null,
    peekTitle: '',
    peekLoading: false,
    adBlockTotalBlocked: 0,
    vaultLocked: false,
    vaultHasMasterPassword: false,
    isIncognito: false,
    showBookmarksBar: false,
    extensionsCount: 0,
    layoutMode: 'top',
    leftRailCollapsed: false,
    sidebarOpen: false,
    sidebarWidth: 396,
    devtoolsOpen: false,
    devtoolsDock: 'right',
    devtoolsWidth: 472,
    devtoolsHeight: 300,
    devtoolsTab: 'elements',
    isMaximized: false,
    canReopenClosedTab: false,
    activeDownloadsCount: 0
  },
  settings: DEFAULT_SETTINGS,
  bookmarks: [],
  downloads: [],
  selectedFileId: '',
  selectFile: selectedFileId => set({ selectedFileId }),
  notes: [],
  updateState: null,
  sidebarTab: 'ai',
  autopilotSteps: [],
  autopilotRunning: false,
  activeAutopilotRunId: null,
  messages: [],
  activeRequestId: null,
  activeRequestSpaceId: null,
  modelPreference: 'auto',
  pinnedContextTabIds: [],
  attachCurrentTab: true,
  includeScreenshot: false,
  includeXRay: false,
  pendingSelection: null,
  omniboxFocusTick: 0,
  altCycleTick: 0,
  altReleaseTick: 0,
  toasts: [],

  setBrowserState: (incoming) =>
    set((state) => {
      const next = reconcileWindow(state.browser, incoming)
      if (state.pinnedContextTabIds.length === 0) {
        return { browser: next }
      }
      const validIds = new Set(next.tabs.map((t) => t.id))
      const filtered = state.pinnedContextTabIds.filter((id) => validIds.has(id))
      return {
        browser: next,
        pinnedContextTabIds:
          filtered.length === state.pinnedContextTabIds.length
            ? state.pinnedContextTabIds
            : filtered
      }
    }),

  setSettings: (next) => {
    applyThemeVars(next.theme)
    set({
      settings: next,
      modelPreference: next.defaultModel
    })
  },
  setBookmarks: (bookmarks) => set({ bookmarks }),
  setDownloads: (downloads) => set({ downloads }),
  setNotes: (notes) => set({ notes }),
  setUpdateState: (updateState) => set({ updateState }),
  setSidebarTab: (sidebarTab) => set({ sidebarTab }),

  handleAutopilotEvent: (ev) =>
    set((state) => {
      const done = ev.status === 'done' || ev.status === 'error' || ev.status === 'stopped' || ev.status === 'needs-human'
      return {
        autopilotSteps: [...state.autopilotSteps.slice(-24), ev],
        autopilotRunning: done ? false : true,
        activeAutopilotRunId: done ? null : ev.runId
      }
    }),

  startAutopilot: async (goal, tabId) => {
    const clean = goal.trim()
    if (!clean) return
    set({ autopilotSteps: [], autopilotRunning: true, sidebarTab: 'ai' })
    const res = await window.lucent.startAutopilot(clean, tabId)
    set({ activeAutopilotRunId: res.runId })
  },

  stopAutopilot: async () => {
    const runId = get().activeAutopilotRunId ?? undefined
    await window.lucent.stopAutopilot(runId)
    set({ autopilotRunning: false, activeAutopilotRunId: null })
  },

  clearAutopilot: () => set({ autopilotSteps: [], autopilotRunning: false, activeAutopilotRunId: null }),

  compareTabsWithAi: async (targetTabs) => {
    const webTabs = targetTabs.filter((t) => !t.isInternal)
    if (webTabs.length < 2) {
      get().pushToast('请至少勾选 2 个网页标签进行 AI 横向对比', 'warn')
      return
    }
    const ids = webTabs.slice(0, 6).map((t) => t.id)
    set({ pinnedContextTabIds: ids, sidebarTab: 'ai' })
    await window.lucent.setOverviewMode('closed')
    await window.lucent.setSidebar(true)
    const names = webTabs
      .slice(0, 6)
      .map((t, i) => `${i + 1}. ${t.title || t.url}`)
      .join('\n')
    await get().sendMessage(
      `请对以下 ${ids.length} 个网页进行深度横向对比，提炼核心维度（如定位/价格/亮点/短板/关键指标），输出清晰的 Markdown 对比表格，并给出最适合不同需求的推荐结论：\n${names}`
    )
  },

  switchTheme: async (theme) => {
    applyThemeVars(theme)
    const current = get().settings
    const next = { ...current, theme }
    set({ settings: next })
    await window.lucent.saveSettings(next)
    get().pushToast(`主题已切换为「${SPACE_THEMES[theme].name}」`, 'info')
  },

  switchLayout: async (mode) => {
    await window.lucent.setLayoutMode(mode)
    get().pushToast(
      mode === 'top' ? '已切换为「顶部极简栏」布局' : '已切换为「左侧垂直栏」布局',
      'info'
    )
  },

  setOverviewModeOptimistic: (mode) => {
    set((state) => {
      if (state.browser.overviewMode === mode) return state
      return {
        browser: {
          ...state.browser,
          overviewMode: mode,
          spacesOverviewOpen: mode !== 'closed'
        }
      }
    })
    void window.lucent.setOverviewMode(mode)
  },

  toggleTabGroupCollapsedOptimistic: (groupId) => {
    set((state) => {
      let changed = false
      const nextTabGroups = state.browser.tabGroups.map((g) => {
        if (g.id !== groupId) return g
        changed = true
        return { ...g, collapsed: !g.collapsed }
      })
      if (!changed) return state
      const nextAllTabGroups = state.browser.allTabGroups.map((g) =>
        g.id === groupId ? { ...g, collapsed: !g.collapsed } : g
      )
      return {
        browser: {
          ...state.browser,
          tabGroups: nextTabGroups,
          allTabGroups: nextAllTabGroups
        }
      }
    })
    void window.lucent.toggleTabGroupCollapsed(groupId)
  },

  setModelPreference: (modelPreference) => set({ modelPreference }),

  toggleAttachCurrentTab: () => set((s) => ({ attachCurrentTab: !s.attachCurrentTab })),

  togglePinnedContextTab: (tabId) =>
    set((s) => {
      const exists = s.pinnedContextTabIds.includes(tabId)
      return {
        pinnedContextTabIds: exists
          ? s.pinnedContextTabIds.filter((id) => id !== tabId)
          : [...s.pinnedContextTabIds, tabId]
      }
    }),

  clearPinnedContextTabs: () => set({ pinnedContextTabIds: [] }),
  setIncludeScreenshot: (includeScreenshot) => set({ includeScreenshot }),
  setIncludeXRay: (includeXRay) => set({ includeXRay }),
  setPendingSelection: (pendingSelection) => set({ pendingSelection }),
  triggerOmniboxFocus: () => set((s) => ({ omniboxFocusTick: s.omniboxFocusTick + 1 })),
  bumpAltCycle: () => set((s) => ({ altCycleTick: s.altCycleTick + 1 })),
  bumpAltRelease: () => set((s) => ({ altReleaseTick: s.altReleaseTick + 1 })),

  pushToast: (message, tone = 'info') => {
    if (!get().browser.tabs.find(tab => tab.id === get().browser.activeTabId)?.isInternal) {
      window.lucent.showNativeToast(message, tone)
      return
    }
    const id = makeId('toast')
    set((s) => ({ toasts: [...s.toasts.slice(-2), { id, message, tone }] }))
    setTimeout(() => {
      get().dismissToast(id)
    }, 2200)
  },

  dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),

  sendMessage: async (rawPrompt, opts) => {
    const prompt = rawPrompt.trim()
    if (!prompt) return

    const state = get()
    if (state.activeRequestId) {
      await window.lucent.stopChat(state.activeRequestId)
    }

    const activeTab = state.browser.tabs.find((t) => t.id === state.browser.activeTabId)
    const contextTabIdSet = new Set<string>(state.pinnedContextTabIds)
    if (state.attachCurrentTab && activeTab && !activeTab.isInternal) {
      contextTabIdSet.add(activeTab.id)
    }
    const selection =
      opts?.selectionOverride !== undefined ? opts.selectionOverride : state.pendingSelection
    if (selection?.tabId) {
      contextTabIdSet.add(selection.tabId)
    }

    const useScreenshot = opts?.forceScreenshot ?? state.includeScreenshot
    const useXRay = opts?.forceXRay ?? state.includeXRay

    const requestId = makeId('req')
    const userMsg: ChatMessage = {
      id: makeId('usr'),
      role: 'user',
      content: prompt,
      hasScreenshot: useScreenshot,
      hasXRay: useXRay,
      timestamp: Date.now()
    }
    const assistantMsg: ChatMessage = {
      id: requestId,
      role: 'assistant',
      content: '',
      reasoning: '',
      hasScreenshot: useScreenshot,
      hasXRay: useXRay,
      timestamp: Date.now(),
      isStreaming: true
    }

    const historyForApi = [...state.messages, userMsg]
      .filter((m) => !m.error && m.content.trim().length > 0)
      .slice(-12)
      .map((m) => ({ role: m.role, content: m.content }))

    set({
      messages: [...state.messages, userMsg, assistantMsg],
      activeRequestId: requestId,
      activeRequestSpaceId: state.browser.activeSpaceId,
      pendingSelection: null
    })

    await window.lucent.startChat({
      requestId,
      messages: historyForApi,
      modelPreference: state.modelPreference,
      contextTabIds: [...contextTabIdSet],
      includeScreenshot: useScreenshot,
      includeXRay: useXRay,
      selectionContext: selection
        ? {
            text: selection.text,
            contextBefore: selection.contextBefore,
            contextAfter: selection.contextAfter
          }
        : undefined
    })
  },

  handleStreamEvent: (ev) => {
    const flushBufferedDeltas = (): void => {
      cancelScheduledStreamFlush()
      if (pendingStreamText.size === 0) return
      const snapshot = new Map(pendingStreamText)
      pendingStreamText.clear()
      set((state) => {
        let nextMessages: ChatMessage[] | null = null
        for (const [reqId, chunk] of snapshot.entries()) {
          const idx = (nextMessages ?? state.messages).findIndex((m) => m.id === reqId)
          if (idx === -1) continue
          if (!nextMessages) nextMessages = [...state.messages]
          const prev = nextMessages[idx]
          nextMessages[idx] = {
            ...prev,
            content: chunk.content ? prev.content + chunk.content : prev.content,
            reasoning: chunk.reasoning ? (prev.reasoning || '') + chunk.reasoning : prev.reasoning
          }
        }
        return nextMessages ? { messages: nextMessages } : state
      })
    }

    // Batch high-frequency delta / reasoning chunks per animation frame
    if ((ev.type === 'delta' || ev.type === 'reasoning') && ev.content) {
      const existing = pendingStreamText.get(ev.requestId) ?? { content: '', reasoning: '' }
      if (ev.type === 'delta') existing.content += ev.content
      else existing.reasoning += ev.content
      pendingStreamText.set(ev.requestId, existing)

      if (streamFlushHandle === null) {
        if (typeof requestAnimationFrame === 'function') {
          streamFlushUsingRaf = true
          streamFlushHandle = requestAnimationFrame(() => flushBufferedDeltas())
        } else {
          streamFlushUsingRaf = false
          streamFlushHandle = setTimeout(() => flushBufferedDeltas(), 16)
        }
      }
      return
    }

    // Flush any queued text before applying structural events (meta / done / error)
    flushBufferedDeltas()

    set((state) => {
      const idx = state.messages.findIndex((m) => m.id === ev.requestId)
      if (idx === -1) return state

      const nextMessages = [...state.messages]
      const target = { ...nextMessages[idx] }

      if (ev.type === 'meta') {
        target.modelUsed = ev.modelUsed
        target.providerUsed = ev.providerUsed
        target.contextTabs = ev.contextTabs
      } else if (ev.type === 'done') {
        target.isStreaming = false
      } else if (ev.type === 'error') {
        target.isStreaming = false
        target.error = ev.error || '未知请求错误'
      }

      if (ev.type === 'done' && state.activeRequestId === ev.requestId) {
        const originSpace = state.activeRequestSpaceId
        if (originSpace && originSpace !== state.browser.activeSpaceId) {
          void window.lucent.setSpaceAttention(originSpace, true, '需要你处理')
        }
      }

      nextMessages[idx] = target
      return {
        messages: nextMessages,
        activeRequestId:
          ev.type === 'done' || ev.type === 'error'
            ? state.activeRequestId === ev.requestId
              ? null
              : state.activeRequestId
            : state.activeRequestId,
        activeRequestSpaceId:
          ev.type === 'done' || ev.type === 'error'
            ? state.activeRequestId === ev.requestId
              ? null
              : state.activeRequestSpaceId
            : state.activeRequestSpaceId
      }
    })
  },

  handleSelectionAction: (ev) => {
    const { action, payload } = ev
    if (action === 'clip') {
      set({ sidebarTab: 'notes' })
      return
    }
    if (action === 'ask') {
      set({ pendingSelection: payload, sidebarTab: 'ai' })
      return
    }
    set({ sidebarTab: 'ai' })

    const promptMap = {
      explain: `请结合页面上下文，清晰通俗地解释我选中的这段内容：\n\n「${payload.text}」`,
      translate: `请将我选中的这段内容自然准确地翻译成简体中文（若原文已是中文则翻译成地道英文），并保留专业术语：\n\n「${payload.text}」`,
      summarize: `请提炼我选中的这段内容的核心观点与关键结论：\n\n「${payload.text}」`
    }

    void get().sendMessage(promptMap[action], { selectionOverride: payload })
  },

  stopStreaming: async () => {
    const id = get().activeRequestId
    pendingStreamText.clear()
    cancelScheduledStreamFlush()
    if (!id) return
    await window.lucent.stopChat(id)
    set((state) => ({
      activeRequestId: null,
      messages: state.messages.map((m) => (m.id === id ? { ...m, isStreaming: false } : m))
    }))
  },

  clearChat: () => {
    pendingStreamText.clear()
    cancelScheduledStreamFlush()
    set({ messages: [], pendingSelection: null })
  }
}))
