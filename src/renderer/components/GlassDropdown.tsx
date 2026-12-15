import React, { useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion } from 'framer-motion'
import { Check, ChevronDown } from 'lucide-react'

export interface GlassDropdownOption<T extends string> {
  value: T
  label: string
  hint?: string
  badge?: string
}

interface GlassDropdownProps<T extends string> {
  value: T
  options: Array<GlassDropdownOption<T>>
  onChange: (value: T) => void
  className?: string
  align?: 'left' | 'right'
  fullWidth?: boolean
}

/**
 * Built-in macOS 26 Liquid Glass spring selector replacing native browser <select>.
 * Supports keyboard navigation (ArrowUp/Down, Enter, Escape) and shared-element spring hover.
 */
export function GlassDropdown<T extends string>({
  value,
  options,
  onChange,
  className = '',
  align = 'left',
  fullWidth = false
}: GlassDropdownProps<T>): React.JSX.Element {
  const [open, setOpen] = useState(false)
  const [hoveredIdx, setHoveredIdx] = useState<number>(-1)
  const rootRef = useRef<HTMLDivElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const [position, setPosition] = useState<React.CSSProperties>({})
  const hoverLayoutId = useId()
  const currentIdx = Math.max(
    0,
    options.findIndex((o) => o.value === value)
  )
  const current = options[currentIdx] ?? options[0]

  useEffect(() => {
    if (!open) return
    const reposition = () => {
      const rect = rootRef.current?.getBoundingClientRect()
      if (!rect) return
      const above = rect.top - 14
      const below = innerHeight - rect.bottom - 14
      const flip = below < Math.min(options.length * 44, 320) && above > below
      const width = Math.min(innerWidth - 16, Math.max(228, rect.width))
      const left = Math.max(8, Math.min(innerWidth - width - 8, align === 'right' ? rect.right - width : rect.left))
      setPosition({ width, left, maxHeight: Math.max(0, Math.min(340, flip ? above : below)),
        ...(flip ? { bottom: innerHeight - rect.top + 6 } : { top: rect.bottom + 6 }) })
    }
    const outside = (e: PointerEvent) => {
      const node = e.target as Node
      if (!rootRef.current?.contains(node) && !list.current?.contains(node)) setOpen(false)
    }
    reposition()
    window.addEventListener('resize', reposition)
    window.addEventListener('scroll', reposition, true)
    window.addEventListener('pointerdown', outside)
    return () => {
      window.removeEventListener('resize', reposition)
      window.removeEventListener('scroll', reposition, true)
      window.removeEventListener('pointerdown', outside)
    }
  }, [open, align, options.length])

  useEffect(() => {
    if (open) list.current?.children[hoveredIdx]?.scrollIntoView({ block: 'nearest' })
  }, [open, hoveredIdx])

  const keyDown = (event: React.KeyboardEvent) => {
    if (event.nativeEvent.isComposing || event.keyCode === 229 || !options.length) return
    const key = event.key
    if (key === 'Tab') return setOpen(false)
    if (!['ArrowUp', 'ArrowDown', 'Enter', ' ', 'Home', 'End', 'Escape'].includes(key)) return
    if (!open && key === 'Escape') return
    event.preventDefault()
    event.stopPropagation()
    if (key === 'Escape') return setOpen(false)
    if (!open) {
      setHoveredIdx(currentIdx)
      setOpen(true)
      return
    }
    if (key === 'Enter' || key === ' ') {
      if (options[hoveredIdx]) onChange(options[hoveredIdx].value)
      setOpen(false)
    } else if (key === 'Home') setHoveredIdx(0)
    else if (key === 'End') setHoveredIdx(options.length - 1)
    else setHoveredIdx(i => (i + (key === 'ArrowUp' ? -1 : 1) + options.length) % options.length)
  }

  return (
    <div ref={rootRef} className={`relative ${fullWidth ? 'w-full' : 'inline-block'} ${className}`}>
      <motion.button
        type="button"
        whileHover={{ y: -0.5 }}
        whileTap={{ scale: 0.98 }}
        role="combobox"
        disabled={!options.length}
        aria-expanded={open}
        aria-haspopup="listbox"
        aria-controls={open ? hoverLayoutId : undefined}
        aria-activedescendant={open ? hoverLayoutId + hoveredIdx : undefined}
        onKeyDown={keyDown}
        onClick={() => {
          setHoveredIdx(currentIdx)
          setOpen(!open)
        }}
        style={{
          boxShadow: open
            ? 'inset 0 1px 0 var(--specular), 0 0 0 2px var(--tint-soft)'
            : 'inset 0 1px 0 var(--specular-soft), 0 1px 3px rgba(0,0,0,0.05)'
        }}
        className={`${
          fullWidth ? 'w-full justify-between' : ''
        } flex items-center gap-2.5 h-9 px-3 rounded-[12px] bg-[var(--bg-active)]/80 hover:bg-[var(--bg-active)] border transition cursor-pointer ${
          open
            ? 'border-[var(--tint-border)] text-[var(--text-primary)]'
            : 'border-[var(--border)] hover:border-[var(--border-strong)] text-[var(--text-primary)]'
        }`}
      >
        <span className="flex items-center gap-2 min-w-0">
          <span className="text-[12.5px] font-medium truncate">{current?.label}</span>
          {current?.badge && (
            <span className="px-1.5 py-0.2 rounded-full bg-[var(--tint-soft)] text-[var(--tint)] text-[9.5px] font-semibold shrink-0">
              {current.badge}
            </span>
          )}
        </span>
        <motion.span
          animate={{ rotate: open ? 180 : 0 }}
          transition={{ type: 'spring', stiffness: 460, damping: 30 }}
          className="shrink-0"
        >
          <ChevronDown className="w-3.5 h-3.5 text-[var(--text-muted)]" />
        </motion.span>
      </motion.button>

      {createPortal(<AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -6, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4, scale: 0.96 }}
            transition={{ type: 'spring', stiffness: 520, damping: 34 }}
            role="listbox" id={hoverLayoutId} ref={list} style={position}
            className="fixed z-[9999] overflow-y-auto overscroll-contain rounded-[16px] liquid-glass-strong p-1.5 space-y-0.5"
          >
            {options.map((opt, idx) => {
              const selected = opt.value === value
              const hovered = idx === hoveredIdx
              return (
                <button
                  key={opt.value}
                  type="button" role="option" aria-selected={selected} id={hoverLayoutId + idx} tabIndex={-1}
                  onMouseDown={event => event.preventDefault()}
                  onMouseEnter={() => setHoveredIdx(idx)}
                  onClick={() => {
                    onChange(opt.value)
                    setOpen(false)
                  }}
                  className="relative w-full text-left px-2.5 py-2 rounded-[11px] flex items-center justify-between gap-2 transition cursor-pointer"
                >
                  {hovered && (
                    <motion.span
                      layoutId={hoverLayoutId}
                      transition={{ type: 'spring', stiffness: 540, damping: 38 }}
                      style={{ boxShadow: 'var(--shadow-tab)' }}
                      className={`absolute inset-0 rounded-[11px] ${
                        selected ? 'bg-[var(--tint-soft)]' : 'bg-[var(--bg-active)]'
                      }`}
                    />
                  )}
                  <div className="relative z-10 min-w-0">
                    <div
                      className={`text-[12.5px] font-medium flex items-center gap-1.5 truncate ${
                        selected ? 'text-[var(--tint)]' : 'text-[var(--text-primary)]'
                      }`}
                    >
                      <span>{opt.label}</span>
                      {opt.badge && (
                        <span className="px-1.5 py-0.2 rounded-full bg-[var(--bg-subtle)] border border-[var(--border)] text-[9.5px] text-[var(--text-muted)]">
                          {opt.badge}
                        </span>
                      )}
                    </div>
                    {opt.hint && (
                      <div className="text-[10.5px] text-[var(--text-muted)] truncate mt-0.5">
                        {opt.hint}
                      </div>
                    )}
                  </div>
                  {selected && (
                    <motion.span
                      initial={{ scale: 0.6, opacity: 0 }}
                      animate={{ scale: 1, opacity: 1 }}
                      className="relative z-10 w-5 h-5 rounded-full bg-[var(--tint)] text-white flex items-center justify-center shrink-0 shadow-sm"
                    >
                      <Check className="w-3 h-3 stroke-[2.8]" />
                    </motion.span>
                  )}
                </button>
              )
            })}
          </motion.div>
        )}
      </AnimatePresence>, document.body)}
    </div>
  )
}
