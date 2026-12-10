import React, { useEffect, useRef } from 'react'
import { AnimatePresence, LayoutGroup, motion } from 'framer-motion'
import { ArrowLeft, Layers, LayoutGrid, Maximize2, Minimize2, Minus, Plus, X } from 'lucide-react'
import type { OverviewMode, SpaceInfo, TabGroupInfo, TabInfo, ThemeId } from '@shared/types'
import { SpacesOverview } from '@renderer/chrome/SpacesOverview'
import { TabDeckView } from '@renderer/chrome/TabDeckView'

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
  onSwitchOverviewMode: (mode: OverviewMode) => void
}

const SLIDE_EASE = [0.22, 1, 0.36, 1] as const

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

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.2, ease: SLIDE_EASE }}
      className="fixed inset-0 z-50 flex flex-col select-none overflow-hidden text-white"
      style={{
        background:
          'radial-gradient(ellipse 85% 60% at 50% -10%, rgba(44, 72, 114, 0.44), transparent 68%), radial-gradient(ellipse 65% 55% at 88% 92%, rgba(28, 56, 86, 0.32), transparent 64%), linear-gradient(180deg, #0d131d 0%, #111926 48%, #0c121b 100%)',
        willChange: 'opacity'
      }}
    >
      {/* Persistent Top Mission Control Header — NEVER unmounts or flashes when switching modes */}
      <header
        className={`h-[54px] ${isMac ? 'pl-[84px] pr-5' : 'px-5'} grid grid-cols-[1fr_auto_1fr] items-center app-drag shrink-0 relative z-30`}
      >
        {/* Left: Persistent Return Button */}
        <div
          onClick={(e) => e.stopPropagation()}
          className="flex items-center gap-2 app-no-drag justify-self-start"
        >
          <button
            type="button"
            onClick={() => onSwitchOverviewMode('closed')}
            title="返回浏览 (Esc)"
            className="h-7 px-2.5 rounded-full text-[11.5px] font-medium text-white/58 hover:text-white hover:bg-white/[0.09] flex items-center gap-1.5 transition cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>返回</span>
          </button>
        </div>

        {/* Center: Persistent Segmented Mode Switcher with Silky Shared Spring Pill */}
        <LayoutGroup id="lucent-overview-mode-bar">
          <div
            onClick={(e) => e.stopPropagation()}
            className="p-0.5 rounded-full bg-white/[0.07] border border-white/[0.1] flex items-center gap-0.5 app-no-drag justify-self-center"
          >
            <button
              type="button"
              onClick={() => onSwitchOverviewMode('spaces')}
              className={`relative h-7 px-3.5 rounded-full text-[12px] transition-colors cursor-pointer flex items-center gap-1.5 tabular-nums ${
                mode === 'spaces' ? 'font-semibold text-white' : 'font-medium text-white/60 hover:text-white/90'
              }`}
            >
              {mode === 'spaces' && (
                <motion.span
                  layoutId="lucent-overview-mode-pill"
                  transition={{ type: 'spring', stiffness: 520, damping: 36, mass: 0.72 }}
                  className="absolute inset-0 rounded-full bg-white/[0.16] border border-white/[0.16] shadow-[0_2px_10px_rgba(0,0,0,0.22)]"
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
                mode === 'tabs' ? 'font-semibold text-white' : 'font-medium text-white/60 hover:text-white/90'
              }`}
            >
              {mode === 'tabs' && (
                <motion.span
                  layoutId="lucent-overview-mode-pill"
                  transition={{ type: 'spring', stiffness: 520, damping: 36, mass: 0.72 }}
                  className="absolute inset-0 rounded-full bg-white/[0.16] border border-white/[0.16] shadow-[0_2px_10px_rgba(0,0,0,0.22)]"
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
          className="flex items-center justify-end gap-1 app-no-drag justify-self-end"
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
            className="h-7 px-2.5 mr-1 rounded-full bg-white/[0.09] hover:bg-white/[0.16] border border-white/[0.1] text-[11.5px] font-medium text-white/85 flex items-center gap-1 transition cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{mode === 'spaces' ? '新建空间' : '新建页'}</span>
          </button>

          {!isMac && (
            <>
              <button
                type="button"
                onClick={() => void window.lucent.minimizeWindow()}
                title="最小化"
                className="w-7 h-7 rounded-full flex items-center justify-center text-white/55 hover:text-white hover:bg-white/10 transition cursor-pointer"
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => void window.lucent.toggleMaximizeWindow()}
                title={isMaximized ? '还原' : '最大化'}
                className="w-7 h-7 rounded-full flex items-center justify-center text-white/55 hover:text-white hover:bg-white/10 transition cursor-pointer"
              >
                {isMaximized ? <Minimize2 className="w-3 h-3" /> : <Maximize2 className="w-3 h-3" />}
              </button>
              <button
                type="button"
                onClick={() => void window.lucent.closeWindow()}
                title="关闭窗口"
                className="w-7 h-7 rounded-full flex items-center justify-center text-white/55 hover:text-white hover:bg-rose-500/85 transition cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </>
          )}
        </div>
      </header>

      {/* Content Stage: Simultaneous Directional Crossfade (Zero Flash, Never Unmounts Backdrop) */}
      <div className="flex-1 min-h-0 relative overflow-hidden">
        <AnimatePresence initial={false} mode="popLayout" custom={direction}>
          {mode === 'spaces' ? (
            <motion.div
              key="stage-spaces"
              custom={direction}
              initial={{ opacity: 0, x: -24 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -24 }}
              transition={{ duration: 0.2, ease: SLIDE_EASE }}
              className="absolute inset-0 flex flex-col overflow-hidden"
              style={{ willChange: 'transform, opacity' }}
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
              initial={{ opacity: 0, x: 24 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 24 }}
              transition={{ duration: 0.2, ease: SLIDE_EASE }}
              className="absolute inset-0 flex flex-col overflow-hidden"
              style={{ willChange: 'transform, opacity' }}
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
