import React, { useMemo, useState } from 'react'
import { motion } from 'framer-motion'
import {
  Bookmark,
  BookOpen,
  Check,
  ChevronDown,
  ChevronUp,
  Code2,
  Columns2,
  Download,
  Gauge,
  GripVertical,
  Languages,
  Layers,
  LayoutTemplate,
  Palette,
  PanelLeftOpen,
  PanelRight,
  Plus,
  Puzzle,
  Radar,
  RotateCcw,
  Save,
  Settings,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  X
} from 'lucide-react'
import { THEME_LIST } from '@renderer/styles/themes'
import {
  BUILTIN_UI_PRESETS,
  type CornerStyle,
  type HeaderMode,
  type LayoutMode,
  type OmniboxControlId,
  type OmniboxStyle,
  type SurfaceStyle,
  type TabDensity,
  type TabGroupVisualStyle,
  type ThemeId,
  type ToolbarItemConfig,
  type ToolbarItemId,
  type ToolbarItemVisibility,
  type UiCustomizationSettings,
  type UiPresetConfig
} from '@shared/types'

type StudioTabId = 'presets' | 'components' | 'materials'

const TOOLBAR_META: Record<
  ToolbarItemId,
  { label: string; hint: string; icon: React.ReactNode }
> = {
  ai: { label: 'Lucent AI 助手', hint: '侧边栏对话与网页解读', icon: <Sparkles className="w-3.5 h-3.5 text-[var(--tint)]" /> },
  devtools: { label: '开发者工具', hint: '内嵌原生 Chromium DevTools', icon: <Code2 className="w-3.5 h-3.5" /> },
  bookmarks: { label: '收藏夹浮窗', hint: '快速检索收藏书签', icon: <Bookmark className="w-3.5 h-3.5" /> },
  downloads: { label: '下载管理器', hint: '下载进度与文件打开', icon: <Download className="w-3.5 h-3.5" /> },
  memory: { label: '内存与休眠监控', hint: '实时内存占用与一键释放', icon: <Gauge className="w-3.5 h-3.5" /> },
  xray: { label: 'Network X-Ray', hint: '接口 JSON 透视抓包', icon: <Radar className="w-3.5 h-3.5" /> },
  reader: { label: '护眼阅读模式', hint: '纯净排版正文提取', icon: <BookOpen className="w-3.5 h-3.5" /> },
  translate: { label: 'AI 双语翻译', hint: '段落对照沉浸翻译', icon: <Languages className="w-3.5 h-3.5" /> },
  split: { label: '双栏同屏分屏', hint: '左右双网页并排对照', icon: <Columns2 className="w-3.5 h-3.5" /> },
  extensions: { label: 'Chrome 扩展', hint: '已加载扩展程序入口', icon: <Puzzle className="w-3.5 h-3.5" /> },
  theme: { label: '界面工作室入口', hint: '工具栏一键呼出本面板', icon: <Palette className="w-3.5 h-3.5" /> },
  'vertical-toggle': { label: '垂直栏切换', hint: '顶部与左侧树形栏互切', icon: <PanelLeftOpen className="w-3.5 h-3.5" /> }
}

const OMNIBOX_CONTROL_META: Array<{ id: OmniboxControlId; label: string }> = [
  { id: 'adblock', label: '广告护盾' },
  { id: 'passwords', label: '密码钥匙' },
  { id: 'bookmark', label: '收藏星标' },
  { id: 'zoom', label: '缩放比例' }
]

function configsMatch(ui: UiCustomizationSettings, showBookmarksBar: boolean, preset: UiPresetConfig): boolean {
  if (
    ui.headerMode !== preset.headerMode ||
    ui.surfaceStyle !== preset.surfaceStyle ||
    ui.cornerStyle !== preset.cornerStyle ||
    ui.glassOpacity !== preset.glassOpacity ||
    ui.omniboxStyle !== preset.omniboxStyle ||
    ui.groupStyle !== preset.groupStyle ||
    ui.tabDensity !== preset.tabDensity ||
    showBookmarksBar !== preset.showBookmarksBar ||
    ui.showBrandMark !== preset.showBrandMark ||
    ui.showSpacesButton !== preset.showSpacesButton ||
    ui.showReloadButton !== preset.showReloadButton ||
    ui.showTabCountBadge !== preset.showTabCountBadge
  ) {
    return false
  }
  if (ui.omniboxControls.length !== preset.omniboxControls.length) return false
  for (let i = 0; i < ui.omniboxControls.length; i++) {
    if (ui.omniboxControls[i] !== preset.omniboxControls[i]) return false
  }
  if (ui.toolbarItems.length !== preset.toolbarItems.length) return false
  for (let i = 0; i < ui.toolbarItems.length; i++) {
    if (
      ui.toolbarItems[i].id !== preset.toolbarItems[i].id ||
      ui.toolbarItems[i].mode !== preset.toolbarItems[i].mode
    ) {
      return false
    }
  }
  return true
}

