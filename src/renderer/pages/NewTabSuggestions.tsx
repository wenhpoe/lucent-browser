import React, { useEffect, useId, useRef, useState } from 'react'
import { AnimatePresence, motion, useIsPresent, useReducedMotionConfig } from 'framer-motion'
import { EASE_APPLE_OUT } from '@renderer/styles/motion'
import { Globe, History, PanelsTopLeft, RotateCcw, Search, Star } from 'lucide-react'
import { combineMatches, type NewTabMatch } from '@shared/new-tab-search'
import { useBrowserStore } from '@renderer/store/use-browser-store'
import './new-tab-search.css'

const kinds = {
  bookmark: [Star, '已收藏'],
  history: [History, '访问过'],
  tab: [PanelsTopLeft, '切换标签'],
  past: [RotateCcw, '搜过'],
  suggestion: [Search, '推荐搜索'],
  direct: [Globe, '直接访问']
} as const

function Match({ text, query }: { text: string; query: string }): React.JSX.Element {
  const index = text.toLowerCase().indexOf(query.toLowerCase())
  if (index < 0) return <>{text}</>
  const end = index + query.length
  return <>{text.slice(0, index)}<b>{text.slice(index, end)}</b>{text.slice(end)}</>
}

interface Results {
  query: string
  rows: NewTabMatch[]
}

function useMatches(query: string): NewTabMatch[] {
  const tabId = useBrowserStore(s => s.browser.activeTabId)
  const privateMode = useBrowserStore(s => s.browser.isIncognito)
  const engine = useBrowserStore(s => s.settings.searchEngine)
  const historyEnabled = useBrowserStore(s => s.settings.browser.recordHistory)
  const [result, setResult] = useState<Results>()
  useEffect(() => {
    setResult(undefined)
    if (!tabId || !query) return
    let disposed = false
    let onlineTimer: ReturnType<typeof setTimeout> | undefined
    const fetchRows = async (): Promise<void> => {
      const local = await window.lucent.newTabMatches(tabId, query, 'local')
      if (disposed) return
      setResult({ query, rows: local })
      if (privateMode || query.length < 2 || !navigator.onLine) return
      onlineTimer = setTimeout(() => {
        if (disposed || !navigator.onLine) return
        void window.lucent.newTabMatches(tabId, query, 'online').then(online => {
          if (!disposed) setResult({ query, rows: combineMatches(local, online) })
        }).catch(() => console.warn('搜索推荐暂不可用'))
      }, 160)
    }
    const timer = setTimeout(() => {
      void fetchRows().catch(() => console.warn('无法读取本地搜索建议'))
    }, 25)
    return () => {
      disposed = true
      clearTimeout(timer)
      clearTimeout(onlineTimer)
      if (onlineTimer) {
        void window.lucent.newTabMatches(tabId, '', 'cancel')
          .catch(() => console.warn('取消搜索推荐失败'))
      }
    }
  }, [query, tabId, privateMode, engine, historyEnabled])
  return result?.query === query ? result.rows : []
}

export function useNewTabSuggestions(value: string, enabled: boolean) {
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)
  const [composing, setComposing] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const id = useId()
  const query = enabled && open && !composing ? value.trim() : ''
  const rows = useMatches(query)
  const visible = Boolean(query)
  useEffect(() => {
    if (!visible) return
    const dismissOutside = (event: PointerEvent): void => {
      if (event.target instanceof Node && !input.current?.form?.contains(event.target)) {
        setOpen(false)
        setActive(-1)
      }
    }
    document.addEventListener('pointerdown', dismissOutside, true)
    return () => document.removeEventListener('pointerdown', dismissOutside, true)
  }, [visible])
  function reset(show: boolean): void {
    setOpen(show)
    setActive(-1)
  }
  function keyDown(event: React.KeyboardEvent<HTMLInputElement>): void {
    if (!enabled || composing || event.nativeEvent.isComposing || event.keyCode === 229) return
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      reset(false)
      return
    }
    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return
    if (!value.trim()) return
    event.preventDefault()
    setOpen(true)
    const step = event.key === 'ArrowDown' ? 1 : -1
    const next = active < 0 ? (step > 0 ? 0 : rows.length - 1) : active + step
    setActive(rows.length ? (next + rows.length) % rows.length : -1)
  }
  return { id, input, rows, query, composing, setComposing, active, reset, keyDown }
}

interface ListProps {
  state: ReturnType<typeof useNewTabSuggestions>
  choose: (row: NewTabMatch) => void
}

export function NewTabSuggestions(props: ListProps): React.JSX.Element {
  const { query, rows } = props.state
  return (
    <AnimatePresence custom={Boolean(query)}>
      {rows.length > 0 && <SuggestionList key="suggestions" {...props} />}
    </AnimatePresence>
  )
}

function SuggestionList({ state, choose }: ListProps): React.JSX.Element {
  const present = useIsPresent()
  const reduced = useReducedMotionConfig()
  const { rows, id, query, active } = state
  const list = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!list.current) return
    if (active < 0) list.current.scrollTop = 0
    else list.current.children[active]?.scrollIntoView({ block: 'nearest' })
  }, [active, query])
  return (
    <motion.div
      ref={list} id={id} role="listbox" aria-label="搜索建议" className="new-tab-options"
      inert={!present} aria-hidden={!present}
      initial={reduced ? false : { opacity: 0, y: -6, scale: 0.99 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: reduced ? 0 : 0.18, ease: EASE_APPLE_OUT }}
      exit="hidden"
      variants={{
        // Bridge the local lookup debounce without keeping stale results clickable.
        hidden: (pending: boolean) => ({
          opacity: 0, y: pending || reduced ? 0 : -6, scale: pending || reduced ? 1 : 0.99,
          transition: { delay: pending && !reduced ? 0.06 : 0, duration: reduced ? 0 : 0.12 }
        })
      }}
      onMouseDown={event => event.preventDefault()}
    >
      {rows.map((row, index) => {
        const [Symbol, label] = kinds[row.kind]
        const Icon = row.kind === 'direct' && row.action !== '直接访问' ? Search : Symbol
        return (
          <button key={row.kind + ('url' in row ? row.url : row.title)} type="button"
            id={id + '-' + index} role="option" tabIndex={-1} aria-selected={index === active}
            disabled={!present} data-source={row.kind}
            data-warm-url={present && 'url' in row && row.kind !== 'tab' ? row.url : undefined}
            onClick={() => choose(row)}>
            <Icon size={16} strokeWidth={1.85} />
            <span className="truncate"><Match text={row.title} query={query} /></span>
            {'address' in row && <small className="truncate">{row.address}</small>}
            <small className="ml-auto shrink-0">{row.kind === 'direct' ? row.action : label}</small>
          </button>
        )
      })}
    </motion.div>
  )
}
