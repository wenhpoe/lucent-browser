import React, { useEffect, useMemo, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { motion } from 'framer-motion'
import {
  Bookmark,
  BookOpen,
  Camera,
  ChevronDown,
  ChevronUp,
  Code2,
  CornerDownLeft,
  Download,
  Globe,
  History,
  KeyRound,
  Languages,
  LayoutTemplate,
  MessageSquarePlus,
  PanelLeft,
  PanelRight,
  Plus,
  Radar,
  RotateCcw,
  Search,
  Settings,
  Sparkles,
  Star,
  StickyNote,
  X
} from 'lucide-react'
import type {
  CommandPaletteAction,
  FindInPageState,
  OverlayPayload,
  SelectionActionType,
  TabGroupInfo,
  TabInfo
} from '@shared/types'
import {
  AppMenuView,
  BookmarksPopoverView,
  ContextMenuView,
  DownloadsPopoverView,
  HistoryPopoverView,
  MemoryPopoverView,
  ModalBackdrop
} from '@renderer/overlay/OverlayPopovers'
import { UiStudioView } from '@renderer/overlay/UiStudioView'
import { GroupEditorView, TabsPopoverView } from '@renderer/overlay/TabOverlayViews'
import {
  MediaPopoverView,
  OmniboxSuggestView,
  PermissionPromptView,
  SiteInfoPopoverView
} from '@renderer/overlay/ChromeNativeOverlayViews'
import {
  PasswordAutofillDropdownView,
  PasswordSaveBannerView,
  PasswordsPopoverView
} from '@renderer/overlay/PasswordOverlayViews'
import { TAB_GROUP_COLORS } from '@renderer/styles/group-colors'
import { applyThemeVars, THEME_LIST } from '@renderer/styles/themes'
import './styles/globals.css'

interface PaletteItem {
  id: string
  group: string
  title: string
  subtitle?: string
  icon: React.ReactNode
  action: CommandPaletteAction
}

/**
 * Floating Ctrl+F Find-in-Page Liquid Glass Bar (Non-modal, lets page scroll/click freely).
 */
function FindBarView({ state }: { state: FindInPageState }): React.JSX.Element {
  const [query, setQuery] = useState(state.query)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    requestAnimationFrame(() => {
      inputRef.current?.focus()
      inputRef.current?.select()
    })
  }, [])

  const handleChange = (val: string): void => {
    setQuery(val)
    window.lucentOverlay.findQuery(val)
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: -8, scale: 0.96 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ type: 'spring', stiffness: 520, damping: 34 }}
      className="w-full h-full rounded-[14px] liquid-glass-strong px-3 flex items-center gap-2"
    >
      <Search className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" />
      <input
        ref={inputRef}
        type="text"
        value={query}
        onChange={(e) => handleChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            window.lucentOverlay.findStop()
          } else if (e.key === 'Enter') {
            e.preventDefault()
            window.lucentOverlay.findNext(!e.shiftKey)
          }
        }}
        placeholder="在网页中查找..."
        className="flex-1 bg-transparent text-[13px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none min-w-0 select-text"
      />

      {query && (
        <span className="text-[11px] text-[var(--text-muted)] tabular-nums shrink-0">
          {state.matches > 0 ? `${state.activeMatchOrdinal}/${state.matches}` : '0/0'}
        </span>
      )}

      <div className="w-[1px] h-4 bg-[var(--glass-divider)]" />

      <button
        onClick={() => window.lucentOverlay.findNext(false)}
        title="上一个 (Shift+Enter)"
        className="w-6 h-6 rounded-full hover:bg-[var(--bg-hover)] flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
      >
        <ChevronUp className="w-3.5 h-3.5" />
      </button>
      <button
        onClick={() => window.lucentOverlay.findNext(true)}
        title="下一个 (Enter)"
        className="w-6 h-6 rounded-full hover:bg-[var(--bg-hover)] flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
      >
        <ChevronDown className="w-3.5 h-3.5" />
      </button>
      <button
        onClick={() => window.lucentOverlay.findStop()}
        title="关闭查找 (Esc)"
        className="w-6 h-6 rounded-full hover:bg-[var(--bg-hover)] flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </motion.div>
  )
}