function MiniWireframe({ mode }: { mode: HeaderMode }): React.JSX.Element {
  if (mode === 'vertical') {
    return (
      <div className="w-full h-[54px] rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-hairline)] p-1.5 flex flex-col gap-1 overflow-hidden">
        <div className="h-[11px] flex items-center justify-between gap-1">
          <div className="w-7 h-full rounded-full bg-[var(--bg-active)] border border-[var(--border-hairline)]" />
          <div className="flex-1 max-w-[60%] h-full rounded-full bg-[var(--bg-active)] border border-[var(--border-hairline)]" />
          <div className="w-9 h-full rounded-full bg-[var(--tint-soft)] border border-[var(--tint-border)]" />
        </div>
        <div className="flex-1 flex gap-1">
          <div className="w-[34px] h-full rounded-md bg-[var(--bg-active)] border border-[var(--border-hairline)] p-0.5 flex flex-col gap-0.5">
            <div className="h-1.5 rounded-sm bg-[var(--tint)]/60" />
            <div className="h-1.5 rounded-sm bg-[var(--text-muted)]/25" />
            <div className="h-1.5 rounded-sm bg-[var(--text-muted)]/25" />
          </div>
          <div className="flex-1 h-full rounded-md bg-white/60 dark:bg-white/10 border border-[var(--border-hairline)]" />
        </div>
      </div>
    )
  }

  if (mode === 'dual') {
    return (
      <div className="w-full h-[54px] rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-hairline)] p-1.5 flex flex-col gap-1 overflow-hidden">
        <div className="h-[11px] rounded-full bg-[var(--bg-active)] border border-[var(--border-hairline)] px-1 flex items-center gap-1">
          <div className="w-5 h-1.5 rounded-full bg-[var(--tint)]/75" />
          <div className="w-7 h-1.5 rounded-full bg-[var(--text-muted)]/30" />
          <div className="w-7 h-1.5 rounded-full bg-[var(--text-muted)]/25" />
          <div className="ml-auto w-4 h-1.5 rounded-full bg-[var(--text-muted)]/25" />
        </div>
        <div className="h-[10px] rounded-full bg-[var(--bg-active)] border border-[var(--border-hairline)] px-1 flex items-center gap-1">
          <div className="w-4 h-1.5 rounded-full bg-[var(--text-muted)]/30" />
          <div className="flex-1 h-1.5 rounded-full bg-[var(--bg-subtle)]" />
          <div className="w-6 h-1.5 rounded-full bg-[var(--tint-soft)]" />
        </div>
        <div className="flex-1 rounded-md bg-white/60 dark:bg-white/10 border border-[var(--border-hairline)]" />
      </div>
    )
  }

  // single (Proposal A)
  return (
    <div className="w-full h-[54px] rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-hairline)] p-1.5 flex flex-col gap-1 overflow-hidden">
      <div className="h-[12px] flex items-center gap-1">
        <div className="w-6 h-full rounded-full bg-[var(--bg-active)] border border-[var(--border-hairline)]" />
        <div className="flex-1 h-full rounded-full bg-[var(--bg-active)] border border-[var(--border-hairline)] px-1 flex items-center gap-1">
          <div className="w-6 h-1.5 rounded-full bg-[var(--tint)]/75" />
          <div className="w-6 h-1.5 rounded-full bg-[var(--text-muted)]/28" />
          <div className="w-5 h-1.5 rounded-full bg-[var(--text-muted)]/22" />
        </div>
        <div className="w-8 h-full rounded-full bg-[var(--bg-active)] border border-[var(--border-hairline)]" />
        <div className="w-8 h-full rounded-full bg-[var(--tint-soft)] border border-[var(--tint-border)]" />
      </div>
      <div className="flex-1 rounded-md bg-white/60 dark:bg-white/10 border border-[var(--border-hairline)]" />
    </div>
  )
}

function ToggleRow({
  label,
  checked,
  onChange
}: {
  label: string
  checked: boolean
  onChange: (next: boolean) => void
}): React.JSX.Element {
  return (
    <button
      type="button"
      onClick={() => onChange(!checked)}
      className="h-9 px-2.5 rounded-xl bg-[var(--bg-subtle)] hover:bg-[var(--bg-hover)] border border-[var(--border-hairline)] flex items-center justify-between gap-2 transition cursor-pointer"
    >
      <span className="text-[12px] font-medium text-[var(--text-primary)] truncate">{label}</span>
      <span
        className={`w-8 h-[18px] rounded-full p-0.5 flex items-center transition-colors shrink-0 ${
          checked ? 'bg-[var(--tint)] justify-end' : 'bg-[var(--glass-divider)] justify-start'
        }`}
      >
        <span className="w-3.5 h-3.5 rounded-full bg-white shadow-sm" />
      </span>
    </button>
  )
}

