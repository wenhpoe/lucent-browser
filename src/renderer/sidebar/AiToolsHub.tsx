import React, { useEffect, useMemo, useState } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import {
  Bell,
  Circle,
  Download,
  ExternalLink,
  FileSpreadsheet,
  Film,
  Globe,
  Loader2,
  Paintbrush,
  Play,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Square,
  Table2,
  Trash2,
  Wand2,
  Workflow
} from 'lucide-react'
import type {
  AiWatchRule,
  DeepResearchEvent,
  DeepResearchSource,
  ExtractedTableResult,
  PageVibeMod,
  TabInfo,
  VideoDigestResult,
  WorkflowRecordStatus,
  WorkflowRunEvent,
  WorkflowSkill
} from '@shared/types'

export type AiToolKind = 'research' | 'extract' | 'watch' | 'workflow' | 'video' | 'vibe'

interface AiToolsHubProps {
  activeTab: TabInfo | null
  initialTool?: AiToolKind
  onToast: (message: string, tone?: 'info' | 'success' | 'warn') => void
}

const TOOL_TABS: Array<{ id: AiToolKind; label: string; icon: React.ReactNode }> = [
  { id: 'research', label: '深度调研', icon: <Globe className="w-3.5 h-3.5" /> },
  { id: 'extract', label: '数据抽取', icon: <Table2 className="w-3.5 h-3.5" /> },
  { id: 'watch', label: '网页监控', icon: <Bell className="w-3.5 h-3.5" /> },
  { id: 'workflow', label: '技能宏', icon: <Workflow className="w-3.5 h-3.5" /> },
  { id: 'video', label: '视频精读', icon: <Film className="w-3.5 h-3.5" /> },
  { id: 'vibe', label: '改网页', icon: <Paintbrush className="w-3.5 h-3.5" /> }
]

function getDomainSafe(url?: string): string {
  if (!url) return ''
  try {
    return new URL(url).hostname.replace(/^www\./i, '').toLowerCase()
  } catch {
    return ''
  }
}

