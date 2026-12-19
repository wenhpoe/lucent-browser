import React, { useEffect, useState } from 'react'
import { motion } from 'framer-motion'
import {
  Activity,
  ArrowUpCircle,
  BellRing,
  Brain,
  Cable,
  Check,
  CheckCircle2,
  Cloud,
  Copy,
  Cpu,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FolderOpen,
  Globe,
  Keyboard,
  KeyRound,
  Languages,
  Loader2,
  Network,
  Palette,
  PanelLeft,
  PanelTop,
  Plus,
  Puzzle,
  Radar,
  RefreshCw,
  Save,
  Shield,
  ShieldCheck,
  Sparkles,
  Terminal,
  Trash2,
  UserCheck,
  X,
  XCircle,
  Zap
} from 'lucide-react'
import type {
  AutofillProfileItem,
  BackdropQualityMode,
  DefaultBrowserStatus,
  EmbeddingProviderId,
  GraphicsRenderMode,
  LayoutMode,
  LucentSettings,
  McpServerStatus,
  ProxyMode,
  SearchEngineId,
  ThemeId,
  TriBrainModelId
} from '@shared/types'
import { CloudSyncCenter } from '@renderer/components/CloudSyncCenter'
import { GlassCard } from '@renderer/components/GlassCard'
import { GlassDropdown } from '@renderer/components/GlassDropdown'
import { LucentMark } from '@renderer/components/LucentMark'
import { useBrowserStore } from '@renderer/store/use-browser-store'
import { useShallow } from 'zustand/react/shallow'
import { McpDiagnosticsPanel } from './McpDiagnosticsPanel'
import { isEdition } from '../appearance/Editions'
import { movies } from '../appearance/Scenes'
import { applyThemeVars, THEME_LIST } from '@renderer/styles/themes'

import { DEFAULT_GITHUB_UPDATE_REPO, LUCENT_APP_VERSION } from '@shared/version'

type SettingsTab = 'account' | 'appearance' | 'browser' | 'mcp' | 'updates' | 'deepseek' | 'openai' | 'local'

