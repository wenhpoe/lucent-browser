import React, { useEffect, useRef } from 'react'
import { AnimatePresence, LayoutGroup, motion } from 'framer-motion'
import { ArrowLeft, Layers, LayoutGrid, Maximize2, Minimize2, Minus, Plus, X } from 'lucide-react'
import type { OverviewMode, SpaceInfo, TabGroupInfo, TabInfo, ThemeId } from '@shared/types'
import { WebGLFluidBackdrop } from '@renderer/components/WebGLFluidBackdrop'
import { SpacesOverview } from '@renderer/chrome/SpacesOverview'
import { TabDeckView } from '@renderer/chrome/TabDeckView'
import { SPACE_THEMES } from '@renderer/styles/themes'
import { EASE_APPLE_OUT, SPRING_PILL } from '@renderer/styles/motion'

interface OverviewShellProps {
  mode: Exclude<OverviewMode, 'closed'>
  spaces: SpaceInfo[]
  allTabs: TabInfo[]
  allTabGroups: TabGroupInfo[]
  activeSpaceId: string
  activeTabId: string | null
  theme: ThemeId
  isMaximized: boolean
  altCycleTick: number
  altReleaseTick: number
  softwareRender?: boolean
  onSwitchOverviewMode: (mode: OverviewMode) => void
}

