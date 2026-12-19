import React, { useEffect, useState } from 'react'
import { motion } from 'framer-motion'
import { ArrowUp, Moon, Search, Sparkles } from 'lucide-react'
import type { NewTabMatch } from '@shared/new-tab-search'
import { NewTabSuggestions, useNewTabSuggestions } from './NewTabSuggestions'
import { LiquidDock } from '@renderer/components/LiquidDock'
import { useBrowserStore } from '@renderer/store/use-browser-store'
import { useShallow } from 'zustand/react/shallow'

function getGreeting(hour: number): string {
  if (hour < 6) return '夜色静谧'
  if (hour < 12) return '早安'
  if (hour < 14) return '午安'
  if (hour < 19) return '下午好'
  return '晚上好'
}

export function NewTabPage(): React.JSX.Element {
  const browser = useBrowserStore(useShallow(({ browser: b }) => ({
    overviewMode: b.overviewMode,
    activeTabId: b.activeTabId,
    isIncognito: b.isIncognito
  })))
  const settings = useBrowserStore((s) => s.settings)
  const [query, setQuery] = useState('')
  const [mode, setMode] = useState<'search' | 'ask'>('search')
  const [focused, setFocused] = useState(false)
  const suggestions = useNewTabSuggestions(query, mode === 'search' && browser.overviewMode === 'closed')
  const { active, rows, input, reset } = suggestions
  const [now, setNow] = useState(() => new Date())

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 10_000)
    return () => clearInterval(timer)
  }, [])

  const needsApiKey = !settings.deepseek.apiKey.trim() && !settings.openai.apiKey.trim()

  const timeString = now.toLocaleTimeString('zh-CN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  })
  const dateString = now.toLocaleDateString('zh-CN', {
    month: 'long',
    day: 'numeric',
    weekday: 'short'
  })

  const choose = (row: NewTabMatch): void => {
    reset(false)
    if (row.kind === 'tab') {
      void window.lucent.switchTab(row.tabId)
    } else if ('url' in row) {
      openUrl(row.url)
    } else {
      void window.lucent.submitOmnibox(row.kind === 'direct' ? row.title : '? ' + row.title)
    }
  }

  const handleSubmit = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault()
    const trimmed = query.trim()
    if (!trimmed || suggestions.composing) return
    if (mode === 'search' && rows[active]) return choose(rows[active])
    reset(false)
    if (mode === 'ask') {
      await window.lucent.submitOmnibox(`/ask ${trimmed}`)
      setQuery('')
    } else {
      await window.lucent.submitOmnibox(trimmed)
    }
  }

  const openUrl = (url: string): void => {
    if (browser.activeTabId) {
      void window.lucent.navigate(browser.activeTabId, url)
    } else {
      void window.lucent.createTab(url, true)
    }
  }

  const openSettings = (): void => {
    const existing = useBrowserStore.getState().browser.tabs.find((t) => t.url.startsWith('lucent://settings'))
    if (existing) {
      void window.lucent.switchTab(existing.id)
    } else {
      void window.lucent.createTab('lucent://settings', true)
    }
  }

  return (
    <div className="new-tab-home select-none">
      {/* Centered Spatial Focal Point over Full-Bleed WebGL Liquid Art */}
      <div className="new-tab-center">
        {/* Weightless Optical Clock */}
        <motion.div
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
          className="isle-clock text-center mb-9"
        >
          <div
            style={{ color: 'var(--hero-text)' }}
            className="text-[84px] font-extralight tracking-[-0.045em] leading-none tabular-nums hero-legibility"
          >
            {timeString}
          </div>
          <div
            style={{ color: 'var(--hero-text-sub)' }}
            className="text-[14px] font-normal tracking-[0.06em] mt-3 hero-legibility"
          >
            {dateString} · {getGreeting(now.getHours())}
          </div>
          {browser.isIncognito && (
            <div className="mt-4 inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-violet-950/60 border border-violet-400/35 text-violet-200 text-[12px] backdrop-blur-xl">
              <Moon className="w-3.5 h-3.5 text-violet-300" />
              <span>无痕隐私模式 · 本窗口不记录历史与密码，关闭后自动销毁 Cookie 和缓存</span>
            </div>
          )}
        </motion.div>

        {/* Single Iconic visionOS Liquid Glass Command Capsule */}
        <motion.form
          initial={{ opacity: 0, y: 18, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ delay: 0.08, type: 'spring', stiffness: 320, damping: 28 }}
          onSubmit={(e) => void handleSubmit(e)}
          className="relative w-full"
        >
          <div
            data-part="search" className={`glass isle-search h-[58px] pl-2.5 pr-2.5 rounded-full flex items-center gap-2.5 transition-[background-color,border-color,box-shadow] duration-200 ${
              focused || mode === 'ask' ? 'lucent-iridescent-ring' : 'liquid-glass-pill'
            }`}
          >
            {/* Compact Spring Segmented Mode Pill */}
            <div className="well flex items-center p-1 rounded-full bg-[var(--bg-subtle)] shrink-0">
              {(
                [
                  { id: 'search', label: '探索', icon: <Search className="w-3.5 h-3.5" /> },
                  { id: 'ask', label: 'AI', icon: <Sparkles className="w-3.5 h-3.5" /> }
                ] as const
              ).map((item) => {
                const active = mode === item.id
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      setMode(item.id)
                      reset(item.id === 'search')
                      input.current?.focus()
                    }}
                    className={`relative h-[32px] px-3 rounded-full text-[12.5px] font-medium flex items-center gap-1.5 transition cursor-pointer ${
                      active
                        ? 'text-[var(--accent-fg)]'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="heroGlassModePill"
                        transition={{ type: 'spring', stiffness: 480, damping: 34 }}
                        className="mode-indicator absolute inset-0 rounded-full bg-[var(--accent)] shadow-sm"
                      />
                    )}
                    <span className="relative z-10 flex items-center gap-1.5">
                      {item.icon}
                      {item.label}
                    </span>
                  </button>
                )
              })}
            </div>

            <input
              type="text"
              ref={input}
              role={mode === 'search' ? 'combobox' : undefined}
              aria-label={mode === 'ask' ? '向 Lucent AI 提问' : '搜索或输入网址'}
              aria-expanded={mode === 'search' ? rows.length > 0 : undefined}
              aria-autocomplete={mode === 'search' ? 'list' : undefined}
              aria-controls={rows.length ? suggestions.id : undefined}
              aria-activedescendant={rows[active] ? suggestions.id + '-' + active : undefined}
              autoComplete="off"
              value={query}
              onFocus={() => {
                setFocused(true)
                reset(true)
              }}
              onClick={() => reset(true)}
              onBlur={() => {
                setFocused(false)
                reset(false)
              }}
              onCompositionStart={() => suggestions.setComposing(true)}
              onCompositionEnd={() => suggestions.setComposing(false)}
              onKeyDown={suggestions.keyDown}
              onChange={e => {
                setQuery(e.target.value)
                reset(true)
              }}
              placeholder={
                mode === 'ask'
                  ? '向 Lucent AI 提出任何问题...'
                  : '输入网址或关键词，开始探索...'
              }
              className="flex-1 bg-transparent text-[15px] font-normal text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none min-w-0 select-text"
            />

            <motion.button
              whileHover={{ scale: 1.07 }}
              whileTap={{ scale: 0.91 }}
              type="submit"
              onMouseDown={event => event.preventDefault()}
              disabled={!query.trim()}
              title={mode === 'ask' ? '向 Lucent 提问' : '前往'}
              className="w-[40px] h-[40px] rounded-full lucent-cta disabled:opacity-30 flex items-center justify-center shrink-0 transition cursor-pointer"
            >
              <ArrowUp className="w-4 h-4 stroke-[2.4]" />
            </motion.button>
          </div>
          <NewTabSuggestions state={suggestions} choose={choose} />
        </motion.form>
      </div>

      {/* Floating Bottom macOS / visionOS Magnification Liquid Glass Dock */}
      <LiquidDock
        onOpenUrl={openUrl}
        onOpenAi={() => void window.lucent.setSidebar(true)}
        onOpenCommand={() => void window.lucent.openCommandPalette()}
        onOpenSettings={openSettings}
        needsApiKey={needsApiKey}
      />
    </div>
  )
}