export function AiToolsHub({
  activeTab,
  initialTool = 'research',
  onToast
}: AiToolsHubProps): React.JSX.Element {
  const [tool, setTool] = useState<AiToolKind>(initialTool)
  const isWebTab = Boolean(activeTab && !activeTab.isInternal && /^https?:\/\//i.test(activeTab.url))
  const currentDomain = getDomainSafe(activeTab?.url)

  useEffect(() => {
    if (initialTool) setTool(initialTool)
  }, [initialTool])

  // ==================== 1. Deep Research State ====================
  const [researchTopic, setResearchTopic] = useState('')
  const [researchIncludeOpenTabs, setResearchIncludeOpenTabs] = useState(true)
  const [researchRunning, setResearchRunning] = useState(false)
  const [researchRunId, setResearchRunId] = useState<string | null>(null)
  const [researchStage, setResearchStage] = useState('')
  const [researchQueries, setResearchQueries] = useState<string[]>([])
  const [researchSources, setResearchSources] = useState<DeepResearchSource[]>([])
  const [researchReport, setResearchReport] = useState('')
  const [researchError, setResearchError] = useState<string | null>(null)

  useEffect(() => {
    return window.lucent.onDeepResearchEvent((ev: DeepResearchEvent) => {
      if (ev.status === 'stopped' && ev.runId !== researchRunId) return
      setResearchStage(ev.stageText)
      if (ev.subQueries) setResearchQueries(ev.subQueries)
      if (ev.sources) setResearchSources(ev.sources)
      if (ev.reportDelta) {
        setResearchReport((prev) => prev + ev.reportDelta)
      }
      if (ev.reportMarkdown) {
        setResearchReport(ev.reportMarkdown)
      }
      if (ev.error) setResearchError(ev.error)
      if (ev.status === 'done' || ev.status === 'error' || ev.status === 'stopped') {
        setResearchRunning(false)
        setResearchRunId(null)
      }
    })
  }, [researchRunId])

  const startResearch = async (): Promise<void> => {
    const q = researchTopic.trim() || (isWebTab && activeTab?.title ? `深度分析：${activeTab.title}` : '')
    if (!q) {
      onToast('请输入想调研的主题或问题', 'warn')
      return
    }
    setResearchTopic(q)
    setResearchRunning(true)
    setResearchStage('正在启动多页深度调研...')
    setResearchQueries([])
    setResearchSources([])
    setResearchReport('')
    setResearchError(null)
    const { runId } = await window.lucent.deepResearchStart(q, {
      includeOpenTabs: researchIncludeOpenTabs,
      maxSources: 6
    })
    setResearchRunId(runId)
  }

  // ==================== 2. Data Extractor State ====================
  const [extractPrompt, setExtractPrompt] = useState('')
  const [extractMaxPages, setExtractMaxPages] = useState(1)
  const [extractIncludeXRay, setExtractIncludeXRay] = useState(true)
  const [extractLoading, setExtractLoading] = useState(false)
  const [extractResult, setExtractResult] = useState<ExtractedTableResult | null>(null)
  const [extractFilter, setExtractFilter] = useState('')
  const [extractError, setExtractError] = useState<string | null>(null)

  const runExtract = async (): Promise<void> => {
    if (!isWebTab) {
      onToast('请先打开目标网页再运行数据抽取', 'warn')
      return
    }
    setExtractLoading(true)
    setExtractError(null)
    try {
      const res = await window.lucent.dataExtractRun({
        tabId: activeTab!.id,
        instruction: extractPrompt.trim() || undefined,
        maxPages: extractMaxPages,
        includeXRay: extractIncludeXRay
      })
      setExtractResult(res)
      onToast(res.summary || `已提取 ${res.rows.length} 条数据`, 'success')
    } catch (err) {
      setExtractError(err instanceof Error ? err.message : String(err))
    } finally {
      setExtractLoading(false)
    }
  }

  const filteredExtractRows = useMemo(() => {
    if (!extractResult) return []
    const q = extractFilter.trim().toLowerCase()
    if (!q) return extractResult.rows
    return extractResult.rows.filter((row) =>
      Object.values(row).some((v) => String(v).toLowerCase().includes(q))
    )
  }, [extractResult, extractFilter])

  // ==================== 3. AI Watch Monitor State ====================
  const [watches, setWatches] = useState<AiWatchRule[]>([])
  const [watchName, setWatchName] = useState('')
  const [watchUrl, setWatchUrl] = useState('')
  const [watchCondition, setWatchCondition] = useState('')
  const [watchInterval, setWatchInterval] = useState(30)

  useEffect(() => {
    void window.lucent.watchList().then(setWatches)
    return window.lucent.onWatchUpdated(setWatches)
  }, [])

  const fillCurrentIntoWatch = (): void => {
    if (!isWebTab || !activeTab) return
    setWatchName((activeTab.title || '').slice(0, 28))
    setWatchUrl(activeTab.url)
  }

  const addWatch = async (): Promise<void> => {
    const url = (watchUrl.trim() || (isWebTab ? activeTab?.url : '') || '').trim()
    if (!url) {
      onToast('请填写要监控的网址，或先打开目标页面', 'warn')
      return
    }
    await window.lucent.watchUpsert({
      name: watchName.trim() || (isWebTab ? activeTab?.title?.slice(0, 24) : '') || getDomainSafe(url),
      url,
      condition: watchCondition.trim() || '价格变动、新版本发布或出现新关键条目',
      intervalMinutes: watchInterval
    })
    setWatchName('')
    setWatchUrl('')
    setWatchCondition('')
    onToast('已创建后台监控，正在建立初始基线...', 'success')
  }

  // ==================== 4. Workflows & Skill Macro State ====================
  const [workflows, setWorkflows] = useState<WorkflowSkill[]>([])
  const [recordStatus, setRecordStatus] = useState<WorkflowRecordStatus>({
    recording: false,
    tabId: null,
    startUrl: '',
    steps: []
  })
  const [recordName, setRecordName] = useState('')
  const [workflowParamInputs, setWorkflowParamInputs] = useState<Record<string, Record<string, string>>>({})
  const [workflowLog, setWorkflowLog] = useState<WorkflowRunEvent | null>(null)

  useEffect(() => {
    const unsubscribe = window.lucent.onWorkflowUpdated(setWorkflows)
    void window.lucent.workflowList().then(setWorkflows)
    const u1 = window.lucent.onWorkflowRecordStatus(setRecordStatus)
    const u2 = window.lucent.onWorkflowEvent(setWorkflowLog)
    return () => {
      unsubscribe()
      u1()
      u2()
    }
  }, [])

  const toggleRecording = async (): Promise<void> => {
    if (recordStatus.recording) {
      const res = await window.lucent.workflowRecordStop({
        save: recordStatus.steps.length > 0,
        name: recordName.trim() || undefined
      })
      setRecordName('')
      if (res.savedSkill) {
        setWorkflows(await window.lucent.workflowList())
      } else {
        onToast('未录制到操作步骤，已取消录制', 'info')
      }
    } else {
      try {
        await window.lucent.workflowRecordStart(activeTab?.id)
      } catch (err) {
        onToast(err instanceof Error ? err.message : String(err), 'warn')
      }
    }
  }

  const importLastAutopilot = async (): Promise<void> => {
    const saved = await window.lucent.workflowSaveLastAutopilot()
    if (!saved) {
      onToast('暂无可保存的 Autopilot 执行记录，请先运行一次 Autopilot', 'warn')
      return
    }
    setWorkflows(await window.lucent.workflowList())
  }

  // ==================== 5. Video Subtitle Digest State ====================
  const [videoLoading, setVideoLoading] = useState(false)
  const [videoDigest, setVideoDigest] = useState<VideoDigestResult | null>(null)
  const [videoError, setVideoError] = useState<string | null>(null)
  const [videoQuestion, setVideoQuestion] = useState('')
  const [videoAnswer, setVideoAnswer] = useState('')
  const [videoAsking, setVideoAsking] = useState(false)

  const runVideoDigest = async (): Promise<void> => {
    if (!isWebTab) {
      onToast('请先打开视频网页（如 B站 / YouTube / 在线课程）', 'warn')
      return
    }
    setVideoLoading(true)
    setVideoError(null)
    setVideoAnswer('')
    try {
      const res = await window.lucent.videoDigestRun(activeTab!.id)
      setVideoDigest(res)
    } catch (err) {
      setVideoError(err instanceof Error ? err.message : String(err))
    } finally {
      setVideoLoading(false)
    }
  }

  const askVideo = async (): Promise<void> => {
    const q = videoQuestion.trim()
    if (!q || !videoDigest) return
    setVideoAsking(true)
    try {
      const ans = await window.lucent.videoDigestAsk(q, videoDigest.tabId)
      setVideoAnswer(ans)
      setVideoQuestion('')
    } catch (err) {
      onToast(err instanceof Error ? err.message : String(err), 'warn')
    } finally {
      setVideoAsking(false)
    }
  }

  // ==================== 6. Page Vibe-Mods & Smart Form Fill State ====================
  const [mods, setMods] = useState<PageVibeMod[]>([])
  const [modPrompt, setModPrompt] = useState('')
  const [modLoading, setModLoading] = useState(false)
  const [smartFillNote, setSmartFillNote] = useState('')
  const [smartFillLoading, setSmartFillLoading] = useState(false)

  useEffect(() => {
    void window.lucent.pageModList().then(setMods)
    return window.lucent.onPageModUpdated(setMods)
  }, [])

  const applyModPrompt = async (text?: string): Promise<void> => {
    const q = (text ?? modPrompt).trim()
    if (!q) return
    if (!isWebTab) {
      onToast('请先切换到目标网站再改造页面', 'warn')
      return
    }
    setModLoading(true)
    try {
      await window.lucent.pageModGenerate(q, activeTab!.id)
      setModPrompt('')
    } catch (err) {
      onToast(err instanceof Error ? err.message : String(err), 'warn')
    } finally {
      setModLoading(false)
    }
  }

  const triggerSmartFormFill = async (): Promise<void> => {
    if (!isWebTab) {
      onToast('请先打开包含表单的网页', 'warn')
      return
    }
    setSmartFillLoading(true)
    try {
      const res = await window.lucent.smartFormFill({
        tabId: activeTab!.id,
        customContext: smartFillNote.trim() || undefined
      })
      if (res.filledCount === 0) {
        onToast(res.message, 'warn')
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : String(err), 'warn')
    } finally {
      setSmartFillLoading(false)
    }
  }

  return (
    <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
      {/* Compact 2x3 Tool Selector Grid — Clean, Zero Wrapping Bugs */}
      <div className="px-3 py-2 border-b border-[var(--border-hairline)] grid grid-cols-3 gap-1.5 bg-[var(--bg-subtle)]/50 shrink-0">
        {TOOL_TABS.map((item) => {
          const active = tool === item.id
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTool(item.id)}
              style={
                active
                  ? {
                      backgroundColor: 'var(--tint-soft)',
                      borderColor: 'var(--tint-border)',
                      color: 'var(--tint)'
                    }
                  : undefined
              }
              className={`h-7 px-2 rounded-xl border text-[11.5px] font-medium flex items-center justify-center gap-1.5 transition cursor-pointer ${
                active
                  ? ''
                  : 'bg-[var(--bg-active)]/60 border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
              }`}
            >
              {item.icon}
              <span className="truncate">{item.label}</span>
            </button>
          )
        })}
      </div>

      {/* Tool Body */}
      <div className="flex-1 overflow-y-auto p-3 space-y-3 min-h-0">
        {/* ==================== 1. DEEP RESEARCH ==================== */}
        {tool === 'research' && (
          <div className="space-y-3">
            <div className="space-y-2">
              <textarea
                value={researchTopic}
                onChange={(e) => setResearchTopic(e.target.value)}
                rows={2}
                placeholder="输入复杂调研课题，AI 将后台并行打开多篇来源（复用你已登录状态）并生成带引用研报..."
                className="w-full p-2.5 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] text-[12px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none resize-none"
              />
              <div className="flex items-center justify-between gap-2">
                <label className="flex items-center gap-1.5 text-[11px] text-[var(--text-secondary)] cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={researchIncludeOpenTabs}
                    onChange={(e) => setResearchIncludeOpenTabs(e.target.checked)}
                    className="accent-[var(--tint)]"
                  />
                  <span>结合当前空间已开标签</span>
                </label>
                {researchRunning ? (
                  <button
                    type="button"
                    onClick={() => void window.lucent.deepResearchStop(researchRunId ?? undefined)}
                    className="h-7 px-3 rounded-full bg-rose-500/15 text-rose-500 text-[11.5px] font-medium flex items-center gap-1 cursor-pointer"
                  >
                    <Square className="w-3 h-3 fill-current" />
                    <span>停止</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void startResearch()}
                    className="h-7 px-3 rounded-full lucent-cta text-[11.5px] font-medium flex items-center gap-1 cursor-pointer"
                  >
                    <Sparkles className="w-3 h-3" />
                    <span>开始深度调研</span>
                  </button>
                )}
              </div>
            </div>

            {researchStage && (
              <div className="px-2.5 py-2 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] text-[11.5px] text-[var(--text-secondary)] flex items-center gap-2">
                {researchRunning && <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--tint)] shrink-0" />}
                <span className="truncate">{researchStage}</span>
              </div>
            )}

            {researchQueries.length > 0 && (
              <div className="flex flex-wrap gap-1">
                {researchQueries.map((q) => (
                  <span
                    key={q}
                    className="px-2 py-0.5 rounded-full bg-[var(--bg-subtle)] text-[10.5px] text-[var(--text-secondary)]"
                  >
                    {q}
                  </span>
                ))}
              </div>
            )}

            {researchSources.length > 0 && (
              <div className="space-y-1">
                <div className="text-[11px] font-medium text-[var(--text-muted)]">
                  采集来源（{researchSources.length} 篇）
                </div>
                <div className="space-y-1 max-h-[140px] overflow-y-auto">
                  {researchSources.map((src) => (
                    <button
                      key={src.index}
                      type="button"
                      onClick={() => void window.lucent.createTab(src.url, true)}
                      className="w-full px-2.5 py-1.5 rounded-xl bg-[var(--bg-subtle)] hover:bg-[var(--bg-hover)] text-left flex items-center gap-2 transition cursor-pointer"
                    >
                      <span className="w-4 h-4 rounded-md bg-[var(--tint-soft)] text-[var(--tint)] text-[10px] font-bold flex items-center justify-center shrink-0">
                        {src.index}
                      </span>
                      <span className="text-[11.5px] text-[var(--text-primary)] truncate flex-1">
                        {src.title}
                      </span>
                      <span className="text-[10px] text-[var(--text-muted)] shrink-0">
                        {src.status === 'reading' ? '读取中' : src.domain}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {researchError && (
              <div className="p-2.5 rounded-xl bg-rose-500/12 border border-rose-500/30 text-[12px] text-rose-500">
                {researchError}
              </div>
            )}

            {researchReport && (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11.5px] font-semibold text-[var(--text-primary)]">调研报告</span>
                  {!researchRunning && (
                    <button
                      type="button"
                      onClick={() =>
                        void window.lucent.deepResearchExportMd(
                          researchTopic || 'Lucent深度调研',
                          researchReport,
                          researchSources
                        )
                      }
                      className="h-6 px-2.5 rounded-full bg-[var(--bg-subtle)] hover:bg-[var(--bg-hover)] text-[11px] text-[var(--tint)] font-medium flex items-center gap-1 cursor-pointer"
                    >
                      <Download className="w-3 h-3" />
                      <span>导出 .md</span>
                    </button>
                  )}
                </div>
                <div className="p-3 rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] lucent-md text-[12.5px]">
                  <ReactMarkdown remarkPlugins={[remarkGfm]}>{researchReport}</ReactMarkdown>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ==================== 2. UNIVERSAL DATA EXTRACTOR ==================== */}
        {tool === 'extract' && (
          <div className="space-y-3">
            <div className="space-y-2">
              <input
                value={extractPrompt}
                onChange={(e) => setExtractPrompt(e.target.value)}
                placeholder="可选要求，如：提取所有模型名、价格和上下文长度..."
                className="w-full h-8 px-2.5 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] text-[12px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none"
              />
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2 text-[11px] text-[var(--text-secondary)]">
                  <span>翻页:</span>
                  {[1, 3, 5].map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setExtractMaxPages(n)}
                      className={`px-2 py-0.5 rounded-full cursor-pointer transition ${
                        extractMaxPages === n
                          ? 'bg-[var(--tint-soft)] text-[var(--tint)] font-semibold'
                          : 'bg-[var(--bg-subtle)] hover:bg-[var(--bg-hover)]'
                      }`}
                    >
                      {n}页
                    </button>
                  ))}
                  <label className="flex items-center gap-1 ml-1 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={extractIncludeXRay}
                      onChange={(e) => setExtractIncludeXRay(e.target.checked)}
                      className="accent-[var(--tint)]"
                    />
                    <span>X-Ray</span>
                  </label>
                </div>
                <button
                  type="button"
                  disabled={extractLoading}
                  onClick={() => void runExtract()}
                  className="h-7 px-3 rounded-full lucent-cta text-[11.5px] font-medium flex items-center gap-1 cursor-pointer disabled:opacity-50"
                >
                  {extractLoading ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    <FileSpreadsheet className="w-3 h-3" />
                  )}
                  <span>{extractLoading ? '抽取中...' : '提取本页数据'}</span>
                </button>
              </div>
            </div>

            {extractError && (
              <div className="p-2.5 rounded-xl bg-rose-500/12 text-[12px] text-rose-500">{extractError}</div>
            )}

            {extractResult && (
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[12px] font-semibold text-[var(--text-primary)] truncate">
                      {extractResult.title}
                    </div>
                    <div className="text-[10.5px] text-[var(--text-muted)]">
                      {extractResult.summary}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 flex-wrap">
                  {(['excel', 'csv', 'json', 'markdown'] as const).map((fmt) => (
                    <button
                      key={fmt}
                      type="button"
                      onClick={() => void window.lucent.dataExtractExport(extractResult, fmt)}
                      className="h-6 px-2.5 rounded-full bg-[var(--bg-subtle)] hover:bg-[var(--bg-hover)] border border-[var(--border-hairline)] text-[11px] font-medium text-[var(--text-primary)] flex items-center gap-1 cursor-pointer"
                    >
                      <Download className="w-2.5 h-2.5 text-[var(--tint)]" />
                      <span>{fmt === 'excel' ? 'Excel' : fmt.toUpperCase()}</span>
                    </button>
                  ))}
                  <div className="flex-1 min-w-[100px] h-6 px-2 rounded-full bg-[var(--bg-subtle)] flex items-center gap-1">
                    <Search className="w-3 h-3 text-[var(--text-muted)]" />
                    <input
                      value={extractFilter}
                      onChange={(e) => setExtractFilter(e.target.value)}
                      placeholder="筛选行..."
                      className="w-full bg-transparent text-[11px] text-[var(--text-primary)] outline-none"
                    />
                  </div>
                </div>

                {extractResult.columns.length > 0 && (
                  <div className="rounded-xl border border-[var(--border-hairline)] overflow-auto max-h-[320px] bg-[var(--bg-subtle)]">
                    <table className="w-full text-left border-collapse text-[11px]">
                      <thead>
                        <tr className="border-b border-[var(--border-hairline)] bg-[var(--bg-active)]">
                          {extractResult.columns.map((col) => (
                            <th
                              key={col}
                              className="px-2 py-1.5 font-semibold text-[var(--text-primary)] whitespace-nowrap"
                            >
                              {col}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {filteredExtractRows.slice(0, 60).map((row, rIdx) => (
                          <tr
                            key={rIdx}
                            className="border-b border-[var(--border-hairline)]/60 hover:bg-[var(--bg-hover)]"
                          >
                            {extractResult.columns.map((col) => (
                              <td
                                key={col}
                                className="px-2 py-1.5 text-[var(--text-secondary)] max-w-[160px] truncate"
                                title={row[col] ?? ''}
                              >
                                {row[col] ?? ''}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* ==================== 3. BACKGROUND AI WATCH ==================== */}
        {tool === 'watch' && (
          <div className="space-y-3">
            <div className="p-2.5 rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11.5px] font-semibold text-[var(--text-primary)]">新建后台定时监控</span>
                {isWebTab && (
                  <button
                    type="button"
                    onClick={fillCurrentIntoWatch}
                    className="text-[11px] text-[var(--tint)] hover:underline cursor-pointer"
                  >
                    填入当前网页
                  </button>
                )}
              </div>
              <input
                value={watchName}
                onChange={(e) => setWatchName(e.target.value)}
                placeholder="任务名称（如：某商品降价 / GitHub 新版）"
                className="w-full h-7 px-2.5 rounded-lg bg-[var(--bg-active)] border border-[var(--border-hairline)] text-[11.5px] text-[var(--text-primary)] outline-none"
              />
              <input
                value={watchUrl}
                onChange={(e) => setWatchUrl(e.target.value)}
                placeholder="监控网址（留空则默认当前网页）"
                className="w-full h-7 px-2.5 rounded-lg bg-[var(--bg-active)] border border-[var(--border-hairline)] text-[11.5px] text-[var(--text-primary)] outline-none"
              />
              <input
                value={watchCondition}
                onChange={(e) => setWatchCondition(e.target.value)}
                placeholder="触发条件（如：价格低于 999 或出现新帖子）"
                className="w-full h-7 px-2.5 rounded-lg bg-[var(--bg-active)] border border-[var(--border-hairline)] text-[11.5px] text-[var(--text-primary)] outline-none"
              />
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1 text-[10.5px] text-[var(--text-secondary)]">
                  {[15, 30, 60, 360].map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setWatchInterval(m)}
                      className={`px-2 py-0.5 rounded-full cursor-pointer ${
                        watchInterval === m
                          ? 'bg-[var(--tint-soft)] text-[var(--tint)] font-semibold'
                          : 'bg-[var(--bg-active)]'
                      }`}
                    >
                      {m >= 60 ? `${m / 60}h` : `${m}m`}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => void addWatch()}
                  className="h-7 px-3 rounded-full lucent-cta text-[11.5px] font-medium flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                  <span>添加监控</span>
                </button>
              </div>
            </div>

            <div className="space-y-2">
              {watches.length === 0 ? (
                <div className="py-8 text-center text-[11.5px] text-[var(--text-muted)]">
                  暂无监控任务 · 后台静默巡检会自动继承浏览器登录态
                </div>
              ) : (
                watches.map((w) => (
                  <div
                    key={w.id}
                    className="p-2.5 rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => void window.lucent.createTab(w.url, true)}
                        className="text-[12px] font-semibold text-[var(--text-primary)] hover:text-[var(--tint)] truncate flex items-center gap-1 cursor-pointer"
                      >
                        <span className="truncate">{w.name}</span>
                        <ExternalLink className="w-3 h-3 shrink-0 opacity-60" />
                      </button>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => void window.lucent.watchCheckNow(w.id)}
                          title="立即静默巡检"
                          className="w-6 h-6 rounded-full hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] flex items-center justify-center cursor-pointer"
                        >
                          <RefreshCw className={`w-3 h-3 ${w.lastStatus === 'checking' ? 'animate-spin text-[var(--tint)]' : ''}`} />
                        </button>
                        <button
                          type="button"
                          onClick={() => void window.lucent.watchToggle(w.id)}
                          className={`px-2 py-0.5 rounded-full text-[10px] font-medium cursor-pointer ${
                            w.enabled
                              ? 'bg-emerald-500/15 text-emerald-500'
                              : 'bg-[var(--bg-active)] text-[var(--text-muted)]'
                          }`}
                        >
                          {w.enabled ? '运行中' : '已暂停'}
                        </button>
                        <button
                          type="button"
                          onClick={() => void window.lucent.watchDelete(w.id)}
                          className="w-6 h-6 rounded-full hover:bg-rose-500/15 text-[var(--text-muted)] hover:text-rose-500 flex items-center justify-center cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                    <div className="text-[11px] text-[var(--text-muted)] truncate">
                      每 {w.intervalMinutes} 分钟 · {w.condition}
                    </div>
                    {w.lastSummary && (
                      <div
                        className={`text-[11px] px-2 py-1 rounded-lg ${
                          w.lastStatus === 'triggered'
                            ? 'bg-amber-500/15 text-amber-600 dark:text-amber-300 font-medium'
                            : 'bg-[var(--bg-active)] text-[var(--text-secondary)]'
                        }`}
                      >
                        {w.lastSummary}
                      </div>
                    )}
                    {w.lastError && <div className="text-[11px] text-rose-500">{w.lastError}</div>}
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* ==================== 4. AI WORKFLOWS & RECORDING ==================== */}
        {tool === 'workflow' && (
          <div className="space-y-3">
            <div className="p-2.5 rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11.5px] font-semibold text-[var(--text-primary)]">
                  操作录制 & 技能沉淀
                </span>
                <button
                  type="button"
                  onClick={() => void importLastAutopilot()}
                  className="text-[11px] text-[var(--tint)] hover:underline cursor-pointer"
                >
                  导入上次 Autopilot
                </button>
              </div>
              {recordStatus.recording && (
                <input
                  value={recordName}
                  onChange={(e) => setRecordName(e.target.value)}
                  placeholder="给录制的技能起个名字（支持步骤值改为 {{参数}}）..."
                  className="w-full h-7 px-2.5 rounded-lg bg-[var(--bg-active)] border border-[var(--border-hairline)] text-[11.5px] text-[var(--text-primary)] outline-none"
                />
              )}
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] text-[var(--text-muted)]">
                  {recordStatus.recording
                    ? `正在当前网页录制 · 已捕获 ${recordStatus.steps.length} 步`
                    : '示范操作一遍即可秒回放，改版自动 AI 自愈'}
                </span>
                <button
                  type="button"
                  onClick={() => void toggleRecording()}
                  className={`h-7 px-3 rounded-full text-[11.5px] font-medium flex items-center gap-1.5 cursor-pointer shrink-0 ${
                    recordStatus.recording
                      ? 'bg-rose-500 text-white'
                      : 'lucent-cta'
                  }`}
                >
                  {recordStatus.recording ? (
                    <>
                      <Square className="w-3 h-3 fill-current" />
                      <span>停止并保存</span>
                    </>
                  ) : (
                    <>
                      <Circle className="w-3 h-3 fill-rose-400 text-rose-400" />
                      <span>开始录制</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {workflowLog && (
              <div className="px-2.5 py-2 rounded-xl bg-[var(--tint-soft)] border border-[var(--tint-border)] text-[11.5px] text-[var(--tint)] flex items-center justify-between gap-2">
                <span className="truncate">{workflowLog.detail}</span>
                {workflowLog.status === 'running' || workflowLog.status === 'healing' ? (
                  <button
                    type="button"
                    onClick={() => void window.lucent.workflowStop(workflowLog.runId)}
                    className="text-rose-500 font-semibold shrink-0 cursor-pointer"
                  >
                    停止
                  </button>
                ) : null}
              </div>
            )}

            <div className="space-y-2">
              {workflows.length === 0 ? (
                <div className="py-8 text-center text-[11.5px] text-[var(--text-muted)]">
                  暂无已保存技能宏 · 点击上方「开始录制」或运行一次 Autopilot 后导入
                </div>
              ) : (
                workflows.map((wf) => (
                  <div
                    key={wf.id}
                    className="p-2.5 rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-[12px] font-semibold text-[var(--text-primary)] truncate">
                          {wf.name}
                        </div>
                        <div className="text-[10.5px] text-[var(--text-muted)]">
                          {wf.steps.length} 步 · 已运行 {wf.runCount} 次
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            void window.lucent.workflowRun(
                              wf.id,
                              workflowParamInputs[wf.id] || {},
                              activeTab?.id
                            )
                          }
                          className="h-6 px-2.5 rounded-full lucent-cta text-[11px] font-medium flex items-center gap-1 cursor-pointer"
                        >
                          <Play className="w-2.5 h-2.5 fill-current" />
                          <span>回放</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void window.lucent.workflowDelete(wf.id).then(setWorkflows)}
                          className="w-6 h-6 rounded-full hover:bg-rose-500/15 text-[var(--text-muted)] hover:text-rose-500 flex items-center justify-center cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                    {wf.params.length > 0 && (
                      <div className="grid grid-cols-2 gap-1.5">
                        {wf.params.map((p) => (
                          <input
                            key={p}
                            value={workflowParamInputs[wf.id]?.[p] ?? ''}
                            onChange={(e) =>
                              setWorkflowParamInputs((prev) => ({
                                ...prev,
                                [wf.id]: { ...(prev[wf.id] || {}), [p]: e.target.value }
                              }))
                            }
                            placeholder={`参数 {{${p}}}`}
                            className="h-6 px-2 rounded-lg bg-[var(--bg-active)] border border-[var(--border-hairline)] text-[11px] text-[var(--text-primary)] outline-none"
                          />
                        ))}
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* ==================== 5. VIDEO SUBTITLE DIGEST ==================== */}
        {tool === 'video' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="text-[11.5px] text-[var(--text-secondary)]">
                支持 B站 / YouTube / HTML5 视频字幕精读与时间戳跳转
              </div>
              <button
                type="button"
                disabled={videoLoading}
                onClick={() => void runVideoDigest()}
                className="h-7 px-3 rounded-full lucent-cta text-[11.5px] font-medium flex items-center gap-1 cursor-pointer shrink-0 disabled:opacity-50"
              >
                {videoLoading ? <Loader2 className="w-3 h-3 animate-spin" /> : <Film className="w-3 h-3" />}
                <span>{videoLoading ? '解析中...' : '解析当前视频'}</span>
              </button>
            </div>

            {videoError && (
              <div className="p-2.5 rounded-xl bg-rose-500/12 text-[12px] text-rose-500">{videoError}</div>
            )}

            {videoDigest && (
              <div className="space-y-3">
                <div className="p-3 rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[12.5px] font-semibold text-[var(--text-primary)] truncate">
                      {videoDigest.title}
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-[var(--tint-soft)] text-[var(--tint)] text-[10px] font-semibold shrink-0">
                      {videoDigest.hasTranscript ? `${videoDigest.transcriptCount} 条字幕` : videoDigest.platform}
                    </span>
                  </div>
                  <p className="text-[12px] text-[var(--text-secondary)] leading-relaxed">
                    {videoDigest.overview}
                  </p>
                </div>

                {videoDigest.keyTakeaways.length > 0 && (
                  <div className="space-y-1">
                    <div className="text-[11px] font-semibold text-[var(--text-muted)]">核心要点</div>
                    <ul className="space-y-1 text-[12px] text-[var(--text-primary)]">
                      {videoDigest.keyTakeaways.map((pt, i) => (
                        <li
                          key={i}
                          className="px-2.5 py-1.5 rounded-xl bg-[var(--bg-subtle)] leading-snug"
                        >
                          · {pt}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {videoDigest.chapters.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-semibold text-[var(--text-muted)]">
                      章节导览（点击时间戳秒跳进度）
                    </div>
                    {videoDigest.chapters.map((ch, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => void window.lucent.videoSeek(ch.seconds, videoDigest.tabId)}
                        className="w-full p-2.5 rounded-xl bg-[var(--bg-subtle)] hover:bg-[var(--bg-hover)] text-left flex items-start gap-2.5 transition cursor-pointer"
                      >
                        <span className="px-1.5 py-0.5 rounded-md bg-[var(--tint-soft)] text-[var(--tint)] font-mono text-[11px] font-semibold shrink-0 mt-0.5">
                          {ch.timestampLabel}
                        </span>
                        <div className="min-w-0">
                          <div className="text-[12px] font-semibold text-[var(--text-primary)]">
                            {ch.title}
                          </div>
                          <div className="text-[11px] text-[var(--text-secondary)] leading-snug mt-0.5">
                            {ch.summary}
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>
                )}

                <div className="space-y-2 pt-1 border-t border-[var(--border-hairline)]">
                  <div className="flex gap-1.5">
                    <input
                      value={videoQuestion}
                      onChange={(e) => setVideoQuestion(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') void askVideo()
                      }}
                      placeholder="针对视频内容继续追问..."
                      className="flex-1 h-8 px-2.5 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] text-[12px] text-[var(--text-primary)] outline-none"
                    />
                    <button
                      type="button"
                      disabled={videoAsking}
                      onClick={() => void askVideo()}
                      className="h-8 px-3 rounded-xl lucent-cta text-[11.5px] font-medium cursor-pointer disabled:opacity-50"
                    >
                      {videoAsking ? '...' : '提问'}
                    </button>
                  </div>
                  {videoAnswer && (
                    <div className="p-2.5 rounded-xl bg-[var(--bg-subtle)] lucent-md text-[12px]">
                      <ReactMarkdown remarkPlugins={[remarkGfm]}>{videoAnswer}</ReactMarkdown>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* ==================== 6. PAGE VIBE-MODS + SMART FORM FILL ==================== */}
        {tool === 'vibe' && (
          <div className="space-y-4">
            {/* Section A: AI Page Vibe-Mod */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[12px] font-semibold text-[var(--text-primary)]">
                  AI 随手改网页（按域名持久生效）
                </span>
                {currentDomain && (
                  <span className="text-[10.5px] text-[var(--tint)] font-mono">{currentDomain}</span>
                )}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {['护眼暗黑模式', '隐藏侧边栏和推荐流并加宽正文', '放大正文字号与行距'].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    disabled={modLoading}
                    onClick={() => void applyModPrompt(preset)}
                    className="px-2.5 py-1 rounded-full bg-[var(--bg-subtle)] hover:bg-[var(--bg-hover)] text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition cursor-pointer"
                  >
                    ✦ {preset}
                  </button>
                ))}
              </div>
              <div className="flex gap-1.5">
                <input
                  value={modPrompt}
                  onChange={(e) => setModPrompt(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void applyModPrompt()
                  }}
                  placeholder="一句话改造当前网站（如：把美元价格换算成人民币）..."
                  className="flex-1 h-8 px-2.5 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] text-[12px] text-[var(--text-primary)] outline-none"
                />
                <button
                  type="button"
                  disabled={modLoading}
                  onClick={() => void applyModPrompt()}
                  className="h-8 px-3 rounded-xl lucent-cta text-[11.5px] font-medium flex items-center gap-1 cursor-pointer shrink-0 disabled:opacity-50"
                >
                  {modLoading ? <Loader2 className="w-3 h-3 animate-spin" /> : <Wand2 className="w-3 h-3" />}
                  <span>改造</span>
                </button>
              </div>

              {mods.length > 0 && (
                <div className="space-y-1.5 pt-1">
                  {mods.map((m) => (
                    <div
                      key={m.id}
                      className="p-2.5 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="text-[12px] font-medium text-[var(--text-primary)] truncate">
                          {m.name}
                          <span className="ml-1.5 text-[10px] text-[var(--text-muted)] font-mono">
                            {m.domain}
                          </span>
                        </div>
                        <div className="text-[10.5px] text-[var(--text-muted)] truncate">
                          {m.description}
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => void window.lucent.pageModToggle(m.id)}
                          className={`px-2 py-0.5 rounded-full text-[10px] font-medium cursor-pointer ${
                            m.enabled
                              ? 'bg-emerald-500/15 text-emerald-500'
                              : 'bg-[var(--bg-active)] text-[var(--text-muted)]'
                          }`}
                        >
                          {m.enabled ? '已启用' : '已关闭'}
                        </button>
                        <button
                          type="button"
                          onClick={() => void window.lucent.pageModDelete(m.id)}
                          className="w-6 h-6 rounded-full hover:bg-rose-500/15 text-[var(--text-muted)] hover:text-rose-500 flex items-center justify-center cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Section B: AI Smart Form Fill + Inline Ghost Writer Tip */}
            <div className="p-3 rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] space-y-2">
              <div className="text-[12px] font-semibold text-[var(--text-primary)]">
                AI 智能填整表 & 原地写作助手
              </div>
              <input
                value={smartFillNote}
                onChange={(e) => setSmartFillNote(e.target.value)}
                placeholder="补充上下文（可选，如：部门填技术研发部，职位填架构师）..."
                className="w-full h-7 px-2.5 rounded-lg bg-[var(--bg-active)] border border-[var(--border-hairline)] text-[11.5px] text-[var(--text-primary)] outline-none"
              />
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10.5px] text-[var(--text-muted)]">
                  任意网页输入框按 <kbd className="px-1 rounded bg-[var(--bg-active)]">Alt+/</kbd> 或输入{' '}
                  <kbd className="px-1 rounded bg-[var(--bg-active)]">//ai </kbd> 原地写作
                </span>
                <button
                  type="button"
                  disabled={smartFillLoading}
                  onClick={() => void triggerSmartFormFill()}
                  className="h-7 px-3 rounded-full lucent-cta text-[11.5px] font-medium shrink-0 cursor-pointer disabled:opacity-50"
                >
                  {smartFillLoading ? '填写中...' : '✦ 智能填表'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