export function UiStudioView({
  theme,
  sidebarOpen,
  showBookmarksBar,
  ui,
  headerHeight,
  viewportWidth,
  viewportHeight
}: {
  theme: ThemeId
  layout: LayoutMode
  sidebarOpen: boolean
  showBookmarksBar: boolean
  ui: UiCustomizationSettings
  headerHeight: number
  anchorX?: number
  viewportWidth: number
  viewportHeight: number
}): React.JSX.Element {
  const [activeTab, setActiveTab] = useState<StudioTabId>('presets')
  const [presetName, setPresetName] = useState('')
  const [dragItemId, setDragItemId] = useState<ToolbarItemId | null>(null)
  const [dragOverId, setDragOverId] = useState<ToolbarItemId | null>(null)

  const drawerWidth = 436
  const vw = viewportWidth || window.innerWidth || 1440
  const vh = viewportHeight || window.innerHeight || 900
  const top = Math.max(60, (headerHeight || 56) + 8)
  const maxHeight = Math.max(360, vh - top - 16)
  const left = Math.max(12, vw - drawerWidth - 12)

  const patchUi = (patch: Partial<UiCustomizationSettings>): void => {
    window.lucentOverlay.triggerPopoverAction({ type: 'ui-patch', patch })
  }

  const matchedBuiltinId = useMemo(() => {
    for (const p of BUILTIN_UI_PRESETS) {
      if (configsMatch(ui, showBookmarksBar, p.config)) return p.id
    }
    return null
  }, [ui, showBookmarksBar])

  const setToolbarMode = (id: ToolbarItemId, mode: ToolbarItemVisibility): void => {
    const nextItems: ToolbarItemConfig[] = ui.toolbarItems.map((it) =>
      it.id === id ? { ...it, mode } : it
    )
    patchUi({ toolbarItems: nextItems })
  }

  const moveToolbarItem = (id: ToolbarItemId, direction: -1 | 1): void => {
    const idx = ui.toolbarItems.findIndex((it) => it.id === id)
    const target = idx + direction
    if (idx < 0 || target < 0 || target >= ui.toolbarItems.length) return
    const next = [...ui.toolbarItems]
    const [moved] = next.splice(idx, 1)
    next.splice(target, 0, moved)
    patchUi({ toolbarItems: next })
  }

  const dropToolbarItem = (srcId: ToolbarItemId, targetId: ToolbarItemId): void => {
    if (srcId === targetId) return
    const srcIdx = ui.toolbarItems.findIndex((it) => it.id === srcId)
    const tgtIdx = ui.toolbarItems.findIndex((it) => it.id === targetId)
    if (srcIdx < 0 || tgtIdx < 0) return
    const next = [...ui.toolbarItems]
    const [moved] = next.splice(srcIdx, 1)
    next.splice(tgtIdx, 0, moved)
    patchUi({ toolbarItems: next })
  }

  const toggleOmniboxControl = (id: OmniboxControlId): void => {
    const exists = ui.omniboxControls.includes(id)
    const next = exists
      ? ui.omniboxControls.filter((c) => c !== id)
      : [...ui.omniboxControls, id]
    patchUi({ omniboxControls: next })
  }

  const handleSavePreset = (e: React.FormEvent): void => {
    e.preventDefault()
    const name = presetName.trim()
    if (!name) return
    window.lucentOverlay.triggerPopoverAction({ type: 'ui-save-preset', name })
    setPresetName('')
  }

  const tabs: Array<{ id: StudioTabId; label: string; icon: React.ReactNode }> = [
    { id: 'presets', label: '方案预设', icon: <LayoutTemplate className="w-3.5 h-3.5" /> },
    { id: 'components', label: '组件拼装', icon: <SlidersHorizontal className="w-3.5 h-3.5" /> },
    { id: 'materials', label: '材质美学', icon: <Palette className="w-3.5 h-3.5" /> }
  ]

  return (
    <div
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) window.lucentOverlay.dismiss()
      }}
      className="fixed inset-0 bg-transparent"
    >
      <motion.div
        initial={{ opacity: 0, x: 18, scale: 0.97 }}
        animate={{ opacity: 1, x: 0, scale: 1 }}
        transition={{ type: 'spring', stiffness: 480, damping: 36 }}
        style={{ left, top, width: drawerWidth, maxHeight }}
        className="fixed rounded-[20px] liquid-glass-strong flex flex-col overflow-hidden select-none"
      >
        {/* Top Studio Title Bar */}
        <div className="px-4 pt-3.5 pb-2.5 border-b border-[var(--border-hairline)] flex items-center justify-between gap-2 shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span
                className="w-4 h-4 rounded-full shrink-0 border border-white/70 shadow-sm"
                style={{
                  background:
                    'conic-gradient(from 40deg, var(--irid-1), var(--irid-2), var(--irid-3), var(--irid-4), var(--irid-1))'
                }}
              />
              <h2 className="text-[14px] font-semibold text-[var(--text-primary)] truncate">
                界面自由拼装工作室
              </h2>
              <span className="px-1.5 py-0.5 rounded-full bg-[var(--tint-soft)] text-[var(--tint)] text-[10px] font-semibold shrink-0">
                实时生效
              </span>
            </div>
            <p className="text-[11px] text-[var(--text-muted)] mt-0.5 truncate">
              顶部栏即时变化 · 所有隐藏功能仍保留在「···」菜单中
            </p>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => window.lucentOverlay.triggerPopoverAction({ type: 'ui-reset' })}
              title="恢复默认方案 A"
              className="w-7 h-7 rounded-full hover:bg-[var(--bg-hover)] flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer transition"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => window.lucentOverlay.dismiss()}
              title="关闭工作室 (Esc)"
              className="w-7 h-7 rounded-full hover:bg-[var(--bg-hover)] flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer transition"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* 3 Segmented Tabs */}
        <div className="px-4 pt-2.5 pb-2 shrink-0">
          <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)]">
            {tabs.map((tab) => {
              const active = activeTab === tab.id
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`relative h-8 rounded-lg text-[12px] font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer ${
                    active
                      ? 'text-[var(--text-primary)]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="uiStudioTabPill"
                      transition={{ type: 'spring', stiffness: 520, damping: 36 }}
                      style={{ boxShadow: 'var(--shadow-tab)' }}
                      className="absolute inset-0 rounded-lg bg-[var(--bg-active)]"
                    />
                  )}
                  <span className="relative z-10 flex items-center gap-1.5">
                    {tab.icon}
                    {tab.label}
                  </span>
                </button>
              )
            })}
          </div>
        </div>

        {/* Scrollable Tab Body */}
        <div className="flex-1 min-h-0 overflow-y-auto px-4 pb-3 space-y-4">
          {/* ==================== TAB 1: PRESETS ==================== */}
          {activeTab === 'presets' && (
            <>
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11.5px] font-semibold text-[var(--text-secondary)]">
                    官方骨架方案（一键整套切换）
                  </span>
                  {!matchedBuiltinId && (
                    <span className="text-[10.5px] text-[var(--tint)] font-medium">
                      当前：自由定制组合
                    </span>
                  )}
                </div>

                <div className="space-y-2">
                  {BUILTIN_UI_PRESETS.map((preset) => {
                    const active = matchedBuiltinId === preset.id
                    return (
                      <motion.button
                        key={preset.id}
                        type="button"
                        whileTap={{ scale: 0.99 }}
                        onClick={() =>
                          window.lucentOverlay.triggerPopoverAction({
                            type: 'ui-apply-preset',
                            presetId: preset.id
                          })
                        }
                        className={`w-full p-2.5 rounded-2xl border text-left transition cursor-pointer flex items-center gap-3 ${
                          active
                            ? 'border-[var(--tint)] bg-[var(--bg-active)] shadow-[var(--shadow-tab)]'
                            : 'border-[var(--border-hairline)] bg-[var(--bg-subtle)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-hover)]/60'
                        }`}
                      >
                        <div className="w-[104px] shrink-0">
                          <MiniWireframe mode={preset.config.headerMode} />
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[12.5px] font-semibold text-[var(--text-primary)] truncate">
                              {preset.name}
                            </span>
                            {active && (
                              <span className="w-4.5 h-4.5 rounded-full bg-[var(--tint)] text-white flex items-center justify-center shrink-0">
                                <Check className="w-2.5 h-2.5 stroke-[3]" />
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-[var(--text-muted)] mt-0.5 leading-snug">
                            {preset.subtitle}
                          </p>
                        </div>
                      </motion.button>
                    )
                  })}
                </div>
              </div>

              {/* Quick Skeleton Switcher */}
              <div className="space-y-1.5">
                <div className="text-[11.5px] font-semibold text-[var(--text-secondary)]">
                  仅切换顶栏骨架（保留你当前的组件拼装）
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      { id: 'single', label: '单行流光 (56px)' },
                      { id: 'dual', label: '双行整玻璃 (84px)' },
                      { id: 'vertical', label: '左侧垂直栏' }
                    ] as Array<{ id: HeaderMode; label: string }>
                  ).map((opt) => {
                    const active = ui.headerMode === opt.id
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => patchUi({ headerMode: opt.id })}
                        className={`h-8 px-2 rounded-xl border text-[11px] font-semibold transition cursor-pointer ${
                          active
                            ? 'border-[var(--tint)] bg-[var(--tint-soft)] text-[var(--tint)]'
                            : 'border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    )
                  })}
                </div>
              </div>

              {/* Save / Manage Custom Presets */}
              <div className="space-y-2 pt-1 border-t border-[var(--border-hairline)]">
                <div className="text-[11.5px] font-semibold text-[var(--text-secondary)] flex items-center gap-1.5">
                  <Layers className="w-3.5 h-3.5 text-[var(--tint)]" />
                  <span>我的自定义方案</span>
                </div>

                <form onSubmit={handleSavePreset} className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={presetName}
                    onChange={(e) => setPresetName(e.target.value)}
                    placeholder="为当前拼装起个名字，如「极简写代码」"
                    maxLength={28}
                    className="flex-1 h-8 px-3 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] text-[12px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--tint)] select-text"
                  />
                  <button
                    type="submit"
                    disabled={!presetName.trim()}
                    className="h-8 px-3 rounded-xl lucent-cta disabled:opacity-40 text-[11.5px] font-semibold flex items-center gap-1 cursor-pointer shrink-0"
                  >
                    <Save className="w-3 h-3" />
                    <span>存为预设</span>
                  </button>
                </form>

                {ui.customPresets.length > 0 ? (
                  <div className="space-y-1.5">
                    {ui.customPresets.map((cp) => {
                      const active = configsMatch(ui, showBookmarksBar, cp.config)
                      return (
                        <div
                          key={cp.id}
                          className={`px-2.5 py-2 rounded-xl border flex items-center justify-between gap-2 transition ${
                            active
                              ? 'border-[var(--tint)] bg-[var(--bg-active)]'
                              : 'border-[var(--border-hairline)] bg-[var(--bg-subtle)]'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() =>
                              window.lucentOverlay.triggerPopoverAction({
                                type: 'ui-apply-preset',
                                presetId: cp.id
                              })
                            }
                            className="flex-1 min-w-0 text-left cursor-pointer"
                          >
                            <div className="text-[12px] font-semibold text-[var(--text-primary)] truncate flex items-center gap-1.5">
                              <span>{cp.name}</span>
                              {active && (
                                <span className="text-[10px] text-[var(--tint)] font-medium">
                                  使用中
                                </span>
                              )}
                            </div>
                            <div className="text-[10.5px] text-[var(--text-muted)]">
                              {cp.config.headerMode === 'dual'
                                ? '双行整玻璃'
                                : cp.config.headerMode === 'vertical'
                                  ? '左侧垂直栏'
                                  : '单行流光'}{' '}
                              · {cp.config.surfaceStyle === 'matte' ? '极简哑光' : '液态玻璃'} ·{' '}
                              {cp.config.toolbarItems.filter((i) => i.mode === 'pinned').length} 项常驻
                            </div>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              window.lucentOverlay.triggerPopoverAction({
                                type: 'ui-delete-preset',
                                presetId: cp.id
                              })
                            }
                            title="删除此预设"
                            className="w-6 h-6 rounded-lg hover:bg-rose-500/15 text-[var(--text-muted)] hover:text-rose-500 flex items-center justify-center cursor-pointer transition shrink-0"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )
                    })}
                  </div>
                ) : (
                  <div className="px-3 py-2.5 rounded-xl bg-[var(--bg-subtle)]/70 border border-dashed border-[var(--border-hairline)] text-[11px] text-[var(--text-muted)] flex items-center gap-1.5">
                    <Plus className="w-3.5 h-3.5 opacity-70 shrink-0" />
                    <span>调整好任意组件或材质后，可一键存为自己的专属工作区布局。</span>
                  </div>
                )}
              </div>
            </>
          )}

          {/* ==================== TAB 2: COMPONENTS ==================== */}
          {activeTab === 'components' && (
            <>
              {/* Core Topbar Elements */}
              <div className="space-y-1.5">
                <div className="text-[11.5px] font-semibold text-[var(--text-secondary)]">
                  顶栏基础元素开关
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <ToggleRow
                    label="常驻书签栏"
                    checked={showBookmarksBar}
                    onChange={(show) =>
                      window.lucentOverlay.triggerPopoverAction({
                        type: 'ui-set-bookmarks-bar',
                        show
                      })
                    }
                  />
                  <ToggleRow
                    label="品牌徽标"
                    checked={ui.showBrandMark}
                    onChange={(showBrandMark) => patchUi({ showBrandMark })}
                  />
                  <ToggleRow
                    label="空间总览按钮"
                    checked={ui.showSpacesButton}
                    onChange={(showSpacesButton) => patchUi({ showSpacesButton })}
                  />
                  <ToggleRow
                    label="页面刷新按钮"
                    checked={ui.showReloadButton}
                    onChange={(showReloadButton) => patchUi({ showReloadButton })}
                  />
                  <ToggleRow
                    label="标签总数角标"
                    checked={ui.showTabCountBadge}
                    onChange={(showTabCountBadge) => patchUi({ showTabCountBadge })}
                  />
                </div>
              </div>

              {/* Omnibox Behavior & Inline Controls */}
              <div className="space-y-2 pt-1 border-t border-[var(--border-hairline)]">
                <div className="text-[11.5px] font-semibold text-[var(--text-secondary)]">
                  地址栏形态与内置微件
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {(
                    [
                      { id: 'elastic', label: '弹性域名胶囊', sub: '默认收窄给标签留空间' },
                      { id: 'always-wide', label: '常驻宽地址栏', sub: '始终展开完整网址输入' }
                    ] as Array<{ id: OmniboxStyle; label: string; sub: string }>
                  ).map((opt) => {
                    const active = ui.omniboxStyle === opt.id
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => patchUi({ omniboxStyle: opt.id })}
                        className={`p-2 rounded-xl border text-left transition cursor-pointer ${
                          active
                            ? 'border-[var(--tint)] bg-[var(--tint-soft)]'
                            : 'border-[var(--border-hairline)] bg-[var(--bg-subtle)] hover:bg-[var(--bg-hover)]/60'
                        }`}
                      >
                        <div className="text-[12px] font-semibold text-[var(--text-primary)]">
                          {opt.label}
                        </div>
                        <div className="text-[10px] text-[var(--text-muted)] mt-0.5">{opt.sub}</div>
                      </button>
                    )
                  })}
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {OMNIBOX_CONTROL_META.map((ctrl) => {
                    const enabled = ui.omniboxControls.includes(ctrl.id)
                    return (
                      <button
                        key={ctrl.id}
                        type="button"
                        onClick={() => toggleOmniboxControl(ctrl.id)}
                        className={`h-7 px-2.5 rounded-full border text-[11px] font-semibold flex items-center gap-1 transition cursor-pointer ${
                          enabled
                            ? 'border-[var(--tint)] bg-[var(--tint-soft)] text-[var(--tint)]'
                            : 'border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        {enabled && <Check className="w-3 h-3" />}
                        <span>{ctrl.label}</span>
                      </button>
                    )
                  })}
                </div>
              </div>

              {/* Draggable + 3-State Toolbar Modules */}
              <div className="space-y-1.5 pt-1 border-t border-[var(--border-hairline)]">
                <div className="flex items-center justify-between">
                  <span className="text-[11.5px] font-semibold text-[var(--text-secondary)]">
                    工具栏模块自由排序与展示
                  </span>
                  <span className="text-[10px] text-[var(--text-muted)]">
                    可拖动或点箭头调序
                  </span>
                </div>

                <div className="space-y-1">
                  {ui.toolbarItems.map((item, idx) => {
                    const meta = TOOLBAR_META[item.id]
                    if (!meta) return null
                    const isOver = dragOverId === item.id && dragItemId !== item.id
                    return (
                      <div
                        key={item.id}
                        draggable
                        onDragStart={(e) => {
                          setDragItemId(item.id)
                          e.dataTransfer.effectAllowed = 'move'
                          e.dataTransfer.setData('text/plain', item.id)
                        }}
                        onDragOver={(e) => {
                          if (!dragItemId || dragItemId === item.id) return
                          e.preventDefault()
                          setDragOverId(item.id)
                        }}
                        onDragLeave={() => {
                          if (dragOverId === item.id) setDragOverId(null)
                        }}
                        onDrop={(e) => {
                          e.preventDefault()
                          const src = (dragItemId ||
                            e.dataTransfer.getData('text/plain')) as ToolbarItemId
                          setDragItemId(null)
                          setDragOverId(null)
                          if (src) dropToolbarItem(src, item.id)
                        }}
                        onDragEnd={() => {
                          setDragItemId(null)
                          setDragOverId(null)
                        }}
                        className={`px-2 py-1.5 rounded-xl border flex items-center gap-2 transition ${
                          isOver
                            ? 'border-[var(--tint)] bg-[var(--tint-soft)]'
                            : 'border-[var(--border-hairline)] bg-[var(--bg-subtle)]'
                        } ${dragItemId === item.id ? 'opacity-45' : ''}`}
                      >
                        <div
                          title="按住上下拖动排序"
                          className="text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-grab active:cursor-grabbing shrink-0"
                        >
                          <GripVertical className="w-3.5 h-3.5" />
                        </div>

                        <div className="flex flex-col shrink-0">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => moveToolbarItem(item.id, -1)}
                            title="上移一位"
                            className="w-3.5 h-3 flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] disabled:opacity-25 cursor-pointer"
                          >
                            <ChevronUp className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === ui.toolbarItems.length - 1}
                            onClick={() => moveToolbarItem(item.id, 1)}
                            title="下移一位"
                            className="w-3.5 h-3 flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] disabled:opacity-25 cursor-pointer"
                          >
                            <ChevronDown className="w-3 h-3" />
                          </button>
                        </div>

                        <div className="w-6 h-6 rounded-lg bg-[var(--bg-active)] border border-[var(--border-hairline)] flex items-center justify-center text-[var(--text-primary)] shrink-0">
                          {meta.icon}
                        </div>

                        <div className="flex-1 min-w-0">
                          <div className="text-[11.5px] font-semibold text-[var(--text-primary)] truncate leading-tight">
                            {meta.label}
                          </div>
                          <div className="text-[10px] text-[var(--text-muted)] truncate">
                            {meta.hint}
                          </div>
                        </div>

                        <div className="flex items-center p-0.5 rounded-lg bg-[var(--bg-active)]/75 border border-[var(--border-hairline)] shrink-0">
                          {(
                            [
                              { id: 'pinned', label: '常驻' },
                              { id: 'auto', label: '按需' },
                              { id: 'menu', label: '菜单' }
                            ] as Array<{ id: ToolbarItemVisibility; label: string }>
                          ).map((st) => {
                            const active = item.mode === st.id
                            return (
                              <button
                                key={st.id}
                                type="button"
                                onClick={() => setToolbarMode(item.id, st.id)}
                                className={`h-5.5 px-1.5 rounded-md text-[10.5px] font-semibold transition cursor-pointer ${
                                  active
                                    ? st.id === 'pinned'
                                      ? 'bg-[var(--tint)] text-white shadow-xs'
                                      : 'bg-[var(--text-primary)] text-[var(--accent-fg)] shadow-xs'
                                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                                }`}
                              >
                                {st.label}
                              </button>
                            )
                          })}
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>
            </>
          )}

          {/* ==================== TAB 3: MATERIALS & AESTHETICS ==================== */}
          {activeTab === 'materials' && (
            <>
              {/* 4 Dynamic Space Themes */}
              <div className="space-y-1.5">
                <div className="text-[11.5px] font-semibold text-[var(--text-secondary)]">
                  60fps 液态光影场景
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {THEME_LIST.map((t) => {
                    const active = theme === t.id
                    return (
                      <motion.button
                        key={t.id}
                        type="button"
                        whileTap={{ scale: 0.97 }}
                        onClick={() =>
                          window.lucentOverlay.executeCommand({ type: 'set-theme', theme: t.id })
                        }
                        className={`p-2 rounded-xl border text-left transition cursor-pointer ${
                          active
                            ? 'border-[var(--tint)] bg-[var(--bg-active)] shadow-[var(--shadow-tab)]'
                            : 'border-[var(--border-hairline)] bg-[var(--bg-subtle)] hover:border-[var(--border-strong)]'
                        }`}
                      >
                        <div
                          style={{
                            background: `linear-gradient(135deg, ${t.swatch[0]} 0%, ${t.swatch[1]} 52%, ${t.swatch[2]} 100%)`
                          }}
                          className="h-9 rounded-lg border border-white/35 mb-1.5 flex items-center justify-end p-1.5"
                        >
                          {active && (
                            <span className="w-4 h-4 rounded-full bg-white text-slate-950 flex items-center justify-center shadow">
                              <Check className="w-2.5 h-2.5 stroke-[3]" />
                            </span>
                          )}
                        </div>
                        <div className="text-[12px] font-semibold text-[var(--text-primary)] leading-tight">
                          {t.name}
                        </div>
                        <div className="text-[10px] text-[var(--text-muted)]">{t.subtitle}</div>
                      </motion.button>
                    )
                  })}
                </div>
              </div>

              {/* Surface Material Style */}
              <div className="space-y-1.5 pt-1 border-t border-[var(--border-hairline)]">
                <div className="text-[11.5px] font-semibold text-[var(--text-secondary)]">
                  顶栏表面材质
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {(
                    [
                      {
                        id: 'liquid-glass',
                        label: '液态流光玻璃',
                        sub: '高光折光 + 动态流光背景'
                      },
                      {
                        id: 'matte',
                        label: '极简哑光机身',
                        sub: '雾面克制 · 无炫光干扰'
                      }
                    ] as Array<{ id: SurfaceStyle; label: string; sub: string }>
                  ).map((opt) => {
                    const active = ui.surfaceStyle === opt.id
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => patchUi({ surfaceStyle: opt.id })}
                        className={`p-2.5 rounded-xl border text-left transition cursor-pointer ${
                          active
                            ? 'border-[var(--tint)] bg-[var(--tint-soft)]'
                            : 'border-[var(--border-hairline)] bg-[var(--bg-subtle)] hover:bg-[var(--bg-hover)]/60'
                        }`}
                      >
                        <div className="text-[12px] font-semibold text-[var(--text-primary)]">
                          {opt.label}
                        </div>
                        <div className="text-[10px] text-[var(--text-muted)] mt-0.5">{opt.sub}</div>
                      </button>
                    )
                  })}
                </div>
              </div>

              {/* Glass Opacity Slider */}
              <div
                className={`space-y-1.5 transition-opacity ${
                  ui.surfaceStyle === 'matte' ? 'opacity-45' : ''
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-[11.5px] font-semibold text-[var(--text-secondary)]">
                    液态玻璃浓度（不透明度）
                  </span>
                  <span className="text-[11.5px] font-semibold tabular-nums text-[var(--tint)]">
                    {ui.glassOpacity}%
                  </span>
                </div>
                <input
                  type="range"
                  min={45}
                  max={92}
                  step={1}
                  disabled={ui.surfaceStyle === 'matte'}
                  value={ui.glassOpacity}
                  onChange={(e) => patchUi({ glassOpacity: Number(e.target.value) })}
                  className="w-full accent-[var(--tint)] cursor-pointer disabled:cursor-not-allowed"
                />
                <div className="flex justify-between text-[10px] text-[var(--text-muted)]">
                  <span>更通透（45%）</span>
                  <span>推荐（68%）</span>
                  <span>更实白（92%）</span>
                </div>
              </div>

              {/* Corner Geometry */}
              <div className="space-y-1.5 pt-1 border-t border-[var(--border-hairline)]">
                <div className="text-[11.5px] font-semibold text-[var(--text-secondary)]">
                  容器圆角几何
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {(
                    [
                      { id: 'pill', label: '圆润液态胶囊', preview: 'rounded-full' },
                      { id: 'soft', label: '柔和方圆矩形', preview: 'rounded-[8px]' }
                    ] as Array<{ id: CornerStyle; label: string; preview: string }>
                  ).map((opt) => {
                    const active = ui.cornerStyle === opt.id
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => patchUi({ cornerStyle: opt.id })}
                        className={`h-9 px-2.5 rounded-xl border flex items-center gap-2 transition cursor-pointer ${
                          active
                            ? 'border-[var(--tint)] bg-[var(--tint-soft)] text-[var(--tint)]'
                            : 'border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[var(--text-primary)]'
                        }`}
                      >
                        <span
                          className={`w-6 h-3.5 border-2 border-current ${opt.preview} shrink-0`}
                        />
                        <span className="text-[12px] font-semibold">{opt.label}</span>
                      </button>
                    )
                  })}
                </div>
              </div>

              {/* Tab Group Visual Style */}
              <div className="space-y-1.5">
                <div className="text-[11.5px] font-semibold text-[var(--text-secondary)]">
                  标签分组视觉风格
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      { id: 'minimal-rail', label: '圆点 + 细底线' },
                      { id: 'enamel-badge', label: '釉面宝石标' },
                      { id: 'soft-pill', label: '轻染分组囊' }
                    ] as Array<{ id: TabGroupVisualStyle; label: string }>
                  ).map((opt) => {
                    const active = ui.groupStyle === opt.id
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => patchUi({ groupStyle: opt.id })}
                        className={`h-8 px-2 rounded-xl border text-[11px] font-semibold transition cursor-pointer ${
                          active
                            ? 'border-[var(--tint)] bg-[var(--tint-soft)] text-[var(--tint)]'
                            : 'border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    )
                  })}
                </div>
              </div>

              {/* Tab Width Density */}
              <div className="space-y-1.5">
                <div className="text-[11.5px] font-semibold text-[var(--text-secondary)]">
                  标签页宽度密度
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      { id: 'compact', label: '紧凑多页' },
                      { id: 'balanced', label: '均衡舒适' },
                      { id: 'spacious', label: '宽裕长标题' }
                    ] as Array<{ id: TabDensity; label: string }>
                  ).map((opt) => {
                    const active = ui.tabDensity === opt.id
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => patchUi({ tabDensity: opt.id })}
                        className={`h-8 px-2 rounded-xl border text-[11px] font-semibold transition cursor-pointer ${
                          active
                            ? 'border-[var(--tint)] bg-[var(--tint-soft)] text-[var(--tint)]'
                            : 'border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    )
                  })}
                </div>
              </div>
            </>
          )}
        </div>

        {/* Bottom Footer */}
        <div className="px-4 py-2.5 border-t border-[var(--border-hairline)] flex items-center justify-between gap-2 shrink-0 bg-[var(--bg-subtle)]/40">
          <button
            type="button"
            onClick={() => window.lucentOverlay.executeCommand({ type: 'toggle-sidebar' })}
            className="h-8 px-3 rounded-xl bg-[var(--bg-subtle)] hover:bg-[var(--bg-hover)] border border-[var(--border-hairline)] text-[11.5px] font-medium text-[var(--text-primary)] flex items-center gap-1.5 cursor-pointer transition"
          >
            <PanelRight className="w-3.5 h-3.5" />
            <span>{sidebarOpen ? '收起 AI' : 'AI 栏'}</span>
          </button>
          <button
            type="button"
            onClick={() => window.lucentOverlay.executeCommand({ type: 'open-settings' })}
            className="h-8 px-3 rounded-xl bg-[var(--bg-subtle)] hover:bg-[var(--bg-hover)] border border-[var(--border-hairline)] text-[11.5px] font-medium text-[var(--text-primary)] flex items-center gap-1.5 cursor-pointer transition"
          >
            <Settings className="w-3.5 h-3.5" />
            <span>完整设置</span>
          </button>
          <button
            type="button"
            onClick={() => window.lucentOverlay.dismiss()}
            className="flex-1 h-8 rounded-xl lucent-cta text-[12px] font-semibold flex items-center justify-center gap-1 cursor-pointer"
          >
            <Check className="w-3.5 h-3.5" />
            <span>完成拼装</span>
          </button>
        </div>
      </motion.div>
    </div>
  )
}