function formatBytesMB(bytes?: number): string {
  if (!bytes || bytes <= 0) return '0 MB'
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function formatSpeed(bytesPerSec?: number): string {
  if (!bytesPerSec || bytesPerSec <= 0) return ''
  if (bytesPerSec < 1024 * 1024) return `${(bytesPerSec / 1024).toFixed(0)} KB/s`
  return `${(bytesPerSec / (1024 * 1024)).toFixed(1)} MB/s`
}

interface TestResult {
  ok: boolean
  message: string
  latencyMs?: number
}

const IS_MAC = typeof window !== 'undefined' && window.lucent?.platform === 'darwin'
const MOD = IS_MAC ? '⌘' : 'Ctrl +'

const SHORTCUTS = [
  ['新建标签页', `${MOD} T`],
  ['关闭当前标签', `${MOD} W`],
  ['恢复关闭的标签', IS_MAC ? '⌘ ⇧ T' : 'Ctrl + Shift + T'],
  ['聚焦地址栏', `${MOD} L`],
  ['标签总览与秒搜', IS_MAC ? '⌘ ⇧ A' : 'Ctrl + Shift + A'],
  ['全局命令面板', `${MOD} K`],
  ['网页内查找', `${MOD} F`],
  ['切换 AI 浮窗', `${MOD} B`],
  ['切换/折叠左侧栏', `${MOD} \\`],
  ['收藏当前网页', `${MOD} D`],
  ['书签管理器', IS_MAC ? '⌘ ⇧ O' : 'Ctrl + Shift + O'],
  ['浏览历史记录', `${MOD} H`],
  ['下载管理器', `${MOD} J`],
  ['页面缩放 / 重置', `${MOD} + / - / 0`],
  ['打印当前页面', `${MOD} P`],
  ['全屏切换', IS_MAC ? '⌃ ⌘ F' : 'F11'],
  ['开发者工具', IS_MAC ? '⌥ ⌘ I' : 'F12']
]

function GlassToggle({
  checked,
  onChange
}: {
  checked: boolean
  onChange: (next: boolean) => void
}): React.JSX.Element {
  return (
    <button
      type="button"
      onClick={() => onChange(!checked)}
      className={`w-10 h-6 rounded-full p-0.5 transition cursor-pointer shrink-0 ${
        checked ? 'bg-[var(--accent)]' : 'bg-[var(--bg-hover)] border border-[var(--border-hairline)]'
      }`}
    >
      <motion.span
        layout
        transition={{ type: 'spring', stiffness: 520, damping: 34 }}
        className={`block w-5 h-5 rounded-full shadow-sm ${
          checked ? 'bg-[var(--accent-fg)] ml-auto' : 'bg-[var(--bg-active)]'
        }`}
      />
    </button>
  )
}

export function SettingsPage(): React.JSX.Element {
  const browser = useBrowserStore(useShallow(({ browser: b }) => ({
    graphicsTier: b.graphicsTier,
    graphicsReason: b.graphicsReason
  })))
  const settings = useBrowserStore((s) => s.settings)
  const setSettings = useBrowserStore((s) => s.setSettings)
  const updateState = useBrowserStore((s) => s.updateState)
  const setUpdateState = useBrowserStore((s) => s.setUpdateState)
  const switchLayout = useBrowserStore((s) => s.switchLayout)
  const pushToast = useBrowserStore((s) => s.pushToast)
  const activeTabUrl = useBrowserStore(({ browser }) =>
    browser.tabs.find(t => t.id === browser.activeTabId)?.url ?? ''
  )
  const [form, setForm] = useState<LucentSettings>(settings)
  const [activeSection, setActiveSection] = useState<SettingsTab>(() => {
    if (activeTabUrl.includes('mcp')) return 'mcp'
    if (activeTabUrl.includes('account') || activeTabUrl.includes('sync')) return 'account'
    if (activeTabUrl.includes('updates')) return 'updates'
    return 'appearance'
  })
  const [syncAccountLabel, setSyncAccountLabel] = useState<string>('')
  const [syncConnected, setSyncConnected] = useState<boolean>(false)
  const [showDeepSeekKey, setShowDeepSeekKey] = useState(false)
  const [showOpenAIKey, setShowOpenAIKey] = useState(false)
  const [testing, setTesting] = useState<'deepseek' | 'openai' | 'ollama' | null>(null)
  const [testResults, setTestResults] = useState<
    Partial<Record<'deepseek' | 'openai' | 'ollama', TestResult>>
  >({})
  const [clearOpts, setClearOpts] = useState({ history: true, cache: true, cookies: false })
  const [clearing, setClearing] = useState(false)
  const [trCacheStats, setTrCacheStats] = useState<{ entries: number; bytes: number } | null>(null)
  const [clearingTrCache, setClearingTrCache] = useState(false)
  const [autofillProfiles, setAutofillProfiles] = useState<AutofillProfileItem[]>([])
  const [addingProfile, setAddingProfile] = useState(false)
  const [pfLabel, setPfLabel] = useState('')
  const [pfName, setPfName] = useState('')
  const [pfEmail, setPfEmail] = useState('')
  const [pfPhone, setPfPhone] = useState('')
  const [pfCompany, setPfCompany] = useState('')
  const [pfAddress, setPfAddress] = useState('')
  const [pfCity, setPfCity] = useState('')
  const [pfZip, setPfZip] = useState('')
  const [pfTaxId, setPfTaxId] = useState('')
  const [defaultBrowser, setDefaultBrowser] = useState<DefaultBrowserStatus | null>(null)
  const [mcpStatus, setMcpStatus] = useState<McpServerStatus | null>(null)
  const [showMcpToken, setShowMcpToken] = useState(false)
  const [mcpSnippetTab, setMcpSnippetTab] = useState<'stdio' | 'http' | 'cli'>('stdio')
  const [copiedSnippet, setCopiedSnippet] = useState<string | null>(null)
  const [installingSkill, setInstallingSkill] = useState(false)

  const previous = React.useRef(settings)
  const saving = React.useRef(Promise.resolve())
  useEffect(() => {
    const old = previous.current
    previous.current = settings
    setForm(current => {
      const next = { ...settings }
      for (const key of Object.keys(current) as Array<keyof LucentSettings>) {
        if (JSON.stringify(current[key]) !== JSON.stringify(old[key])) Object.assign(next, { [key]: current[key] })
      }
      return next
    })
  }, [settings])

  const commit = async (next: LucentSettings): Promise<boolean> => {
    let ok = false
    const operation = saving.current.then(async () => {
      try {
        const saved = await window.lucent.saveSettings(next)
        setSettings(saved)
        setForm(current => current === next ? saved : current)
        ok = true
      } catch (error) {
        const latest = useBrowserStore.getState().settings
        applyThemeVars(latest.theme)
        setForm(current => current === next ? latest : current)
        pushToast('保存失败 · ' + String(error), 'warn')
      }
    })
    saving.current = operation
    await operation
    return ok
  }

  useEffect(() => {
    if (activeTabUrl.includes('account') || activeTabUrl.includes('sync')) {
      setActiveSection('account')
    } else if (activeTabUrl.includes('mcp')) {
      setActiveSection('mcp')
    } else if (activeTabUrl.includes('updates')) {
      setActiveSection('updates')
    }
  }, [activeTabUrl])

  useEffect(() => {
    let active = true
    void window.lucent
      .syncGetConfig()
      .then((c) => {
        if (!active) return
        setSyncConnected(Boolean(c.githubUser && c.githubToken))
        setSyncAccountLabel(c.githubUser ? `@${c.githubUser.login}` : '')
      })
      .catch(() => {})
    const unsub = window.lucent.onSyncStatusUpdated((ev) => {
      if (!active) return
      setSyncConnected(Boolean(ev.config.githubUser && ev.config.githubToken))
      setSyncAccountLabel(ev.config.githubUser ? `@${ev.config.githubUser.login}` : '')
    })
    return () => {
      active = false
      unsub()
    }
  }, [])

  useEffect(() => {
    void window.lucent.autofillList().then(setAutofillProfiles)
    void window.lucent.getDefaultBrowserStatus().then(setDefaultBrowser)
    void window.lucent.getTranslationCacheStats?.().then(setTrCacheStats)
    void window.lucent.getMcpStatus().then(setMcpStatus)
    void window.lucent.getUpdateState().then(setUpdateState)
    const unsubMcp = window.lucent.onMcpStatusUpdated(setMcpStatus)
    const unsubProfiles = window.lucent.onAutofillUpdated(setAutofillProfiles)
    return () => {
      unsubProfiles()
      unsubMcp()
    }
  }, [setUpdateState])

  const applyUpdatesPatch = async (
    patch: Partial<LucentSettings['updates']>,
    toastMsg?: string
  ): Promise<void> => {
    const next: LucentSettings = {
      ...form,
      updates: {
        ...(form.updates ?? {
          autoCheck: true,
          githubRepo: DEFAULT_GITHUB_UPDATE_REPO,
          includePrerelease: false
        }),
        ...patch
      }
    }
    setForm(next)
    if (!await commit(next)) return
    const st = await window.lucent.getUpdateState()
    setUpdateState(st)
    if (toastMsg) pushToast(toastMsg, 'success')
  }

  const handleCheckUpdates = async (): Promise<void> => {
    // Save repo input first if user edited it
    if ((form.updates?.githubRepo || '') !== (settings.updates?.githubRepo || '')) {
      if (!await commit(form)) return
    }
    const st = await window.lucent.checkForUpdates()
    setUpdateState(st)
    if (st.status === 'up-to-date') {
      pushToast(`当前已是最新版本 v${st.currentVersion}`, 'success')
    } else if (st.status === 'available') {
      pushToast(`发现新版本 Lucent v${st.latestVersion}！`, 'info')
    } else if (st.status === 'downloaded') {
      pushToast(`Lucent v${st.latestVersion} 已就绪，可立即重启安装`, 'success')
    } else if (st.status === 'error' && st.error) {
      pushToast(st.error, 'warn')
    }
  }

  const handleDownloadUpdate = async (): Promise<void> => {
    const st = await window.lucent.downloadUpdate()
    setUpdateState(st)
  }

  const handleCancelUpdateDownload = async (): Promise<void> => {
    const st = await window.lucent.cancelUpdateDownload()
    setUpdateState(st)
    pushToast('已取消更新包下载', 'info')
  }

  const handleInstallUpdate = async (): Promise<void> => {
    const res = await window.lucent.installUpdate()
    if (!res.ok && res.error) {
      pushToast(res.error, 'warn')
    }
  }

  const applyMcpPatch = async (patch: Partial<LucentSettings['mcp']>, toastMsg?: string): Promise<void> => {
    const next: LucentSettings = {
      ...form,
      mcp: { ...form.mcp, ...patch }
    }
    setForm(next)
    if (!await commit(next)) return
    const st = await window.lucent.getMcpStatus()
    setMcpStatus(st)
    if (st.error) pushToast(st.error, 'warn')
    else if (toastMsg) pushToast(toastMsg, 'success')
  }

  const handleRotateMcpToken = async (): Promise<void> => {
    const res = await window.lucent.rotateMcpToken()
    setSettings(res.settings)
    setForm(res.settings)
    setMcpStatus(res.status)
    pushToast('已重置 MCP 访问密钥（stdio 桥接与 CLI 会自动同步新密钥）', 'success')
  }

  const handleInstallSkill = async (): Promise<void> => {
    setInstallingSkill(true)
    const res = await window.lucent.installMcpSkill()
    setInstallingSkill(false)
    setMcpStatus(await window.lucent.getMcpStatus())
    pushToast(res.message, res.ok ? 'success' : 'warn')
  }

  const copyTextWithFeedback = (key: string, value: string, label: string): void => {
    void navigator.clipboard.writeText(value)
    setCopiedSnippet(key)
    pushToast(`已复制${label}`, 'success')
    setTimeout(() => setCopiedSnippet((cur) => (cur === key ? null : cur)), 1800)
  }

  const handleSaveProfile = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault()
    if (!pfName.trim() && !pfEmail.trim() && !pfPhone.trim() && !pfAddress.trim()) {
      pushToast('请至少填写一项常用信息', 'warn')
      return
    }
    await window.lucent.autofillUpsert({
      label: pfLabel.trim() || pfName.trim() || '常用资料',
      fullName: pfName.trim(),
      email: pfEmail.trim(),
      phone: pfPhone.trim(),
      company: pfCompany.trim() || undefined,
      address: pfAddress.trim() || undefined,
      city: pfCity.trim() || undefined,
      postalCode: pfZip.trim() || undefined,
      taxId: pfTaxId.trim() || undefined
    })
    setAutofillProfiles(await window.lucent.autofillList())
    setPfLabel('')
    setPfName('')
    setPfEmail('')
    setPfPhone('')
    setPfCompany('')
    setPfAddress('')
    setPfCity('')
    setPfZip('')
    setPfTaxId('')
    setAddingProfile(false)
    pushToast('已保存表单自动填充资料（网页输入框右键即可一键填入）', 'success')
  }

  const handleSetDefaultBrowser = async (): Promise<void> => {
    const res = await window.lucent.setAsDefaultBrowser()
    setDefaultBrowser({
      isDefaultHttp: res.isDefaultHttp,
      isDefaultHttps: res.isDefaultHttps,
      platform: defaultBrowser?.platform || 'win32'
    })
    pushToast(
      res.isDefaultHttp || res.isDefaultHttps
        ? 'Lucent 已注册为系统默认浏览器'
        : IS_MAC
          ? '已打开 macOS 系统设置，请在「默认网页浏览器」中选择 Lucent'
          : '已注册协议并打开 Windows 默认应用设置，请在列表中选择 Lucent',
      'info'
    )
  }

  const handleSave = async (): Promise<void> => {
    if (!await commit(form)) return
    pushToast('配置已安全保存至本地', 'success')
  }

  const handleThemePick = async (theme: ThemeId): Promise<void> => {
    applyThemeVars(theme)
    const next = { ...form, theme }
    setForm(next)
    if (!await commit(next)) return
    pushToast('已实时切换动态光影场景', 'success')
  }

  const handleLayoutPick = async (layout: LayoutMode): Promise<void> => {
    const next = { ...form, layout }
    setForm(next)
    if (await commit(next)) await switchLayout(layout)
  }

  const handleClearData = async (): Promise<void> => {
    if (!clearOpts.history && !clearOpts.cache && !clearOpts.cookies) return
    setClearing(true)
    await window.lucent.clearBrowsingData(clearOpts)
    setClearing(false)
    pushToast('已清除所选浏览数据', 'success')
  }

  const handleClearTranslateCache = async (): Promise<void> => {
    setClearingTrCache(true)
    try {
      const res = await window.lucent.clearTranslationCache()
      const fresh = await window.lucent.getTranslationCacheStats()
      setTrCacheStats(fresh)
      pushToast(`已清空双语翻译缓存（共清除 ${res.cleared} 条段落）`, 'success')
    } finally {
      setClearingTrCache(false)
    }
  }

  const runTest = async (provider: 'deepseek' | 'openai' | 'ollama'): Promise<void> => {
    setTesting(provider)
    const res = await window.lucent.testProvider(provider, form)
    setTestResults((prev) => ({ ...prev, [provider]: res }))
    setTesting(null)
  }

  const navItems: Array<{
    id: SettingsTab
    label: string
    desc: string
    icon: React.ReactNode
    badgeDot?: boolean
  }> = [
    {
      id: 'account',
      label: '账号与云同步',
      desc: syncConnected ? `${syncAccountLabel} · 多设备同步` : 'GitHub 登录 · 跨电脑发标签',
      icon: <Cloud className="w-4 h-4" />,
      badgeDot: syncConnected
    },
    { id: 'appearance', label: '艺术壁纸与布局', desc: 'WebGL 场景与玻璃布局', icon: <Palette className="w-4 h-4" /> },
    { id: 'browser', label: '浏览器与隐私', desc: '主页、缩放、下载与清理', icon: <Shield className="w-4 h-4" /> },
    {
      id: 'mcp',
      label: 'MCP 与 AI 接管',
      desc: '后台 AI 空间 · CLI / Skill',
      icon: <Cable className="w-4 h-4" />,
      badgeDot: Boolean(mcpStatus?.running)
    },
    {
      id: 'updates',
      label: '软件更新',
      desc:
        updateState?.status === 'available' || updateState?.status === 'downloaded'
          ? `发现新版本 v${updateState.latestVersion}`
          : `v${updateState?.currentVersion || LUCENT_APP_VERSION} · GitHub 自动更新`,
      icon: <ArrowUpCircle className="w-4 h-4" />,
      badgeDot:
        updateState?.status === 'available' || updateState?.status === 'downloaded'
    },
    { id: 'deepseek', label: 'DeepSeek', desc: 'Brain 1 · 文本与 R1 推理', icon: <Brain className="w-4 h-4" /> },
    { id: 'openai', label: 'OpenAI', desc: 'Brain 2 · 多模态视觉', icon: <Sparkles className="w-4 h-4" /> },
    { id: 'local', label: '本地向量', desc: 'Brain 0 · 离线记忆引擎', icon: <Cpu className="w-4 h-4" /> }
  ]

  return (
    <div className="w-full h-full flex overflow-hidden select-text">
      {/* Left Translucent Glass Nav */}
      <aside className="w-[244px] h-full border-r border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-4 flex flex-col gap-2 shrink-0">
        <div className="px-2 pb-3 border-b border-[var(--border-hairline)]">
          <div className="flex items-center gap-2">
            <LucentMark size={20} />
            <h1 className="text-[15px] font-semibold text-[var(--text-primary)]">浏览器设置</h1>
          </div>
          <p className="text-[11px] text-[var(--text-muted)] mt-1.5 flex items-center gap-1">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
            密钥由系统 safeStorage 加密
          </p>
        </div>

        <nav className="flex-1 space-y-1 pt-1">
          {navItems.map((item) => {
            const active = activeSection === item.id
            return (
              <button
                key={item.id}
                onClick={() => setActiveSection(item.id)}
                className="relative w-full text-left px-3 py-2.5 rounded-xl transition cursor-pointer"
              >
                {active && (
                  <motion.div
                    layoutId="settingsGlassNavPill"
                    transition={{ type: 'spring', stiffness: 460, damping: 34 }}
                    style={{ boxShadow: 'inset 0 1px 0 var(--specular), var(--shadow-tab)' }}
                    className="absolute inset-0 rounded-xl bg-[var(--bg-active)]"
                  />
                )}
                <div
                  className={`relative z-10 flex items-center gap-2.5 ${
                    active
                      ? 'text-[var(--text-primary)]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {item.icon}
                  <div className="min-w-0 flex-1">
                    <div className="text-[12.5px] font-semibold leading-tight flex items-center gap-1.5">
                      <span>{item.label}</span>
                      {item.badgeDot && (
                        <span className="w-2 h-2 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.8)] shrink-0" />
                      )}
                    </div>
                    <div className="text-[10.5px] text-[var(--text-muted)] truncate mt-0.5">
                      {item.desc}
                    </div>
                  </div>
                </div>
              </button>
            )
          })}
        </nav>

        <motion.button
          whileHover={{ scale: 1.02 }}
          whileTap={{ scale: 0.97 }}
          onClick={() => void handleSave()}
          className="w-full h-9 rounded-full lucent-cta font-medium text-[12.5px] flex items-center justify-center gap-1.5 cursor-pointer"
        >
          <Save className="w-3.5 h-3.5" />
          <span>保存设置</span>
        </motion.button>
      </aside>

      {/* Right Settings Canvas */}
      <div className="flex-1 min-w-0 h-full overflow-y-auto px-5 py-5">
        <motion.div
          key={activeSection}
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ type: 'spring', stiffness: 400, damping: 32 }}
          className={activeSection === 'mcp' ? 'max-w-[1160px] pb-8' : 'max-w-[680px] space-y-6 pb-10'}
        >
          {activeSection === 'account' && (
            <>
              <div>
                <h2 className="text-[18px] font-semibold text-[var(--text-primary)] tracking-tight">
                  GitHub 账号与跨设备端到端同步
                </h2>
                <p className="text-[12.5px] text-[var(--text-secondary)] mt-1">
                  在多台电脑登录同一 GitHub 账号与加密口令，即可同步浏览器配置、书签密码，并将任意设备的全部空间、分组与标签页一键发往另一台电脑静默打开。
                </p>
              </div>
              <CloudSyncCenter onToast={(msg, tone) => pushToast(msg, tone)} />
            </>
          )}

          {activeSection === 'appearance' && (
            <>
              <div className="p-4 rounded-2xl border border-[var(--tint-border)] bg-[var(--tint-soft)] flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <div className="text-[14px] font-semibold text-[var(--text-primary)] flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-[var(--tint)] shrink-0" />
                    <span>界面自由拼装工作室（所见即所得）</span>
                  </div>
                  <p className="text-[12px] text-[var(--text-secondary)] mt-1 leading-relaxed">
                    实时切换单行 / 双行 / 垂直栏骨架、自由拖动排序右上工具栏图标、调节玻璃浓度与圆角，并可保存你的专属布局预设。
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void window.lucent.openStudioPopover()}
                  className="h-9 px-4 rounded-full lucent-cta text-[12px] font-semibold shrink-0 cursor-pointer flex items-center gap-1.5"
                >
                  <span>打开拼装工作室</span>
                </button>
              </div>

              <div>
                <h2 className="text-[18px] font-semibold text-[var(--text-primary)] tracking-tight">
                  空间主题
                </h2>
                <p className="text-[12.5px] text-[var(--text-secondary)] mt-1">
                  在新标签页预览空间主题。动态场景可在工作室中暂停。
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3.5">
                {THEME_LIST.map((theme, idx) => {
                  const selected = form.theme === theme.id
                  return (
                    <GlassCard
                      key={theme.id}
                      delay={idx * 0.04}
                      iridescent={selected}
                      onClick={() => void handleThemePick(theme.id)}
                      className="p-3"
                    >
                      <div
                        style={{
                          background: isEdition(theme.id)
                            ? `url("${movies[theme.id].poster}") center / cover`
                            : `linear-gradient(135deg, ${theme.swatch.join(', ')})`
                        }}
                        className="h-20 rounded-xl border border-white/30 p-2.5 flex items-end justify-between mb-2.5 shadow-inner"
                      >
                        <span className="px-2 py-0.5 rounded-full bg-white/30 backdrop-blur-md text-[10px] font-medium text-white">
                          {isEdition(theme.id) ? '动态场景' : theme.id === 'moonlight' ? '静态场景' : '流光背景'}
                        </span>
                        {selected && (
                          <span className="w-5 h-5 rounded-full bg-white text-slate-950 flex items-center justify-center shadow">
                            <Check className="w-3 h-3 stroke-[3]" />
                          </span>
                        )}
                      </div>
                      <div className="text-[13.5px] font-semibold text-[var(--text-primary)]">
                        {theme.name}
                      </div>
                      <div className="text-[11px] text-[var(--text-muted)]">{theme.subtitle}</div>
                    </GlassCard>
                  )
                })}
              </div>

              <div className="space-y-3">
                <div className="text-[14px] font-semibold text-[var(--text-primary)]">
                  悬浮玻璃布局
                </div>
                <div className="grid grid-cols-2 gap-3.5">
                  {(
                    [
                      {
                        id: 'top',
                        label: '顶部悬浮胶囊栏',
                        desc: '单行脱离边框的悬浮液态玻璃胶囊',
                        icon: <PanelTop className="w-4 h-4" />
                      },
                      {
                        id: 'vertical',
                        label: '左侧悬浮垂直栏',
                        desc: 'Arc 风格多标签垂直玻璃面板',
                        icon: <PanelLeft className="w-4 h-4" />
                      }
                    ] as const
                  ).map((item) => {
                    const active = form.layout === item.id
                    return (
                      <GlassCard
                        key={item.id}
                        iridescent={active}
                        onClick={() => void handleLayoutPick(item.id)}
                        className="p-3.5"
                      >
                        <div className="flex items-start gap-3">
                          <div className="w-8 h-8 rounded-xl bg-[var(--bg-subtle)] flex items-center justify-center text-[var(--text-primary)] shrink-0">
                            {item.icon}
                          </div>
                          <div className="min-w-0">
                            <div className="text-[13px] font-semibold text-[var(--text-primary)]">
                              {item.label}
                            </div>
                            <div className="text-[11px] text-[var(--text-muted)] mt-0.5">
                              {item.desc}
                            </div>
                          </div>
                        </div>
                      </GlassCard>
                    )
                  })}
                </div>
              </div>
            </>
          )}

          {activeSection === 'browser' && (
            <>
              <div>
                <h2 className="text-[18px] font-semibold text-[var(--text-primary)] tracking-tight">
                  浏览器通用与隐私设置
                </h2>
                <p className="text-[12.5px] text-[var(--text-secondary)] mt-1">
                  管理启动主页、默认搜索、缩放比例、下载行为以及浏览数据清理。
                </p>
              </div>

              <section className="rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] p-5 space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <span className="text-[12px] font-medium text-[var(--text-secondary)] block">
                      默认搜索引擎
                    </span>
                    <GlassDropdown<SearchEngineId>
                      fullWidth
                      value={form.searchEngine}
                      onChange={(searchEngine) => setForm({ ...form, searchEngine })}
                      options={[
                        { value: 'bing', label: 'Bing 必应', hint: '中英文均衡稳定' },
                        { value: 'google', label: 'Google', hint: '全球技术检索首选' },
                        { value: 'baidu', label: '百度', hint: '中文生活资讯' }
                      ]}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <span className="text-[12px] font-medium text-[var(--text-secondary)] block">
                      默认网页缩放比例
                    </span>
                    <GlassDropdown<string>
                      fullWidth
                      value={String(form.browser.defaultZoom)}
                      onChange={(val) =>
                        setForm({
                          ...form,
                          browser: { ...form.browser, defaultZoom: Number(val) }
                        })
                      }
                      options={[
                        { value: '0.9', label: '90%（更紧凑）' },
                        { value: '1', label: '100%（默认）' },
                        { value: '1.1', label: '110%（舒适阅读）' },
                        { value: '1.25', label: '125%（大字模式）' }
                      ]}
                    />
                  </div>

                  <label className="space-y-1.5 col-span-2">
                    <span className="text-[12px] font-medium text-[var(--text-secondary)]">
                      启动主页地址（默认 lucent://newtab）
                    </span>
                    <input
                      type="text"
                      value={form.browser.homepage}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          browser: { ...form.browser, homepage: e.target.value }
                        })
                      }
                      className="w-full rounded-xl bg-[var(--bg-active)] border border-[var(--border-hairline)] px-3.5 py-2 text-[13px] text-[var(--text-primary)] focus:outline-none focus:border-[var(--border-strong)]"
                    />
                  </label>
                </div>

                <div className="border-t border-[var(--border-hairline)] pt-4 space-y-3.5">
                  <div className="flex items-center justify-between gap-4">
                    <div>
                      <div className="text-[13px] font-medium text-[var(--text-primary)]">
                        下载文件前询问保存位置
                      </div>
                      <div className="text-[11px] text-[var(--text-muted)]">
                        关闭时自动静默保存至系统「下载」文件夹
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void window.lucent.openDownloadsDir()}
                        className="h-7 px-2.5 rounded-full bg-[var(--bg-active)] hover:bg-[var(--bg-hover)] text-[11px] text-[var(--text-secondary)] flex items-center gap-1 cursor-pointer"
                      >
                        <FolderOpen className="w-3 h-3" />
                        <span>查看目录</span>
                      </button>
                      <GlassToggle
                        checked={form.browser.askBeforeDownload}
                        onChange={(askBeforeDownload) =>
                          setForm({ ...form, browser: { ...form.browser, askBeforeDownload } })
                        }
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-4">
                    <div>
                      <div className="text-[13px] font-medium text-[var(--text-primary)]">
                        记录本地浏览历史
                      </div>
                      <div className="text-[11px] text-[var(--text-muted)]">
                        仅保存在本机，按 Ctrl+H 随时查看或清空
                      </div>
                    </div>
                    <GlassToggle
                      checked={form.browser.recordHistory}
                      onChange={(recordHistory) =>
                        setForm({ ...form, browser: { ...form.browser, recordHistory } })
                      }
                    />
                  </div>

                  <div className="flex items-center justify-between gap-4">
                    <div>
                      <div className="text-[13px] font-medium text-[var(--text-primary)]">
                        启动时自动恢复上次工作现场（休眠省内存）
                      </div>
                      <div className="text-[11px] text-[var(--text-muted)]">
                        重启后完整还原所有 Spaces、分组与标签，后台页自动休眠（0 MB）
                      </div>
                    </div>
                    <GlassToggle
                      checked={form.browser.restoreSession !== false}
                      onChange={(restoreSession) =>
                        setForm({ ...form, browser: { ...form.browser, restoreSession } })
                      }
                    />
                  </div>

                  <div className="flex items-center justify-between gap-4">
                    <div>
                      <div className="text-[13px] font-medium text-[var(--text-primary)]">
                        内置轻量广告与追踪器拦截护盾
                      </div>
                      <div className="text-[11px] text-[var(--text-muted)]">
                        拦截第三方广告脚本与追踪像素，净化页面同时额外降低 20–35% 单页内存
                      </div>
                    </div>
                    <GlassToggle
                      checked={form.browser.adBlockEnabled !== false}
                      onChange={(adBlockEnabled) =>
                        setForm({ ...form, browser: { ...form.browser, adBlockEnabled } })
                      }
                    />
                  </div>

                  <div className="flex items-center justify-between gap-4">
                    <div>
                      <div className="text-[13px] font-medium text-[var(--text-primary)]">
                        本地离线语义浏览记忆索引
                      </div>
                      <div className="text-[11px] text-[var(--text-muted)]">
                        在本机建立正文语义向量（零隐私上传），在历史页可按意思找回看过的页面
                      </div>
                    </div>
                    <GlassToggle
                      checked={form.browser.semanticMemoryEnabled !== false}
                      onChange={(semanticMemoryEnabled) =>
                        setForm({ ...form, browser: { ...form.browser, semanticMemoryEnabled } })
                      }
                    />
                  </div>

                  <div className="flex items-center justify-between gap-4">
                    <div>
                      <div className="text-[13px] font-medium text-[var(--text-primary)]">
                        启用全局右键鼠标手势
                      </div>
                      <div className="text-[11px] text-[var(--text-muted)]">
                        按住右键拖动：左后退 · 右前进 · 下新建 · 上回顶 · 下右关闭 · 上下刷新
                      </div>
                    </div>
                    <GlassToggle
                      checked={form.browser.mouseGesturesEnabled !== false}
                      onChange={(mouseGesturesEnabled) =>
                        setForm({ ...form, browser: { ...form.browser, mouseGesturesEnabled } })
                      }
                    />
                  </div>
                </div>
              </section>

              {/* Encrypted Password Vault & Autofill */}
              <section className="rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] p-5">
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <div className="text-[14px] font-semibold text-[var(--text-primary)]">
                      加密密码库与自动填充
                    </div>
                    <div className="text-[11.5px] text-[var(--text-muted)] mt-0.5">
                      登录网站时自动提示保存，支持自定义保护密码（AES-256 专属加密）、一键填充与按空间隔离账号
                    </div>
                  </div>
                  <div className="flex items-center gap-2.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => void window.lucent.createTab('lucent://passwords', true)}
                      className="h-8 px-3.5 rounded-full bg-[var(--bg-active)] hover:bg-[var(--bg-hover)] border border-[var(--border-hairline)] text-[12px] font-medium text-[var(--text-primary)] flex items-center gap-1.5 cursor-pointer transition"
                    >
                      <KeyRound className="w-3.5 h-3.5 text-[var(--tint)]" />
                      <span>打开密码库</span>
                    </button>
                    <GlassToggle
                      checked={form.browser.passwordAutofillEnabled !== false}
                      onChange={(passwordAutofillEnabled) =>
                        setForm({
                          ...form,
                          browser: { ...form.browser, passwordAutofillEnabled }
                        })
                      }
                    />
                  </div>
                </div>
              </section>

              {/* Performance & Multi-Tab Memory Saver */}
              <section className="rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] p-5 space-y-4">
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <div className="text-[14px] font-semibold text-[var(--text-primary)]">
                      性能与多标签内存优化（Memory Saver）
                    </div>
                    <div className="text-[11.5px] text-[var(--text-muted)]">
                      自动休眠空闲或超出上限的后台网页进程，多开 20+ 标签依然极速省内存（自动保护固定标签与音频标签）
                    </div>
                  </div>
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.95 }}
                    onClick={() => void window.lucent.boostMemory()}
                    className="h-8 px-3.5 rounded-full lucent-cta text-[12px] font-medium flex items-center gap-1.5 cursor-pointer shrink-0"
                  >
                    <Zap className="w-3.5 h-3.5" />
                    <span>一键释放内存</span>
                  </motion.button>
                </div>

                <div className="flex items-center justify-between gap-4 pt-1">
                  <div>
                    <div className="text-[13px] font-medium text-[var(--text-primary)]">
                      启用智能后台标签自动休眠
                    </div>
                    <div className="text-[11px] text-[var(--text-muted)]">
                      休眠后的标签页释放全部渲染进程内存（0 MB），点击标签即可瞬间恢复
                    </div>
                  </div>
                  <GlassToggle
                    checked={form.performance.memorySaverEnabled}
                    onChange={(memorySaverEnabled) =>
                      setForm({
                        ...form,
                        performance: { ...form.performance, memorySaverEnabled }
                      })
                    }
                  />
                </div>

                <div className="grid grid-cols-3 gap-3.5">
                  <div className="space-y-1.5">
                    <span className="text-[12px] font-medium text-[var(--text-secondary)] block">
                      最大同时活跃网页数
                    </span>
                    <GlassDropdown<string>
                      fullWidth
                      value={String(form.performance.maxActiveTabs)}
                      onChange={(val) =>
                        setForm({
                          ...form,
                          performance: { ...form.performance, maxActiveTabs: Number(val) }
                        })
                      }
                      options={[
                        { value: '4', label: '4 个（极致省内存）' },
                        { value: '6', label: '6 个', badge: '推荐' },
                        { value: '8', label: '8 个' },
                        { value: '12', label: '12 个' },
                        { value: '0', label: '不限制' }
                      ]}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <span className="text-[12px] font-medium text-[var(--text-secondary)] block">
                      空闲自动休眠时长
                    </span>
                    <GlassDropdown<string>
                      fullWidth
                      value={String(form.performance.idleHibernateMinutes)}
                      onChange={(val) =>
                        setForm({
                          ...form,
                          performance: { ...form.performance, idleHibernateMinutes: Number(val) }
                        })
                      }
                      options={[
                        { value: '3', label: '3 分钟' },
                        { value: '5', label: '5 分钟' },
                        { value: '10', label: '10 分钟', badge: '推荐' },
                        { value: '30', label: '30 分钟' },
                        { value: '0', label: '关闭定时休眠' }
                      ]}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <span className="text-[12px] font-medium text-[var(--text-secondary)] block">
                      动态壁纸渲染模式
                    </span>
                    <GlassDropdown<BackdropQualityMode>
                      fullWidth
                      value={form.performance.backdropMode}
                      onChange={(backdropMode) =>
                        setForm({
                          ...form,
                          performance: { ...form.performance, backdropMode }
                        })
                      }
                      options={[
                        {
                          value: 'adaptive',
                          label: '智能节能',
                          hint: '0.55× 降采样 · 浏览网页自动降频',
                          badge: '推荐'
                        },
                        {
                          value: 'smooth',
                          label: '流畅动态',
                          hint: '新标签页 60fps 全帧率流体'
                        },
                        {
                          value: 'static',
                          label: '极省静态',
                          hint: '仅切换主题时渐变，日常近 0% GPU'
                        }
                      ]}
                    />
                  </div>
                </div>

                {/* No-GPU / Software Render Compatibility & Live GPU Detection */}
                <div className="pt-3 border-t border-[var(--border-hairline)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-[12.5px] font-semibold text-[var(--text-primary)]">
                        无 GPU / 图形渲染兼容模式
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10.5px] font-semibold ${
                          browser.graphicsTier === 'software'
                            ? 'bg-amber-500/15 text-amber-600 dark:text-amber-300 border border-amber-500/30'
                            : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 border border-emerald-500/30'
                        }`}
                      >
                        {browser.graphicsTier === 'software'
                          ? '当前：无 GPU 极速软件渲染'
                          : '当前：硬件 GPU 加速'}
                      </span>
                    </div>
                    <div className="text-[11px] text-[var(--text-muted)] leading-relaxed">
                      {browser.graphicsReason ||
                        '自动探测本机显卡能力；无独立/核显 GPU、虚拟机或远程桌面下自动关闭高耗 CPU 高斯模糊与冗余动效。'}
                    </div>
                  </div>
                  <div className="w-full sm:w-[230px] shrink-0">
                    <GlassDropdown<GraphicsRenderMode>
                      fullWidth
                      value={form.performance.graphicsMode ?? 'auto'}
                      onChange={(graphicsMode) =>
                        setForm({
                          ...form,
                          performance: { ...form.performance, graphicsMode }
                        })
                      }
                      options={[
                        {
                          value: 'auto',
                          label: '自动探测适配',
                          hint: '无 GPU / 虚拟机自动切零模糊极速模式',
                          badge: '推荐'
                        },
                        {
                          value: 'software',
                          label: '强制无 GPU 极速模式',
                          hint: '零 CPU 模糊 · 下次启动禁用 GPU 进程省内存'
                        },
                        {
                          value: 'gpu',
                          label: '始终完整光学玻璃',
                          hint: '强制启用完整液态玻璃与动效'
                        }
                      ]}
                    />
                  </div>
                </div>
              </section>

              {/* #9 General Form Autofill Profiles & Spellcheck */}
              <section className="rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] p-5 space-y-4">
                <div className="flex items-center justify-between gap-4">
                  <div className="flex items-center gap-2.5">
                    <UserCheck className="w-4.5 h-4.5 text-[var(--tint)] shrink-0" />
                    <div>
                      <div className="text-[14px] font-semibold text-[var(--text-primary)]">
                        常用表单信息自动填充 & 拼写检查
                      </div>
                      <div className="text-[11.5px] text-[var(--text-muted)]">
                        保存姓名、手机、邮箱、收货地址与开票抬头，在任意网页输入框右键即可一键填入
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setAddingProfile((v) => !v)}
                    className="h-8 px-3 rounded-full lucent-cta text-[11.5px] font-medium flex items-center gap-1 cursor-pointer shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>新增资料</span>
                  </button>
                </div>

                {addingProfile && (
                  <form
                    onSubmit={(e) => void handleSaveProfile(e)}
                    className="p-3.5 rounded-xl bg-[var(--bg-active)]/75 border border-[var(--border-hairline)] space-y-2.5"
                  >
                    <div className="grid grid-cols-2 gap-2.5">
                      <input
                        type="text"
                        value={pfLabel}
                        onChange={(e) => setPfLabel(e.target.value)}
                        placeholder="资料名称（如 个人 / 公司开票）"
                        className="h-8 px-2.5 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-hairline)] text-[12px] text-[var(--text-primary)] focus:outline-none"
                      />
                      <input
                        type="text"
                        value={pfName}
                        onChange={(e) => setPfName(e.target.value)}
                        placeholder="姓名 / 收件人"
                        className="h-8 px-2.5 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-hairline)] text-[12px] text-[var(--text-primary)] focus:outline-none"
                      />
                      <input
                        type="email"
                        value={pfEmail}
                        onChange={(e) => setPfEmail(e.target.value)}
                        placeholder="常用邮箱"
                        className="h-8 px-2.5 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-hairline)] text-[12px] text-[var(--text-primary)] focus:outline-none"
                      />
                      <input
                        type="tel"
                        value={pfPhone}
                        onChange={(e) => setPfPhone(e.target.value)}
                        placeholder="手机号"
                        className="h-8 px-2.5 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-hairline)] text-[12px] text-[var(--text-primary)] focus:outline-none"
                      />
                      <input
                        type="text"
                        value={pfCompany}
                        onChange={(e) => setPfCompany(e.target.value)}
                        placeholder="公司 / 发票抬头（可选）"
                        className="h-8 px-2.5 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-hairline)] text-[12px] text-[var(--text-primary)] focus:outline-none"
                      />
                      <input
                        type="text"
                        value={pfTaxId}
                        onChange={(e) => setPfTaxId(e.target.value)}
                        placeholder="纳税人识别号（可选）"
                        className="h-8 px-2.5 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-hairline)] text-[12px] text-[var(--text-primary)] focus:outline-none"
                      />
                      <input
                        type="text"
                        value={pfAddress}
                        onChange={(e) => setPfAddress(e.target.value)}
                        placeholder="详细地址"
                        className="col-span-2 h-8 px-2.5 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-hairline)] text-[12px] text-[var(--text-primary)] focus:outline-none"
                      />
                      <input
                        type="text"
                        value={pfCity}
                        onChange={(e) => setPfCity(e.target.value)}
                        placeholder="城市（可选）"
                        className="h-8 px-2.5 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-hairline)] text-[12px] text-[var(--text-primary)] focus:outline-none"
                      />
                      <input
                        type="text"
                        value={pfZip}
                        onChange={(e) => setPfZip(e.target.value)}
                        placeholder="邮编（可选）"
                        className="h-8 px-2.5 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-hairline)] text-[12px] text-[var(--text-primary)] focus:outline-none"
                      />
                    </div>
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setAddingProfile(false)}
                        className="h-7 px-3 rounded-lg bg-[var(--bg-hover)] text-[11.5px] text-[var(--text-secondary)] cursor-pointer"
                      >
                        取消
                      </button>
                      <button
                        type="submit"
                        className="h-7 px-3.5 rounded-lg lucent-cta text-[11.5px] font-medium cursor-pointer"
                      >
                        保存资料
                      </button>
                    </div>
                  </form>
                )}

                {autofillProfiles.length > 0 && (
                  <div className="space-y-1.5">
                    {autofillProfiles.map((p) => (
                      <div
                        key={p.id}
                        className="px-3 py-2 rounded-xl bg-[var(--bg-active)]/60 border border-[var(--border-hairline)] flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="text-[12.5px] font-semibold text-[var(--text-primary)] truncate">
                            {p.label}
                            {p.fullName ? ` · ${p.fullName}` : ''}
                          </div>
                          <div className="text-[11px] text-[var(--text-muted)] truncate">
                            {[p.phone, p.email, p.company, p.address].filter(Boolean).join(' · ')}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            void window.lucent.autofillDelete(p.id).then(setAutofillProfiles)
                          }
                          className="p-1.5 rounded-full hover:bg-rose-500/15 text-[var(--text-muted)] hover:text-rose-500 cursor-pointer shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                <div className="pt-2 border-t border-[var(--border-hairline)] flex items-center justify-between gap-4">
                  <div>
                    <div className="text-[13px] font-medium text-[var(--text-primary)]">
                      输入框实时拼写检查与右键纠错建议
                    </div>
                    <div className="text-[11px] text-[var(--text-muted)]">
                      拼写错误的英文单词下方标记红线，右键即可一键替换或加入词典
                    </div>
                  </div>
                  <GlassToggle
                    checked={form.browser.spellcheckEnabled !== false}
                    onChange={(spellcheckEnabled) =>
                      setForm({ ...form, browser: { ...form.browser, spellcheckEnabled } })
                    }
                  />
                </div>
              </section>

              {/* #11 Independent Proxy Server Configuration */}
              <section className="rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] p-5 space-y-4">
                <div className="flex items-center gap-2.5">
                  <Network className="w-4.5 h-4.5 text-[var(--tint)] shrink-0" />
                  <div>
                    <div className="text-[14px] font-semibold text-[var(--text-primary)]">
                      浏览器独立网络代理（HTTP / SOCKS5 / PAC）
                    </div>
                    <div className="text-[11.5px] text-[var(--text-muted)]">
                      保存后实时作用于全部标签页、隔离空间与无痕窗口，无需改动系统全局代理
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-4 gap-1.5">
                  {(
                    [
                      { id: 'system', label: '跟随系统' },
                      { id: 'direct', label: '直连（无代理）' },
                      { id: 'fixed', label: '自定义代理' },
                      { id: 'pac', label: 'PAC 自动脚本' }
                    ] as Array<{ id: ProxyMode; label: string }>
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setForm({ ...form, proxy: { ...form.proxy, mode: opt.id } })}
                      className={`h-8 rounded-xl text-[12px] font-medium cursor-pointer transition ${
                        form.proxy.mode === opt.id
                          ? 'lucent-cta'
                          : 'bg-[var(--bg-active)]/60 text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                {form.proxy.mode === 'fixed' && (
                  <div className="grid grid-cols-3 gap-2.5">
                    <label className="space-y-1">
                      <span className="text-[11px] text-[var(--text-secondary)]">协议</span>
                      <select
                        value={form.proxy.scheme}
                        onChange={(e) =>
                          setForm({
                            ...form,
                            proxy: {
                              ...form.proxy,
                              scheme: e.target.value as 'http' | 'https' | 'socks5'
                            }
                          })
                        }
                        className="w-full h-9 px-2.5 rounded-xl bg-[var(--bg-active)] border border-[var(--border-hairline)] text-[12.5px] text-[var(--text-primary)] focus:outline-none"
                      >
                        <option value="http">HTTP</option>
                        <option value="https">HTTPS</option>
                        <option value="socks5">SOCKS5</option>
                      </select>
                    </label>
                    <label className="space-y-1">
                      <span className="text-[11px] text-[var(--text-secondary)]">代理主机</span>
                      <input
                        type="text"
                        value={form.proxy.host}
                        onChange={(e) =>
                          setForm({ ...form, proxy: { ...form.proxy, host: e.target.value } })
                        }
                        placeholder="127.0.0.1"
                        className="w-full h-9 px-3 rounded-xl bg-[var(--bg-active)] border border-[var(--border-hairline)] text-[12.5px] text-[var(--text-primary)] focus:outline-none"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-[11px] text-[var(--text-secondary)]">端口</span>
                      <input
                        type="number"
                        value={form.proxy.port}
                        onChange={(e) =>
                          setForm({
                            ...form,
                            proxy: { ...form.proxy, port: Number(e.target.value) || 0 }
                          })
                        }
                        placeholder="7890"
                        className="w-full h-9 px-3 rounded-xl bg-[var(--bg-active)] border border-[var(--border-hairline)] text-[12.5px] text-[var(--text-primary)] focus:outline-none"
                      />
                    </label>
                    <label className="col-span-3 space-y-1">
                      <span className="text-[11px] text-[var(--text-secondary)]">
                        绕过列表（逗号分隔，不走代理的地址）
                      </span>
                      <input
                        type="text"
                        value={form.proxy.bypassRules}
                        onChange={(e) =>
                          setForm({
                            ...form,
                            proxy: { ...form.proxy, bypassRules: e.target.value }
                          })
                        }
                        placeholder="localhost,127.0.0.1,<local>"
                        className="w-full h-9 px-3 rounded-xl bg-[var(--bg-active)] border border-[var(--border-hairline)] text-[12px] text-[var(--text-primary)] focus:outline-none"
                      />
                    </label>
                  </div>
                )}

                {form.proxy.mode === 'pac' && (
                  <label className="block space-y-1">
                    <span className="text-[11px] text-[var(--text-secondary)]">PAC 脚本 URL</span>
                    <input
                      type="text"
                      value={form.proxy.pacUrl}
                      onChange={(e) =>
                        setForm({ ...form, proxy: { ...form.proxy, pacUrl: e.target.value } })
                      }
                      placeholder="http://127.0.0.1:7890/proxy.pac"
                      className="w-full h-9 px-3 rounded-xl bg-[var(--bg-active)] border border-[var(--border-hairline)] text-[12.5px] text-[var(--text-primary)] focus:outline-none"
                    />
                  </label>
                )}
              </section>

              {/* #10 Chrome Extensions & #12 Default Browser Registration */}
              <section className="rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] p-5 space-y-4">
                <div className="flex items-center justify-between gap-4">
                  <div className="flex items-center gap-2.5">
                    <Puzzle className="w-4.5 h-4.5 text-[var(--tint)] shrink-0" />
                    <div>
                      <div className="text-[14px] font-semibold text-[var(--text-primary)]">
                        Chrome 扩展程序（支持加载解压扩展）
                      </div>
                      <div className="text-[11.5px] text-[var(--text-muted)]">
                        通过 lucent://extensions 管理已安装的 Chromium 扩展插件
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void window.lucent.createTab('lucent://extensions', true)}
                    className="h-8 px-3.5 rounded-full bg-[var(--bg-active)] hover:bg-[var(--bg-hover)] border border-[var(--border-hairline)] text-[12px] font-medium text-[var(--text-primary)] cursor-pointer shrink-0"
                  >
                    管理扩展程序
                  </button>
                </div>

                <div className="pt-3 border-t border-[var(--border-hairline)] flex items-center justify-between gap-4">
                  <div className="flex items-center gap-2.5">
                    <Globe className="w-4.5 h-4.5 text-[var(--tint)] shrink-0" />
                    <div>
                      <div className="text-[14px] font-semibold text-[var(--text-primary)]">
                        默认浏览器与外部链接唤起（http / https）
                      </div>
                      <div className="text-[11.5px] text-[var(--text-muted)]">
                        {defaultBrowser?.isDefaultHttp || defaultBrowser?.isDefaultHttps
                          ? 'Lucent 已是当前系统的默认浏览器，外部应用链接将直接在本浏览器打开'
                          : '注册后，从微信、飞书或终端点击的网页链接将自动在 Lucent 新标签中打开'}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleSetDefaultBrowser()}
                    className="h-8 px-3.5 rounded-full lucent-cta text-[12px] font-medium cursor-pointer shrink-0"
                  >
                    {defaultBrowser?.isDefaultHttp || defaultBrowser?.isDefaultHttps
                      ? '已设为默认'
                      : '设为默认浏览器'}
                  </button>
                </div>
              </section>

              {/* Privacy Clear Browsing Data */}
              <section className="rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] p-5 space-y-3.5">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="text-[14px] font-semibold text-[var(--text-primary)]">
                      清除浏览数据
                    </div>
                    <div className="text-[11.5px] text-[var(--text-muted)]">
                      按需清理历史记录、网页缓存或站点 Cookie 登录态
                    </div>
                  </div>
                  <motion.button
                    whileTap={{ scale: 0.95 }}
                    disabled={clearing}
                    onClick={() => void handleClearData()}
                    className="h-8 px-3.5 rounded-full bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-600 dark:text-rose-300 text-[12px] font-medium flex items-center gap-1.5 cursor-pointer"
                  >
                    {clearing ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Trash2 className="w-3.5 h-3.5" />
                    )}
                    <span>立即清除</span>
                  </motion.button>
                </div>

                <div className="flex flex-wrap gap-2">
                  {(
                    [
                      { key: 'history', label: '浏览历史记录' },
                      { key: 'cache', label: '网页缓存文件' },
                      { key: 'cookies', label: 'Cookie 与登录态' }
                    ] as const
                  ).map((item) => {
                    const checked = clearOpts[item.key]
                    return (
                      <button
                        key={item.key}
                        type="button"
                        onClick={() =>
                          setClearOpts((prev) => ({ ...prev, [item.key]: !prev[item.key] }))
                        }
                        className={`px-3 py-1.5 rounded-full text-[12px] font-medium border flex items-center gap-1.5 transition cursor-pointer ${
                          checked
                            ? 'bg-[var(--bg-active)] border-[var(--text-primary)] text-[var(--text-primary)]'
                            : 'bg-transparent border-[var(--border-hairline)] text-[var(--text-secondary)]'
                        }`}
                      >
                        <span
                          className={`w-3.5 h-3.5 rounded flex items-center justify-center ${
                            checked
                              ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                              : 'border border-[var(--border-hairline)]'
                          }`}
                        >
                          {checked && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                        </span>
                        <span>{item.label}</span>
                      </button>
                    )
                  })}
                </div>
              </section>

              {/* Bilingual Translation Local Cache */}
              <section className="rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] p-5">
                <div className="flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-[14px] font-semibold text-[var(--text-primary)]">
                      <Languages className="w-4 h-4 text-[var(--tint)] shrink-0" />
                      <span>双语翻译本地缓存</span>
                    </div>
                    <div className="text-[11.5px] text-[var(--text-muted)] mt-0.5">
                      已自动缓存{' '}
                      <span className="font-medium text-[var(--text-primary)]">
                        {trCacheStats ? trCacheStats.entries : 0}
                      </span>{' '}
                      段译文（{formatBytesMB(trCacheStats?.bytes)}）· 再次打开或刷新页面自动秒出，按住{' '}
                      <kbd className="px-1 py-0.5 rounded bg-[var(--bg-hover)] text-[10.5px]">Shift</kbd> 点击双语图标可强制重译
                    </div>
                  </div>
                  <motion.button
                    whileTap={{ scale: 0.95 }}
                    disabled={clearingTrCache || !trCacheStats || trCacheStats.entries === 0}
                    onClick={() => void handleClearTranslateCache()}
                    className="h-8 px-3.5 rounded-full bg-[var(--bg-hover)] hover:bg-rose-500/15 border border-[var(--border-hairline)] hover:border-rose-500/30 text-[var(--text-primary)] hover:text-rose-500 disabled:opacity-40 text-[12px] font-medium flex items-center gap-1.5 transition cursor-pointer shrink-0"
                  >
                    {clearingTrCache ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Trash2 className="w-3.5 h-3.5" />
                    )}
                    <span>清空缓存</span>
                  </motion.button>
                </div>
              </section>

              {/* Keyboard Shortcuts Reference */}
              <section className="rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] p-5 space-y-3">
                <div className="flex items-center gap-2 text-[14px] font-semibold text-[var(--text-primary)]">
                  <Keyboard className="w-4 h-4" />
                  <span>浏览器快捷键一览</span>
                </div>
                <div className="grid grid-cols-2 gap-x-6 gap-y-2 text-[12px]">
                  {SHORTCUTS.map(([label, keys]) => (
                    <div
                      key={label}
                      className="flex items-center justify-between py-1 border-b border-[var(--border-hairline)]"
                    >
                      <span className="text-[var(--text-secondary)]">{label}</span>
                      <kbd className="px-2 py-0.5 rounded-md bg-[var(--bg-active)] text-[11px] font-mono text-[var(--text-primary)]">
                        {keys}
                      </kbd>
                    </div>
                  ))}
                </div>
              </section>
            </>
          )}

          {activeSection === 'mcp' && (() => {
            const st = mcpStatus
            const stdioPath = (st?.stdioBridgePath || 'mcp/lucent-mcp.mjs').replace(/\\/g, '/')
            const cliPath = (st?.cliPath || 'mcp/lucent-cli.mjs').replace(/\\/g, '/')
            const endpointUrl = st?.endpointUrl || `http://127.0.0.1:${form.mcp.port}/mcp`
            const tokenValue = st?.token || form.mcp.token || ''

            const stdioJson = JSON.stringify(
              {
                mcpServers: {
                  'lucent-browser': {
                    command: 'node',
                    args: [stdioPath]
                  }
                }
              },
              null,
              2
            )

            const httpJson = JSON.stringify(
              {
                mcpServers: {
                  'lucent-browser': {
                    type: 'streamable-http',
                    url: endpointUrl,
                    headers: {
                      Authorization: `Bearer ${tokenValue}`
                    }
                  }
                }
              },
              null,
              2
            )

            const cliExample = `node "${cliPath}" run <<'JS'\nconst { spaceId, tabId } = await lucent.useOrCreateTaskSpace('AI · 巡检任务', {\n  url: 'https://example.com'\n});\nconst snap = await lucent.snapshot(tabId);\nconsole.log(snap);\nconst errs = await lucent.consoleLogs(tabId, { level: 'error' });\nawait lucent.completeTaskSpace(spaceId);\nreturn { errorCount: errs.length };\nJS`

            return (
              <div className="grid grid-cols-1 min-[1150px]:grid-cols-[1.15fr_1fr] gap-3">
                <div className="col-span-full">
                  <h2 className="text-[20px] font-semibold tracking-tight text-[var(--text-primary)]">
                    MCP 与 AI 接管 · 连接诊断中心
                  </h2>
                  <p className="text-[12.5px] text-[var(--text-secondary)] mt-1 leading-relaxed">
                    本机 127.0.0.1 回环服务 · 后台任务空间 · 实时连接检测
                  </p>
                </div>

                {/* Hero Live Status + Master Switch */}
                <GlassCard className="col-span-full p-4 space-y-2">
                  <div className="flex items-start justify-between gap-4">
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
                            st?.running
                              ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-600 dark:text-emerald-300'
                              : 'bg-[var(--bg-subtle)] border-[var(--border-hairline)] text-[var(--text-muted)]'
                          }`}
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              st?.running ? 'bg-emerald-400 animate-pulse' : 'bg-[var(--text-muted)]'
                            }`}
                          />
                          {st?.running ? '本地服务运行中' : '服务已停止'}
                        </span>
                        <span className="text-[11.5px] font-mono text-[var(--text-secondary)]">
                          {endpointUrl}
                        </span>
                      </div>
                      <div className="flex items-center gap-4 text-[11.5px] text-[var(--text-muted)] pt-0.5">
                        <span>活跃 AI 空间：<strong className="text-[var(--text-primary)]">{st?.activeAiSpaces ?? 0}</strong></span>
                        <span>累计调用：<strong className="text-[var(--text-primary)]">{st?.totalCalls ?? 0}</strong> 次</span>
                        <span>仅限本机 127.0.0.1</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2.5 shrink-0">
                      <span className="text-[12px] font-medium text-[var(--text-secondary)]">
                        启用 MCP
                      </span>
                      <GlassToggle
                        checked={form.mcp.enabled}
                        onChange={(enabled) =>
                          void applyMcpPatch(
                            { enabled },
                            enabled ? '已启动本地 Lucent MCP 服务' : '已关闭本地 Lucent MCP 服务'
                          )
                        }
                      />
                    </div>
                  </div>

                  {st?.error && (
                    <div className="px-3.5 py-2.5 rounded-xl bg-rose-500/12 border border-rose-500/30 text-[12px] text-rose-500 dark:text-rose-300 flex items-center gap-2">
                      <XCircle className="w-4 h-4 shrink-0" />
                      <span>{st.error}</span>
                    </div>
                  )}


                  {/* Port & Bearer Token Controls */}
                  <div className="grid grid-cols-12 gap-3 pt-1">
                    <label className="col-span-3 space-y-1">
                      <span className="text-[11.5px] text-[var(--text-secondary)]">本地端口</span>
                      <input
                        type="number"
                        min={1024}
                        max={65535}
                        value={form.mcp.port}
                        onChange={(e) =>
                          setForm({
                            ...form,
                            mcp: { ...form.mcp, port: Math.max(1024, Math.min(65535, Number(e.target.value) || 19388)) }
                          })
                        }
                        className="w-full rounded-xl bg-[var(--bg-active)] border border-[var(--border-hairline)] px-3 py-2 text-[12.5px] font-mono text-[var(--text-primary)] focus:outline-none focus:border-[var(--border-strong)]"
                      />
                    </label>

                    <div className="col-span-9 space-y-1">
                      <span className="text-[11.5px] text-[var(--text-secondary)] flex items-center justify-between">
                        <span>Bearer 访问密钥（safeStorage 加密存储）</span>
                        <button
                          type="button"
                          onClick={() => void handleRotateMcpToken()}
                          className="inline-flex items-center gap-1 text-[11px] text-[var(--tint)] hover:underline cursor-pointer"
                        >
                          <RefreshCw className="w-3 h-3" />
                          <span>重置密钥</span>
                        </button>
                      </span>
                      <div className="flex items-center gap-1.5">
                        <div className="relative flex-1">
                          <input
                            type={showMcpToken ? 'text' : 'password'}
                            readOnly
                            value={tokenValue}
                            className="w-full rounded-xl bg-[var(--bg-active)] border border-[var(--border-hairline)] pl-3 pr-9 py-2 text-[12px] font-mono text-[var(--text-primary)] focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => setShowMcpToken((v) => !v)}
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                          >
                            {showMcpToken ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                          </button>
                        </div>
                        <button
                          type="button"
                          onClick={() => copyTextWithFeedback('token', tokenValue, ' Bearer 密钥')}
                          className="h-9 px-3 rounded-xl bg-[var(--bg-active)] border border-[var(--border-hairline)] hover:border-[var(--border-strong)] text-[12px] text-[var(--text-primary)] flex items-center gap-1.5 cursor-pointer transition shrink-0"
                        >
                          {copiedSnippet === 'token' ? (
                            <Check className="w-3.5 h-3.5 text-emerald-500" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                          <span>复制</span>
                        </button>
                      </div>
                    </div>
                  </div>
                </GlassCard>

                <GlassCard className="min-w-0 p-4">
                  <McpDiagnosticsPanel status={st} />
                </GlassCard>
                <GlassCard className="min-w-0 p-4 space-y-3 max-h-[420px] overflow-y-auto">
                  <div className="text-[13.5px] font-semibold text-[var(--text-primary)] flex items-center gap-2">
                    <Shield className="w-4 h-4 text-[var(--tint)]" />
                    <span>空间隔离与开放能力</span>
                  </div>

                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-4">
                      <div>
                        <div className="text-[13px] font-medium text-[var(--text-primary)]">
                          允许 AI 按需读取 / 操作已有个人标签页
                        </div>
                        <p className="text-[11.5px] text-[var(--text-muted)] mt-0.5">
                          默认仍在后台独立 AI 空间执行不抢焦点；关闭后将强制严格隔离，仅允许操作 AI 自己创建的任务空间。
                        </p>
                      </div>
                      <GlassToggle
                        checked={form.mcp.allowPersonalTabs}
                        onChange={(allowPersonalTabs) =>
                          void applyMcpPatch({ allowPersonalTabs })
                        }
                      />
                    </div>

                    <div className="h-[1px] bg-[var(--border-hairline)]" />

                    <div className="flex items-center justify-between gap-4">
                      <div>
                        <div className="text-[13px] font-medium text-[var(--text-primary)] flex items-center gap-1.5">
                          <Radar className="w-3.5 h-3.5 text-[var(--tint)]" />
                          <span>开放 X-Ray 网络抓包与 Console 报错工具</span>
                        </div>
                        <p className="text-[11.5px] text-[var(--text-muted)] mt-0.5">
                          允许 AI 直接抓取前端 Console 报错及 Fetch/XHR 接口 JSON 响应体（排错联调利器）。
                        </p>
                      </div>
                      <GlassToggle
                        checked={form.mcp.exposeXRayAndConsole}
                        onChange={(exposeXRayAndConsole) =>
                          void applyMcpPatch({ exposeXRayAndConsole })
                        }
                      />
                    </div>

                    <div className="h-[1px] bg-[var(--border-hairline)]" />

                    <div className="flex items-center justify-between gap-4">
                      <div>
                        <div className="text-[13px] font-medium text-[var(--text-primary)] flex items-center gap-1.5">
                          <BellRing className="w-3.5 h-3.5 text-amber-400" />
                          <span>遇到人工介入时点亮空间提醒并弹窗</span>
                        </div>
                        <p className="text-[11.5px] text-[var(--text-muted)] mt-0.5">
                          AI 遇到扫码登录、人机验证或人工确认时，点亮对应空间的冰蓝光环并提示你按 Alt+S 切入接管。
                        </p>
                      </div>
                      <GlassToggle
                        checked={form.mcp.notifyOnAttention}
                        onChange={(notifyOnAttention) =>
                          void applyMcpPatch({ notifyOnAttention })
                        }
                      />
                    </div>

                    <div className="h-[1px] bg-[var(--border-hairline)]" />

                    <div className="flex items-center justify-between gap-4">
                      <div>
                        <div className="text-[13px] font-medium text-[var(--text-primary)] flex items-center gap-1.5">
                          <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
                          <span>高危操作自动安全护栏</span>
                        </div>
                        <p className="text-[11.5px] text-[var(--text-muted)] mt-0.5">
                          AI 准备点击「支付、转账、删除仓库、注销账号、确认下单」等高危按钮时自动暂停并弹出人工确认，防止误操作。
                        </p>
                      </div>
                      <GlassToggle
                        checked={form.mcp.sensitiveActionGuard !== false}
                        onChange={(sensitiveActionGuard) =>
                          void applyMcpPatch({ sensitiveActionGuard })
                        }
                      />
                    </div>

                    <div className="h-[1px] bg-[var(--border-hairline)]" />

                    <div className="flex items-center justify-between gap-4">
                      <div>
                        <div className="text-[13px] font-medium text-[var(--text-primary)] flex items-center gap-1.5">
                          <Zap className="w-3.5 h-3.5 text-sky-400" />
                          <span>后台 AI 空间极速执行模式</span>
                        </div>
                        <p className="text-[11.5px] text-[var(--text-muted)] mt-0.5">
                          在不可见的后台 AI 任务空间自动跳过虚拟光标动画停顿，点击与填表提速 3 倍；前台可见空间仍保留平滑光标演示。
                        </p>
                      </div>
                      <GlassToggle
                        checked={form.mcp.fastBackgroundMode !== false}
                        onChange={(fastBackgroundMode) =>
                          void applyMcpPatch({ fastBackgroundMode })
                        }
                      />
                    </div>

                    <div className="h-[1px] bg-[var(--border-hairline)]" />

                    <div className="flex items-center justify-between gap-4">
                      <div>
                        <div className="text-[13px] font-medium text-[var(--text-primary)] flex items-center gap-1.5">
                          <Brain className="w-3.5 h-3.5 text-violet-400" />
                          <span>向 MCP 开放本地语义记忆、历史与书签工具</span>
                        </div>
                        <p className="text-[11.5px] text-[var(--text-muted)] mt-0.5">
                          允许外部 Agent 调用 lucent_search_memory 与 lucent_bookmarks 检索你的本地浏览记忆或代为分类收藏网页。
                        </p>
                      </div>
                      <GlassToggle
                        checked={form.mcp.exposeMemoryAndBookmarks !== false}
                        onChange={(exposeMemoryAndBookmarks) =>
                          void applyMcpPatch({ exposeMemoryAndBookmarks })
                        }
                      />
                    </div>
                  </div>
                </GlassCard>

                {/* One-Click Client Setup Snippets + Skill Installer */}
                <GlassCard className="min-w-0 p-4 space-y-3">
                  <div className="flex items-center justify-between gap-3 flex-wrap">
                    <div className="text-[13.5px] font-semibold text-[var(--text-primary)] flex items-center gap-2">
                      <Terminal className="w-4 h-4 text-[var(--tint)]" />
                      <span>一键接入 AI 客户端</span>
                    </div>
                    <div className="flex items-center gap-1 p-1 rounded-full bg-[var(--bg-subtle)] border border-[var(--border-hairline)]">
                      {(
                        [
                          ['stdio', 'MCP stdio（推荐）'],
                          ['http', 'Streamable HTTP'],
                          ['cli', 'Ego 风格 CLI / Skill']
                        ] as const
                      ).map(([id, label]) => (
                        <button
                          key={id}
                          type="button"
                          onClick={() => setMcpSnippetTab(id)}
                          className={`px-2.5 py-1 rounded-full text-[11px] font-medium transition cursor-pointer ${
                            mcpSnippetTab === id
                              ? 'bg-[var(--bg-active)] text-[var(--text-primary)] shadow-xs'
                              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {mcpSnippetTab === 'stdio' && (
                    <div className="space-y-2.5">
                      <p className="text-[12px] text-[var(--text-secondary)] leading-relaxed">
                        通吃 <strong>Claude Code、Cursor、Codex、Antigravity、Cline</strong>。桥接脚本会自动读取本机连接文件，后续修改端口或重置密钥无需改配置：
                      </p>
                      <div className="relative">
                        <pre className="p-3.5 rounded-xl bg-slate-950/85 text-slate-100 text-[11.5px] font-mono overflow-x-auto leading-relaxed border border-white/10">
                          {stdioJson}
                        </pre>
                        <button
                          type="button"
                          onClick={() => copyTextWithFeedback('stdio', stdioJson, ' MCP stdio 配置 JSON')}
                          className="absolute top-2.5 right-2.5 px-2.5 py-1 rounded-lg bg-white/12 hover:bg-white/22 text-white text-[11px] font-medium flex items-center gap-1 cursor-pointer transition"
                        >
                          {copiedSnippet === 'stdio' ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                          <span>复制 JSON</span>
                        </button>
                      </div>
                    </div>
                  )}

                  {mcpSnippetTab === 'http' && (
                    <div className="space-y-2.5">
                      <p className="text-[12px] text-[var(--text-secondary)] leading-relaxed">
                        适用于原生支持 <strong>MCP Streamable HTTP</strong> 的客户端，直接连接本地端口与 Bearer 鉴权头：
                      </p>
                      <div className="relative">
                        <pre className="p-3.5 rounded-xl bg-slate-950/85 text-slate-100 text-[11.5px] font-mono overflow-x-auto leading-relaxed border border-white/10">
                          {httpJson}
                        </pre>
                        <button
                          type="button"
                          onClick={() => copyTextWithFeedback('http', httpJson, ' Streamable HTTP 配置 JSON')}
                          className="absolute top-2.5 right-2.5 px-2.5 py-1 rounded-lg bg-white/12 hover:bg-white/22 text-white text-[11px] font-medium flex items-center gap-1 cursor-pointer transition"
                        >
                          {copiedSnippet === 'http' ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                          <span>复制 JSON</span>
                        </button>
                      </div>
                    </div>
                  )}

                  {mcpSnippetTab === 'cli' && (
                    <div className="space-y-3">
                      <div className="p-3.5 rounded-xl border border-[var(--tint-border)] bg-[var(--tint-soft)] flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="text-[12.5px] font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
                            <Sparkles className="w-3.5 h-3.5 text-[var(--tint)]" />
                            <span>安装 Agent Skill（lucent-browser）</span>
                            {st?.skillInstalled && (
                              <span className="px-1.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-500 dark:text-emerald-300 text-[10px] font-semibold">
                                已安装
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-[var(--text-secondary)] mt-0.5 truncate">
                            写入 {st?.skillInstalledPath || '~/.agents/skills/lucent-browser/SKILL.md'}
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={installingSkill}
                          onClick={() => void handleInstallSkill()}
                          className="h-8 px-3.5 rounded-full lucent-cta text-[11.5px] font-medium flex items-center gap-1.5 cursor-pointer shrink-0"
                        >
                          {installingSkill ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Download className="w-3.5 h-3.5" />
                          )}
                          <span>{st?.skillInstalled ? '重新同步 Skill' : '一键安装 Skill'}</span>
                        </button>
                      </div>

                      <p className="text-[12px] text-[var(--text-secondary)] leading-relaxed">
                        像 Ego Lite 一样，在一次命令里直接下发多步异步 JS 脚本操作浏览器，大幅降低 Token 与往返延迟：
                      </p>
                      <div className="relative">
                        <pre className="p-3.5 rounded-xl bg-slate-950/85 text-slate-100 text-[11.5px] font-mono overflow-x-auto leading-relaxed border border-white/10">
                          {cliExample}
                        </pre>
                        <button
                          type="button"
                          onClick={() => copyTextWithFeedback('cli', cliExample, ' CLI 脚本示例')}
                          className="absolute top-2.5 right-2.5 px-2.5 py-1 rounded-lg bg-white/12 hover:bg-white/22 text-white text-[11px] font-medium flex items-center gap-1 cursor-pointer transition"
                        >
                          {copiedSnippet === 'cli' ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                          <span>复制脚本</span>
                        </button>
                      </div>
                    </div>
                  )}
                </GlassCard>

                {/* Live Activity Feed */}
                <GlassCard className="min-w-0 p-4 space-y-3">
                  <div id="mcp-activity" className="flex items-center justify-between">
                    <div className="text-[13.5px] font-semibold text-[var(--text-primary)] flex items-center gap-2">
                      <Activity className="w-4 h-4 text-emerald-400" />
                      <span>实时 AI 操作活动流</span>
                    </div>
                    {(st?.recentActivity?.length ?? 0) > 0 && (
                      <button
                        type="button"
                        onClick={() => void window.lucent.clearMcpActivity().then(setMcpStatus)}
                        className="text-[11.5px] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer transition"
                      >
                        清空记录
                      </button>
                    )}
                  </div>

                  {!st?.recentActivity?.length ? (
                    <div className="py-6 text-center text-[12px] text-[var(--text-muted)] rounded-xl bg-[var(--bg-subtle)] border border-dashed border-[var(--border-hairline)]">
                      暂无外部 AI 调用记录。连接任意 MCP 客户端或运行 CLI 脚本后，每次浏览器操作会在此实时透明展示。
                    </div>
                  ) : (
                    <div className="space-y-1.5 max-h-[260px] overflow-y-auto pr-1">
                      {st.recentActivity.map((item) => (
                        <div
                          key={item.id}
                          className="px-3 py-2 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] flex items-center justify-between gap-3 text-[12px]"
                        >
                          <div className="min-w-0 flex items-center gap-2">
                            <span
                              className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                                item.status === 'error'
                                  ? 'bg-rose-400'
                                  : item.status === 'attention'
                                    ? 'bg-amber-400'
                                    : 'bg-emerald-400'
                              }`}
                            />
                            <span className="font-mono text-[11px] font-semibold text-[var(--tint)] shrink-0">
                              {item.tool.replace(/^lucent_/, '')}
                            </span>
                            <span className="text-[var(--text-primary)] truncate">{item.summary}</span>
                          </div>
                          <div className="flex items-center gap-2 text-[10.5px] text-[var(--text-muted)] font-mono shrink-0">
                            <span>{item.durationMs}ms</span>
                            <span>
                              {new Date(item.timestamp).toLocaleTimeString([], {
                                hour: '2-digit',
                                minute: '2-digit',
                                second: '2-digit'
                              })}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </GlassCard>
              </div>
            )
          })()}

          {activeSection === 'deepseek' && (
            <section className="rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] p-6 space-y-5">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-[17px] font-semibold text-[var(--text-primary)]">
                    Brain 1 · DeepSeek
                  </h2>
                  <p className="text-[12px] text-[var(--text-secondary)] mt-0.5">
                    主力负责网页总结、多标签长文问答与 R1 深度推理。
                  </p>
                </div>
                <motion.button
                  whileTap={{ scale: 0.94 }}
                  onClick={() => void runTest('deepseek')}
                  disabled={testing === 'deepseek'}
                  className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[var(--bg-active)] border border-[var(--border)] text-[var(--text-primary)] text-[12px] font-medium cursor-pointer"
                >
                  {testing === 'deepseek' && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  测试连接
                </motion.button>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5 col-span-2">
                  <span className="text-[12px] font-medium text-[var(--text-secondary)] block">
                    默认三脑对话路由
                  </span>
                  <GlassDropdown<TriBrainModelId>
                    fullWidth
                    value={form.defaultModel}
                    onChange={(defaultModel) => setForm({ ...form, defaultModel })}
                    options={[
                      { value: 'auto', label: '自动三脑路由', badge: '推荐' },
                      { value: 'deepseek-chat', label: 'DeepSeek Chat' },
                      { value: 'deepseek-reasoner', label: 'DeepSeek R1' },
                      { value: 'openai-chat', label: 'OpenAI 旗舰' },
                      { value: 'openai-fast', label: 'OpenAI Fast' }
                    ]}
                  />
                </div>

                <label className="space-y-1.5 col-span-2">
                  <span className="text-[12px] text-[var(--text-secondary)]">API Key</span>
                  <div className="flex items-center gap-2">
                    <input
                      type={showDeepSeekKey ? 'text' : 'password'}
                      value={form.deepseek.apiKey}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          deepseek: { ...form.deepseek, apiKey: e.target.value }
                        })
                      }
                      placeholder="sk-..."
                      className="flex-1 rounded-xl bg-[var(--bg-active)] border border-[var(--border-hairline)] px-3.5 py-2 text-[13px] text-[var(--text-primary)] focus:outline-none focus:border-[var(--border-strong)]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowDeepSeekKey((v) => !v)}
                      className="p-2.5 rounded-xl bg-[var(--bg-active)] border border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                    >
                      {showDeepSeekKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </label>

                <label className="space-y-1.5 col-span-2">
                  <span className="text-[12px] text-[var(--text-secondary)]">Base URL</span>
                  <input
                    type="text"
                    value={form.deepseek.baseUrl}
                    onChange={(e) =>
                      setForm({ ...form, deepseek: { ...form.deepseek, baseUrl: e.target.value } })
                    }
                    className="w-full rounded-xl bg-[var(--bg-active)] border border-[var(--border-hairline)] px-3.5 py-2 text-[13px] text-[var(--text-primary)] focus:outline-none focus:border-[var(--border-strong)]"
                  />
                </label>

                <label className="space-y-1.5">
                  <span className="text-[12px] text-[var(--text-secondary)]">对话模型</span>
                  <input
                    type="text"
                    value={form.deepseek.chatModel}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        deepseek: { ...form.deepseek, chatModel: e.target.value }
                      })
                    }
                    className="w-full rounded-xl bg-[var(--bg-active)] border border-[var(--border-hairline)] px-3.5 py-2 text-[13px] text-[var(--text-primary)] focus:outline-none focus:border-[var(--border-strong)]"
                  />
                </label>

                <label className="space-y-1.5">
                  <span className="text-[12px] text-[var(--text-secondary)]">深度推理模型</span>
                  <input
                    type="text"
                    value={form.deepseek.reasonerModel}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        deepseek: { ...form.deepseek, reasonerModel: e.target.value }
                      })
                    }
                    className="w-full rounded-xl bg-[var(--bg-active)] border border-[var(--border-hairline)] px-3.5 py-2 text-[13px] text-[var(--text-primary)] focus:outline-none focus:border-[var(--border-strong)]"
                  />
                </label>
              </div>

              {testResults.deepseek && (
                <div
                  className={`flex items-center gap-2 text-[12px] px-3.5 py-2.5 rounded-xl border ${
                    testResults.deepseek.ok
                      ? 'bg-emerald-500/12 border-emerald-500/25 text-emerald-700 dark:text-emerald-300'
                      : 'bg-rose-500/12 border-rose-500/25 text-rose-700 dark:text-rose-300'
                  }`}
                >
                  {testResults.deepseek.ok ? (
                    <CheckCircle2 className="w-4 h-4" />
                  ) : (
                    <XCircle className="w-4 h-4" />
                  )}
                  <span>
                    {testResults.deepseek.message}
                    {testResults.deepseek.latencyMs ? ` (${testResults.deepseek.latencyMs}ms)` : ''}
                  </span>
                </div>
              )}
            </section>
          )}

          {activeSection === 'openai' && (
            <section className="rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] p-6 space-y-5">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-[17px] font-semibold text-[var(--text-primary)]">
                    Brain 2 · OpenAI
                  </h2>
                  <p className="text-[12px] text-[var(--text-secondary)] mt-0.5">
                    承担网页截屏视觉理解、Set-of-Mark 视觉定位与高可靠工具调用。
                  </p>
                </div>
                <motion.button
                  whileTap={{ scale: 0.94 }}
                  onClick={() => void runTest('openai')}
                  disabled={testing === 'openai'}
                  className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[var(--bg-active)] border border-[var(--border)] text-[var(--text-primary)] text-[12px] font-medium cursor-pointer"
                >
                  {testing === 'openai' && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  测试连接
                </motion.button>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <label className="space-y-1.5 col-span-2">
                  <span className="text-[12px] text-[var(--text-secondary)]">API Key</span>
                  <div className="flex items-center gap-2">
                    <input
                      type={showOpenAIKey ? 'text' : 'password'}
                      value={form.openai.apiKey}
                      onChange={(e) =>
                        setForm({ ...form, openai: { ...form.openai, apiKey: e.target.value } })
                      }
                      placeholder="sk-..."
                      className="flex-1 rounded-xl bg-[var(--bg-active)] border border-[var(--border-hairline)] px-3.5 py-2 text-[13px] text-[var(--text-primary)] focus:outline-none focus:border-[var(--border-strong)]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowOpenAIKey((v) => !v)}
                      className="p-2.5 rounded-xl bg-[var(--bg-active)] border border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                    >
                      {showOpenAIKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </label>

                <label className="space-y-1.5 col-span-2">
                  <span className="text-[12px] text-[var(--text-secondary)]">
                    Base URL（支持自定义代理中转）
                  </span>
                  <input
                    type="text"
                    value={form.openai.baseUrl}
                    onChange={(e) =>
                      setForm({ ...form, openai: { ...form.openai, baseUrl: e.target.value } })
                    }
                    className="w-full rounded-xl bg-[var(--bg-active)] border border-[var(--border-hairline)] px-3.5 py-2 text-[13px] text-[var(--text-primary)] focus:outline-none focus:border-[var(--border-strong)]"
                  />
                </label>

                <label className="space-y-1.5">
                  <span className="text-[12px] text-[var(--text-secondary)]">旗舰 / 视觉模型</span>
                  <input
                    type="text"
                    value={form.openai.chatModel}
                    onChange={(e) =>
                      setForm({ ...form, openai: { ...form.openai, chatModel: e.target.value } })
                    }
                    className="w-full rounded-xl bg-[var(--bg-active)] border border-[var(--border-hairline)] px-3.5 py-2 text-[13px] text-[var(--text-primary)] focus:outline-none focus:border-[var(--border-strong)]"
                  />
                </label>

                <label className="space-y-1.5">
                  <span className="text-[12px] text-[var(--text-secondary)]">轻量极速模型</span>
                  <input
                    type="text"
                    value={form.openai.fastModel}
                    onChange={(e) =>
                      setForm({ ...form, openai: { ...form.openai, fastModel: e.target.value } })
                    }
                    className="w-full rounded-xl bg-[var(--bg-active)] border border-[var(--border-hairline)] px-3.5 py-2 text-[13px] text-[var(--text-primary)] focus:outline-none focus:border-[var(--border-strong)]"
                  />
                </label>
              </div>

              {testResults.openai && (
                <div
                  className={`flex items-center gap-2 text-[12px] px-3.5 py-2.5 rounded-xl border ${
                    testResults.openai.ok
                      ? 'bg-emerald-500/12 border-emerald-500/25 text-emerald-700 dark:text-emerald-300'
                      : 'bg-rose-500/12 border-rose-500/25 text-rose-700 dark:text-rose-300'
                  }`}
                >
                  {testResults.openai.ok ? (
                    <CheckCircle2 className="w-4 h-4" />
                  ) : (
                    <XCircle className="w-4 h-4" />
                  )}
                  <span>
                    {testResults.openai.message}
                    {testResults.openai.latencyMs ? ` (${testResults.openai.latencyMs}ms)` : ''}
                  </span>
                </div>
              )}
            </section>
          )}

          {activeSection === 'local' && (
            <section className="rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] p-6 space-y-5">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-[17px] font-semibold text-[var(--text-primary)]">
                    Brain 0 · 本地离线向量引擎
                  </h2>
                  <p className="text-[12px] text-[var(--text-secondary)] mt-0.5">
                    完全离线运行，支撑 Phase 4 本地记忆库检索与主动跨时空联想。
                  </p>
                </div>
                <motion.button
                  whileTap={{ scale: 0.94 }}
                  onClick={() => void runTest('ollama')}
                  disabled={testing === 'ollama'}
                  className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[var(--bg-active)] border border-[var(--border)] text-[var(--text-primary)] text-[12px] font-medium cursor-pointer"
                >
                  {testing === 'ollama' && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  检测本机 Ollama
                </motion.button>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5 col-span-2">
                  <span className="text-[12px] text-[var(--text-secondary)] block">
                    本地 Embedding 方式
                  </span>
                  <GlassDropdown<EmbeddingProviderId>
                    fullWidth
                    value={form.embedding.provider}
                    onChange={(provider) =>
                      setForm({ ...form, embedding: { ...form.embedding, provider } })
                    }
                    options={[
                      { value: 'onnx', label: '内置 ONNX Runtime', hint: '零外部依赖，开箱即用' },
                      { value: 'ollama', label: '本机 Ollama Embedding', hint: '更高精度如 bge-m3' }
                    ]}
                  />
                </div>

                {form.embedding.provider === 'onnx' ? (
                  <label className="space-y-1.5 col-span-2">
                    <span className="text-[12px] text-[var(--text-secondary)]">ONNX 向量模型 ID</span>
                    <input
                      type="text"
                      value={form.embedding.onnxModel}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          embedding: { ...form.embedding, onnxModel: e.target.value }
                        })
                      }
                      className="w-full rounded-xl bg-[var(--bg-active)] border border-[var(--border-hairline)] px-3.5 py-2 text-[13px] text-[var(--text-primary)] focus:outline-none focus:border-[var(--border-strong)]"
                    />
                  </label>
                ) : (
                  <>
                    <label className="space-y-1.5">
                      <span className="text-[12px] text-[var(--text-secondary)]">Ollama 地址</span>
                      <input
                        type="text"
                        value={form.embedding.ollamaBaseUrl}
                        onChange={(e) =>
                          setForm({
                            ...form,
                            embedding: { ...form.embedding, ollamaBaseUrl: e.target.value }
                          })
                        }
                        className="w-full rounded-xl bg-[var(--bg-active)] border border-[var(--border-hairline)] px-3.5 py-2 text-[13px] text-[var(--text-primary)] focus:outline-none focus:border-[var(--border-strong)]"
                      />
                    </label>
                    <label className="space-y-1.5">
                      <span className="text-[12px] text-[var(--text-secondary)]">Ollama 模型名称</span>
                      <input
                        type="text"
                        value={form.embedding.ollamaModel}
                        onChange={(e) =>
                          setForm({
                            ...form,
                            embedding: { ...form.embedding, ollamaModel: e.target.value }
                          })
                        }
                        className="w-full rounded-xl bg-[var(--bg-active)] border border-[var(--border-hairline)] px-3.5 py-2 text-[13px] text-[var(--text-primary)] focus:outline-none focus:border-[var(--border-strong)]"
                      />
                    </label>
                  </>
                )}
              </div>

              {testResults.ollama && (
                <div
                  className={`flex items-center gap-2 text-[12px] px-3.5 py-2.5 rounded-xl border ${
                    testResults.ollama.ok
                      ? 'bg-emerald-500/12 border-emerald-500/25 text-emerald-700 dark:text-emerald-300'
                      : 'bg-rose-500/12 border-rose-500/25 text-rose-700 dark:text-rose-300'
                  }`}
                >
                  {testResults.ollama.ok ? (
                    <CheckCircle2 className="w-4 h-4" />
                  ) : (
                    <XCircle className="w-4 h-4" />
                  )}
                  <span>
                    {testResults.ollama.message}
                    {testResults.ollama.latencyMs ? ` (${testResults.ollama.latencyMs}ms)` : ''}
                  </span>
                </div>
              )}
            </section>
          )}

          {activeSection === 'updates' && (() => {
            const up = updateState
            const curVer = up?.currentVersion || LUCENT_APP_VERSION
            const status = up?.status || 'idle'
            const repoSlug =
              form.updates?.githubRepo || up?.repo || DEFAULT_GITHUB_UPDATE_REPO
            const pct = Math.max(0, Math.min(100, up?.progressPercent ?? 0))
            const isBusyChecking = status === 'checking'
            const isDownloading = status === 'downloading'
            const isInstalling = status === 'installing'
            const isAvailable = status === 'available'
            const isDownloaded = status === 'downloaded'
            const statusPill =
              isDownloaded
                ? {
                    text: `v${up?.latestVersion} 已下载就绪`,
                    cls: 'bg-emerald-500/16 border-emerald-400/40 text-emerald-600 dark:text-emerald-300'
                  }
                : isAvailable
                  ? {
                      text: `发现新版本 v${up?.latestVersion}`,
                      cls: 'bg-sky-500/16 border-sky-400/40 text-sky-600 dark:text-sky-300'
                    }
                  : isDownloading
                    ? {
                        text: `正在下载 ${pct}%`,
                        cls: 'bg-violet-500/16 border-violet-400/40 text-violet-600 dark:text-violet-300'
                      }
                    : isInstalling
                      ? {
                          text: '正在重启并自动升级...',
                          cls: 'bg-amber-500/16 border-amber-400/40 text-amber-600 dark:text-amber-300'
                        }
                      : isBusyChecking
                        ? {
                            text: '正在连接 GitHub 检测...',
                            cls: 'bg-[var(--bg-subtle)] border-[var(--border-hairline)] text-[var(--text-secondary)]'
                          }
                        : status === 'up-to-date'
                          ? {
                              text: '已是最新版本',
                              cls: 'bg-emerald-500/12 border-emerald-500/30 text-emerald-600 dark:text-emerald-300'
                            }
                          : status === 'error'
                            ? {
                                text: '检测/下载异常',
                                cls: 'bg-rose-500/14 border-rose-500/35 text-rose-600 dark:text-rose-300'
                              }
                            : {
                                text: '等待检测',
                                cls: 'bg-[var(--bg-subtle)] border-[var(--border-hairline)] text-[var(--text-muted)]'
                              }

            return (
              <div className="space-y-6">
                <div>
                  <h2 className="text-[20px] font-semibold tracking-tight text-[var(--text-primary)]">
                    软件更新与跨设备同步发版
                  </h2>
                  <p className="text-[12.5px] text-[var(--text-secondary)] mt-1 leading-relaxed">
                    直连 GitHub Releases 自动识别当前系统架构（Windows x64 / macOS Apple Silicon & Intel），后台静默下载并在重启时无损覆盖更新——所有标签页、密码库、收藏夹与设置均 100% 保留。
                  </p>
                </div>

                {/* Hero Version & Action Card */}
                <GlassCard className="p-5 space-y-4">
                  <div className="flex items-center justify-between gap-4 flex-wrap">
                    <div className="flex items-center gap-3.5 min-w-0">
                      <div className="w-12 h-12 rounded-2xl bg-[var(--bg-active)] border border-[var(--border-hairline)] flex items-center justify-center shrink-0 shadow-sm">
                        <LucentMark size={28} thinking={isBusyChecking || isDownloading || isInstalling} />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-[15.5px] font-semibold text-[var(--text-primary)]">
                            Lucent Browser
                          </span>
                          <span className="px-2 py-0.5 rounded-full bg-[var(--bg-active)] border border-[var(--border-hairline)] text-[11px] font-mono font-semibold text-[var(--text-primary)]">
                            v{curVer}
                          </span>
                          <span
                            className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${statusPill.cls}`}
                          >
                            {statusPill.text}
                          </span>
                        </div>
                        <div className="text-[11.5px] text-[var(--text-muted)] mt-1 flex items-center gap-3 flex-wrap">
                          <span>运行平台：{IS_MAC ? 'macOS' : 'Windows x64'}</span>
                          <span>更新仓库：{up?.repo || repoSlug}</span>
                          {up?.checkedAt && (
                            <span>
                              上次检测：{new Date(up.checkedAt).toLocaleTimeString()}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {isDownloaded ? (
                        <button
                          type="button"
                          disabled={isInstalling}
                          onClick={() => void handleInstallUpdate()}
                          className="h-9 px-4 rounded-full bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-[12.5px] flex items-center gap-1.5 shadow-[0_6px_20px_rgba(16,185,129,0.35)] transition cursor-pointer disabled:opacity-60"
                        >
                          {isInstalling ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <ArrowUpCircle className="w-4 h-4" />
                          )}
                          <span>立即重启并自动安装 v{up?.latestVersion}</span>
                        </button>
                      ) : isAvailable ? (
                        <button
                          type="button"
                          onClick={() => void handleDownloadUpdate()}
                          className="h-9 px-4 rounded-full lucent-cta font-semibold text-[12.5px] flex items-center gap-1.5 cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>立即下载 v{up?.latestVersion}</span>
                        </button>
                      ) : isDownloading ? (
                        <button
                          type="button"
                          onClick={() => void handleCancelUpdateDownload()}
                          className="h-9 px-3.5 rounded-full bg-[var(--bg-active)] border border-[var(--border-hairline)] hover:border-rose-400/50 hover:text-rose-500 text-[12px] font-medium text-[var(--text-secondary)] flex items-center gap-1.5 cursor-pointer transition"
                        >
                          <X className="w-3.5 h-3.5" />
                          <span>取消下载</span>
                        </button>
                      ) : null}

                      {!isDownloading && !isInstalling && (
                        <button
                          type="button"
                          disabled={isBusyChecking}
                          onClick={() => void handleCheckUpdates()}
                          className={`h-9 px-4 rounded-full text-[12.5px] font-medium flex items-center gap-1.5 cursor-pointer transition disabled:opacity-60 ${
                            isAvailable || isDownloaded
                              ? 'bg-[var(--bg-active)] border border-[var(--border-hairline)] hover:border-[var(--border-strong)] text-[var(--text-primary)]'
                              : 'lucent-cta font-semibold'
                          }`}
                        >
                          <RefreshCw
                            className={`w-3.5 h-3.5 ${isBusyChecking ? 'animate-spin' : ''}`}
                          />
                          <span>{isBusyChecking ? '正在检测...' : '立即检查更新'}</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Animated Liquid Download Progress */}
                  {isDownloading && (
                    <div className="space-y-2 pt-1">
                      <div className="flex items-center justify-between text-[11.5px] text-[var(--text-secondary)]">
                        <span className="truncate font-mono">{up?.assetName || '正在获取安装包...'}</span>
                        <span className="tabular-nums shrink-0 font-medium text-[var(--text-primary)]">
                          {formatBytesMB(up?.downloadedBytes)} / {formatBytesMB(up?.assetSizeBytes)}
                          {up?.speedBytesPerSec ? ` · ${formatSpeed(up.speedBytesPerSec)}` : ''} · {pct}%
                        </span>
                      </div>
                      <div className="h-2.5 w-full rounded-full bg-[var(--bg-active)] border border-[var(--border-hairline)] overflow-hidden">
                        <motion.div
                          initial={{ width: 0 }}
                          animate={{ width: `${pct}%` }}
                          transition={{ ease: 'easeOut', duration: 0.25 }}
                          className="h-full rounded-full bg-gradient-to-r from-sky-400 via-violet-400 to-emerald-400 shadow-[0_0_12px_rgba(129,140,248,0.6)]"
                        />
                      </div>
                    </div>
                  )}

                  {status === 'error' && up?.error && (
                    <div className="px-3.5 py-2.5 rounded-xl bg-rose-500/12 border border-rose-500/30 text-[12px] text-rose-500 dark:text-rose-300 flex items-center gap-2">
                      <XCircle className="w-4 h-4 shrink-0" />
                      <span>{up.error}</span>
                    </div>
                  )}
                </GlassCard>

                {/* Release Notes & Package Metadata */}
                {(up?.releaseNotes || up?.assetName || up?.releaseUrl) && (
                  <GlassCard className="p-5 space-y-3">
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-[13.5px] font-semibold text-[var(--text-primary)] truncate">
                          {up.releaseName || `Lucent Browser v${up.latestVersion || curVer}`}
                        </div>
                        <div className="text-[11px] text-[var(--text-muted)] mt-0.5 flex items-center gap-3 flex-wrap">
                          {up.publishedAt && (
                            <span>发布时间：{new Date(up.publishedAt).toLocaleString()}</span>
                          )}
                          {up.assetName && (
                            <span className="font-mono">
                              安装包：{up.assetName}
                              {up.assetSizeBytes ? ` (${formatBytesMB(up.assetSizeBytes)})` : ''}
                            </span>
                          )}
                        </div>
                      </div>
                      {up.releaseUrl && (
                        <button
                          type="button"
                          onClick={() => void window.lucent.createTab(up.releaseUrl!, true)}
                          className="h-7 px-3 rounded-full bg-[var(--bg-active)] border border-[var(--border-hairline)] hover:border-[var(--border-strong)] text-[11.5px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] flex items-center gap-1 cursor-pointer transition shrink-0"
                        >
                          <span>GitHub Release</span>
                          <ExternalLink className="w-3 h-3" />
                        </button>
                      )}
                    </div>

                    {up.releaseNotes && (
                      <pre className="p-3.5 rounded-xl bg-[var(--bg-active)] border border-[var(--border-hairline)] text-[12px] text-[var(--text-secondary)] whitespace-pre-wrap leading-relaxed max-h-[220px] overflow-y-auto font-sans">
                        {up.releaseNotes}
                      </pre>
                    )}
                  </GlassCard>
                )}

                {/* Update Source & Auto-Check Preferences */}
                <GlassCard className="p-5 space-y-4">
                  <div className="text-[13.5px] font-semibold text-[var(--text-primary)] flex items-center gap-2">
                    <Globe className="w-4 h-4 text-[var(--tint)]" />
                    <span>GitHub 更新源与自动检测策略</span>
                  </div>

                  <label className="block space-y-1.5">
                    <span className="text-[12px] text-[var(--text-secondary)]">
                      GitHub 仓库地址（支持 <code className="font-mono">owner/repo</code> 或完整 URL）
                    </span>
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={form.updates?.githubRepo ?? DEFAULT_GITHUB_UPDATE_REPO}
                        onChange={(e) =>
                          setForm({
                            ...form,
                            updates: {
                              ...(form.updates ?? {
                                autoCheck: true,
                                githubRepo: DEFAULT_GITHUB_UPDATE_REPO,
                                includePrerelease: false
                              }),
                              githubRepo: e.target.value
                            }
                          })
                        }
                        placeholder={DEFAULT_GITHUB_UPDATE_REPO}
                        className="flex-1 rounded-xl bg-[var(--bg-active)] border border-[var(--border-hairline)] px-3.5 py-2 text-[12.5px] font-mono text-[var(--text-primary)] focus:outline-none focus:border-[var(--border-strong)]"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          void window.lucent.createTab(
                            `https://github.com/${(form.updates?.githubRepo || DEFAULT_GITHUB_UPDATE_REPO).replace(/^https?:\/\/github\.com\//i, '').replace(/\.git$/i, '')}/releases`,
                            true
                          )
                        }
                        className="h-9 px-3 rounded-xl bg-[var(--bg-active)] border border-[var(--border-hairline)] hover:border-[var(--border-strong)] text-[12px] text-[var(--text-primary)] flex items-center gap-1.5 cursor-pointer transition shrink-0"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>查看 Releases</span>
                      </button>
                    </div>
                  </label>

                  <div className="h-[1px] bg-[var(--border-hairline)]" />

                  <div className="flex items-center justify-between gap-4">
                    <div>
                      <div className="text-[13px] font-medium text-[var(--text-primary)]">
                        启动时自动在后台检测新版本
                      </div>
                      <p className="text-[11.5px] text-[var(--text-muted)] mt-0.5">
                        开启后每次启动浏览器约 10 秒后静默查询 GitHub Releases，发现新版时在顶部胶囊提示。
                      </p>
                    </div>
                    <GlassToggle
                      checked={form.updates?.autoCheck ?? true}
                      onChange={(autoCheck) =>
                        void applyUpdatesPatch(
                          { autoCheck },
                          autoCheck ? '已开启启动自动检测更新' : '已关闭启动自动检测更新'
                        )
                      }
                    />
                  </div>

                  <div className="h-[1px] bg-[var(--border-hairline)]" />

                  <div className="flex items-center justify-between gap-4">
                    <div>
                      <div className="text-[13px] font-medium text-[var(--text-primary)]">
                        接收预发布测试版（Prerelease / Beta）
                      </div>
                      <p className="text-[11.5px] text-[var(--text-muted)] mt-0.5">
                        关闭时仅跟踪正式 Release；开启后可抢先体验带 <code className="font-mono">-beta</code> 标签的测试构建。
                      </p>
                    </div>
                    <GlassToggle
                      checked={form.updates?.includePrerelease ?? false}
                      onChange={(includePrerelease) =>
                        void applyUpdatesPatch({ includePrerelease })
                      }
                    />
                  </div>
                </GlassCard>

                {/* Quick Release Workflow Hint */}
                <section className="rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] p-4 space-y-2">
                  <div className="text-[12.5px] font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
                    <Terminal className="w-3.5 h-3.5 text-[var(--tint)]" />
                    <span>后续如何向其他电脑一键推送新版本？</span>
                  </div>
                  <p className="text-[11.5px] text-[var(--text-secondary)] leading-relaxed">
                    修改 <code className="font-mono px-1 rounded bg-[var(--bg-active)]">package.json</code> 与{' '}
                    <code className="font-mono px-1 rounded bg-[var(--bg-active)]">src/shared/version.ts</code>{' '}
                    的版本号后，只需推送一个版本 Tag，GitHub Actions 会自动编译并发布 Windows (.exe) + macOS (arm64/x64 .dmg) Release，所有设备即可应用内一键升级：
                  </p>
                  <pre className="p-2.5 rounded-xl bg-[var(--bg-active)] border border-[var(--border-hairline)] text-[11.5px] font-mono text-[var(--text-primary)] overflow-x-auto">
{`git add . && git commit -m "release: v1.0.1"
git tag v1.0.1 && git push origin main --tags`}
                  </pre>
                </section>
              </div>
            )
          })()}
        </motion.div>
      </div>
    </div>
  )
}
