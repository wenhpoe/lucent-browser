import React, { useEffect, useState } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import {
  Archive,
  Camera,
  Cloud,
  Code2,
  Copy,
  ExternalLink,
  Flame,
  Grid2x2,
  Keyboard,
  Layers,
  Loader2,
  MonitorSmartphone,
  Play,
  Plus,
  RefreshCw,
  Rss,
  Shield,
  Sparkles,
  Square,
  Trash2,
  Volume2,
  X
} from 'lucide-react'
import type {
  AccountContainer,
  ApiLabReplayResponse,
  ApiMockRule,
  BrowserStateSnapshot,
  CloudSyncConfig,
  CustomShortcutsConfig,
  DeviceEmulationConfig,
  FocusGuardState,
  MediaTabPrefs,
  OfflineArchiveItem,
  PowerHubSection,
  PrivacyShieldSettings,
  RssSnapshot,
  SpaceProxyConfig,
  TileLayoutMode,
  TileLayoutPreset,
  XRayCaptureItem
} from '@shared/types'
import { sharedAmbientPlayer } from '@renderer/chrome/ReadAloudBar'

interface PowerHubModalProps {
  open: boolean
  initialSection: PowerHubSection
  browser: BrowserStateSnapshot
  onClose: () => void
  onTriggerScreenshot: (mode: 'viewport' | 'fullpage') => void
  onToggleDropShelf: () => void
  onToggleReadAloud: () => void
  onToast: (msg: string, tone?: 'info' | 'success' | 'warn') => void
}

const NAV_ITEMS: Array<{ id: PowerHubSection; label: string; icon: React.ReactNode }> = [
  { id: 'tiles', label: '多宫格工作台', icon: <Grid2x2 className="w-4 h-4" /> },
  { id: 'containers', label: '多账号 · 代理 · 音量', icon: <Layers className="w-4 h-4" /> },
  { id: 'privacy', label: '隐私防护盾', icon: <Shield className="w-4 h-4" /> },
  { id: 'archive', label: '离线防404归档', icon: <Archive className="w-4 h-4" /> },
  { id: 'rss', label: 'RSS 与 AI 晨报', icon: <Rss className="w-4 h-4" /> },
  { id: 'focus', label: '专注守护 · 白噪音', icon: <Flame className="w-4 h-4" /> },
  { id: 'apilab', label: 'X-Ray 接口实验室', icon: <Code2 className="w-4 h-4" /> },
  { id: 'device', label: '多设备响应式模拟', icon: <MonitorSmartphone className="w-4 h-4" /> },
  { id: 'sync', label: '端到端加密云同步', icon: <Cloud className="w-4 h-4" /> },
  { id: 'shortcuts', label: '置顶小窗与快捷键', icon: <Keyboard className="w-4 h-4" /> }
]

const DEVICE_PRESETS: Array<Omit<DeviceEmulationConfig, 'networkProfile'>> = [
  {
    presetId: 'iphone-15-pro',
    label: 'iPhone 15 Pro (393×852)',
    width: 393,
    height: 852,
    deviceScaleFactor: 3,
    mobile: true,
    userAgent:
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1'
  },
  {
    presetId: 'pixel-8',
    label: 'Android Pixel 8 (412×915)',
    width: 412,
    height: 915,
    deviceScaleFactor: 2.6,
    mobile: true,
    userAgent:
      'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36'
  },
  {
    presetId: 'ipad-air',
    label: 'iPad Air (820×1180)',
    width: 820,
    height: 1180,
    deviceScaleFactor: 2,
    mobile: true,
    userAgent:
      'Mozilla/5.0 (iPad; CPU OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1'
  },
  {
    presetId: 'desktop-hd',
    label: 'Desktop 1440×900',
    width: 1440,
    height: 900,
    deviceScaleFactor: 1,
    mobile: false,
    userAgent: ''
  }
]