function CommandPaletteView({
  tabs,
  tabGroups,
  activeTabId
}: {
  tabs: TabInfo[]
  tabGroups: TabGroupInfo[]
  activeTabId: string | null
}): React.JSX.Element {
  const [query, setQuery] = useState('')
  const [selectedIdx, setSelectedIdx] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)

  const groupMap = useMemo(() => {
    const m = new Map<string, TabGroupInfo>()
    for (const g of tabGroups) m.set(g.id, g)
    return m
  }, [tabGroups])

  useEffect(() => {
    setQuery('')
    setSelectedIdx(0)
    requestAnimationFrame(() => inputRef.current?.focus())
  }, [tabs])

  const items = useMemo<PaletteItem[]>(() => {
    const q = query.trim().toLowerCase()
    const list: PaletteItem[] = []

    if (query.trim()) {
      list.push({
        id: 'direct-ask',
        group: 'AI 提问',
        title: `问 Lucent：${query.trim()}`,
        subtitle: '结合当前网页直接流式回答',
        icon: <Sparkles className="w-4 h-4 text-[var(--tint)]" />,
        action: { type: 'ai-ask', prompt: query.trim() }
      })
      list.push({
        id: 'direct-nav',
        group: '直达',
        title: `打开或搜索：${query.trim()}`,
        subtitle: '在当前标签页导航或搜索',
        icon: <Globe className="w-4 h-4 text-[var(--text-secondary)]" />,
        action: { type: 'navigate-or-search', input: query.trim() }
      })
    }

    for (const tab of tabs) {
      const grp = tab.groupId ? groupMap.get(tab.groupId) : null
      const grpName = grp?.name ?? ''
      if (
        !q ||
        tab.title.toLowerCase().includes(q) ||
        tab.url.toLowerCase().includes(q) ||
        grpName.toLowerCase().includes(q)
      ) {
        const pal = grp ? TAB_GROUP_COLORS[grp.color] : null
        list.push({
          id: `tab-${tab.id}`,
          group: grp ? `分组 · ${grp.name}` : '标签页',
          title: tab.title || '新标签页',
          subtitle: `${tab.url}${tab.id === activeTabId ? ' · 当前页' : ''}${tab.isHibernated ? ' · 已休眠' : ''}`,
          icon: tab.favicon ? (
            <div className="relative">
              <img src={tab.favicon} alt="" className="w-4 h-4 rounded-sm" />
              {pal && (
                <span
                  style={{ backgroundColor: pal.dot }}
                  className="absolute -bottom-0.5 -right-0.5 w-2 h-2 rounded-full ring-1 ring-white"
                />
              )}
            </div>
          ) : (
            <Globe className="w-4 h-4 text-[var(--text-muted)]" />
          ),
          action: { type: 'switch-tab', tabId: tab.id }
        })
      }
    }

    const commands: PaletteItem[] = [
      {
        id: 'cmd-tabs-finder',
        group: '标签管理',
        title: '标签总览与秒搜浮窗',
        subtitle: 'Ctrl+Shift+A · 按分组/休眠/域名快速切换',
        icon: <Search className="w-4 h-4" />,
        action: { type: 'open-tabs-finder' }
      },
      {
        id: 'cmd-auto-group',
        group: '标签管理',
        title: '按域名自动智能分组',
        subtitle: '自动将相同站点的多个标签归入分组',
        icon: <Sparkles className="w-4 h-4 text-[var(--tint)]" />,
        action: { type: 'auto-group-tabs' }
      },
      {
        id: 'cmd-newtab',
        group: '浏览器',
        title: '新建标签页',
        subtitle: 'Ctrl+T',
        icon: <Plus className="w-4 h-4" />,
        action: { type: 'new-tab' }
      },
      {
        id: 'cmd-reopen',
        group: '浏览器',
        title: '重新打开已关闭的标签页',
        subtitle: 'Ctrl+Shift+T',
        icon: <RotateCcw className="w-4 h-4" />,
        action: { type: 'reopen-closed-tab' }
      },
      {
        id: 'cmd-history',
        group: '浏览器',
        title: '浏览历史记录',
        subtitle: 'Ctrl+H · lucent://history',
        icon: <History className="w-4 h-4" />,
        action: { type: 'open-history' }
      },
      {
        id: 'cmd-bookmarks',
        group: '浏览器',
        title: '书签管理',
        subtitle: 'Ctrl+Shift+O · lucent://bookmarks',
        icon: <Bookmark className="w-4 h-4" />,
        action: { type: 'open-bookmarks' }
      },
      {
        id: 'cmd-toggle-bm',
        group: '浏览器',
        title: '收藏 / 取消收藏当前网页',
        subtitle: 'Ctrl+D',
        icon: <Star className="w-4 h-4" />,
        action: { type: 'toggle-bookmark' }
      },
      {
        id: 'cmd-downloads',
        group: '浏览器',
        title: '下载内容管理器',
        subtitle: 'Ctrl+J · lucent://downloads',
        icon: <Download className="w-4 h-4" />,
        action: { type: 'open-downloads' }
      },
      {
        id: 'cmd-passwords',
        group: '浏览器',
        title: '打开加密密码库与 2FA 验证码',
        subtitle: 'DPAPI / AES-256 本地加密 · lucent://passwords',
        icon: <KeyRound className="w-4 h-4" />,
        action: { type: 'open-passwords' }
      },
      {
        id: 'cmd-extensions',
        group: '浏览器',
        title: 'Chrome 扩展程序管理',
        subtitle: '加载解压扩展 · lucent://extensions',
        icon: <LayoutTemplate className="w-4 h-4" />,
        action: { type: 'open-extensions' }
      },
      {
        id: 'cmd-new-window',
        group: '窗口',
        title: '新建独立浏览器窗口',
        subtitle: 'Ctrl+N',
        icon: <Plus className="w-4 h-4" />,
        action: { type: 'new-window', incognito: false }
      },
      {
        id: 'cmd-incognito',
        group: '窗口',
        title: '新建无痕隐私窗口 (Incognito)',
        subtitle: 'Ctrl+Shift+N · 关闭自动销毁所有 Cookie 与缓存',
        icon: <Globe className="w-4 h-4" />,
        action: { type: 'new-window', incognito: true }
      },
      {
        id: 'cmd-bm-bar',
        group: '外观',
        title: '显示 / 隐藏常驻书签栏',
        subtitle: 'Ctrl+Shift+B',
        icon: <Bookmark className="w-4 h-4" />,
        action: { type: 'toggle-bookmarks-bar' }
      },
      {
        id: 'cmd-save-page',
        group: '页面',
        title: '网页另存为 (HTML / MHTML / PDF)',
        subtitle: 'Ctrl+S',
        icon: <Download className="w-4 h-4" />,
        action: { type: 'save-page' }
      },
      {
        id: 'cmd-view-source',
        group: '开发工具',
        title: '查看当前网页源代码',
        subtitle: 'Ctrl+U',
        icon: <Code2 className="w-4 h-4" />,
        action: { type: 'view-source' }
      },
      {
        id: 'cmd-pip',
        group: '页面',
        title: '切换视频画中画 (Picture-in-Picture)',
        subtitle: '置顶小窗播放当前网页视频',
        icon: <Sparkles className="w-4 h-4" />,
        action: { type: 'toggle-pip' }
      },
      {
        id: 'cmd-find',
        group: '浏览器',
        title: '在当前网页中查找',
        subtitle: 'Ctrl+F',
        icon: <Search className="w-4 h-4" />,
        action: { type: 'open-find' }
      },
      {
        id: 'cmd-devtools',
        group: '开发工具',
        title: '打开内置液态玻璃开发者工具',
        subtitle: 'F12 / Ctrl+Shift+I · 右侧/底部可停靠',
        icon: <Code2 className="w-4 h-4" />,
        action: { type: 'open-devtools' }
      },
      {
        id: 'cmd-xray',
        group: 'AI 能力',
        title: '切换 Network X-Ray 透视',
        subtitle: '捕获当前页底层 JSON 接口',
        icon: <Radar className="w-4 h-4" />,
        action: { type: 'toggle-xray' }
      },
      {
        id: 'cmd-vision',
        group: 'AI 能力',
        title: '截屏视觉解读当前页面',
        subtitle: '使用 OpenAI 多模态模型读图',
        icon: <Camera className="w-4 h-4" />,
        action: { type: 'vision-analyze' }
      },
      {
        id: 'cmd-sidebar',
        group: 'AI 能力',
        title: '切换右侧 AI 助手浮窗',
        subtitle: 'Ctrl+B',
        icon: <PanelRight className="w-4 h-4" />,
        action: { type: 'toggle-sidebar' }
      },
      {
        id: 'cmd-spaces-overview',
        group: '空间',
        title: '打开空间全景视图 (Spaces Mission Control)',
        subtitle: 'Alt+S · 查看、创建并丝滑切换多工作空间',
        icon: <LayoutTemplate className="w-4 h-4" />,
        action: { type: 'open-spaces-overview' }
      },
      {
        id: 'cmd-layout',
        group: '外观',
        title: '切换布局（顶部悬浮栏 ↔ 左侧垂直栏）',
        subtitle: '一键切换浏览器标签布局',
        icon: <LayoutTemplate className="w-4 h-4" />,
        action: { type: 'toggle-layout' }
      },
      {
        id: 'cmd-settings',
        group: '外观',
        title: '打开浏览器与模型设置',
        subtitle: 'Ctrl+, · lucent://settings',
        icon: <Settings className="w-4 h-4" />,
        action: { type: 'open-settings' }
      },
      ...THEME_LIST.map((t) => ({
        id: `cmd-theme-${t.id}`,
        group: '主题',
        title: `切换艺术场景：${t.name}`,
        subtitle: t.subtitle,
        icon: (
          <span
            style={{
              background: `linear-gradient(135deg, ${t.swatch[0]}, ${t.swatch[1]}, ${t.swatch[2]})`
            }}
            className="w-3.5 h-3.5 rounded-full border border-white/40 inline-block"
          />
        ),
        action: { type: 'set-theme' as const, theme: t.id }
      }))
    ]

    for (const c of commands) {
      if (
        !q ||
        c.title.toLowerCase().includes(q) ||
        (c.subtitle?.toLowerCase().includes(q) ?? false) ||
        c.group.toLowerCase().includes(q)
      ) {
        list.push(c)
      }
    }

    return list
  }, [query, tabs, activeTabId])

  useEffect(() => {
    setSelectedIdx(0)
  }, [query])

  const executeSelected = (idx: number): void => {
    const item = items[idx]
    if (!item) return
    window.lucentOverlay.executeCommand(item.action)
  }

  return (
    <ModalBackdrop dim>
      <div
        onMouseDown={(e) => {
          if (e.target === e.currentTarget) window.lucentOverlay.dismiss()
        }}
        className="w-full h-full flex items-start justify-center pt-[92px] px-6"
      >
        <motion.div
          initial={{ opacity: 0, scale: 0.96, y: -10 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          transition={{ type: 'spring', stiffness: 500, damping: 35 }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              window.lucentOverlay.dismiss()
            } else if (e.key === 'ArrowDown') {
              e.preventDefault()
              setSelectedIdx((i) => Math.min(items.length - 1, i + 1))
            } else if (e.key === 'ArrowUp') {
              e.preventDefault()
              setSelectedIdx((i) => Math.max(0, i - 1))
            } else if (e.key === 'Enter') {
              e.preventDefault()
              executeSelected(selectedIdx)
            }
          }}
          className="w-full max-w-[640px] h-[468px] rounded-[18px] liquid-glass-strong lucent-iridescent-subtle flex flex-col overflow-hidden"
        >
          <div className="px-4 py-3.5 border-b border-[var(--border-hairline)] flex items-center gap-3">
            <Search className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
            <input
              ref={inputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="搜索标签页、历史/书签/下载、开发者工具或直接向 AI 提问..."
              className="flex-1 bg-transparent text-[14px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none select-text"
            />
            <span className="px-2 py-0.5 rounded-md bg-[var(--bg-subtle)] text-[10.5px] text-[var(--text-muted)]">
              ESC
            </span>
          </div>

          <div className="flex-1 overflow-y-auto p-1.5 space-y-0.5">
            {items.map((item, idx) => {
              const selected = idx === selectedIdx
              return (
                <button
                  key={item.id}
                  onMouseEnter={() => setSelectedIdx(idx)}
                  onClick={() => executeSelected(idx)}
                  className="relative w-full text-left px-3 py-2 rounded-xl flex items-center gap-3 transition cursor-pointer"
                >
                  {selected && (
                    <motion.div
                      layoutId="cmdSelectedRow"
                      transition={{ type: 'spring', stiffness: 540, damping: 38 }}
                      style={{ boxShadow: 'var(--shadow-tab)' }}
                      className="absolute inset-0 rounded-xl bg-[var(--bg-active)]"
                    />
                  )}
                  <div className="relative z-10 w-7 h-7 rounded-lg bg-[var(--bg-subtle)] flex items-center justify-center text-[var(--text-primary)] shrink-0">
                    {item.icon}
                  </div>
                  <div className="relative z-10 flex-1 min-w-0">
                    <div className="text-[13px] font-medium text-[var(--text-primary)] truncate">
                      {item.title}
                    </div>
                    {item.subtitle && (
                      <div className="text-[11px] text-[var(--text-muted)] truncate">
                        {item.subtitle}
                      </div>
                    )}
                  </div>
                  <div className="relative z-10 flex items-center gap-1.5 shrink-0">
                    <span className="text-[10.5px] text-[var(--text-muted)]">{item.group}</span>
                    {selected && (
                      <CornerDownLeft className="w-3.5 h-3.5 text-[var(--text-primary)]" />
                    )}
                  </div>
                </button>
              )
            })}
          </div>

          <div className="px-4 py-2 border-t border-[var(--border-hairline)] bg-[var(--bg-subtle)] flex items-center justify-between text-[11px] text-[var(--text-muted)]">
            <span>Lucent Command Palette</span>
            <span>↑↓ 选择 · Enter 执行 · Esc 关闭</span>
          </div>
        </motion.div>
      </div>
    </ModalBackdrop>
  )
}

