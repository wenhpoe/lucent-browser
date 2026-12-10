import React, { useEffect, useId, useRef, useState } from 'react'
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
  const hoverLayoutId = useId()
  const currentIdx = Math.max(
    0,
    options.findIndex((o) => o.value === value)
  )
  const current = options[currentIdx] ?? options[0]

  useEffect(() => {
    if (!open) return
    setHoveredIdx(currentIdx)
    const onDown = (e: MouseEvent): void => {
      if (!rootRef.current?.contains(e.target as Node)) {
        setOpen(false)
      }
    }
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        setOpen(false)
      } else if (e.key === 'ArrowDown') {
        e.preventDefault()
        setHoveredIdx((prev) => (prev + 1) % options.length)
      } else if (e.key === 'ArrowUp') {
        e.preventDefault()
        setHoveredIdx((prev) => (prev <= 0 ? options.length - 1 : prev - 1))
      } else if (e.key === 'Enter') {
        e.preventDefault()
        const target = options[hoveredIdx >= 0 ? hoveredIdx : currentIdx]
        if (target) {
          onChange(target.value)
          setOpen(false)
        }
      }
    }
    window.addEventListener('mousedown', onDown)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('mousedown', onDown)
      window.removeEventListener('keydown', onKey)
    }
  }, [open, currentIdx, hoveredIdx, options, onChange])

  return (
    <div ref={rootRef} className={`relative ${fullWidth ? 'w-full' : 'inline-block'} ${className}`}>
      <motion.button
        type="button"
        whileHover={{ y: -0.5 }}
        whileTap={{ scale: 0.98 }}
        onClick={() => setOpen((v) => !v)}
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

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -6, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4, scale: 0.96 }}
            transition={{ type: 'spring', stiffness: 520, damping: 34 }}
            className={`absolute top-full mt-2 z-50 min-w-[228px] ${
              fullWidth ? 'w-full' : ''
            } ${align === 'right' ? 'right-0' : 'left-0'} rounded-[16px] liquid-glass-strong p-1.5 space-y-0.5`}
          >
            {options.map((opt, idx) => {
              const selected = opt.value === value
              const hovered = idx === hoveredIdx
              return (
                <button
                  key={opt.value}
                  type="button"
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
      </AnimatePresence>
    </div>
  )
}
