import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion, useIsPresent, useReducedMotionConfig } from 'framer-motion'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import {
  AlertTriangle,
  ArrowUp,
  Bot,
  Brain,
  Camera,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  ExternalLink,
  FileText,
  Layers,
  Pin,
  Plus,
  Radar,
  Search,
  Settings,
  Sparkles,
  Square,
  StickyNote,
  Table2,
  Trash2,
  Wrench,
  X
} from 'lucide-react'
import type {
  ChatMessage,
  MemoryRecallMatch,
  SemanticMemoryItem,
  TriBrainModelId,
  XRayCaptureItem
} from '@shared/types'
import { GlassDropdown, type GlassDropdownOption } from '@renderer/components/GlassDropdown'
import { LucentMark } from '@renderer/components/LucentMark'
import { AiToolsHub, type AiToolKind } from '@renderer/sidebar/AiToolsHub'
import { useBrowserStore } from '@renderer/store/use-browser-store'
import { useShallow } from 'zustand/react/shallow'
import { TaskCenter } from './TaskCenter'
import { FileTaskCenter } from './FileTaskCenter'
import { SPRING_PILL, TRANSITION_SIDEBAR } from '@renderer/styles/motion'

const MODEL_OPTIONS: Array<GlassDropdownOption<TriBrainModelId>> = [
  { value: 'auto', label: '自动三脑路由', hint: '文本 DeepSeek · 视觉 OpenAI', badge: '推荐' },
  { value: 'deepseek-chat', label: 'DeepSeek Chat', hint: '高效总结与对话' },
  { value: 'deepseek-reasoner', label: 'DeepSeek R1', hint: '深度推理思考链' },
  { value: 'openai-chat', label: 'OpenAI 旗舰', hint: '多模态视觉理解' },
  { value: 'openai-fast', label: 'OpenAI Fast', hint: '轻量极速响应' }
]

function IridescentThinkingWave(): React.JSX.Element {
  return (
    <div className="flex items-center gap-2.5 py-2">
      <div className="flex items-center gap-1">
        {[0, 1, 2, 3].map((i) => (
          <motion.span
            key={i}
            animate={{ scaleY: [0.4, 1.4, 0.4], opacity: [0.45, 1, 0.45] }}
            transition={{ duration: 0.9, repeat: Infinity, delay: i * 0.13, ease: 'easeInOut' }}
            style={{
              background:
                i % 2 === 0
                  ? 'linear-gradient(180deg, var(--irid-1), var(--irid-2))'
                  : 'linear-gradient(180deg, var(--irid-3), var(--irid-4))'
            }}
            className="w-[3px] h-4 rounded-full"
          />
        ))}
      </div>
      <span className="text-[12px] text-[var(--text-secondary)]">正在思考...</span>
    </div>
  )
}

const REMARK_PLUGINS = [remarkGfm]

interface ChatMessageRowProps {
  msg: ChatMessage
  isReasoningOpen: boolean
  isCopied: boolean
  onToggleReasoning: (id: string, nextOpen: boolean) => void
  onCopy: (id: string, content: string) => void
  onOpenSettings: () => void
}

const ChatMessageRow = memo(function ChatMessageRow({
  msg,
  isReasoningOpen,
  isCopied,
  onToggleReasoning,
  onCopy,
  onOpenSettings
}: ChatMessageRowProps): React.JSX.Element {
  const isUser = msg.role === 'user'
  const hasReasoning = Boolean(msg.reasoning && msg.reasoning.trim())

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
      className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
    >
      {isUser ? (
        <div className="max-w-[88%] rounded-2xl rounded-tr-sm bg-[var(--bg-active)] border border-[var(--border)] shadow-[var(--shadow-tab)] px-3.5 py-2.5 text-[13px] text-[var(--text-primary)] whitespace-pre-wrap leading-relaxed">
          {msg.content}
        </div>
      ) : (
        <div className="w-full space-y-2">
          <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--text-muted)]">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="px-2 py-0.5 rounded-full bg-[var(--bg-subtle)] text-[var(--text-secondary)] font-medium">
                {msg.modelUsed || 'Lucent AI'}
              </span>
              {msg.contextTabs && msg.contextTabs.length > 0 && (
                <span>· 参考 {msg.contextTabs.length} 页</span>
              )}
            </div>

            {!msg.isStreaming && msg.content && (
              <button
                onClick={() => onCopy(msg.id, msg.content)}
                className="p-1 rounded-full hover:bg-[var(--bg-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                title="复制回答"
              >
                {isCopied ? (
                  <Check className="w-3.5 h-3.5 text-emerald-500" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
              </button>
            )}
          </div>

          {hasReasoning && (
            <div className="rounded-xl bg-[var(--bg-subtle)] overflow-hidden">
              <button
                onClick={() => onToggleReasoning(msg.id, !isReasoningOpen)}
                className="w-full flex items-center gap-1.5 px-3 py-1.5 text-[11.5px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                {isReasoningOpen ? (
                  <ChevronDown className="w-3.5 h-3.5" />
                ) : (
                  <ChevronRight className="w-3.5 h-3.5" />
                )}
                <Brain className="w-3.5 h-3.5" />
                <span>{msg.isStreaming && !msg.content ? '深度推理中...' : '思考过程'}</span>
              </button>
              <AnimatePresence initial={false}>
                {isReasoningOpen && (
                  <motion.div
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: 'auto', opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                    className="overflow-hidden"
                  >
                    <div className="px-3 pb-2.5 pt-2 text-[12px] text-[var(--text-secondary)] whitespace-pre-wrap leading-relaxed border-t border-[var(--border-hairline)] max-h-[200px] overflow-y-auto">
                      {msg.reasoning}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          )}

          {msg.error ? (
            <div className="rounded-xl bg-rose-500/10 border border-rose-500/25 p-3 text-[12.5px] text-rose-600 dark:text-rose-300 space-y-2">
              <div>{msg.error}</div>
              <button
                onClick={onOpenSettings}
                className="px-3 py-1 rounded-full lucent-cta text-[12px] font-medium cursor-pointer"
              >
                前往设置配置 API Key
              </button>
            </div>
          ) : msg.isStreaming && !msg.content && !hasReasoning ? (
            <IridescentThinkingWave />
          ) : (
            <div className="lucent-md">
              <ReactMarkdown remarkPlugins={REMARK_PLUGINS}>{msg.content}</ReactMarkdown>
            </div>
          )}
        </div>
      )}
    </motion.div>
  )
})