function OverlayApp(): React.JSX.Element | null {
  const [state, setState] = useState<OverlayPayload>({ mode: 'hidden' })

  useEffect(() => {
    const unsub = window.lucentOverlay.onUpdate((payload) => {
      if (payload.mode !== 'hidden') {
        applyThemeVars(payload.theme)
      }
      setState(payload)
    })
    return unsub
  }, [])

  if (state.mode === 'hidden') return null

  if (state.mode === 'find') {
    return <FindBarView state={state.state} />
  }

  if (state.mode === 'context-menu') {
    return (
      <ContextMenuView
        menuId={state.menuId}
        x={state.x}
        y={state.y}
        viewportWidth={state.viewportWidth}
        viewportHeight={state.viewportHeight}
        title={state.title}
        items={state.items}
      />
    )
  }

  if (state.mode === 'app-menu') {
    return (
      <AppMenuView
        anchorX={state.anchorX}
        anchorY={state.anchorY}
        viewportWidth={state.viewportWidth}
        isWeb={state.isWeb}
        zoomPct={state.zoomPct}
        isBookmarked={state.isBookmarked}
        isFullScreen={state.isFullScreen}
        xRayEnabled={state.xRayEnabled}
        canReopenClosedTab={state.canReopenClosedTab}
        devtoolsOpen={state.devtoolsOpen}
        devtoolsDock={state.devtoolsDock}
        activeDownloadsCount={state.activeDownloadsCount}
      />
    )
  }

  if (state.mode === 'bookmarks-popover') {
    return (
      <BookmarksPopoverView
        anchorX={state.anchorX}
        anchorY={state.anchorY}
        viewportWidth={state.viewportWidth}
        bookmarks={state.bookmarks}
        currentTab={state.currentTab}
      />
    )
  }

  if (state.mode === 'downloads-popover') {
    return (
      <DownloadsPopoverView
        anchorX={state.anchorX}
        anchorY={state.anchorY}
        viewportWidth={state.viewportWidth}
        downloads={state.downloads}
      />
    )
  }

  if (state.mode === 'history-popover') {
    return (
      <HistoryPopoverView
        anchorX={state.anchorX}
        anchorY={state.anchorY}
        viewportWidth={state.viewportWidth}
        history={state.history}
      />
    )
  }

  if (state.mode === 'memory-popover') {
    return (
      <MemoryPopoverView
        anchorX={state.anchorX}
        anchorY={state.anchorY}
        viewportWidth={state.viewportWidth}
        metrics={state.metrics}
        memorySaverEnabled={state.memorySaverEnabled}
        maxActiveTabs={state.maxActiveTabs}
      />
    )
  }

  if (state.mode === 'studio') {
    return (
      <UiStudioView
        theme={state.theme}
        layout={state.layout}
        sidebarOpen={state.sidebarOpen}
        showBookmarksBar={state.showBookmarksBar}
        ui={state.ui}
        headerHeight={state.headerHeight}
        anchorX={state.anchorX}
        viewportWidth={state.viewportWidth}
        viewportHeight={state.viewportHeight}
      />
    )
  }

  if (state.mode === 'tabs-popover') {
    return (
      <TabsPopoverView
        anchorX={state.anchorX}
        anchorY={state.anchorY}
        viewportWidth={state.viewportWidth}
        tabs={state.tabs}
        tabGroups={state.tabGroups}
        activeTabId={state.activeTabId}
      />
    )
  }

  if (state.mode === 'group-editor') {
    return (
      <GroupEditorView
        anchorX={state.anchorX}
        anchorY={state.anchorY}
        viewportWidth={state.viewportWidth}
        group={state.group}
        tabCount={state.tabCount}
      />
    )
  }

  if (state.mode === 'passwords-popover') {
    return (
      <PasswordsPopoverView
        anchorX={state.anchorX}
        anchorY={state.anchorY}
        anchorAlign={state.anchorAlign}
        viewportWidth={state.viewportWidth}
        host={state.host}
        origin={state.origin}
        spaceId={state.spaceId}
        spaceName={state.spaceName}
        isWeb={state.isWeb}
        vaultStatus={state.vaultStatus}
        matches={state.matches}
        pendingSave={state.pendingSave}
        unlockError={state.unlockError}
      />
    )
  }

  if (state.mode === 'password-autofill-dropdown') {
    return (
      <PasswordAutofillDropdownView
        host={state.host}
        origin={state.origin}
        fieldType={state.fieldType}
        query={state.query}
        selectedIndex={state.selectedIndex}
        vaultLocked={state.vaultLocked}
        matches={state.matches}
      />
    )
  }

  if (state.mode === 'password-save-banner') {
    return (
      <PasswordSaveBannerView
        pendingSave={state.pendingSave}
        spaceName={state.spaceName}
      />
    )
  }

  if (state.mode === 'omnibox-suggest') {
    return (
      <OmniboxSuggestView
        query={state.query}
        items={state.items}
        selectedIndex={state.selectedIndex}
      />
    )
  }

  if (state.mode === 'site-info-popover') {
    return (
      <SiteInfoPopoverView
        anchorX={state.anchorX}
        anchorY={state.anchorY}
        viewportWidth={state.viewportWidth}
        site={state.site}
      />
    )
  }

  if (state.mode === 'permission-prompt') {
    return <PermissionPromptView request={state.request} />
  }

  if (state.mode === 'media-popover') {
    return (
      <MediaPopoverView
        anchorX={state.anchorX}
        anchorY={state.anchorY}
        viewportWidth={state.viewportWidth}
        items={state.items}
        activeTabIsWeb={state.activeTabIsWeb}
        activeTabId={state.activeTabId}
      />
    )
  }

  if (state.mode === 'command') {
    return (
      <CommandPaletteView
        tabs={state.tabs}
        tabGroups={state.tabGroups}
        activeTabId={state.activeTabId}
      />
    )
  }

  const actions: Array<{
    id: SelectionActionType
    label: string
    icon: React.ReactNode
  }> = [
    { id: 'explain', label: '解释', icon: <Sparkles className="w-3.5 h-3.5" /> },
    { id: 'translate', label: '翻译', icon: <Languages className="w-3.5 h-3.5" /> },
    { id: 'summarize', label: '总结', icon: <BookOpen className="w-3.5 h-3.5" /> },
    { id: 'ask', label: '追问', icon: <MessageSquarePlus className="w-3.5 h-3.5" /> },
    { id: 'clip', label: '剪藏', icon: <StickyNote className="w-3.5 h-3.5" /> }
  ]

  return (
    <div className="w-full h-full flex items-center justify-center p-1">
      <motion.div
        initial={{ opacity: 0, scale: 0.9, y: 6 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ type: 'spring', stiffness: 520, damping: 30 }}
        className="liquid-glass-strong lucent-iridescent-subtle flex items-center gap-0.5 px-1.5 py-1 rounded-full"
      >
        {actions.map((item) => (
          <motion.button
            key={item.id}
            whileHover={{ y: -1, scale: 1.03 }}
            whileTap={{ scale: 0.94 }}
            onClick={() => window.lucentOverlay.triggerSelectionAction(item.id, state.payload)}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-full text-[12px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition cursor-pointer"
          >
            {item.icon}
            <span>{item.label}</span>
          </motion.button>
        ))}
      </motion.div>
    </div>
  )
}

createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <OverlayApp />
  </React.StrictMode>
)
