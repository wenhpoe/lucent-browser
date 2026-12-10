import React, { useRef, useState } from 'react'
import { motion } from 'framer-motion'
import { Code2, ExternalLink, PanelBottom, PanelRight, X } from 'lucide-react'
import type { DevToolsDockMode } from '@shared/types'
import { useBrowserStore } from '@renderer/store/use-browser-store'

interface DevToolsPanelProps {
  dock: DevToolsDockMode
}

/**
 * Lightweight Liquid Glass Dock Frame hosting the genuine embedded Chromium DevTools
 * WebContentsView, with a dedicated 12px exposed gutter drag-resizer using Pointer Capture
 * so dragging stays 60fps smooth even when the cursor sweeps across native WebContentsViews.
 */
export function DevToolsPanel({ dock }: DevToolsPanelProps): React.JSX.Element {
  const browser = useBrowserStore((s) => s.browser)
  const [dragging, setDragging] = useState(false)
  const panelRef = useRef<HTMLElement>(null)
  const draggingRef = useRef(false)
  const dragStartPosRef = useRef(0)
  const dragStartSizeRef = useRef(0)
  const rafRef = useRef<number | null>(null)
  const pendingValRef = useRef<number | null>(null)
  const lastAppliedValRef = useRef<number | null>(null)

  const activeTab = browser.tabs.find((t) => t.id === browser.activeTabId) ?? null
  const isExternal = Boolean(activeTab && !activeTab.isInternal && !activeTab.isHibernated)

  const shortHost = (() => {
    if (!activeTab || activeTab.isInternal) return ''
    try {
      return new URL(activeTab.url).hostname.replace(/^www\./, '')
    } catch {
      return activeTab.url
    }
  })()

  const applyLiveSize = (val: number): void => {
    if (lastAppliedValRef.current === val) return
    lastAppliedValRef.current = val
    if (panelRef.current) {
      if (dock === 'right') {
        panelRef.current.style.width = `${val}px`
      } else {
        panelRef.current.style.height = `${val}px`
      }
    }
    window.lucent.resizeLayoutLive(
      dock === 'right' ? { target: 'devtools', width: val } : { target: 'devtools', height: val }
    )
  }

  const flushResize = (): void => {
    rafRef.current = null
    const val = pendingValRef.current
    if (val === null) return
    pendingValRef.current = null
    applyLiveSize(val)
  }

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>): void => {
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    draggingRef.current = true
    dragStartPosRef.current = dock === 'right' ? e.clientX : e.clientY
    dragStartSizeRef.current = dock === 'right' ? browser.devtoolsWidth : browser.devtoolsHeight
    lastAppliedValRef.current = dragStartSizeRef.current
    pendingValRef.current = null
    document.documentElement.style.cursor = dock === 'right' ? 'col-resize' : 'row-resize'
    setDragging(true)
  }

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>): void => {
    if (!draggingRef.current) return
    if (dock === 'right') {
      const sidebarReserve = browser.sidebarOpen ? browser.sidebarWidth + 12 : 0
      const maxW = Math.max(360, window.innerWidth - 280 - sidebarReserve)
      const delta = dragStartPosRef.current - e.clientX
      const nextWidth = Math.max(280, Math.min(maxW, Math.round(dragStartSizeRef.current + delta)))
      if (nextWidth === lastAppliedValRef.current && pendingValRef.current === null) return
      pendingValRef.current = nextWidth
    } else {
      const maxH = Math.max(240, window.innerHeight - 200)
      const delta = dragStartPosRef.current - e.clientY
      const nextHeight = Math.max(180, Math.min(maxH, Math.round(dragStartSizeRef.current + delta)))
      if (nextHeight === lastAppliedValRef.current && pendingValRef.current === null) return
      pendingValRef.current = nextHeight
    }
    if (rafRef.current === null) {
      rafRef.current = requestAnimationFrame(flushResize)
    }
  }

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>): void => {
    if (!draggingRef.current) return
    draggingRef.current = false
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId)
    }
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current)
      rafRef.current = null
    }
    if (pendingValRef.current !== null) {
      const finalPending = pendingValRef.current
      pendingValRef.current = null
      applyLiveSize(finalPending)
    }
    const finalSize = lastAppliedValRef.current
    if (finalSize !== null && finalSize !== dragStartSizeRef.current) {
      useBrowserStore.setState((s) => ({
        browser: {
          ...s.browser,
          ...(dock === 'right' ? { devtoolsWidth: finalSize } : { devtoolsHeight: finalSize })
        }
      }))
      void window.lucent.setDevTools(
        dock === 'right' ? { width: finalSize } : { height: finalSize }
      )
    }
    document.documentElement.style.cursor = ''
    setDragging(false)
  }

  return (
    <motion.div
      initial={dock === 'right' ? { opacity: 0, x: 20 } : { opacity: 0, y: 20 }}
      animate={{ opacity: 1, x: 0, y: 0 }}
      exit={dock === 'right' ? { opacity: 0, x: 20 } : { opacity: 0, y: 20 }}
      transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
      className={
        dock === 'right'
          ? 'h-full flex items-stretch shrink-0 select-none'
          : 'w-full flex flex-col shrink-0 select-none'
      }
    >
      {/* Exposed 12px Gutter Drag-Resize Bar (never clipped, never covered by WebContentsView) */}
      <div
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onDoubleClick={() =>
          void window.lucent.setDevTools(dock === 'right' ? { width: 460 } : { height: 320 })
        }
        title={
          dock === 'right'
            ? '左右拖动调整开发者工具宽度（双击恢复默认）'
            : '上下拖动调整开发者工具高度（双击恢复默认）'
        }
        className={`group flex items-center justify-center shrink-0 touch-none relative z-30 ${
          dock === 'right' ? 'w-[12px] h-full cursor-col-resize' : 'h-[12px] w-full cursor-row-resize'
        }`}
      >
        <div
          className={`rounded-full ${dragging ? '' : 'transition-all duration-150'} ${
            dock === 'right'
              ? dragging
                ? 'w-[4px] h-28 bg-[var(--tint)] shadow-[0_0_12px_var(--tint)]'
                : 'w-[4px] h-14 bg-[var(--text-muted)]/45 ring-1 ring-white/40 group-hover:h-24 group-hover:bg-[var(--tint)] group-hover:ring-transparent'
              : dragging
                ? 'h-[4px] w-28 bg-[var(--tint)] shadow-[0_0_12px_var(--tint)]'
                : 'h-[4px] w-14 bg-[var(--text-muted)]/45 ring-1 ring-white/40 group-hover:w-24 group-hover:bg-[var(--tint)] group-hover:ring-transparent'
          }`}
        />
      </div>

      {/* Lightweight Dock Frame (avoids redundant full-height backdrop blur behind opaque native DevTools) */}
      <section
        ref={panelRef}
        style={{
          ...(dock === 'right'
            ? { width: `${browser.devtoolsWidth}px` }
            : { height: `${browser.devtoolsHeight}px` }),
          contain: 'layout style',
          willChange: dragging ? (dock === 'right' ? 'width' : 'height') : undefined
        }}
        className={`relative rounded-[18px] flex flex-col shrink-0 overflow-hidden ${
          isExternal
            ? 'bg-[#202124] border border-[var(--border)] shadow-[var(--shadow-float)]'
            : 'liquid-glass-sheet'
        } ${dock === 'right' ? 'h-full' : 'w-full'}`}
      >
        {/* Compact 36px Liquid Glass Dock Header */}
        <header
          className={`h-[36px] px-3 border-b border-[var(--border-hairline)] flex items-center justify-between gap-2 shrink-0 ${
            isExternal ? 'bg-[var(--bg-surface-solid)]' : ''
          }`}
        >
          <div className="flex items-center gap-1.5 min-w-0">
            <Code2 className="w-3.5 h-3.5 text-[var(--tint)] shrink-0" />
            <span className="text-[12px] font-semibold text-[var(--text-primary)] whitespace-nowrap">
              Chromium DevTools
            </span>
            {shortHost && (
              <span className="text-[11px] text-[var(--text-muted)] truncate">· {shortHost}</span>
            )}
          </div>

          <div className="flex items-center gap-0.5 shrink-0">
            <button
              type="button"
              onClick={() => void window.lucent.setDevTools({ dock: 'right' })}
              title="停靠右侧栏"
              className={`w-6 h-6 rounded-full flex items-center justify-center transition cursor-pointer ${
                dock === 'right'
                  ? 'bg-[var(--tint-soft)] text-[var(--tint)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
              }`}
            >
              <PanelRight className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => void window.lucent.setDevTools({ dock: 'bottom' })}
              title="停靠下边栏"
              className={`w-6 h-6 rounded-full flex items-center justify-center transition cursor-pointer ${
                dock === 'bottom'
                  ? 'bg-[var(--tint-soft)] text-[var(--tint)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
              }`}
            >
              <PanelBottom className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => void window.lucent.openNativeDevTools()}
              title="弹出为独立窗口"
              className="w-6 h-6 rounded-full flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition cursor-pointer"
            >
              <ExternalLink className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => void window.lucent.setDevTools({ open: false })}
              title="关闭开发者工具 (F12)"
              className="w-6 h-6 rounded-full flex items-center justify-center text-[var(--text-secondary)] hover:text-rose-500 hover:bg-rose-500/12 transition cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </header>

        {/* Native Chromium DevTools Host Area */}
        <div className={`flex-1 min-h-0 relative ${isExternal ? 'bg-[#202124]/90' : 'bg-[var(--bg-subtle)]'}`}>
          {!isExternal && (
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-6 gap-2.5">
              <Code2 className="w-7 h-7 text-[var(--text-muted)] opacity-50" />
              <div className="text-[12.5px] font-medium text-[var(--text-primary)]">
                当前为 Lucent 内置页面
              </div>
              <div className="text-[11.5px] text-[var(--text-muted)] leading-relaxed max-w-[260px]">
                打开任意网页后，原生 Chromium 开发者工具会自动内嵌并挂载于此处
              </div>
              <button
                type="button"
                onClick={() => void window.lucent.openNativeDevTools()}
                className="mt-1 h-7 px-3 rounded-full bg-[var(--bg-active)] hover:bg-[var(--bg-hover)] border border-[var(--border-hairline)] text-[11.5px] font-medium text-[var(--text-primary)] flex items-center gap-1.5 cursor-pointer transition"
              >
                <ExternalLink className="w-3 h-3" />
                <span>独立窗口调试 Lucent 界面</span>
              </button>
            </div>
          )}
        </div>
      </section>
    </motion.div>
  )
}