export function OverviewShell({
  mode,
  spaces,
  allTabs,
  allTabGroups,
  activeSpaceId,
  activeTabId,
  theme,
  isMaximized,
  altCycleTick,
  altReleaseTick,
  softwareRender = false,
  onSwitchOverviewMode
}: OverviewShellProps): React.JSX.Element {
  const prevModeRef = useRef<Exclude<OverviewMode, 'closed'>>(mode)
  // Direction: +1 when moving Spaces -> All Tabs, -1 when moving All Tabs -> Spaces
  const direction = mode === 'tabs' ? 1 : -1

  useEffect(() => {
    prevModeRef.current = mode
  }, [mode])

  const attentionCount = spaces.filter((s) => s.needsAttention).length
  const currentSpaceTabCount = allTabs.filter((t) => t.spaceId === activeSpaceId).length
  const isMac = window.lucent.platform === 'darwin'
  const themeMeta = SPACE_THEMES[theme] ?? SPACE_THEMES.graphite
  const isLightSilk = themeMeta.mode === 'light'

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.986 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.988 }}
      transition={{ duration: 0.2, ease: EASE_APPLE_OUT }}
      className="fixed inset-0 z-50 flex flex-col select-none overflow-hidden text-white bg-[var(--bg-canvas)]"
    >
      {/* Reuse Main Page's Exact Cached 3D Normal-Lit Folded-Silk Backdrop (0ms, Zero Extra RAM/WebGL) */}
      <WebGLFluidBackdrop
        theme={theme}
        quality="static"
        occludedByWebpage={false}
        softwareRender={softwareRender}
      />

      {/* Delicate Cinema-Grade Optical Scrim: lets 3D silk hues glow vibrantly while guaranteeing razor-sharp legibility */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-[1]"
        style={{
          background: isLightSilk
            ? 'radial-gradient(ellipse 92% 72% at 50% 18%, rgba(10, 16, 32, 0.24) 0%, rgba(8, 12, 24, 0.48) 100%)'
            : 'radial-gradient(ellipse 92% 72% at 50% 18%, rgba(8, 10, 18, 0.14) 0%, rgba(5, 7, 14, 0.46) 100%)'
        }}
      />

      {/* Persistent Top Mission Control Header — Optical Glass Capsules, NEVER unmounts or flashes */}
      <header
        className={`h-[58px] ${isMac ? 'pl-[84px] pr-5' : 'px-5'} grid grid-cols-[1fr_auto_1fr] items-center app-drag shrink-0 relative z-30 border-b border-white/[0.08]`}
      >
        {/* Left: Persistent Return Capsule */}
        <div
          onClick={(e) => e.stopPropagation()}
          className="flex items-center gap-2 app-no-drag justify-self-start"
        >
          <button
            type="button"
            onClick={() => onSwitchOverviewMode('closed')}
            title="返回浏览 (Esc)"
            className="h-8 px-3 rounded-full bg-black/26 hover:bg-black/38 backdrop-blur-md border border-white/[0.16] shadow-[inset_0_1px_0_rgba(255,255,255,0.2),0_6px_18px_rgba(0,0,0,0.2)] text-[12px] font-medium text-white/88 hover:text-white flex items-center gap-1.5 transition-[background-color,color] duration-150 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>返回</span>
          </button>
        </div>

        {/* Center: Persistent Optical Glass Mode Switcher with Porcelain Active Pill */}
        <LayoutGroup id="lucent-overview-mode-bar">
          <div
            onClick={(e) => e.stopPropagation()}
            className="p-1 rounded-full bg-black/28 backdrop-blur-md border border-white/[0.18] shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_10px_28px_rgba(0,0,0,0.26)] flex items-center gap-0.5 app-no-drag justify-self-center"
          >
            <button
              type="button"
              onClick={() => onSwitchOverviewMode('spaces')}
              className={`relative h-7 px-3.5 rounded-full text-[12px] transition-colors cursor-pointer flex items-center gap-1.5 tabular-nums ${
                mode === 'spaces' ? 'font-semibold text-slate-950' : 'font-medium text-white/75 hover:text-white'
              }`}
            >
              {mode === 'spaces' && (
                <motion.span
                  layoutId="lucent-overview-mode-pill"
                  transition={SPRING_PILL}
                  className="absolute inset-0 rounded-full bg-white shadow-[0_3px_12px_rgba(0,0,0,0.24)]"
                />
              )}
              <Layers className="w-3.5 h-3.5 relative z-10" />
              <span className="relative z-10">空间 · {spaces.length}</span>
              {attentionCount > 0 && (
                <span className="relative z-10 w-1.5 h-1.5 rounded-full bg-amber-400 shadow-[0_0_6px_rgba(251,191,36,0.95)]" />
              )}
            </button>

            <button
              type="button"
              onClick={() => onSwitchOverviewMode('tabs')}
              className={`relative h-7 px-3.5 rounded-full text-[12px] transition-colors cursor-pointer flex items-center gap-1.5 tabular-nums ${
                mode === 'tabs' ? 'font-semibold text-slate-950' : 'font-medium text-white/75 hover:text-white'
              }`}
            >
              {mode === 'tabs' && (
                <motion.span
                  layoutId="lucent-overview-mode-pill"
                  transition={SPRING_PILL}
                  className="absolute inset-0 rounded-full bg-white shadow-[0_3px_12px_rgba(0,0,0,0.24)]"
                />
              )}
              <LayoutGrid className="w-3.5 h-3.5 relative z-10" />
              <span className="relative z-10">全部标签 · {currentSpaceTabCount}</span>
            </button>
          </div>
        </LayoutGroup>

        {/* Right: Quick Create + Persistent Window Controls */}
        <div
          onClick={(e) => e.stopPropagation()}
          className="flex items-center justify-end gap-1.5 app-no-drag justify-self-end"
        >
          <button
            type="button"
            onClick={() => {
              if (mode === 'spaces') {
                void window.lucent.createSpace({ activate: false, keepOverviewOpen: true })
              } else {
                void window.lucent.createTab('lucent://newtab', true)
              }
            }}
            title={mode === 'spaces' ? '新建工作空间 (快捷键 N)' : '新建标签页 (Ctrl+T)'}
            className="h-8 px-3 mr-1 rounded-full bg-black/26 hover:bg-black/38 backdrop-blur-md border border-white/[0.16] shadow-[inset_0_1px_0_rgba(255,255,255,0.2),0_6px_18px_rgba(0,0,0,0.2)] text-[12px] font-medium text-white/92 flex items-center gap-1 transition-[background-color,color] duration-150 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{mode === 'spaces' ? '新建空间' : '新建页'}</span>
          </button>

          {!isMac && (
            <div className="flex items-center gap-0.5 p-0.5 rounded-full bg-black/24 backdrop-blur-md border border-white/[0.14]">
              <button
                type="button"
                onClick={() => void window.lucent.minimizeWindow()}
                title="最小化"
                className="w-7 h-7 rounded-full flex items-center justify-center text-white/70 hover:text-white hover:bg-white/12 transition cursor-pointer"
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => void window.lucent.toggleMaximizeWindow()}
                title={isMaximized ? '还原' : '最大化'}
                className="w-7 h-7 rounded-full flex items-center justify-center text-white/70 hover:text-white hover:bg-white/12 transition cursor-pointer"
              >
                {isMaximized ? <Minimize2 className="w-3 h-3" /> : <Maximize2 className="w-3 h-3" />}
              </button>
              <button
                type="button"
                onClick={() => void window.lucent.closeWindow()}
                title="关闭窗口"
                className="w-7 h-7 rounded-full flex items-center justify-center text-white/70 hover:text-white hover:bg-rose-500/85 transition cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      </header>

      {/* Content Stage: Simultaneous Directional Crossfade (Zero Flash, Never Unmounts Backdrop) */}
      <div className="flex-1 min-h-0 relative z-10 overflow-hidden">
        <AnimatePresence initial={false} mode="popLayout" custom={direction}>
          {mode === 'spaces' ? (
            <motion.div
              key="stage-spaces"
              custom={direction}
              initial={{ opacity: 0, x: -20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -20 }}
              transition={{ duration: 0.18, ease: EASE_APPLE_OUT }}
              className="absolute inset-0 flex flex-col overflow-hidden"
            >
              <SpacesOverview
                spaces={spaces}
                allTabsCount={allTabs.length}
                activeSpaceId={activeSpaceId}
                theme={theme}
                isMaximized={isMaximized}
                altCycleTick={altCycleTick}
                altReleaseTick={altReleaseTick}
                onSwitchOverviewMode={onSwitchOverviewMode}
              />
            </motion.div>
          ) : (
            <motion.div
              key="stage-tabs"
              custom={direction}
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 20 }}
              transition={{ duration: 0.18, ease: EASE_APPLE_OUT }}
              className="absolute inset-0 flex flex-col overflow-hidden"
            >
              <TabDeckView
                allTabs={allTabs}
                allTabGroups={allTabGroups}
                spaces={spaces}
                activeSpaceId={activeSpaceId}
                activeTabId={activeTabId}
                theme={theme}
                isMaximized={isMaximized}
                onSwitchOverviewMode={onSwitchOverviewMode}
              />
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </motion.div>
  )
}