export function PowerHubModal({
  open,
  initialSection,
  browser,
  onClose,
  onTriggerScreenshot,
  onToggleDropShelf,
  onToggleReadAloud,
  onToast
}: PowerHubModalProps): React.JSX.Element | null {
  const [section, setSection] = useState<PowerHubSection>(initialSection)
  const activeTab = browser.tabs.find((t) => t.id === browser.activeTabId) ?? null
  const webTabs = browser.tabs.filter((t) => !t.isInternal)

  useEffect(() => {
    setSection(initialSection)
  }, [initialSection, open])

  // #3 Tile Presets
  const [tilePresets, setTilePresets] = useState<TileLayoutPreset[]>([])
  const [presetName, setPresetName] = useState('')
  const [selectedTileTabIds, setSelectedTileTabIds] = useState<string[]>([])

  // #6 & #7 & #9 Containers, Space Proxy, Media Prefs
  const [containers, setContainers] = useState<AccountContainer[]>([])
  const [newContainerName, setNewContainerName] = useState('')
  const [newContainerColor, setNewContainerColor] = useState('#ec4899')
  const [proxySpaceId, setProxySpaceId] = useState(browser.activeSpaceId)
  const [proxyMode, setProxyMode] = useState<SpaceProxyConfig['mode']>('inherit')
  const [proxyRules, setProxyRules] = useState('http://127.0.0.1:7890')
  const [mediaPrefs, setMediaPrefs] = useState<MediaTabPrefs>({ volumes: {}, siteSpeeds: {} })

  // #8 Privacy Shield
  const [privacyCfg, setPrivacyCfg] = useState<PrivacyShieldSettings | null>(null)

  // #5 Offline Archive
  const [archives, setArchives] = useState<OfflineArchiveItem[]>([])
  const [archiveQuery, setArchiveQuery] = useState('')
  const [archiving, setArchiving] = useState(false)

  // #11 RSS Reader + Morning Brief
  const [rss, setRss] = useState<RssSnapshot>({ feeds: [], items: [] })
  const [newFeedUrl, setNewFeedUrl] = useState('')
  const [rssLoading, setRssLoading] = useState(false)
  const [morningBrief, setMorningBrief] = useState('')
  const [briefLoading, setBriefLoading] = useState(false)

  // #12 Focus Guard
  const [focusState, setFocusState] = useState<FocusGuardState | null>(null)
  const [focusMinutes, setFocusMinutes] = useState(25)
  const [focusBlockText, setFocusBlockText] = useState('')
  const [focusSound, setFocusSound] = useState<FocusGuardState['ambientSound']>('rain')

  // #13 X-Ray API Lab & Mock
  const [xrayCaptures, setXrayCaptures] = useState<XRayCaptureItem[]>([])
  const [replayMethod, setReplayMethod] = useState('GET')
  const [replayUrl, setReplayUrl] = useState('')
  const [replayHeaders, setReplayHeaders] = useState('{\n  "Accept": "application/json"\n}')
  const [replayBody, setReplayBody] = useState('')
  const [replayRes, setReplayRes] = useState<ApiLabReplayResponse | null>(null)
  const [replaying, setReplaying] = useState(false)
  const [mocks, setMocks] = useState<ApiMockRule[]>([])
  const [mockName, setMockName] = useState('')
  const [mockPattern, setMockPattern] = useState('')
  const [mockBody, setMockBody] = useState('{\n  "ok": true,\n  "mocked": "Lucent API Lab"\n}')

  // #14 Device Emulation
  const [deviceNet, setDeviceNet] = useState<DeviceEmulationConfig['networkProfile']>('online')

  // #15 Cloud Sync
  const [syncCfg, setSyncCfg] = useState<CloudSyncConfig | null>(null)
  const [syncing, setSyncing] = useState(false)

  // #4 Shortcuts
  const [shortcuts, setShortcuts] = useState<CustomShortcutsConfig | null>(null)

  useEffect(() => {
    if (!open) return
    setProxySpaceId(browser.activeSpaceId)
    void window.lucent.tileListPresets().then(setTilePresets)
    void window.lucent.containerList().then(setContainers)
    void window.lucent.mediaGetPrefs().then(setMediaPrefs)
    void window.lucent.privacyShieldGet().then(setPrivacyCfg)
    void window.lucent.archiveList().then(setArchives)
    void window.lucent.rssList().then(setRss)
    void window.lucent.focusGetState().then((st) => {
      setFocusState(st)
      setFocusMinutes(st.durationMinutes || 25)
      setFocusSound(st.ambientSound || 'off')
      setFocusBlockText(st.blocklist.join('\n'))
    })
    void window.lucent.apiLabMockList().then(setMocks)
    void window.lucent.syncGetConfig().then(setSyncCfg)
    void window.lucent.shortcutsGet().then(setShortcuts)
    if (activeTab && !activeTab.isInternal) {
      void window.lucent.getXRayItems(activeTab.id).then(setXrayCaptures)
    }
  }, [open, browser.activeSpaceId, activeTab?.id])

  if (!open) return null

  const applyTileMode = async (mode: TileLayoutMode): Promise<void> => {
    await window.lucent.tileSetLayout({
      mode,
      tabIds: selectedTileTabIds.length > 0 ? selectedTileTabIds : undefined
    })
    onToast(mode === 'single' ? '已恢复单页视图' : `已切换为多屏平铺 (${mode})`, 'success')
    onClose()
  }

  const buildCurlFromReplay = (): string => {
    let hdrFlags = ''
    try {
      const hObj = JSON.parse(replayHeaders || '{}') as Record<string, string>
      hdrFlags = Object.entries(hObj)
        .map(([k, v]) => `-H '${k}: ${v}'`)
        .join(' ')
    } catch {}
    const bodyFlag =
      replayMethod !== 'GET' && replayBody.trim()
        ? ` --data-raw '${replayBody.replace(/'/g, "'\\''")}'`
        : ''
    return `curl -X ${replayMethod} '${replayUrl}' ${hdrFlags}${bodyFlag}`.trim()
  }

  const runReplay = async (): Promise<void> => {
    if (!replayUrl.trim()) return
    setReplaying(true)
    let hdrObj: Record<string, string> = {}
    try {
      hdrObj = JSON.parse(replayHeaders || '{}') as Record<string, string>
    } catch {}
    const res = await window.lucent.apiLabReplay({
      method: replayMethod,
      url: replayUrl.trim(),
      headers: hdrObj,
      body: replayBody || undefined
    })
    setReplayRes(res)
    setReplaying(false)
  }

  return (
    <div
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
      className="fixed inset-0 z-[115] bg-slate-950/60 backdrop-blur-md flex items-center justify-center p-6"
    >
      <div className="w-full max-w-[1040px] h-[min(700px,88vh)] rounded-[24px] liquid-glass-strong border border-[var(--border-hairline)] shadow-2xl flex flex-col overflow-hidden text-[var(--text-primary)]">
        {/* Top Header + Instant One-Click Tool Pills */}
        <div className="px-5 py-3 border-b border-[var(--border-hairline)] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5">
            <Sparkles className="w-4 h-4 text-[var(--tint)]" />
            <span className="text-[14px] font-semibold">Lucent 百宝箱工作台</span>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              type="button"
              onClick={() => {
                onClose()
                onTriggerScreenshot('viewport')
              }}
              className="h-7 px-2.5 rounded-full bg-[var(--bg-subtle)] hover:bg-[var(--bg-hover)] text-[11.5px] font-medium flex items-center gap-1 cursor-pointer"
            >
              <Camera className="w-3.5 h-3.5 text-[var(--tint)]" />
              <span>截屏批注</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onClose()
                onTriggerScreenshot('fullpage')
              }}
              className="h-7 px-2.5 rounded-full bg-[var(--bg-subtle)] hover:bg-[var(--bg-hover)] text-[11.5px] font-medium flex items-center gap-1 cursor-pointer"
            >
              <Camera className="w-3.5 h-3.5" />
              <span>整页长图</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onClose()
                onToggleDropShelf()
              }}
              className="h-7 px-2.5 rounded-full bg-[var(--bg-subtle)] hover:bg-[var(--bg-hover)] text-[11.5px] font-medium cursor-pointer"
            >
              磁吸暂存箱
            </button>
            <button
              type="button"
              onClick={() => {
                onClose()
                onToggleReadAloud()
              }}
              className="h-7 px-2.5 rounded-full bg-[var(--bg-subtle)] hover:bg-[var(--bg-hover)] text-[11.5px] font-medium flex items-center gap-1 cursor-pointer"
            >
              <Volume2 className="w-3.5 h-3.5 text-[var(--tint)]" />
              <span>听网页</span>
            </button>
            <button
              type="button"
              onClick={() => {
                void window.lucent.miniWindowOpen()
                onClose()
              }}
              className="h-7 px-2.5 rounded-full bg-[var(--bg-subtle)] hover:bg-[var(--bg-hover)] text-[11.5px] font-medium cursor-pointer"
            >
              弹出置顶小窗
            </button>
            <button
              type="button"
              onClick={onClose}
              className="w-7 h-7 rounded-full hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] flex items-center justify-center cursor-pointer ml-1"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Split Body: Left Nav + Right Spacious Canvas */}
        <div className="flex-1 flex min-h-0 overflow-hidden">
          <nav className="w-[196px] border-r border-[var(--border-hairline)] p-2.5 space-y-1 overflow-y-auto shrink-0 bg-[var(--bg-subtle)]/35">
            {NAV_ITEMS.map((item) => {
              const active = section === item.id
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSection(item.id)}
                  style={
                    active
                      ? {
                          backgroundColor: 'var(--tint-soft)',
                          color: 'var(--tint)'
                        }
                      : undefined
                  }
                  className={`w-full px-3 py-2 rounded-xl text-[12.5px] font-medium flex items-center gap-2.5 transition cursor-pointer ${
                    active
                      ? ''
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
                  }`}
                >
                  {item.icon}
                  <span className="truncate">{item.label}</span>
                </button>
              )
            })}
          </nav>

          <div className="flex-1 overflow-y-auto p-5 space-y-4">
            {/* ==================== #3 MULTI-TILE WORKSPACE ==================== */}
            {section === 'tiles' && (
              <div className="space-y-4">
                <div>
                  <h3 className="text-[15px] font-semibold">自由多宫格平铺画布（2 / 3 / 4 屏）</h3>
                  <p className="text-[12px] text-[var(--text-muted)] mt-0.5">
                    将当前空间的多个真实网页同屏平铺展示，并支持一键保存布局预设。
                  </p>
                </div>

                <div className="grid grid-cols-5 gap-2">
                  {(
                    [
                      { mode: 'single', label: '单页视图', desc: '1 屏' },
                      { mode: '2-col', label: '左右分屏', desc: '2 列' },
                      { mode: '2-row', label: '上下分屏', desc: '2 行' },
                      { mode: '3-left', label: '左一右二', desc: '3 屏' },
                      { mode: '4-grid', label: '四宫格画布', desc: '4 屏' }
                    ] as const
                  ).map((item) => {
                    const isCur = browser.tileLayout?.mode === item.mode
                    return (
                      <button
                        key={item.mode}
                        type="button"
                        onClick={() => void applyTileMode(item.mode)}
                        className={`p-3 rounded-2xl border text-left transition cursor-pointer ${
                          isCur
                            ? 'bg-[var(--tint-soft)] border-[var(--tint-border)] text-[var(--tint)]'
                            : 'bg-[var(--bg-subtle)] border-[var(--border-hairline)] hover:bg-[var(--bg-hover)]'
                        }`}
                      >
                        <div className="text-[13px] font-semibold">{item.label}</div>
                        <div className="text-[11px] opacity-70 mt-0.5">{item.desc}</div>
                      </button>
                    )
                  })}
                </div>

                <div className="space-y-1.5">
                  <div className="text-[12px] font-medium text-[var(--text-secondary)]">
                    勾选参与平铺的标签页（最多 4 个，留空自动取前几个标签）：
                  </div>
                  <div className="grid grid-cols-2 gap-1.5 max-h-[160px] overflow-y-auto">
                    {webTabs.map((t) => {
                      const checked = selectedTileTabIds.includes(t.id)
                      return (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() =>
                            setSelectedTileTabIds((prev) =>
                              prev.includes(t.id)
                                ? prev.filter((x) => x !== t.id)
                                : [...prev, t.id].slice(0, 4)
                            )
                          }
                          className={`px-3 py-2 rounded-xl border text-left text-[12px] truncate cursor-pointer transition ${
                            checked
                              ? 'bg-[var(--tint-soft)] border-[var(--tint-border)] text-[var(--tint)] font-medium'
                              : 'bg-[var(--bg-subtle)] border-[var(--border-hairline)] text-[var(--text-secondary)]'
                          }`}
                        >
                          {checked ? '✓ ' : ''}
                          {t.title || t.url}
                        </button>
                      )
                    })}
                  </div>
                </div>

                <div className="p-3.5 rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] space-y-2.5">
                  <div className="text-[12.5px] font-semibold">布局预设</div>
                  <div className="flex gap-2">
                    <input
                      value={presetName}
                      onChange={(e) => setPresetName(e.target.value)}
                      placeholder="给当前平铺组合起个预设名（如：文档+监控+日志）..."
                      className="flex-1 h-8 px-3 rounded-xl bg-[var(--bg-active)] border border-[var(--border-hairline)] text-[12px] outline-none"
                    />
                    <button
                      type="button"
                      onClick={async () => {
                        const urls = (selectedTileTabIds.length > 0 ? selectedTileTabIds : webTabs.slice(0, 4).map((t) => t.id))
                          .map((id) => browser.tabs.find((t) => t.id === id)?.url || '')
                          .filter(Boolean)
                        if (urls.length < 2) {
                          onToast('至少需要 2 个网页才能保存多屏预设', 'warn')
                          return
                        }
                        await window.lucent.tileSavePreset({
                          name: presetName.trim() || `工作台 (${urls.length} 屏)`,
                          mode: urls.length >= 4 ? '4-grid' : urls.length === 3 ? '3-left' : '2-col',
                          urls,
                          ratioX: 0.5,
                          ratioY: 0.5
                        })
                        setPresetName('')
                        setTilePresets(await window.lucent.tileListPresets())
                        onToast('多屏工作台预设已保存', 'success')
                      }}
                      className="h-8 px-3.5 rounded-xl lucent-cta text-[12px] font-medium cursor-pointer"
                    >
                      保存预设
                    </button>
                  </div>
                  {tilePresets.length > 0 && (
                    <div className="space-y-1.5">
                      {tilePresets.map((p) => (
                        <div
                          key={p.id}
                          className="px-3 py-2 rounded-xl bg-[var(--bg-active)] flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <div className="text-[12.5px] font-medium truncate">{p.name}</div>
                            <div className="text-[10.5px] text-[var(--text-muted)]">
                              {p.mode} · {p.urls.length} 个网页
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={async () => {
                                const createdIds: string[] = []
                                for (const u of p.urls) {
                                  const tid = await window.lucent.createTab(u, false)
                                  createdIds.push(tid)
                                }
                                await window.lucent.tileSetLayout({
                                  mode: p.mode,
                                  tabIds: createdIds,
                                  ratioX: p.ratioX,
                                  ratioY: p.ratioY
                                })
                                onClose()
                              }}
                              className="h-7 px-2.5 rounded-full lucent-cta text-[11px] font-medium cursor-pointer"
                            >
                              一键展开
                            </button>
                            <button
                              type="button"
                              onClick={async () => setTilePresets(await window.lucent.tileDeletePreset(p.id))}
                              className="w-7 h-7 rounded-full hover:bg-rose-500/15 text-[var(--text-muted)] hover:text-rose-500 flex items-center justify-center cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* ==================== #6 SPACE PROXY + #7 CONTAINERS + #9 AUDIO/SPEED ==================== */}
            {section === 'containers' && (
              <div className="space-y-5">
                {/* Account Containers */}
                <div className="p-4 rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] space-y-3">
                  <div>
                    <h3 className="text-[14px] font-semibold">同站点多账号马甲容器（Cookie 完全隔离）</h3>
                    <p className="text-[11.5px] text-[var(--text-muted)]">
                      在同一窗口并排登录同一网站的主号 / 小号 / 客户号，彩色角标直观区分，互不串号。
                    </p>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {containers.map((c) => (
                      <div
                        key={c.id}
                        className="p-2.5 rounded-xl bg-[var(--bg-active)] border border-[var(--border-hairline)] flex items-center justify-between gap-2"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            style={{ backgroundColor: c.color }}
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                          />
                          <span className="text-[13px]">{c.icon}</span>
                          <span className="text-[12.5px] font-medium truncate">{c.name}</span>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={async () => {
                              await window.lucent.containerOpenTab(c.id)
                              onClose()
                            }}
                            className="h-6 px-2.5 rounded-full lucent-cta text-[11px] font-medium cursor-pointer"
                          >
                            打开当前页
                          </button>
                          <button
                            type="button"
                            onClick={async () => setContainers(await window.lucent.containerDelete(c.id))}
                            className="w-6 h-6 rounded-full hover:bg-rose-500/15 text-[var(--text-muted)] hover:text-rose-500 flex items-center justify-center cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      value={newContainerName}
                      onChange={(e) => setNewContainerName(e.target.value)}
                      placeholder="新建容器名（如：海外账号 / 财务号）..."
                      className="flex-1 h-8 px-3 rounded-xl bg-[var(--bg-active)] border border-[var(--border-hairline)] text-[12px] outline-none"
                    />
                    <input
                      type="color"
                      value={newContainerColor}
                      onChange={(e) => setNewContainerColor(e.target.value)}
                      className="w-8 h-8 rounded-lg cursor-pointer bg-transparent border-0"
                    />
                    <button
                      type="button"
                      onClick={async () => {
                        if (!newContainerName.trim()) return
                        await window.lucent.containerUpsert({
                          name: newContainerName.trim(),
                          color: newContainerColor,
                          icon: '🏷️'
                        })
                        setNewContainerName('')
                        setContainers(await window.lucent.containerList())
                      }}
                      className="h-8 px-3 rounded-xl lucent-cta text-[12px] font-medium flex items-center gap-1 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>新建容器</span>
                    </button>
                  </div>
                </div>

                {/* Per-Space Proxy */}
                <div className="p-4 rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] space-y-3">
                  <h3 className="text-[14px] font-semibold">工作空间独立代理 & 分流规则</h3>
                  <div className="grid grid-cols-3 gap-2">
                    <select
                      value={proxySpaceId}
                      onChange={(e) => setProxySpaceId(e.target.value)}
                      className="h-8 px-2.5 rounded-xl bg-[var(--bg-active)] border border-[var(--border-hairline)] text-[12px] outline-none"
                    >
                      {browser.spaces.map((s) => (
                        <option key={s.id} value={s.id}>
                          空间：{s.displayTitle}
                        </option>
                      ))}
                    </select>
                    <select
                      value={proxyMode}
                      onChange={(e) => setProxyMode(e.target.value as SpaceProxyConfig['mode'])}
                      className="h-8 px-2.5 rounded-xl bg-[var(--bg-active)] border border-[var(--border-hairline)] text-[12px] outline-none"
                    >
                      <option value="inherit">继承全局代理</option>
                      <option value="direct">该空间强制直连（内网）</option>
                      <option value="custom">自定义独立代理</option>
                    </select>
                    <button
                      type="button"
                      onClick={() =>
                        void window.lucent.spaceProxySet(proxySpaceId, {
                          mode: proxyMode,
                          proxyRules: proxyMode === 'custom' ? proxyRules.trim() : undefined
                        })
                      }
                      className="h-8 rounded-xl lucent-cta text-[12px] font-medium cursor-pointer"
                    >
                      应用空间代理
                    </button>
                  </div>
                  {proxyMode === 'custom' && (
                    <input
                      value={proxyRules}
                      onChange={(e) => setProxyRules(e.target.value)}
                      placeholder="例如：http://127.0.0.1:7890 或 socks5://127.0.0.1:1080"
                      className="w-full h-8 px-3 rounded-xl bg-[var(--bg-active)] border border-[var(--border-hairline)] text-[12px] font-mono outline-none"
                    />
                  )}
                </div>

                {/* #9 Per-Tab Volume Boost (0-300%) + Per-Site Speed Memory */}
                {activeTab && !activeTab.isInternal && (
                  <div className="p-4 rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="text-[14px] font-semibold">当前标签独立音量增益（0–300%）与网站倍速记忆</h3>
                      <span className="text-[12px] font-mono text-[var(--tint)]">
                        {mediaPrefs.volumes[activeTab.id] ?? activeTab.volumePercent ?? 100}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={300}
                      step={10}
                      value={mediaPrefs.volumes[activeTab.id] ?? activeTab.volumePercent ?? 100}
                      onChange={async (e) => {
                        const v = Number(e.target.value)
                        await window.lucent.mediaSetVolume(activeTab.id, v)
                        setMediaPrefs((prev) => ({
                          ...prev,
                          volumes: { ...prev.volumes, [activeTab.id]: v }
                        }))
                      }}
                      className="w-full accent-[var(--tint)]"
                    />
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-[11.5px] text-[var(--text-muted)] mr-1">记住本网站播放倍速：</span>
                      {[0.75, 1, 1.25, 1.5, 1.75, 2, 2.5].map((sp) => (
                        <button
                          key={sp}
                          type="button"
                          onClick={async () => {
                            await window.lucent.mediaSetSpeed(activeTab.id, sp)
                            onToast(`已记住当前站点默认播放倍速：${sp}x`, 'success')
                          }}
                          className="h-7 px-2.5 rounded-full bg-[var(--bg-active)] hover:bg-[var(--tint-soft)] hover:text-[var(--tint)] text-[11.5px] font-medium cursor-pointer"
                        >
                          {sp}x
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* ==================== #8 PRIVACY SHIELD ==================== */}
            {section === 'privacy' && privacyCfg && (
              <div className="space-y-4">
                <div>
                  <h3 className="text-[15px] font-semibold">隐私防护盾 & 自动跳过 Cookie 弹窗</h3>
                  <p className="text-[12px] text-[var(--text-muted)] mt-0.5">
                    保护真实 IP 与浏览器指纹，并自动帮你点掉/隐藏烦人的 Cookie 同意横幅。
                  </p>
                </div>
                <div className="space-y-2.5">
                  {(
                    [
                      {
                        key: 'autoDismissCookies',
                        title: '自动跳过 / 拒绝 Cookie 同意横幅弹窗',
                        desc: '优先点击「仅必要/拒绝全部」，兼容 OneTrust、Cookiebot、Didomi 与通用弹窗'
                      },
                      {
                        key: 'canvasFingerprintNoise',
                        title: 'Canvas 指纹微扰动保护',
                        desc: '向追踪用 Canvas 读取注入人眼不可见的会话级微噪点，防止跨站设备画像'
                      },
                      {
                        key: 'blockWebRtcLeak',
                        title: 'WebRTC 真实 IP 防泄露保护',
                        desc: '强制 WebRTC 走中继策略，避免代理环境下暴露局域网或真实公网 IP'
                      },
                      {
                        key: 'blockTrackers',
                        title: '第三方追踪脚本拦截',
                        desc: '与内置广告拦截引擎联动，阻止跨站统计像素与追踪器'
                      }
                    ] as const
                  ).map((row) => (
                    <label
                      key={row.key}
                      className="p-3.5 rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] flex items-center justify-between gap-3 cursor-pointer"
                    >
                      <div>
                        <div className="text-[13px] font-semibold">{row.title}</div>
                        <div className="text-[11.5px] text-[var(--text-muted)]">{row.desc}</div>
                      </div>
                      <input
                        type="checkbox"
                        checked={Boolean(privacyCfg[row.key])}
                        onChange={async (e) => {
                          const next = await window.lucent.privacyShieldSave({
                            [row.key]: e.target.checked
                          })
                          setPrivacyCfg(next)
                        }}
                        className="w-4 h-4 accent-[var(--tint)]"
                      />
                    </label>
                  ))}
                </div>
              </div>
            )}

            {/* ==================== #5 OFFLINE ARCHIVE ==================== */}
            {section === 'archive' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-[15px] font-semibold">稍后阅读 & 防 404 本地离线归档</h3>
                    <p className="text-[12px] text-[var(--text-muted)]">
                      完整内嵌正文图片并保存在本机，原帖删除或断网依然秒开。
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={archiving}
                    onClick={async () => {
                      setArchiving(true)
                      try {
                        await window.lucent.archiveSaveActive()
                        setArchives(await window.lucent.archiveList(archiveQuery))
                      } catch (err) {
                        onToast(err instanceof Error ? err.message : String(err), 'warn')
                      } finally {
                        setArchiving(false)
                      }
                    }}
                    className="h-8 px-3.5 rounded-full lucent-cta text-[12px] font-medium flex items-center gap-1.5 cursor-pointer shrink-0 disabled:opacity-50"
                  >
                    {archiving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Archive className="w-3.5 h-3.5" />}
                    <span>离线归档当前页</span>
                  </button>
                </div>

                <input
                  value={archiveQuery}
                  onChange={(e) => {
                    setArchiveQuery(e.target.value)
                    void window.lucent.archiveList(e.target.value).then(setArchives)
                  }}
                  placeholder="全文搜索已归档文章标题、域名或正文摘录..."
                  className="w-full h-8 px-3 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] text-[12px] outline-none"
                />

                <div className="space-y-2">
                  {archives.length === 0 ? (
                    <div className="py-12 text-center text-[12px] text-[var(--text-muted)]">
                      暂无离线归档，遇到怕失效的好文章点右上角「离线归档当前页」即可永久留存
                    </div>
                  ) : (
                    archives.map((a) => (
                      <div
                        key={a.id}
                        className="p-3 rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] flex items-start justify-between gap-3"
                      >
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="text-[13px] font-semibold truncate">{a.title}</div>
                          <div className="text-[11px] text-[var(--text-muted)]">
                            {a.domain} · {(a.byteSize / 1024).toFixed(0)} KB ·{' '}
                            {new Date(a.savedAt).toLocaleDateString('zh-CN')}
                          </div>
                          <div className="text-[11.5px] text-[var(--text-secondary)] line-clamp-2">
                            {a.excerpt}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={async () => {
                              await window.lucent.archiveOpen(a.id)
                              onClose()
                            }}
                            className="h-7 px-3 rounded-full lucent-cta text-[11px] font-medium cursor-pointer"
                          >
                            离线阅读
                          </button>
                          <button
                            type="button"
                            onClick={async () => setArchives(await window.lucent.archiveDelete(a.id))}
                            className="w-7 h-7 rounded-full hover:bg-rose-500/15 text-[var(--text-muted)] hover:text-rose-500 flex items-center justify-center cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}

            {/* ==================== #11 RSS READER + AI MORNING BRIEF ==================== */}
            {section === 'rss' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <h3 className="text-[15px] font-semibold">全网 RSS 订阅台 & AI 每日 3 分钟晨报</h3>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={rssLoading}
                      onClick={async () => {
                        setRssLoading(true)
                        setRss(await window.lucent.rssRefresh())
                        setRssLoading(false)
                      }}
                      className="h-7 px-3 rounded-full bg-[var(--bg-subtle)] hover:bg-[var(--bg-hover)] text-[11.5px] font-medium flex items-center gap-1 cursor-pointer"
                    >
                      <RefreshCw className={`w-3 h-3 ${rssLoading ? 'animate-spin' : ''}`} />
                      <span>全部刷新</span>
                    </button>
                    <button
                      type="button"
                      disabled={briefLoading}
                      onClick={async () => {
                        setBriefLoading(true)
                        try {
                          setMorningBrief(await window.lucent.rssMorningBrief())
                        } finally {
                          setBriefLoading(false)
                        }
                      }}
                      className="h-7 px-3 rounded-full lucent-cta text-[11.5px] font-medium flex items-center gap-1 cursor-pointer"
                    >
                      {briefLoading ? <Loader2 className="w-3 h-3 animate-spin" /> : <Sparkles className="w-3 h-3" />}
                      <span>AI 生成今日晨报</span>
                    </button>
                  </div>
                </div>

                <div className="flex gap-2">
                  <input
                    value={newFeedUrl}
                    onChange={(e) => setNewFeedUrl(e.target.value)}
                    placeholder="粘贴 RSS / Atom 链接，或直接粘贴任意 GitHub 仓库地址（自动订阅 Release）..."
                    className="flex-1 h-8 px-3 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] text-[12px] outline-none"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      if (!newFeedUrl.trim()) return
                      setRssLoading(true)
                      try {
                        setRss(await window.lucent.rssAddFeed(newFeedUrl.trim()))
                        setNewFeedUrl('')
                      } catch (err) {
                        onToast(err instanceof Error ? err.message : String(err), 'warn')
                      } finally {
                        setRssLoading(false)
                      }
                    }}
                    className="h-8 px-3.5 rounded-xl lucent-cta text-[12px] font-medium cursor-pointer"
                  >
                    订阅
                  </button>
                </div>

                {morningBrief && (
                  <div className="p-3.5 rounded-2xl bg-[var(--tint-soft)]/55 border border-[var(--tint-border)] lucent-md text-[12.5px]">
                    <ReactMarkdown remarkPlugins={[remarkGfm]}>{morningBrief}</ReactMarkdown>
                  </div>
                )}

                <div className="flex flex-wrap gap-1.5">
                  {rss.feeds.map((f) => (
                    <span
                      key={f.id}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[var(--bg-subtle)] border border-[var(--border-hairline)] text-[11px]"
                    >
                      <span>{f.title}</span>
                      <button
                        type="button"
                        onClick={async () => setRss(await window.lucent.rssDeleteFeed(f.id))}
                        className="text-[var(--text-muted)] hover:text-rose-500 cursor-pointer"
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>

                <div className="space-y-1.5">
                  {rss.items.slice(0, 30).map((it) => (
                    <button
                      key={it.id}
                      type="button"
                      onClick={async () => {
                        await window.lucent.rssMarkRead(it.id)
                        await window.lucent.createTab(it.link, true)
                        onClose()
                      }}
                      className="w-full p-2.5 rounded-xl bg-[var(--bg-subtle)] hover:bg-[var(--bg-hover)] text-left flex items-start justify-between gap-3 transition cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="text-[12.5px] font-medium text-[var(--text-primary)] truncate">
                          {!it.isRead && <span className="inline-block w-1.5 h-1.5 rounded-full bg-[var(--tint)] mr-1.5 align-middle" />}
                          {it.title}
                        </div>
                        <div className="text-[11px] text-[var(--text-muted)] truncate mt-0.5">
                          {it.feedTitle} · {it.summary}
                        </div>
                      </div>
                      <ExternalLink className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0 mt-1" />
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* ==================== #12 FOCUS GUARD + AMBIENT SOUND ==================== */}
            {section === 'focus' && focusState && (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-[15px] font-semibold">专注防沉迷模式 + 番茄钟白噪音</h3>
                    <p className="text-[12px] text-[var(--text-muted)]">
                      累计已完成 {focusState.sessionsCompleted} 轮深度专注 · 纯本地合成环境白噪音（离线可用）
                    </p>
                  </div>
                  {focusState.active ? (
                    <button
                      type="button"
                      onClick={async () => {
                        sharedAmbientPlayer.stop()
                        setFocusState(await window.lucent.focusStop())
                      }}
                      className="h-8 px-4 rounded-full bg-rose-500 text-white text-[12px] font-semibold flex items-center gap-1.5 cursor-pointer"
                    >
                      <Square className="w-3 h-3 fill-current" />
                      <span>结束专注</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={async () => {
                        const domains = focusBlockText.split(/[\n,]+/).map((s) => s.trim()).filter(Boolean)
                        await window.lucent.focusUpdateBlocklist(domains, focusSound)
                        const next = await window.lucent.focusStart(focusMinutes, focusSound)
                        sharedAmbientPlayer.setMode(focusSound)
                        setFocusState(next)
                      }}
                      className="h-8 px-4 rounded-full lucent-cta text-[12px] font-semibold flex items-center gap-1.5 cursor-pointer"
                    >
                      <Play className="w-3 h-3 fill-current" />
                      <span>开始专注 ({focusMinutes} 分钟)</span>
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="p-3.5 rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] space-y-2">
                    <div className="text-[12px] font-semibold">专注时长</div>
                    <div className="flex gap-1.5">
                      {[15, 25, 45, 60].map((m) => (
                        <button
                          key={m}
                          type="button"
                          onClick={() => setFocusMinutes(m)}
                          className={`px-3 py-1 rounded-full text-[12px] cursor-pointer ${
                            focusMinutes === m ? 'bg-[var(--tint-soft)] text-[var(--tint)] font-semibold' : 'bg-[var(--bg-active)]'
                          }`}
                        >
                          {m} 分钟
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="p-3.5 rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] space-y-2">
                    <div className="text-[12px] font-semibold">环境白噪音（实时试听）</div>
                    <div className="flex gap-1.5 flex-wrap">
                      {(
                        [
                          { id: 'off', label: '静音' },
                          { id: 'rain', label: '🌧️ 雨声' },
                          { id: 'fireplace', label: '🔥 壁炉' },
                          { id: 'cafe', label: '☕ 咖啡馆' }
                        ] as const
                      ).map((snd) => (
                        <button
                          key={snd.id}
                          type="button"
                          onClick={() => {
                            setFocusSound(snd.id)
                            sharedAmbientPlayer.setMode(snd.id)
                          }}
                          className={`px-2.5 py-1 rounded-full text-[11.5px] cursor-pointer ${
                            focusSound === snd.id
                              ? 'bg-[var(--tint-soft)] text-[var(--tint)] font-semibold'
                              : 'bg-[var(--bg-active)]'
                          }`}
                        >
                          {snd.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="text-[12px] font-medium">专注期间自动屏蔽的干扰域名（每行一个）：</div>
                  <textarea
                    value={focusBlockText}
                    onChange={(e) => setFocusBlockText(e.target.value)}
                    rows={5}
                    className="w-full p-3 rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] text-[12px] font-mono outline-none"
                  />
                </div>
              </div>
            )}

            {/* ==================== #13 X-RAY API LAB + LOCAL MOCK ==================== */}
            {section === 'apilab' && (
              <div className="space-y-4">
                <h3 className="text-[15px] font-semibold">X-Ray 接口实验室（重放 · 复制 cURL · 本地 JSON Mock）</h3>

                {xrayCaptures.length > 0 && (
                  <div className="space-y-1">
                    <div className="text-[11.5px] text-[var(--text-muted)]">点击从当前页 X-Ray 抓包导入：</div>
                    <div className="flex flex-wrap gap-1.5 max-h-[82px] overflow-y-auto">
                      {xrayCaptures.slice(-10).reverse().map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => {
                            setReplayMethod(c.method || 'GET')
                            setReplayUrl(c.url)
                            setMockPattern(c.url.split('?')[0].slice(-36))
                          }}
                          className="px-2.5 py-1 rounded-full bg-[var(--bg-subtle)] hover:bg-[var(--tint-soft)] text-[11px] font-mono max-w-[260px] truncate cursor-pointer"
                        >
                          {c.method} {c.url.replace(/^https?:\/\/[^/]+/, '')}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div className="p-3.5 rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] space-y-2">
                  <div className="flex gap-2">
                    <select
                      value={replayMethod}
                      onChange={(e) => setReplayMethod(e.target.value)}
                      className="h-8 px-2 rounded-xl bg-[var(--bg-active)] border border-[var(--border-hairline)] text-[12px] font-mono"
                    >
                      {['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].map((m) => (
                        <option key={m} value={m}>{m}</option>
                      ))}
                    </select>
                    <input
                      value={replayUrl}
                      onChange={(e) => setReplayUrl(e.target.value)}
                      placeholder="https://api.example.com/v1/..."
                      className="flex-1 h-8 px-3 rounded-xl bg-[var(--bg-active)] border border-[var(--border-hairline)] text-[12px] font-mono outline-none"
                    />
                    <button
                      type="button"
                      disabled={replaying}
                      onClick={() => void runReplay()}
                      className="h-8 px-3.5 rounded-xl lucent-cta text-[12px] font-medium cursor-pointer"
                    >
                      {replaying ? '请求中...' : '发送重放'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard.writeText(buildCurlFromReplay())
                        onToast('已复制为 cURL 命令', 'success')
                      }}
                      className="h-8 px-2.5 rounded-xl bg-[var(--bg-active)] text-[11.5px] flex items-center gap-1 cursor-pointer"
                    >
                      <Copy className="w-3 h-3" />
                      <span>cURL</span>
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <textarea
                      value={replayHeaders}
                      onChange={(e) => setReplayHeaders(e.target.value)}
                      rows={3}
                      placeholder="Headers JSON"
                      className="p-2 rounded-xl bg-[var(--bg-active)] border border-[var(--border-hairline)] text-[11px] font-mono outline-none"
                    />
                    <textarea
                      value={replayBody}
                      onChange={(e) => setReplayBody(e.target.value)}
                      rows={3}
                      placeholder="Request Body (POST/PUT)"
                      className="p-2 rounded-xl bg-[var(--bg-active)] border border-[var(--border-hairline)] text-[11px] font-mono outline-none"
                    />
                  </div>
                  {replayRes && (
                    <div className="space-y-1">
                      <div className="text-[11px] font-mono text-[var(--tint)]">
                        HTTP {replayRes.status} {replayRes.statusText} · {replayRes.durationMs}ms {replayRes.error || ''}
                      </div>
                      <pre className="p-2.5 rounded-xl bg-slate-950/70 text-slate-200 text-[11px] font-mono max-h-[150px] overflow-auto">
                        {replayRes.body || '(空响应)'}
                      </pre>
                    </div>
                  )}
                </div>

                {/* Local CDP Fetch Mock Rules */}
                <div className="p-3.5 rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] space-y-2.5">
                  <div className="text-[13px] font-semibold">本地接口 JSON Mock 规则（CDP 实时拦截返回）</div>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      value={mockName}
                      onChange={(e) => setMockName(e.target.value)}
                      placeholder="规则名（如：模拟会员接口）"
                      className="h-8 px-3 rounded-xl bg-[var(--bg-active)] border border-[var(--border-hairline)] text-[12px] outline-none"
                    />
                    <input
                      value={mockPattern}
                      onChange={(e) => setMockPattern(e.target.value)}
                      placeholder="匹配 URL 关键词（如：/api/user/profile）"
                      className="h-8 px-3 rounded-xl bg-[var(--bg-active)] border border-[var(--border-hairline)] text-[12px] font-mono outline-none"
                    />
                  </div>
                  <textarea
                    value={mockBody}
                    onChange={(e) => setMockBody(e.target.value)}
                    rows={3}
                    className="w-full p-2 rounded-xl bg-[var(--bg-active)] border border-[var(--border-hairline)] text-[11px] font-mono outline-none"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      if (!mockPattern.trim()) return
                      await window.lucent.apiLabMockUpsert({
                        name: mockName.trim() || mockPattern.trim(),
                        urlPattern: mockPattern.trim(),
                        status: 200,
                        contentType: 'application/json; charset=utf-8',
                        body: mockBody,
                        enabled: true
                      })
                      setMockName('')
                      setMockPattern('')
                      setMocks(await window.lucent.apiLabMockList())
                      onToast('本地 API Mock 规则已激活', 'success')
                    }}
                    className="h-7 px-3.5 rounded-full lucent-cta text-[11.5px] font-medium cursor-pointer"
                  >
                    + 添加并启用 Mock
                  </button>
                  {mocks.map((m) => (
                    <div
                      key={m.id}
                      className="px-3 py-2 rounded-xl bg-[var(--bg-active)] flex items-center justify-between gap-2 text-[11.5px]"
                    >
                      <span className="truncate font-mono">
                        {m.name} ({m.urlPattern}) · 命中 {m.hitCount} 次
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={async () => setMocks(await window.lucent.apiLabMockToggle(m.id))}
                          className={`px-2 py-0.5 rounded-full text-[10.5px] cursor-pointer ${
                            m.enabled ? 'bg-emerald-500/15 text-emerald-500' : 'bg-[var(--bg-subtle)] text-[var(--text-muted)]'
                          }`}
                        >
                          {m.enabled ? '已启用' : '已暂停'}
                        </button>
                        <button
                          type="button"
                          onClick={async () => setMocks(await window.lucent.apiLabMockDelete(m.id))}
                          className="text-[var(--text-muted)] hover:text-rose-500 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* ==================== #14 MULTI-DEVICE RESPONSIVE EMULATION ==================== */}
            {section === 'device' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-[15px] font-semibold">多设备响应式模拟 & 弱网调试（CDP 原生引擎）</h3>
                    <p className="text-[12px] text-[var(--text-muted)]">
                      一键将当前网页切换为真实移动端视口、User-Agent 与 3G/离线弱网环境。
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      await window.lucent.deviceEmulateReset()
                      onToast('已恢复桌面默认设备视口与网络', 'info')
                      onClose()
                    }}
                    className="h-8 px-3.5 rounded-full bg-[var(--bg-subtle)] hover:bg-[var(--bg-hover)] text-[12px] font-medium cursor-pointer"
                  >
                    恢复桌面原貌
                  </button>
                </div>

                <div className="flex items-center gap-2 text-[12px]">
                  <span className="text-[var(--text-muted)]">网络环境模拟：</span>
                  {(
                    [
                      { id: 'online', label: '正常高速' },
                      { id: 'fast-3g', label: 'Fast 3G' },
                      { id: 'slow-3g', label: 'Slow 3G 弱网' },
                      { id: 'offline', label: '完全离线' }
                    ] as const
                  ).map((n) => (
                    <button
                      key={n.id}
                      type="button"
                      onClick={() => setDeviceNet(n.id)}
                      className={`px-3 py-1 rounded-full cursor-pointer ${
                        deviceNet === n.id
                          ? 'bg-[var(--tint-soft)] text-[var(--tint)] font-semibold'
                          : 'bg-[var(--bg-subtle)]'
                      }`}
                    >
                      {n.label}
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  {DEVICE_PRESETS.map((dev) => (
                    <button
                      key={dev.presetId}
                      type="button"
                      onClick={async () => {
                        const ok = await window.lucent.deviceEmulateApply({
                          ...dev,
                          networkProfile: deviceNet
                        })
                        if (ok) {
                          onToast(`已切换设备模拟：${dev.label} (${deviceNet})`, 'success')
                          onClose()
                        } else {
                          onToast('请先打开一个真实网页再启用设备模拟', 'warn')
                        }
                      }}
                      className="p-3.5 rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] hover:border-[var(--tint-border)] text-left transition cursor-pointer"
                    >
                      <div className="text-[13px] font-semibold">{dev.label}</div>
                      <div className="text-[11px] text-[var(--text-muted)] mt-0.5">
                        DPR {dev.deviceScaleFactor}x · {dev.mobile ? '移动端触控 UA' : '桌面端'}
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* ==================== #15 E2E ENCRYPTED CLOUD SYNC ==================== */}
            {section === 'sync' && syncCfg && (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-[15px] font-semibold">Windows ↔ MacBook 端到端加密云同步</h3>
                    <p className="text-[12px] text-[var(--text-muted)]">
                      AES-256-GCM + PBKDF2 本地加密后再上传，零第三方服务器，同步书签/密码库/技能宏/改网页/容器/RSS。
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={syncing}
                    onClick={async () => {
                      setSyncing(true)
                      await window.lucent.syncSaveConfig(syncCfg)
                      const res = await window.lucent.syncRunNow()
                      setSyncCfg(await window.lucent.syncGetConfig())
                      setSyncing(false)
                      onToast(res.message, res.ok ? 'success' : 'warn')
                    }}
                    className="h-8 px-4 rounded-full lucent-cta text-[12px] font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    {syncing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Cloud className="w-3.5 h-3.5" />}
                    <span>立即双向同步</span>
                  </button>
                </div>

                <div className="grid grid-cols-4 gap-2">
                  {(
                    [
                      { id: 'github', label: '私有 GitHub 仓库' },
                      { id: 'webdav', label: 'WebDAV (坚果云/NAS)' },
                      { id: 'folder', label: '云盘目录 (iCloud/OneDrive)' },
                      { id: 'none', label: '暂不启用' }
                    ] as const
                  ).map((b) => (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => setSyncCfg({ ...syncCfg, backend: b.id })}
                      className={`p-2.5 rounded-xl border text-[12px] font-medium cursor-pointer ${
                        syncCfg.backend === b.id
                          ? 'bg-[var(--tint-soft)] border-[var(--tint-border)] text-[var(--tint)]'
                          : 'bg-[var(--bg-subtle)] border-[var(--border-hairline)]'
                      }`}
                    >
                      {b.label}
                    </button>
                  ))}
                </div>

                {syncCfg.backend !== 'none' && (
                  <div className="p-4 rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] space-y-2.5">
                    <div>
                      <label className="text-[11.5px] font-medium block mb-1">
                        端到端加密口令（两台电脑保持一致，绝不离开本机）
                      </label>
                      <input
                        type="password"
                        value={syncCfg.passphrase}
                        onChange={(e) => setSyncCfg({ ...syncCfg, passphrase: e.target.value })}
                        placeholder="设置自定义同步加密密码..."
                        className="w-full h-8 px-3 rounded-xl bg-[var(--bg-active)] border border-[var(--border-hairline)] text-[12px] outline-none"
                      />
                    </div>

                    {syncCfg.backend === 'github' && (
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          value={syncCfg.githubRepo}
                          onChange={(e) => setSyncCfg({ ...syncCfg, githubRepo: e.target.value })}
                          placeholder="私有仓库 owner/repo（如 wenhpoe/lucent-sync）"
                          className="h-8 px-3 rounded-xl bg-[var(--bg-active)] border border-[var(--border-hairline)] text-[12px] outline-none"
                        />
                        <input
                          type="password"
                          value={syncCfg.githubToken}
                          onChange={(e) => setSyncCfg({ ...syncCfg, githubToken: e.target.value })}
                          placeholder="GitHub Personal Access Token (repo 权限)"
                          className="h-8 px-3 rounded-xl bg-[var(--bg-active)] border border-[var(--border-hairline)] text-[12px] outline-none"
                        />
                      </div>
                    )}

                    {syncCfg.backend === 'webdav' && (
                      <div className="grid grid-cols-3 gap-2">
                        <input
                          value={syncCfg.webdavUrl}
                          onChange={(e) => setSyncCfg({ ...syncCfg, webdavUrl: e.target.value })}
                          placeholder="WebDAV URL"
                          className="h-8 px-3 rounded-xl bg-[var(--bg-active)] border border-[var(--border-hairline)] text-[12px] outline-none"
                        />
                        <input
                          value={syncCfg.webdavUsername}
                          onChange={(e) => setSyncCfg({ ...syncCfg, webdavUsername: e.target.value })}
                          placeholder="用户名"
                          className="h-8 px-3 rounded-xl bg-[var(--bg-active)] border border-[var(--border-hairline)] text-[12px] outline-none"
                        />
                        <input
                          type="password"
                          value={syncCfg.webdavPassword}
                          onChange={(e) => setSyncCfg({ ...syncCfg, webdavPassword: e.target.value })}
                          placeholder="应用密码"
                          className="h-8 px-3 rounded-xl bg-[var(--bg-active)] border border-[var(--border-hairline)] text-[12px] outline-none"
                        />
                      </div>
                    )}

                    {syncCfg.backend === 'folder' && (
                      <input
                        value={syncCfg.folderPath}
                        onChange={(e) => setSyncCfg({ ...syncCfg, folderPath: e.target.value })}
                        placeholder="本机 iCloud Drive / OneDrive / Dropbox 文件夹路径"
                        className="w-full h-8 px-3 rounded-xl bg-[var(--bg-active)] border border-[var(--border-hairline)] text-[12px] outline-none"
                      />
                    )}

                    <div className="flex items-center justify-between pt-1">
                      <label className="flex items-center gap-2 text-[12px] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={syncCfg.autoSync}
                          onChange={(e) => setSyncCfg({ ...syncCfg, autoSync: e.target.checked })}
                          className="accent-[var(--tint)]"
                        />
                        <span>每 15 分钟后台自动加密同步</span>
                      </label>
                      <button
                        type="button"
                        onClick={async () => {
                          setSyncCfg(await window.lucent.syncSaveConfig(syncCfg))
                          onToast('同步配置已保存', 'success')
                        }}
                        className="h-7 px-3 rounded-full bg-[var(--bg-active)] text-[11.5px] font-medium cursor-pointer"
                      >
                        仅保存配置
                      </button>
                    </div>

                    {syncCfg.lastSyncedAt && (
                      <div className="text-[11px] text-emerald-500">
                        上次同步：{new Date(syncCfg.lastSyncedAt).toLocaleString('zh-CN')} ({syncCfg.lastStatus})
                      </div>
                    )}
                    {syncCfg.lastError && (
                      <div className="text-[11px] text-rose-500">{syncCfg.lastError}</div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* ==================== #4 MINI-WINDOW + BOSS KEY + SHORTCUTS ==================== */}
            {section === 'shortcuts' && shortcuts && (
              <div className="space-y-4">
                <div>
                  <h3 className="text-[15px] font-semibold">全局老板键 & 自定义快捷键</h3>
                  <p className="text-[12px] text-[var(--text-muted)]">
                    老板键支持系统级全局触发（任意软件界面一键隐藏/恢复全部 Lucent 窗口）。
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  {(
                    [
                      { key: 'bossKey', label: '全局老板键（一键隐身/恢复）' },
                      { key: 'commandPalette', label: 'Raycast 超级命令面板' },
                      { key: 'screenshot', label: '快速截屏批注' },
                      { key: 'dropShelf', label: '切换边缘磁吸暂存箱' },
                      { key: 'miniWindow', label: '当前页弹出置顶悬浮小窗' },
                      { key: 'focusMode', label: '切换专注防沉迷模式' }
                    ] as const
                  ).map((row) => (
                    <div
                      key={row.key}
                      className="p-3 rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] space-y-1.5"
                    >
                      <div className="text-[12px] font-medium">{row.label}</div>
                      <input
                        value={shortcuts[row.key]}
                        onChange={(e) => setShortcuts({ ...shortcuts, [row.key]: e.target.value })}
                        className="w-full h-7 px-2.5 rounded-lg bg-[var(--bg-active)] border border-[var(--border-hairline)] text-[12px] font-mono outline-none"
                      />
                    </div>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={async () => {
                    setShortcuts(await window.lucent.shortcutsSave(shortcuts))
                    onToast('全局快捷键与老板键已保存并立即生效', 'success')
                  }}
                  className="h-8 px-4 rounded-full lucent-cta text-[12px] font-semibold cursor-pointer"
                >
                  保存并应用快捷键
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
