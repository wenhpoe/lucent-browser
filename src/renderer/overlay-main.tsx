import React, { useEffect, useMemo, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { installNavigationHints } from './navigation-hints'
import { MotionConfig, motion } from 'framer-motion'
import { ErrorBoundary } from '@renderer/components/ErrorBoundary'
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
import { applyAppearance } from './appearance/appearance'
import type { Appearance } from '@shared/glass'
import { BookmarkEditor } from './overlay/BookmarkEditor'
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
import { evaluateSuperCommand } from '@renderer/overlay/super-command-eval'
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
          if (e.nativeEvent.isComposing || e.keyCode === 229) return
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

    // Raycast-grade instant calculator, FX/unit converter, codecs, bangs & eyedropper
    const superHits = evaluateSuperCommand(query)
    for (const hit of superHits) {
      list.push({
        id: hit.id,
        group: hit.category,
        title: hit.title,
        subtitle: hit.subtitle,
        icon: <Sparkles className="w-4 h-4 text-emerald-400" />,
        action: hit.openUrl
          ? { type: 'new-tab', url: hit.openUrl }
          : hit.eyedropper
            ? { type: 'copy-text', text: '__EYEDROPPER__', toast: '屏幕取色' }
            : { type: 'copy-text', text: hit.copyValue || hit.title, toast: `已复制：${hit.copyValue || hit.title}` }
      })
    }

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
        id: 'cmd-power-hub',
        group: '百宝箱工作台',
        title: '打开 Lucent 百宝箱（多宫格 · 多账号 · 代理 · 同步 · RSS · 接口实验室）',
        subtitle: '一站管理全部 16 项进阶能力',
        icon: <Sparkles className="w-4 h-4 text-[var(--tint)]" />,
        action: { type: 'open-power-hub' }
      },
      {
        id: 'cmd-ss-viewport',
        group: '截屏与批注',
        title: '截屏并打开内置批注工具（箭头/马赛克打码/复制）',
        subtitle: 'Alt+Shift+S · 捕获当前视口并标注',
        icon: <Camera className="w-4 h-4 text-[var(--tint)]" />,
        action: { type: 'screenshot', mode: 'viewport' }
      },
      {
        id: 'cmd-ss-fullpage',
        group: '截屏与批注',
        title: '整页自动滚动长截图 + 批注',
        subtitle: '自动拼接整张网页长图，支持马赛克打码与导出 PNG',
        icon: <Camera className="w-4 h-4" />,
        action: { type: 'screenshot', mode: 'fullpage' }
      },
      {
        id: 'cmd-drop-shelf',
        group: '效率工具',
        title: '展开 / 收起边缘磁吸暂存箱 & 剪贴板历史',
        subtitle: 'Alt+D · 拖拽暂存文字、链接、图片，跨网页随时拖出',
        icon: <StickyNote className="w-4 h-4" />,
        action: { type: 'toggle-drop-shelf' }
      },
      {
        id: 'cmd-tiles',
        group: '效率工具',
        title: '自由多宫格平铺工作台（2 / 3 / 4 屏画布）',
        subtitle: '支持 2 列、2 行、3 屏、4 宫格与预设保存',
        icon: <LayoutTemplate className="w-4 h-4" />,
        action: { type: 'open-power-hub', section: 'tiles' }
      },
      {
        id: 'cmd-mini-window',
        group: '效率工具',
        title: '将当前页弹出为「置顶悬浮小窗」',
        subtitle: 'Alt+Shift+M · 始终置顶在其他软件上方（继承登录态）',
        icon: <PanelRight className="w-4 h-4" />,
        action: { type: 'open-mini-window' }
      },
      {
        id: 'cmd-archive-now',
        group: '稍后阅读',
        title: '离线归档当前网页（含图片 · 防 404 永久保存）',
        subtitle: '保存本地完整快照，断网或原帖被删照样全文搜索',
        icon: <Bookmark className="w-4 h-4 text-emerald-400" />,
        action: { type: 'archive-current-page' }
      },
      {
        id: 'cmd-read-aloud',
        group: '听觉与阅读',
        title: '自然人声朗读当前网页（Read Aloud + 逐段高亮）',
        subtitle: '使用系统神经语音朗读正文，支持调倍速与跳过段落',
        icon: <BookOpen className="w-4 h-4 text-[var(--tint)]" />,
        action: { type: 'toggle-read-aloud' }
      },
      {
        id: 'cmd-rss-hub',
        group: '资讯聚合',
        title: '打开 RSS 订阅台 & AI 每日 3 分钟晨报',
        subtitle: '聚合博客 / GitHub Release / 资讯源并由 AI 生成晨报',
        icon: <Globe className="w-4 h-4" />,
        action: { type: 'open-power-hub', section: 'rss' }
      },
      {
        id: 'cmd-focus-mode',
        group: '专注守护',
        title: '启动 / 管理专注防沉迷模式 & 番茄钟白噪音',
        subtitle: 'Alt+Shift+F · 屏蔽摸鱼站点 + 雨声/壁炉/咖啡馆白噪音',
        icon: <Star className="w-4 h-4 text-amber-400" />,
        action: { type: 'open-power-hub', section: 'focus' }
      },
      {
        id: 'cmd-containers',
        group: '多账号与代理',
        title: '多账号马甲容器 & 空间独立代理规则',
        subtitle: '同站多号 Cookie 隔离彩色标签 + 按工作空间独立分流代理',
        icon: <KeyRound className="w-4 h-4" />,
        action: { type: 'open-power-hub', section: 'containers' }
      },
      {
        id: 'cmd-privacy-shield',
        group: '隐私与同步',
        title: '隐私防护盾（WebRTC 防泄露 · Canvas 指纹保护 · 自动跳 Cookie 弹窗）',
        subtitle: '可视化管理站点反追踪与 Cookie 弹窗自动清理',
        icon: <Radar className="w-4 h-4" />,
        action: { type: 'open-power-hub', section: 'privacy' }
      },
      {
        id: 'cmd-api-lab',
        group: '极客开发',
        title: 'X-Ray 接口实验室（重放请求 · 复制 cURL · 本地 JSON Mock）',
        subtitle: '无需 Postman / Charles 直接调试与 Mock 接口',
        icon: <Code2 className="w-4 h-4 text-[var(--tint)]" />,
        action: { type: 'open-power-hub', section: 'apilab' }
      },
      {
        id: 'cmd-device-lab',
        group: '极客开发',
        title: '多设备响应式预览实验室（iPhone / iPad / 弱网 3G 模拟）',
        subtitle: 'CDP 原生设备视口、UA 与弱网模拟调试',
        icon: <LayoutTemplate className="w-4 h-4" />,
        action: { type: 'open-power-hub', section: 'device' }
      },
      {
        id: 'cmd-cloud-sync',
        group: '跨端同步',
        title: 'Windows ↔ MacBook 端到端加密云同步（GitHub / WebDAV / 云盘目录）',
        subtitle: 'AES-256-GCM 本地口令加密，零第三方服务器双向同步',
        icon: <Download className="w-4 h-4 text-emerald-400" />,
        action: { type: 'open-power-hub', section: 'sync' }
      },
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
        title: '打开 Chrome 原生开发者工具',
        subtitle: 'F12 / Ctrl+Shift+I',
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
    if (item.action.type === 'copy-text' && item.action.text === '__EYEDROPPER__') {
      const EyeDropperCtor = (window as unknown as { EyeDropper?: new () => { open: () => Promise<{ sRGBHex: string }> } }).EyeDropper
      if (EyeDropperCtor) {
        void new EyeDropperCtor()
          .open()
          .then((res) => {
            window.lucentOverlay.executeCommand({
              type: 'copy-text',
              text: res.sRGBHex,
              toast: `已吸取并复制色值：${res.sRGBHex}`
            })
          })
          .catch(() => window.lucentOverlay.dismiss())
        return
      }
      window.lucentOverlay.executeCommand({
        type: 'copy-text',
        text: '#38bdf8',
        toast: '当前环境不支持原生取色器'
      })
      return
    }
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
            if (e.nativeEvent.isComposing || e.keyCode === 229) return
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
              placeholder="搜索标签/命令、算术(12*3.5)、汇率(100 usd to cny)、gh/bili 站内搜、ts/b64/uuid/color..."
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
  const [appearance, setAppearance] = useState<Appearance>()

  useEffect(() => window.lucentOverlay.onAppearance(next => {
    document.documentElement.dataset.platform = window.lucentOverlay.platform
    applyAppearance(next)
    setAppearance(next)
  }), [])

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
  if (state.mode === 'tab-preview') {
    return <div className="tab-preview liquid-glass-strong h-screen p-2 rounded-[18px] text-[var(--text-primary)]">
      {state.image && <img className="w-full h-[162px] object-cover object-top rounded-xl mb-1.5" src={state.image} alt="" />}
      <div className="flex items-center h-[49px] gap-3 px-2">
        <div className="flex-1 min-w-0">
          <div className="text-[13px] font-semibold truncate">{state.title}</div>
          <div className="text-xs text-[var(--text-muted)] truncate">{state.host}</div>
        </div>
        <span className="text-xs text-[var(--text-secondary)]">{state.status}</span>
      </div>
    </div>
  }
  if (state.mode === 'utility') {
    const action = window.lucentOverlay.utilityAction
    return <div className="h-screen p-1 flex flex-col justify-end items-center gap-1 text-[12px] text-[var(--text-primary)]">
      {state.message && <div className="liquid-glass-strong flex items-center max-w-full gap-3 h-10 rounded-full px-4">
        <span className="truncate" title={state.message}>{state.message}</span>
        {state.undoId && <button className="shrink-0 text-[var(--tint)] font-semibold cursor-pointer"
          onClick={() => action('undo', state.undoId)}>撤销</button>}
        <button aria-label="关闭提示" onClick={() => action('dismiss')}>×</button>
      </div>}
      {state.tiled && <div className="liquid-glass-strong h-9 rounded-full flex items-center gap-3 px-4">
        <span>{state.split ? '双栏分屏' : '平铺浏览'}</span>
        {state.split && <button className="cursor-pointer text-[var(--tint)]" onClick={() => action('swap')}>互换</button>}
        <button className="cursor-pointer hover:text-rose-500" onClick={() => action('close')}>退出{state.split ? '分屏' : '平铺'}</button>
      </div>}
    </div>
  }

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
        readingHost={state.readingHost}
        readingEnabled={state.readingEnabled}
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
    if (state.editing && state.currentTab?.isWeb) {
      return <BookmarkEditor key={state.currentTab.url} bookmarks={state.bookmarks} tab={state.currentTab} />
    }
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
      <UiStudioView appearance={appearance}
        theme={appearance?.theme ?? state.theme}
        layout={state.layout}
        sidebarOpen={state.sidebarOpen}
        showBookmarksBar={state.showBookmarksBar}
        ui={{ ...state.ui, ...appearance?.glass }}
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

function OverlayRoot(): React.JSX.Element {
  const [softwareRender, setSoftwareRender] = useState(
    () => document.documentElement.dataset.graphicsTier === 'software'
  )

  useEffect(() => {
    const sync = (): void => {
      setSoftwareRender(document.documentElement.dataset.graphicsTier === 'software')
    }
    const obs = new MutationObserver(sync)
    obs.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-graphics-tier']
    })
    return () => obs.disconnect()
  }, [])

  return (
    <MotionConfig reducedMotion={softwareRender ? 'always' : 'user'}>
      <ErrorBoundary compact scope="浮层弹窗">
        <OverlayApp />
      </ErrorBoundary>
    </MotionConfig>
  )
}

installNavigationHints(window.lucentOverlay.navigationHint)
createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <OverlayRoot />
  </React.StrictMode>
)