export function AiSidebar({ ref }: { ref?: React.Ref<HTMLDivElement> }): React.JSX.Element {
  const present = useIsPresent()
  const reduced = useReducedMotionConfig()
  const browser = useBrowserStore(useShallow(({ browser: b }) => ({
    tabs: b.tabs,
    activeTabId: b.activeTabId,
    sidebarWidth: b.sidebarWidth
  })))
  const tasks = useBrowserStore(s => s.sidebarTab === 'tasks' ? s.browser.aiTasks : undefined)
  const notes = useBrowserStore((s) => s.notes)
  const sidebarTab = useBrowserStore((s) => s.sidebarTab)
  const autopilotSteps = useBrowserStore((s) => s.autopilotSteps)
  const autopilotRunning = useBrowserStore((s) => s.autopilotRunning)
  const messages = useBrowserStore((s) => s.messages)
  const activeRequestId = useBrowserStore((s) => s.activeRequestId)
  const modelPreference = useBrowserStore((s) => s.modelPreference)
  const pinnedContextTabIds = useBrowserStore((s) => s.pinnedContextTabIds)
  const attachCurrentTab = useBrowserStore((s) => s.attachCurrentTab)
  const includeScreenshot = useBrowserStore((s) => s.includeScreenshot)
  const includeXRay = useBrowserStore((s) => s.includeXRay)
  const pendingSelection = useBrowserStore((s) => s.pendingSelection)
  const setSidebarTab = useBrowserStore((s) => s.setSidebarTab)
  const setModelPreference = useBrowserStore((s) => s.setModelPreference)
  const toggleAttachCurrentTab = useBrowserStore((s) => s.toggleAttachCurrentTab)
  const togglePinnedContextTab = useBrowserStore((s) => s.togglePinnedContextTab)
  const setIncludeScreenshot = useBrowserStore((s) => s.setIncludeScreenshot)
  const setIncludeXRay = useBrowserStore((s) => s.setIncludeXRay)
  const setPendingSelection = useBrowserStore((s) => s.setPendingSelection)
  const sendMessage = useBrowserStore((s) => s.sendMessage)
  const stopStreaming = useBrowserStore((s) => s.stopStreaming)
  const clearChat = useBrowserStore((s) => s.clearChat)
  const startAutopilot = useBrowserStore((s) => s.startAutopilot)
  const stopAutopilot = useBrowserStore((s) => s.stopAutopilot)
  const clearAutopilot = useBrowserStore((s) => s.clearAutopilot)
  const pushToast = useBrowserStore((s) => s.pushToast)

  const [input, setInput] = useState('')
  const [autopilotMode, setAutopilotMode] = useState(false)
  const [memoryDrawerOpen, setMemoryDrawerOpen] = useState(false)
  const [memoryQuery, setMemoryQuery] = useState('')
  const [memoryResults, setMemoryResults] = useState<SemanticMemoryItem[]>([])
  const [newNoteTitle, setNewNoteTitle] = useState('')
  const [newNoteContent, setNewNoteContent] = useState('')
  const [composerFocused, setComposerFocused] = useState(false)
  const [tabPickerOpen, setTabPickerOpen] = useState(false)
  const [xRayDrawerOpen, setXRayDrawerOpen] = useState(false)
  const [xRayItems, setXRayItems] = useState<XRayCaptureItem[]>([])
  const [expandedReasoning, setExpandedReasoning] = useState<Record<string, boolean>>({})
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const [isDraggingWidth, setIsDraggingWidth] = useState(false)
  const [initialHubTool, setInitialHubTool] = useState<AiToolKind>('research')
  const [memoryRecallItems, setMemoryRecallItems] = useState<MemoryRecallMatch[]>([])
  const [memoryRecallExpanded, setMemoryRecallExpanded] = useState(false)

  const feedScrollRef = useRef<HTMLDivElement>(null)
  const feedEndRef = useRef<HTMLDivElement>(null)
  const prevMsgCountRef = useRef(0)
  const stickToBottomRef = useRef(true)
  const sidebarPanelRef = useRef<HTMLElement>(null)
  const isResizingRef = useRef(false)
  const sidebarStartXRef = useRef(0)
  const sidebarStartWRef = useRef(0)
  const sidebarRafRef = useRef<number | null>(null)
  const sidebarPendingWRef = useRef<number | null>(null)
  const sidebarLastWRef = useRef<number | null>(null)

  const activeTab = useMemo(
    () => browser.tabs.find((t) => t.id === browser.activeTabId) ?? null,
    [browser.tabs, browser.activeTabId]
  )
  const externalTabs = useMemo(() => browser.tabs.filter((t) => !t.isInternal), [browser.tabs])

  // Smart zero-jank auto-scroll: smooth on new message, instant rAF snap while streaming, respects user scroll-up
  useEffect(() => {
    const el = feedScrollRef.current
    const countChanged = messages.length !== prevMsgCountRef.current
    prevMsgCountRef.current = messages.length
    if (!el) return
    if (countChanged) {
      stickToBottomRef.current = true
      feedEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
      return
    }
    if (stickToBottomRef.current) {
      el.scrollTop = el.scrollHeight
    }
  }, [messages])

  const handleToggleReasoning = useCallback((id: string, nextOpen: boolean) => {
    setExpandedReasoning((prev) => ({ ...prev, [id]: nextOpen }))
  }, [])

  useEffect(() => {
    if (!xRayDrawerOpen || !activeTab || activeTab.isInternal) return
    void window.lucent.getXRayItems(activeTab.id).then(setXRayItems)
  }, [xRayDrawerOpen, activeTab?.id, activeTab?.xRayCount])

  useEffect(() => {
    setMemoryRecallExpanded(false)
    if (!activeTab || activeTab.isInternal) {
      setMemoryRecallItems([])
      return
    }
    void window.lucent.memoryRecallGet(activeTab.id).then(setMemoryRecallItems)
  }, [activeTab?.id, activeTab?.url])

  useEffect(() => {
    return window.lucent.onMemoryRecallUpdated(({ tabId, items }) => {
      if (tabId === browser.activeTabId) {
        setMemoryRecallItems(items)
      }
    })
  }, [browser.activeTabId])

  const applySidebarLiveWidth = (val: number): void => {
    if (sidebarLastWRef.current === val) return
    sidebarLastWRef.current = val
    if (sidebarPanelRef.current) {
      sidebarPanelRef.current.style.width = `${val}px`
    }
    window.lucent.resizeLayoutLive({ target: 'sidebar', width: val })
  }

  const flushSidebarResize = (): void => {
    sidebarRafRef.current = null
    const val = sidebarPendingWRef.current
    if (val === null) return
    sidebarPendingWRef.current = null
    applySidebarLiveWidth(val)
  }

  const handleSidebarPointerDown = (e: React.PointerEvent<HTMLDivElement>): void => {
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    isResizingRef.current = true
    sidebarStartXRef.current = e.clientX
    sidebarStartWRef.current = browser.sidebarWidth
    sidebarLastWRef.current = browser.sidebarWidth
    sidebarPendingWRef.current = null
    setIsDraggingWidth(true)
  }

  const handleSidebarPointerMove = (e: React.PointerEvent<HTMLDivElement>): void => {
    if (!isResizingRef.current) return
    const delta = sidebarStartXRef.current - e.clientX
    const nextW = Math.max(330, Math.min(680, Math.round(sidebarStartWRef.current + delta)))
    if (nextW === sidebarLastWRef.current && sidebarPendingWRef.current === null) return
    sidebarPendingWRef.current = nextW
    if (sidebarRafRef.current === null) {
      sidebarRafRef.current = requestAnimationFrame(flushSidebarResize)
    }
  }

  const handleSidebarPointerUp = (e: React.PointerEvent<HTMLDivElement>): void => {
    if (!isResizingRef.current) return
    isResizingRef.current = false
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId)
    }
    if (sidebarRafRef.current !== null) {
      cancelAnimationFrame(sidebarRafRef.current)
      sidebarRafRef.current = null
    }
    if (sidebarPendingWRef.current !== null) {
      const val = sidebarPendingWRef.current
      sidebarPendingWRef.current = null
      applySidebarLiveWidth(val)
    }
    const finalW = sidebarLastWRef.current
    if (finalW !== null && finalW !== sidebarStartWRef.current) {
      useBrowserStore.setState((s) => ({
        browser: { ...s.browser, sidebarWidth: finalW }
      }))
      void window.lucent.setSidebar(true, finalW)
    }
    setIsDraggingWidth(false)
  }

  const handleSend = async (): Promise<void> => {
    if (!input.trim()) return
    const text = input
    setInput('')
    if (autopilotMode) {
      await startAutopilot(text, activeTab?.id)
      return
    }
    await sendMessage(text)
  }

  useEffect(() => {
    if (!memoryDrawerOpen) return
    const timer = setTimeout(() => {
      void window.lucent.searchSemanticMemory(memoryQuery, 8).then(setMemoryResults)
    }, 120)
    return () => clearTimeout(timer)
  }, [memoryDrawerOpen, memoryQuery])

  const handleCreateNote = async (): Promise<void> => {
    if (!newNoteContent.trim() && !newNoteTitle.trim()) return
    await window.lucent.createNote({
      title: newNoteTitle.trim() || activeTab?.title?.slice(0, 40) || '随手便签',
      content: newNoteContent.trim() || newNoteTitle.trim(),
      sourceUrl: activeTab && !activeTab.isInternal ? activeTab.url : undefined,
      sourceTitle: activeTab && !activeTab.isInternal ? activeTab.title : undefined
    })
    setNewNoteTitle('')
    setNewNoteContent('')
    pushToast('便签已保存', 'success')
  }

  const openSettings = useCallback((): void => {
    const existing = useBrowserStore
      .getState()
      .browser.tabs.find((t) => t.url.startsWith('lucent://settings'))
    if (existing) {
      void window.lucent.switchTab(existing.id)
    } else {
      void window.lucent.createTab('lucent://settings', true)
    }
  }, [])

  const copyMessage = useCallback(
    (id: string, text: string): void => {
      void navigator.clipboard.writeText(text)
      setCopiedId(id)
      pushToast('已复制到剪贴板', 'success')
      setTimeout(() => setCopiedId((cur) => (cur === id ? null : cur)), 1400)
    },
    [pushToast]
  )

  const attachedCount =
    pinnedContextTabIds.length +
    (attachCurrentTab &&
    activeTab &&
    !activeTab.isInternal &&
    !pinnedContextTabIds.includes(activeTab.id)
      ? 1
      : 0)

  const quickPrompts = [
    {
      icon: <FileText className="w-3.5 h-3.5" />,
      label: '总结当前网页要点',
      action: () =>
        void sendMessage('请用清晰的结构化要点总结当前网页的核心内容、关键数据与主要结论。')
    },
    {
      icon: <Layers className="w-3.5 h-3.5" />,
      label: '对比已选多个标签页',
      action: () =>
        void sendMessage(
          '请提取并对比我选中的多个网页之间的核心差异、优缺点，并整理成 Markdown 对比表格。'
        )
    },
    {
      icon: <Radar className="w-3.5 h-3.5" />,
      label: '透视解析页面 JSON',
      action: async () => {
        if (activeTab && !activeTab.isInternal && !activeTab.xRayEnabled) {
          await window.lucent.toggleXRay(activeTab.id, true)
        }
        setIncludeXRay(true)
        await sendMessage(
          '请分析当前页面通过 Network X-Ray 捕获的 JSON 接口数据，提取其中最有价值的结构化信息并整理成表格。',
          { forceXRay: true }
        )
      }
    },
    {
      icon: <Camera className="w-3.5 h-3.5" />,
      label: '截屏视觉读图分析',
      action: () =>
        void sendMessage(
          '请结合当前网页截屏画面，解读页面展示的图表、布局或关键视觉信息。',
          { forceScreenshot: true }
        )
    },
    {
      icon: <Search className="w-3.5 h-3.5" />,
      label: '深度调研报告',
      action: () => {
        setInitialHubTool('research')
        setSidebarTab('tools')
      }
    },
    {
      icon: <Table2 className="w-3.5 h-3.5" />,
      label: '抽取表格导 Excel',
      action: () => {
        setInitialHubTool('extract')
        setSidebarTab('tools')
      }
    }
  ]

  return (
    <motion.div
      ref={ref}
      inert={!present}
      initial={reduced ? false : { opacity: 0, x: 16 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: reduced ? 0 : 16, transition: { duration: reduced ? 0 : 0.15, ease: 'easeIn' } }}
      transition={reduced ? { duration: 0 } : TRANSITION_SIDEBAR}
      className="h-full flex items-stretch shrink-0"
    >
      {/* Exposed 12px Gutter Drag-Resize Bar for AI Sidebar */}
      <div
        onPointerDown={handleSidebarPointerDown}
        onPointerMove={handleSidebarPointerMove}
        onPointerUp={handleSidebarPointerUp}
        onPointerCancel={handleSidebarPointerUp}
        onDoubleClick={() => void window.lucent.setSidebar(true, 410)}
        title="左右拖动调整 AI 侧边栏宽度（双击恢复默认）"
        className="group w-[12px] h-full cursor-col-resize z-30 flex items-center justify-center shrink-0 touch-none"
      >
        <div
          className={`rounded-full transition-[height,background-color,box-shadow] duration-150 ${
            isDraggingWidth
              ? 'w-[4px] h-28 bg-[var(--tint)] shadow-[0_0_12px_var(--tint)]'
              : 'w-[4px] h-14 bg-[var(--text-muted)]/45 ring-1 ring-white/40 group-hover:h-24 group-hover:bg-[var(--tint)] group-hover:ring-transparent'
          }`}
        />
      </div>

      <aside
        ref={sidebarPanelRef}
        style={{
          width: `${browser.sidebarWidth}px`,
          contain: 'layout style',
          willChange: isDraggingWidth ? 'width' : undefined
        }}
        data-part="assistant" className="ai-panel relative h-full rounded-[22px] liquid-glass-sheet flex flex-col shrink-0 overflow-hidden select-text"
      >

      {/* Header Row 1: Mode Switcher + Clean Utility Controls (Zero Wrap!) */}
      <div className="relative z-30 px-3.5 py-2.5 border-b border-[var(--border-hairline)] flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 shrink-0">
          <LucentMark size={19} thinking={Boolean(activeRequestId || autopilotRunning)} />
          <div className="p-0.5 rounded-full bg-[var(--bg-subtle)] border border-[var(--border-hairline)] flex items-center gap-0.5 shrink-0">
            <button
              type="button"
              onClick={() => setSidebarTab('ai')}
              className="relative h-6 px-2.5 rounded-full text-[11.5px] font-medium flex items-center gap-1 whitespace-nowrap shrink-0 transition cursor-pointer"
            >
              {sidebarTab === 'ai' && (
                <motion.span
                  layoutId="aiSidebarHeaderTab"
                  transition={SPRING_PILL}
                  style={{ borderRadius: 9999 }}
                  className="absolute inset-0 rounded-full bg-[var(--bg-active)] shadow-[var(--shadow-tab)]"
                />
              )}
              <Sparkles className="w-3 h-3 relative z-10 text-[var(--text-primary)]" />
              <span
                className={`relative z-10 ${
                  sidebarTab === 'ai' ? 'text-[var(--text-primary)]' : 'text-[var(--text-secondary)]'
                }`}
              >
                对话
              </span>
            </button>
            <button
              type="button"
              onClick={() => setSidebarTab('tasks')}
              className="relative h-6 px-2.5 rounded-full text-[11.5px] font-medium flex items-center gap-1 whitespace-nowrap shrink-0 transition cursor-pointer"
            >
              {['tools', 'tasks'].includes(sidebarTab) && (
                <motion.span
                  layoutId="aiSidebarHeaderTab"
                  transition={SPRING_PILL}
                  style={{ borderRadius: 9999 }}
                  className="absolute inset-0 rounded-full bg-[var(--bg-active)] shadow-[var(--shadow-tab)]"
                />
              )}
              <Wrench className="w-3 h-3 relative z-10 text-[var(--text-primary)]" />
              <span
                className={`relative z-10 ${
                  ['tools', 'tasks'].includes(sidebarTab)
                    ? 'text-[var(--text-primary)]'
                    : 'text-[var(--text-secondary)]'
                }`}
              >
                任务
              </span>
            </button>
            <button
              type="button"
              onClick={() => setSidebarTab('notes')}
              className="relative h-6 px-2.5 rounded-full text-[11.5px] font-medium flex items-center gap-1 whitespace-nowrap shrink-0 transition cursor-pointer"
            >
              {sidebarTab === 'notes' && (
                <motion.span
                  layoutId="aiSidebarHeaderTab"
                  transition={SPRING_PILL}
                  style={{ borderRadius: 9999 }}
                  className="absolute inset-0 rounded-full bg-[var(--bg-active)] shadow-[var(--shadow-tab)]"
                />
              )}
              <StickyNote className="w-3 h-3 relative z-10 text-[var(--text-primary)]" />
              <span
                className={`relative z-10 ${
                  sidebarTab === 'notes'
                    ? 'text-[var(--text-primary)]'
                    : 'text-[var(--text-secondary)]'
                }`}
              >
                资料
              </span>
            </button>
          </div>
        </div>

        <div className="flex items-center gap-0.5 shrink-0">
          <button
            onClick={() => {
              clearChat()
              clearAutopilot()
              pushToast('已开启新对话', 'info')
            }}
            title="清空对话与执行日志"
            className="w-7 h-7 rounded-full flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={openSettings}
            title="模型与 API 设置"
            className="w-7 h-7 rounded-full flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition cursor-pointer"
          >
            <Settings className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => void window.lucent.setSidebar(false)}
            title="收起 AI 浮窗 (Ctrl+B)"
            className="w-7 h-7 rounded-full flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {sidebarTab === 'tasks' ? (
        <FileTaskCenter>
          <TaskCenter tasks={tasks ?? []} onTools={(tool) => {
            setInitialHubTool(tool)
            setSidebarTab('tools')
          }} />
        </FileTaskCenter>
      ) : sidebarTab === 'tools' ? (
        <button onClick={() => setSidebarTab('tasks')} className="text-left px-4 pt-2 text-xs text-[var(--tint)] cursor-pointer">
          ← 返回任务记录
        </button>
      ) : null}
      <div className={sidebarTab === 'tools' ? 'flex flex-1 min-h-0 flex-col' : 'hidden'}>
        <AiToolsHub activeTab={activeTab} initialTool={initialHubTool} onToast={pushToast} />
      </div>
      {sidebarTab === 'tasks' || sidebarTab === 'tools' ? null : sidebarTab === 'notes' ? (
        <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
          <div className="p-3 border-b border-[var(--border-hairline)] space-y-2 bg-[var(--bg-subtle)]">
            <div className="text-xs font-medium text-[var(--text-secondary)]">便签 · 提取表格 · 研究报告</div>
            <input
              value={newNoteTitle}
              onChange={(e) => setNewNoteTitle(e.target.value)}
              placeholder="便签标题（可选）..."
              className="w-full h-8 px-2.5 rounded-xl bg-[var(--bg-active)] border border-[var(--border-hairline)] text-[12.5px] font-medium text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none"
            />
            <textarea
              value={newNoteContent}
              onChange={(e) => setNewNoteContent(e.target.value)}
              rows={2}
              placeholder="写下灵感、待办，或在网页划词点击「剪藏」自动沉淀..."
              className="w-full p-2.5 rounded-xl bg-[var(--bg-active)] border border-[var(--border-hairline)] text-[12px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none resize-none"
            />
            <div className="flex items-center justify-between">
              <span className="text-[10.5px] text-[var(--text-muted)]">
                支持 Markdown · 自动关联当前来源页
              </span>
              <button
                type="button"
                onClick={() => void handleCreateNote()}
                className="h-7 px-3 rounded-full lucent-cta text-[11.5px] font-medium flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3 h-3" />
                <span>保存便签</span>
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
            {notes.length === 0 ? (
              <div className="py-16 text-center space-y-1.5 text-[var(--text-muted)]">
                <StickyNote className="w-8 h-8 mx-auto opacity-30" />
                <div className="text-[13px] font-medium text-[var(--text-secondary)]">
                  暂无便签或网页剪藏
                </div>
                <div className="text-[11.5px]">
                  在任意网页选中文字点击「剪藏」，即可一键保存带出处的笔记卡片
                </div>
              </div>
            ) : (
              notes.map((note) => (
                <div
                  key={note.id}
                  className="p-3 rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-[12.5px] font-semibold text-[var(--text-primary)] truncate flex items-center gap-1.5">
                      {note.pinned && <Pin className="w-3 h-3 text-[var(--tint)] shrink-0" />}
                      <span className="truncate">{note.title}</span>
                    </div>
                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          void window.lucent.updateNote(note.id, { pinned: !note.pinned })
                        }
                        title={note.pinned ? '取消置顶' : '置顶便签'}
                        className="w-6 h-6 rounded-full hover:bg-[var(--bg-hover)] text-[var(--text-muted)] hover:text-[var(--tint)] flex items-center justify-center cursor-pointer"
                      >
                        <Pin className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => copyMessage(note.id, `${note.title}\n\n${note.content}`)}
                        title="复制 Markdown"
                        className="w-6 h-6 rounded-full hover:bg-[var(--bg-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)] flex items-center justify-center cursor-pointer"
                      >
                        <Copy className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void window.lucent.deleteNote(note.id)}
                        title="删除便签"
                        className="w-6 h-6 rounded-full hover:bg-rose-500/15 text-[var(--text-muted)] hover:text-rose-500 flex items-center justify-center cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                  <div className="text-[12px] text-[var(--text-secondary)] whitespace-pre-wrap leading-relaxed">
                    {note.content}
                  </div>
                  {note.sourceUrl && (
                    <button
                      type="button"
                      onClick={() => void window.lucent.createTab(note.sourceUrl!, true)}
                      className="inline-flex items-center gap-1 text-[10.5px] text-[var(--tint)] hover:underline max-w-full truncate cursor-pointer"
                    >
                      <ExternalLink className="w-2.5 h-2.5 shrink-0" />
                      <span className="truncate">{note.sourceTitle || note.sourceUrl}</span>
                    </button>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      ) : (
        <>

      {/* Unified Two-Tier Brain & Context Bar (Balanced, Zero Orphan Wrap) */}
      <div className="relative z-20 px-3.5 py-2.5 border-b border-[var(--border-hairline)] space-y-2">
        {/* Tier 1: Model Router + Execution & Memory Capabilities */}
        <div className="flex items-center justify-between gap-2">
          <GlassDropdown
            value={modelPreference}
            options={MODEL_OPTIONS}
            onChange={setModelPreference}
          />

          <div className="flex items-center gap-1 shrink-0">
            <button
              onClick={() => setAutopilotMode((v) => !v)}
              title="开启 AI 自主网页执行（自动点击、填表、滚动，遇登录/审批自动点亮「需要你处理」提醒）"
              style={
                autopilotMode
                  ? {
                      backgroundColor: 'var(--tint-soft)',
                      borderColor: 'var(--tint-border)',
                      color: 'var(--tint)'
                    }
                  : undefined
              }
              className={`h-7 px-2.5 rounded-full text-[11px] font-medium border flex items-center gap-1 whitespace-nowrap transition cursor-pointer ${
                autopilotMode
                  ? ''
                  : 'bg-[var(--bg-subtle)] border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Bot className="w-3 h-3 shrink-0" />
              <span>自主执行</span>
            </button>

            <button
              onClick={() => setMemoryDrawerOpen((v) => !v)}
              title="检索本地离线语义历史记忆库"
              className={`h-7 px-2.5 rounded-full text-[11px] font-medium border flex items-center gap-1 whitespace-nowrap transition cursor-pointer ${
                memoryDrawerOpen
                  ? 'bg-[var(--bg-active)] border-[var(--border)] text-[var(--text-primary)]'
                  : 'bg-[var(--bg-subtle)] border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Brain className="w-3 h-3 shrink-0" />
              <span>记忆</span>
            </button>
          </div>
        </div>

        {/* Tier 2: Active Page Context Attachments (Single Clean Line) */}
        <div className="flex items-center gap-1.5">
          <button
            onClick={() => setTabPickerOpen((v) => !v)}
            className={`h-7 px-2.5 rounded-full text-[11px] font-medium border flex items-center gap-1 whitespace-nowrap transition cursor-pointer ${
              attachedCount > 0
                ? 'bg-[var(--bg-active)] border-[var(--border)] text-[var(--text-primary)] shadow-[var(--shadow-tab)]'
                : 'bg-[var(--bg-subtle)] border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Layers className="w-3 h-3 shrink-0" />
            <span>{attachedCount > 0 ? `@${attachedCount} 页` : '附网页'}</span>
            <ChevronDown className="w-3 h-3 opacity-60 shrink-0" />
          </button>

          <button
            onClick={() => setIncludeScreenshot(!includeScreenshot)}
            style={
              includeScreenshot
                ? {
                    backgroundColor: 'var(--tint-soft)',
                    borderColor: 'var(--tint-border)',
                    color: 'var(--tint)'
                  }
                : undefined
            }
            className={`h-7 px-2.5 rounded-full text-[11px] font-medium border flex items-center gap-1 whitespace-nowrap transition cursor-pointer ${
              includeScreenshot
                ? ''
                : 'bg-[var(--bg-subtle)] border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Camera className="w-3 h-3 shrink-0" />
            <span>视觉</span>
          </button>

          <button
            onClick={() => {
              if (!includeXRay && activeTab && !activeTab.isInternal && !activeTab.xRayEnabled) {
                void window.lucent.toggleXRay(activeTab.id, true)
              }
              setIncludeXRay(!includeXRay)
            }}
            style={
              includeXRay
                ? {
                    backgroundColor: 'var(--tint-soft)',
                    borderColor: 'var(--tint-border)',
                    color: 'var(--tint)'
                  }
                : undefined
            }
            className={`h-7 px-2.5 rounded-full text-[11px] font-medium border flex items-center gap-1 whitespace-nowrap transition cursor-pointer ${
              includeXRay
                ? ''
                : 'bg-[var(--bg-subtle)] border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Radar className="w-3 h-3 shrink-0" />
            <span>X-Ray</span>
            {activeTab && activeTab.xRayCount > 0 && (
              <span className="text-[10px] font-semibold">({activeTab.xRayCount})</span>
            )}
          </button>

          {activeTab && activeTab.xRayCount > 0 && (
            <button
              onClick={() => setXRayDrawerOpen((v) => !v)}
              className="ml-auto text-[11px] font-medium text-[var(--tint)] hover:underline whitespace-nowrap cursor-pointer"
            >
              {xRayDrawerOpen ? '收起' : '看抓包'}
            </button>
          )}
        </div>

        <AnimatePresence>
          {tabPickerOpen && (
            <motion.div
              initial={{ opacity: 0, y: -6, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -4, scale: 0.97 }}
              transition={{ type: 'spring', stiffness: 500, damping: 34 }}
              className="absolute left-3 right-3 top-full mt-1.5 z-40 rounded-2xl liquid-glass-strong p-2 space-y-1"
            >
              <button
                type="button"
                onClick={toggleAttachCurrentTab}
                className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl hover:bg-[var(--bg-hover)] text-[12px] text-[var(--text-primary)] cursor-pointer transition"
              >
                <span className="font-medium">自动跟随当前活跃网页</span>
                <span
                  className={`w-4 h-4 rounded-md border flex items-center justify-center transition ${
                    attachCurrentTab
                      ? 'bg-[var(--accent)] border-transparent text-[var(--accent-fg)]'
                      : 'border-[var(--border-hairline)]'
                  }`}
                >
                  {attachCurrentTab && <Check className="w-3 h-3 stroke-[3]" />}
                </span>
              </button>
              <div className="border-t border-[var(--border-hairline)] my-1" />
              {externalTabs.length === 0 ? (
                <div className="px-2.5 py-2 text-[12px] text-[var(--text-muted)]">
                  暂无打开的外部网页
                </div>
              ) : (
                <div className="max-h-[180px] overflow-y-auto space-y-0.5">
                  {externalTabs.map((t) => {
                    const checked = pinnedContextTabIds.includes(t.id)
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => togglePinnedContextTab(t.id)}
                        className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl hover:bg-[var(--bg-hover)] text-[12px] text-[var(--text-primary)] cursor-pointer transition"
                      >
                        <span className="truncate flex-1 text-left">{t.title || t.url}</span>
                        <span
                          className={`w-4 h-4 rounded-md border flex items-center justify-center shrink-0 transition ${
                            checked
                              ? 'bg-[var(--accent)] border-transparent text-[var(--accent-fg)]'
                              : 'border-[var(--border-hairline)]'
                          }`}
                        >
                          {checked && <Check className="w-3 h-3 stroke-[3]" />}
                        </span>
                      </button>
                    )
                  })}
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Local Semantic Memory Quick Recall Drawer */}
      <AnimatePresence>
        {memoryDrawerOpen && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            className="overflow-hidden border-b border-[var(--border-hairline)] bg-[var(--bg-subtle)]"
          >
            <div className="p-3 space-y-2">
              <div className="h-8 px-2.5 rounded-full bg-[var(--bg-active)] border border-[var(--border-hairline)] flex items-center gap-2">
                <Search className="w-3.5 h-3.5 text-[var(--text-muted)]" />
                <input
                  value={memoryQuery}
                  onChange={(e) => setMemoryQuery(e.target.value)}
                  placeholder="搜索本机语义记忆（忘掉标题也能搜）..."
                  className="flex-1 bg-transparent text-[12px] text-[var(--text-primary)] outline-none"
                />
              </div>
              <div className="max-h-[160px] overflow-y-auto space-y-1">
                {memoryResults.length === 0 ? (
                  <div className="py-3 text-center text-[11px] text-[var(--text-muted)]">
                    暂无匹配的本地语义记忆
                  </div>
                ) : (
                  memoryResults.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => void window.lucent.createTab(m.url, true)}
                      className="w-full p-2 rounded-xl bg-[var(--bg-active)] hover:bg-[var(--bg-hover)] text-left transition cursor-pointer space-y-0.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11.5px] font-medium text-[var(--text-primary)] truncate">
                          {m.title}
                        </span>
                        {typeof m.score === 'number' && (
                          <span className="text-[10px] text-[var(--tint)] font-semibold shrink-0">
                            {m.score}%
                          </span>
                        )}
                      </div>
                      <div className="text-[10.5px] text-[var(--text-muted)] line-clamp-1">
                        {m.snippet}
                      </div>
                    </button>
                  ))
                )}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Proactive Semantic Memory Recall Strip */}
      {memoryRecallItems.length > 0 && (
        <div className="mx-3.5 mt-2 rounded-2xl bg-[var(--tint-soft)]/70 border border-[var(--tint-border)] overflow-hidden">
          <button
            type="button"
            onClick={() => setMemoryRecallExpanded((v) => !v)}
            className="w-full px-3 py-1.5 flex items-center justify-between gap-2 text-[11px] font-medium text-[var(--tint)] cursor-pointer"
          >
            <span className="flex items-center gap-1.5 truncate">
              <Brain className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">
                记忆联想 · 你之前看过 {memoryRecallItems.length} 篇高度相关内容
              </span>
            </span>
            {memoryRecallExpanded ? (
              <ChevronDown className="w-3.5 h-3.5 shrink-0" />
            ) : (
              <ChevronRight className="w-3.5 h-3.5 shrink-0" />
            )}
          </button>
          {memoryRecallExpanded && (
            <div className="px-2.5 pb-2 space-y-1">
              {memoryRecallItems.map((m) => (
                <div
                  key={m.id}
                  className="px-2 py-1.5 rounded-xl bg-[var(--bg-active)]/85 flex items-center justify-between gap-2"
                >
                  <button
                    type="button"
                    onClick={() => void window.lucent.createTab(m.url, true)}
                    className="min-w-0 text-left flex-1 cursor-pointer"
                  >
                    <div className="text-[11.5px] font-medium text-[var(--text-primary)] hover:text-[var(--tint)] truncate">
                      {m.title}
                    </div>
                    <div className="text-[10px] text-[var(--text-muted)] truncate">{m.snippet}</div>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void sendMessage(
                        `请结合我之前看过的历史页面「${m.title}」（摘要：${m.snippet}）与当前页面做关联对比分析。`
                      )
                    }
                    className="px-2 py-0.5 rounded-full bg-[var(--tint-soft)] text-[var(--tint)] text-[10px] font-medium shrink-0 cursor-pointer"
                  >
                    对比
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Autopilot Live Execution Trace */}
      {autopilotSteps.length > 0 && (
        <div className="mx-3.5 mt-2.5 p-2.5 rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] space-y-1.5 max-h-[190px] overflow-y-auto">
          <div className="flex items-center justify-between text-[11px] font-semibold text-[var(--text-primary)]">
            <span className="flex items-center gap-1.5">
              <Bot className="w-3.5 h-3.5 text-[var(--tint)]" />
              <span>Autopilot 网页执行日志</span>
            </span>
            <div className="flex items-center gap-2">
              {!autopilotRunning && (
                <button
                  type="button"
                  onClick={async () => {
                    const saved = await window.lucent.workflowSaveLastAutopilot()
                    if (saved) {
                      setInitialHubTool('workflow')
                      setSidebarTab('tools')
                    } else {
                      pushToast('本次任务未产生可保存的网页交互步骤', 'info')
                    }
                  }}
                  className="text-[10.5px] text-[var(--tint)] hover:underline cursor-pointer"
                >
                  存为技能宏
                </button>
              )}
              <button
                type="button"
                onClick={clearAutopilot}
                className="text-[10.5px] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                清空
              </button>
            </div>
          </div>
          {autopilotSteps.map((st, idx) => (
            <div
              key={`${st.runId}-${idx}`}
              className={`px-2.5 py-1.5 rounded-xl text-[11.5px] leading-snug flex items-start gap-1.5 ${
                st.status === 'needs-human'
                  ? 'bg-amber-400/20 border border-amber-400/45 text-amber-800 dark:text-amber-200 font-medium'
                  : st.status === 'error'
                    ? 'bg-rose-500/12 text-rose-600 dark:text-rose-300'
                    : st.status === 'done'
                      ? 'bg-emerald-500/14 text-emerald-700 dark:text-emerald-300'
                      : 'bg-[var(--bg-active)] text-[var(--text-secondary)]'
              }`}
            >
              {st.status === 'needs-human' && (
                <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-500" />
              )}
              <span>
                {st.step > 0 ? `[#${st.step}] ` : ''}
                {st.detail}
              </span>
            </div>
          ))}
        </div>
      )}

      {/* X-Ray JSON Drawer */}
      <AnimatePresence>
        {xRayDrawerOpen && activeTab && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            className="overflow-hidden border-b border-[var(--border-hairline)] bg-[var(--bg-subtle)]"
          >
            <div className="max-h-[180px] overflow-y-auto px-3.5 py-2.5 space-y-1.5">
              <div className="flex items-center justify-between text-[11px] text-[var(--text-secondary)]">
                <span>已捕获 {xRayItems.length} 条 JSON</span>
                <button
                  onClick={() => {
                    void window.lucent.clearXRay(activeTab.id)
                    setXRayItems([])
                  }}
                  className="hover:text-rose-500 cursor-pointer"
                >
                  清空
                </button>
              </div>
              {[...xRayItems].reverse().map((item) => (
                <div
                  key={item.id}
                  className="p-2 rounded-xl bg-[var(--bg-active)] text-[11px] space-y-0.5"
                >
                  <div className="flex items-center justify-between gap-2 text-[var(--text-primary)] font-mono">
                    <span className="truncate">{item.url}</span>
                    <span className="shrink-0 text-[var(--text-muted)]">
                      {(item.size / 1024).toFixed(1)}KB
                    </span>
                  </div>
                  <div className="text-[var(--text-muted)] font-mono truncate">{item.preview}</div>
                </div>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Message Feed */}
      <div
        ref={feedScrollRef}
        onScroll={(e) => {
          const el = e.currentTarget
          stickToBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 96
        }}
        className="flex-1 overflow-y-auto px-4 py-4 space-y-5 min-h-0"
      >
        {messages.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center px-2">
            <LucentMark size={38} className="mb-3" />
            <h3 className="text-[16px] font-semibold text-[var(--text-primary)] tracking-tight">
              随时为你解读网页
            </h3>
            <p className="text-[12.5px] text-[var(--text-secondary)] mt-1 mb-6 max-w-[240px] leading-relaxed">
              支持当前页摘要、跨页对比、划词即问与 X-Ray 透视。
            </p>

            <div className="ai-actions flex flex-wrap justify-center gap-2">
              {quickPrompts.map((item) => (
                <motion.button
                  key={item.label}
                  whileHover={{ y: -2, scale: 1.02 }}
                  whileTap={{ scale: 0.96 }}
                  onClick={() => void item.action()}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-full liquid-glass-tile text-[12px] font-medium text-[var(--text-primary)] cursor-pointer"
                >
                  {item.icon}
                  <span>{item.label}</span>
                </motion.button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((msg) => (
            <ChatMessageRow
              key={msg.id}
              msg={msg}
              isReasoningOpen={Boolean(expandedReasoning[msg.id] ?? msg.isStreaming)}
              isCopied={copiedId === msg.id}
              onToggleReasoning={handleToggleReasoning}
              onCopy={copyMessage}
              onOpenSettings={openSettings}
            />
          ))
        )}
        <div ref={feedEndRef} />
      </div>

      {/* Pending Selection Quote */}
      <AnimatePresence>
        {pendingSelection && (
          <motion.div
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 6 }}
            className="mx-3.5 mb-2 px-3 py-2 rounded-xl bg-[var(--bg-active)] border border-[var(--border)] flex items-start gap-2"
          >
            <div className="flex-1 min-w-0">
              <div className="text-[11px] text-[var(--text-secondary)] font-medium">已引用划词</div>
              <div className="text-[12px] text-[var(--text-primary)] truncate">
                {pendingSelection.text}
              </div>
            </div>
            <button
              onClick={() => setPendingSelection(null)}
              className="text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Sculpted Glass Composer */}
      <div className="p-3.5 border-t border-[var(--border-hairline)]">
        <div
          data-part="inputs" className={`ask-entry well rounded-[20px] p-2.5 flex flex-col gap-2 transition-[background-color,border-color,box-shadow] duration-200 ${
            composerFocused || activeRequestId
              ? 'lucent-iridescent-subtle shadow-[var(--shadow-tab)]'
              : 'bg-[var(--bg-subtle)] border border-[var(--border-hairline)]'
          }`}
        >
          <textarea
            value={input}
            onFocus={() => setComposerFocused(true)}
            onBlur={() => setComposerFocused(false)}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing || e.keyCode === 229) return
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault()
                void handleSend()
              }
            }}
            rows={2}
            placeholder={
              autopilotMode
                ? '输入网页执行目标（如：在页面搜索框输入关键词并点击搜索）...'
                : '提问或指令...'
            }
            className="w-full resize-none bg-transparent text-[13px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none leading-relaxed px-1"
          />
          <div className="flex items-center justify-between px-1">
            <span className="text-[10.5px] text-[var(--text-muted)]">
              {autopilotMode ? 'Autopilot 自主操作模式 · Enter 启动' : 'Enter 发送'}
            </span>
            {activeRequestId || autopilotRunning ? (
              <motion.button
                whileTap={{ scale: 0.9 }}
                onClick={() => {
                  if (autopilotRunning) void stopAutopilot()
                  else void stopStreaming()
                }}
                className="flex items-center gap-1 h-7 px-2.5 rounded-full bg-rose-500/15 border border-rose-500/30 text-rose-600 dark:text-rose-300 text-[11.5px] font-medium cursor-pointer"
              >
                <Square className="w-2.5 h-2.5 fill-current" />
                <span>停止</span>
              </motion.button>
            ) : (
              <motion.button
                whileHover={{ scale: 1.07 }}
                whileTap={{ scale: 0.9 }}
                onClick={() => void handleSend()}
                disabled={!input.trim()}
                title={autopilotMode ? '启动 Autopilot' : '发送'}
                className="w-7 h-7 rounded-full lucent-cta disabled:opacity-25 flex items-center justify-center transition cursor-pointer"
              >
                <ArrowUp className="w-3.5 h-3.5 stroke-[2.5]" />
              </motion.button>
            )}
          </div>
        </div>
      </div>
        </>
      )}
      </aside>
    </motion.div>
  )
}
