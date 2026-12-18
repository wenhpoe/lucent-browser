import React, { useEffect, useMemo, useRef, useState } from 'react'
import { motion } from 'framer-motion'
import {
  Check,
  ChevronDown,
  ChevronRight,
  CornerDownLeft,
  Folder,
  FolderPlus,
  Globe,
  Layers,
  Moon,
  Pin,
  Plus,
  Radar,
  Search,
  Sparkles,
  Trash2,
  Ungroup,
  Volume2,
  X
} from 'lucide-react'
import type { TabGroupInfo, TabInfo } from '@shared/types'
import { ModalBackdrop } from '@renderer/overlay/OverlayPopovers'
import { TAB_GROUP_COLOR_LIST, TAB_GROUP_COLORS } from '@renderer/styles/group-colors'

function getShortHost(url: string): string {
  if (url.startsWith('lucent://')) return url
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return url
  }
}

/**
 * Instant Multi-Tab Finder & Organizer Popover (Ctrl+Shift+A)
 * Designed for locating any tab in < 1s across 20-100+ open tabs.
 */
export function TabsPopoverView({
  anchorX,
  anchorY,
  viewportWidth,
  tabs,
  tabGroups,
  activeTabId
}: {
  anchorX: number
  anchorY: number
  viewportWidth: number
  tabs: TabInfo[]
  tabGroups: TabGroupInfo[]
  activeTabId: string | null
}): React.JSX.Element {
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<string>('all') // 'all' | 'live' | 'hibernated' | 'audible' | `grp:...`
  const [selectedIdx, setSelectedIdx] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)

  const width = 446
  const vw = viewportWidth || window.innerWidth || 1440
  const left = Math.max(12, Math.min(vw - width - 12, anchorX - Math.round(width / 2)))
  const top = Math.max(54, anchorY + 6)

  const groupMap = useMemo(() => {
    const m = new Map<string, TabGroupInfo>()
    for (const g of tabGroups) m.set(g.id, g)
    return m
  }, [tabGroups])

  const counts = useMemo(() => {
    let live = 0
    let hibernated = 0
    let audible = 0
    for (const t of tabs) {
      if (t.isHibernated) hibernated++
      else live++
      if (t.isAudible) audible++
    }
    return { total: tabs.length, live, hibernated, audible }
  }, [tabs])

  const filteredTabs = useMemo(() => {
    const q = query.trim().toLowerCase()
    return tabs.filter((tab) => {
      if (filter === 'live' && tab.isHibernated) return false
      if (filter === 'hibernated' && !tab.isHibernated) return false
      if (filter === 'audible' && !tab.isAudible) return false
      if (filter.startsWith('grp:')) {
        const gid = filter.slice(4)
        if (tab.groupId !== gid) return false
      }
      if (!q) return true
      const grpName = tab.groupId ? groupMap.get(tab.groupId)?.name.toLowerCase() ?? '' : ''
      return (
        tab.title.toLowerCase().includes(q) ||
        tab.url.toLowerCase().includes(q) ||
        grpName.includes(q)
      )
    })
  }, [tabs, filter, query, groupMap])

  useEffect(() => {
    requestAnimationFrame(() => inputRef.current?.focus())
  }, [])

  useEffect(() => {
    setSelectedIdx(0)
  }, [query, filter])

  useEffect(() => {
    const el = document.querySelector(`[data-tab-finder-idx="${selectedIdx}"]`)
    el?.scrollIntoView({ block: 'nearest' })
  }, [selectedIdx])

  const handleKeyDown = (e: React.KeyboardEvent): void => {
    if (e.key === 'Escape') {
      window.lucentOverlay.dismiss()
    } else if (e.key === 'ArrowDown') {
      e.preventDefault()
      setSelectedIdx((i) => Math.min(Math.max(0, filteredTabs.length - 1), i + 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setSelectedIdx((i) => Math.max(0, i - 1))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      const target = filteredTabs[selectedIdx]
      if (target) {
        window.lucentOverlay.triggerPopoverAction({ type: 'tabs-switch', tabId: target.id })
      }
    }
  }

  return (
    <ModalBackdrop>
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: -8 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ type: 'spring', stiffness: 520, damping: 35 }}
        onKeyDown={handleKeyDown}
        style={{ left, top, width }}
        className="fixed rounded-[18px] liquid-glass-strong lucent-iridescent-subtle flex flex-col max-h-[540px] overflow-hidden"
      >
        {/* Instant Search Header */}
        <div className="px-3.5 py-3 border-b border-[var(--border-hairline)] flex items-center gap-2.5">
          <Search className="w-4 h-4 text-[var(--tint)] shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={`在 ${counts.total} 个标签页中按标题、域名或分组名秒搜...`}
            className="flex-1 bg-transparent text-[13px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none select-text"
          />
          <span className="px-1.5 py-0.5 rounded-md bg-[var(--bg-subtle)] text-[10px] font-mono text-[var(--text-muted)] shrink-0">
            {filteredTabs.length}/{counts.total}
          </span>
          <button
            type="button"
            onClick={() => window.lucentOverlay.dismiss()}
            className="w-6 h-6 rounded-full hover:bg-[var(--bg-hover)] flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Status & Tab Group Filter Pills */}
        <div className="px-3 py-2 border-b border-[var(--border-hairline)] flex items-center gap-1 overflow-x-auto no-scrollbar">
          {[
            { id: 'all', label: `全部 ${counts.total}` },
            { id: 'live', label: `活跃 ${counts.live}` },
            ...(counts.hibernated > 0 ? [{ id: 'hibernated', label: `休眠 ${counts.hibernated}` }] : []),
            ...(counts.audible > 0 ? [{ id: 'audible', label: `音频 ${counts.audible}` }] : [])
          ].map((chip) => {
            const active = filter === chip.id
            return (
              <button
                key={chip.id}
                type="button"
                onClick={() => setFilter(chip.id)}
                className={`px-2.5 py-1 rounded-full text-[11px] font-medium transition cursor-pointer shrink-0 ${
                  active
                    ? 'bg-[var(--accent)] text-[var(--accent-fg)] shadow-sm'
                    : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                }`}
              >
                {chip.label}
              </button>
            )
          })}

          {tabGroups.map((grp) => {
            const pal = TAB_GROUP_COLORS[grp.color] ?? TAB_GROUP_COLORS.blue
            const active = filter === `grp:${grp.id}`
            const count = tabs.filter((t) => t.groupId === grp.id).length
            return (
              <button
                key={grp.id}
                type="button"
                onClick={() => setFilter(active ? 'all' : `grp:${grp.id}`)}
                style={
                  active
                    ? { backgroundColor: pal.dot, color: '#ffffff' }
                    : { backgroundColor: pal.softBg, borderColor: pal.border, color: pal.text }
                }
                className="px-2.5 py-1 rounded-full border border-transparent text-[11px] font-medium flex items-center gap-1.5 transition cursor-pointer shrink-0"
              >
                <span
                  style={{ backgroundColor: active ? '#ffffff' : pal.dot }}
                  className="w-2 h-2 rounded-full shrink-0"
                />
                <span className="max-w-[96px] truncate">{grp.name}</span>
                <span className="opacity-75 text-[10px]">{count}</span>
              </button>
            )
          })}
        </div>

        {/* Scrollable Instant-Switch Tab List */}
        <div className="flex-1 overflow-y-auto p-1.5 space-y-0.5 min-h-[160px]">
          {filteredTabs.length === 0 ? (
            <div className="py-12 text-center space-y-1">
              <Search className="w-6 h-6 mx-auto text-[var(--text-muted)] opacity-40" />
              <div className="text-[12.5px] text-[var(--text-secondary)]">没有找到匹配的标签页</div>
              <div className="text-[11px] text-[var(--text-muted)]">
                可尝试搜索域名、标题关键词或切换上方分组筛选
              </div>
            </div>
          ) : (
            filteredTabs.map((tab, idx) => {
              const isSelected = idx === selectedIdx
              const isCurrent = tab.id === activeTabId
              const grp = tab.groupId ? groupMap.get(tab.groupId) : null
              const pal = grp ? TAB_GROUP_COLORS[grp.color] ?? TAB_GROUP_COLORS.blue : null

              return (
                <div
                  key={tab.id}
                  data-tab-id={tab.id}
                  data-tab-finder-idx={idx}
                  onMouseEnter={() => setSelectedIdx(idx)}
                  onClick={() =>
                    window.lucentOverlay.triggerPopoverAction({
                      type: 'tabs-switch',
                      tabId: tab.id
                    })
                  }
                  className="group relative px-2.5 py-2 rounded-xl flex items-center gap-2.5 transition cursor-pointer"
                >
                  {isSelected && (
                    <motion.div
                      layoutId="tabsFinderHover"
                      transition={{ type: 'spring', stiffness: 540, damping: 38 }}
                      style={{ boxShadow: 'var(--shadow-tab)' }}
                      className="absolute inset-0 rounded-xl bg-[var(--bg-active)]"
                    />
                  )}

                  <div className="relative z-10 w-6 h-6 rounded-lg bg-[var(--bg-subtle)] flex items-center justify-center shrink-0">
                    {tab.favicon ? (
                      <img
                        src={tab.favicon}
                        alt=""
                        className={`w-4 h-4 rounded-sm ${tab.isHibernated ? 'opacity-45 grayscale' : ''}`}
                      />
                    ) : (
                      <Globe className="w-3.5 h-3.5 text-[var(--text-muted)]" />
                    )}
                  </div>

                  <div className="relative z-10 flex-1 min-w-0">
                    <div className="flex items-center gap-1.5 min-w-0">
                      {tab.isPinned && <Pin className="w-3 h-3 text-[var(--tint)] shrink-0" />}
                      <span
                        className={`text-[12.5px] font-medium truncate ${
                          tab.isHibernated
                            ? 'text-[var(--text-secondary)]'
                            : 'text-[var(--text-primary)]'
                        }`}
                      >
                        {tab.title || '新标签页'}
                      </span>
                      {grp && pal && (
                        <span
                          style={{
                            backgroundColor: pal.softBg,
                            borderColor: pal.border,
                            color: pal.text
                          }}
                          className="px-1.5 py-0.2 rounded-full border text-[9.5px] font-medium shrink-0 max-w-[84px] truncate"
                        >
                          {grp.name}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 text-[10.5px] text-[var(--text-muted)] truncate mt-0.5">
                      <span className="truncate">{getShortHost(tab.url)}</span>
                      {isCurrent && (
                        <span className="text-[var(--tint)] font-medium shrink-0">· 当前页</span>
                      )}
                      {tab.isHibernated && (
                        <span className="text-emerald-600 font-medium shrink-0">· 已休眠</span>
                      )}
                      {tab.isAudible && (
                        <span className="text-amber-600 flex items-center gap-0.5 shrink-0">
                          <Volume2 className="w-2.5 h-2.5" /> 音频
                        </span>
                      )}
                      {tab.xRayEnabled && (
                        <span className="text-[var(--tint)] flex items-center gap-0.5 shrink-0">
                          <Radar className="w-2.5 h-2.5" /> X-Ray
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="relative z-10 flex items-center gap-1 shrink-0">
                    {!isCurrent && !tab.isInternal && !tab.isHibernated && (
                      <button
                        type="button"
                        title="休眠释放内存"
                        onClick={(e) => {
                          e.stopPropagation()
                          window.lucentOverlay.triggerPopoverAction({
                            type: 'tabs-hibernate',
                            tabId: tab.id
                          })
                        }}
                        className="w-6 h-6 rounded-lg opacity-0 group-hover:opacity-100 hover:bg-[var(--bg-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)] flex items-center justify-center transition cursor-pointer"
                      >
                        <Moon className="w-3 h-3" />
                      </button>
                    )}

                    {tabs.length > 1 && (
                      <button
                        type="button"
                        title="关闭此标签页"
                        onClick={(e) => {
                          e.stopPropagation()
                          window.lucentOverlay.triggerPopoverAction({
                            type: 'tabs-close',
                            tabId: tab.id
                          })
                        }}
                        className="w-6 h-6 rounded-lg opacity-0 group-hover:opacity-100 hover:bg-rose-500/15 hover:text-rose-500 text-[var(--text-muted)] flex items-center justify-center transition cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}

                    {isSelected && (
                      <CornerDownLeft className="w-3.5 h-3.5 text-[var(--text-muted)]" />
                    )}
                  </div>
                </div>
              )
            })
          )}
        </div>

        {/* Footer Smart Tab Organization Actions */}
        <div className="px-3 py-2 border-t border-[var(--border-hairline)] bg-[var(--bg-subtle)] flex items-center justify-between gap-1.5">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() =>
                window.lucentOverlay.triggerPopoverAction({ type: 'tabs-auto-group' })
              }
              className="h-7 px-2.5 rounded-full bg-[var(--tint-soft)] text-[var(--tint)] border border-[var(--tint-border)] text-[11px] font-medium flex items-center gap-1 hover:opacity-85 transition cursor-pointer"
            >
              <Sparkles className="w-3 h-3" />
              <span>按域名智能分组</span>
            </button>
            <button
              type="button"
              onClick={() => window.lucentOverlay.triggerPopoverAction({ type: 'tabs-new-group' })}
              className="h-7 px-2.5 rounded-full bg-[var(--bg-active)] hover:bg-[var(--bg-hover)] text-[var(--text-primary)] text-[11px] font-medium flex items-center gap-1 transition cursor-pointer"
            >
              <FolderPlus className="w-3 h-3" />
              <span>新建分组</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => window.lucentOverlay.triggerPopoverAction({ type: 'tabs-deduplicate' })}
            title="关闭网址完全重复的多余标签页"
            className="h-7 px-2.5 rounded-full hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] text-[11px] font-medium flex items-center gap-1 transition cursor-pointer"
          >
            <Layers className="w-3 h-3" />
            <span>去重</span>
          </button>
        </div>
      </motion.div>
    </ModalBackdrop>
  )
}

/**
 * Inline Liquid Glass Tab Group Editor Popover (Rename, 8 Jewel Colors, Collapse, Hibernate Group, Ungroup, Close).
 */
export function GroupEditorView({
  anchorX,
  anchorY,
  viewportWidth,
  group,
  tabCount
}: {
  anchorX: number
  anchorY: number
  viewportWidth: number
  group: TabGroupInfo
  tabCount: number
}): React.JSX.Element {
  const [name, setName] = useState(group.name)
  const inputRef = useRef<HTMLInputElement>(null)
  const width = 278
  const vw = viewportWidth || window.innerWidth || 1440
  const left = Math.max(12, Math.min(vw - width - 12, anchorX - 36))
  const top = Math.max(54, anchorY + 6)
  const pal = TAB_GROUP_COLORS[group.color] ?? TAB_GROUP_COLORS.blue

  useEffect(() => {
    setName(group.name)
  }, [group.id, group.name])

  useEffect(() => {
    requestAnimationFrame(() => {
      inputRef.current?.focus()
      inputRef.current?.select()
    })
  }, [group.id])

  const rowCls =
    'w-full h-[31px] px-2.5 rounded-[10px] flex items-center gap-2 text-[12px] text-[var(--text-primary)] hover:bg-[var(--bg-active)] transition cursor-pointer'

  return (
    <ModalBackdrop>
      <motion.div
        initial={{ opacity: 0, scale: 0.94, y: -6 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ type: 'spring', stiffness: 520, damping: 34 }}
        style={{ left, top, width }}
        className="fixed rounded-[18px] liquid-glass-strong p-3 space-y-3"
      >
        {/* Group Name Input */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5 text-[11.5px] font-semibold text-[var(--text-primary)]">
              <span style={{ backgroundColor: pal.dot }} className="w-2.5 h-2.5 rounded-full" />
              <span>编辑标签分组</span>
              <span className="text-[10.5px] font-normal text-[var(--text-muted)]">
                ({tabCount} 页)
              </span>
            </div>
            <button
              type="button"
              onClick={() => window.lucentOverlay.dismiss()}
              className="w-5 h-5 rounded-full hover:bg-[var(--bg-hover)] flex items-center justify-center text-[var(--text-muted)] cursor-pointer"
            >
              <X className="w-3 h-3" />
            </button>
          </div>

          <input
            ref={inputRef}
            type="text"
            value={name}
            maxLength={24}
            onChange={(e) => {
              const v = e.target.value
              setName(v)
              window.lucentOverlay.triggerPopoverAction({
                type: 'group-update',
                groupId: group.id,
                name: v
              })
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === 'Escape') {
                window.lucentOverlay.dismiss()
              }
            }}
            placeholder="输入分组名称..."
            style={{ borderColor: pal.border }}
            className="w-full h-8.5 px-3 rounded-xl bg-[var(--bg-active)] border text-[12.5px] font-medium text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none select-text"
          />

          {/* 8 Jewel Color Swatches */}
          <div className="flex items-center justify-between pt-0.5 px-0.5">
            {TAB_GROUP_COLOR_LIST.map((swatch) => {
              const active = swatch.id === group.color
              return (
                <motion.button
                  key={swatch.id}
                  type="button"
                  whileHover={{ scale: 1.15 }}
                  whileTap={{ scale: 0.9 }}
                  title={swatch.label}
                  onClick={() =>
                    window.lucentOverlay.triggerPopoverAction({
                      type: 'group-update',
                      groupId: group.id,
                      color: swatch.id
                    })
                  }
                  style={{ backgroundColor: swatch.dot }}
                  className={`w-6 h-6 rounded-full flex items-center justify-center transition cursor-pointer ${
                    active ? 'ring-2 ring-offset-2 ring-[var(--text-primary)]/40' : 'opacity-85 hover:opacity-100'
                  }`}
                >
                  {active && <Check className="w-3 h-3 text-white stroke-[3]" />}
                </motion.button>
              )
            })}
          </div>
        </div>

        <div className="h-[1px] bg-[var(--border-hairline)]" />

        {/* Group Actions */}
        <div className="space-y-0.5">
          <button
            type="button"
            onClick={() =>
              window.lucentOverlay.triggerPopoverAction({
                type: 'group-new-tab',
                groupId: group.id
              })
            }
            className={rowCls}
          >
            <Plus className="w-3.5 h-3.5 opacity-80" />
            <span>在分组内新建标签页</span>
          </button>

          <button
            type="button"
            onClick={() =>
              window.lucentOverlay.triggerPopoverAction({
                type: 'group-toggle-collapse',
                groupId: group.id
              })
            }
            className={rowCls}
          >
            {group.collapsed ? (
              <ChevronDown className="w-3.5 h-3.5 opacity-80" />
            ) : (
              <ChevronRight className="w-3.5 h-3.5 opacity-80" />
            )}
            <span>{group.collapsed ? '展开此分组' : '折叠此分组'}</span>
          </button>

          <button
            type="button"
            onClick={() =>
              window.lucentOverlay.triggerPopoverAction({
                type: 'group-hibernate',
                groupId: group.id
              })
            }
            className={rowCls}
          >
            <Moon className="w-3.5 h-3.5 text-emerald-600" />
            <span>折叠并休眠整组（释放内存）</span>
          </button>

          <div className="my-1 h-[1px] bg-[var(--border-hairline)]" />

          <button
            type="button"
            onClick={() =>
              window.lucentOverlay.triggerPopoverAction({
                type: 'group-ungroup',
                groupId: group.id
              })
            }
            className={rowCls}
          >
            <Ungroup className="w-3.5 h-3.5 opacity-80" />
            <span>解散分组（保留标签页）</span>
          </button>

          <button
            type="button"
            onClick={() =>
              window.lucentOverlay.triggerPopoverAction({
                type: 'group-close',
                groupId: group.id
              })
            }
            className="w-full h-[31px] px-2.5 rounded-[10px] flex items-center gap-2 text-[12px] text-rose-500 hover:bg-rose-500/15 transition cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>关闭整个分组（{tabCount} 个标签）</span>
          </button>
        </div>
      </motion.div>
    </ModalBackdrop>
  )
}
