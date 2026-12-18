import React, { useEffect, useMemo, useState } from 'react'
import { motion } from 'framer-motion'
import { Brain, ExternalLink, Globe, History, Search, Sparkles, Trash2 } from 'lucide-react'
import type { HistoryItem, SemanticMemoryItem } from '@shared/types'
import { useBrowserStore } from '@renderer/store/use-browser-store'

function getDayBucket(ts: number): string {
  const now = new Date()
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  const yesterdayStart = todayStart - 86_400_000
  if (ts >= todayStart) return '今天'
  if (ts >= yesterdayStart) return '昨天'
  return new Date(ts).toLocaleDateString('zh-CN', { month: 'long', day: 'numeric' })
}

export function HistoryPage(): React.JSX.Element {
  const pushToast = useBrowserStore((s) => s.pushToast)
  const [mode, setMode] = useState<'history' | 'semantic'>('history')
  const [items, setItems] = useState<HistoryItem[]>([])
  const [semanticItems, setSemanticItems] = useState<SemanticMemoryItem[]>([])
  const [memStats, setMemStats] = useState<{ count: number; provider: string }>({
    count: 0,
    provider: '本地语义向量引擎'
  })
  const [query, setQuery] = useState('')
  const [searchingSemantic, setSearchingSemantic] = useState(false)

  useEffect(() => {
    void window.lucent.listHistory().then(setItems)
    void window.lucent.getSemanticMemoryStats().then(setMemStats)

  }, [])

  useEffect(() => {
    if (mode !== 'semantic') return
    let current = true
    const timer = setTimeout(() => {
      setSearchingSemantic(true)
      void window.lucent.searchSemanticMemory(query.trim(), 24)
        .then(results => { if (current) setSemanticItems(results) })
        .catch(() => { if (current) pushToast('历史搜索失败', 'warn') })
        .finally(() => { if (current) setSearchingSemantic(false) })
    }, 140)
    return () => {
      current = false
      clearTimeout(timer)
    }
  }, [mode, query])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return items
    return items.filter(
      (i) => i.title.toLowerCase().includes(q) || i.url.toLowerCase().includes(q)
    )
  }, [items, query])

  const grouped = useMemo(() => {
    const map = new Map<string, HistoryItem[]>()
    for (const item of filtered) {
      const bucket = getDayBucket(item.visitedAt)
      const arr = map.get(bucket) ?? []
      arr.push(item)
      map.set(bucket, arr)
    }
    return [...map.entries()]
  }, [filtered])

  const handleRemove = async (id: string): Promise<void> => {
    const next = await window.lucent.removeHistory(id)
    setItems(next)
  }

  const handleClearAll = async (): Promise<void> => {
    if (mode === 'semantic') {
      await window.lucent.clearSemanticMemory()
      setSemanticItems([])
      setMemStats((s) => ({ ...s, count: 0 }))
      pushToast('已清空本地语义记忆索引', 'success')
      return
    }
    const next = await window.lucent.clearHistory()
    setItems(next)
    pushToast('已清空全部浏览历史', 'success')
  }

  return (
    <div className="w-full h-full flex flex-col overflow-hidden select-text">
      {/* Header */}
      <div className="px-8 py-5 border-b border-[var(--border-hairline)] flex flex-wrap items-center justify-between gap-4 shrink-0">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-[var(--bg-subtle)] flex items-center justify-center text-[var(--text-primary)]">
            {mode === 'semantic' ? (
              <Brain className="w-4.5 h-4.5 text-[var(--tint)]" />
            ) : (
              <History className="w-4.5 h-4.5" />
            )}
          </div>
          <div>
            <h1 className="text-[17px] font-semibold text-[var(--text-primary)]">
              {mode === 'semantic' ? '本地语义浏览记忆库' : '浏览历史记录'}
            </h1>
            <p className="text-[11.5px] text-[var(--text-muted)]">
              {mode === 'semantic'
                ? `已索引 ${memStats.count} 篇网页正文 · ${memStats.provider} · 忘掉标题也能按意思找回`
                : `共 ${items.length} 条记录 · 点击任意记录在新标签页打开`}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          {/* Mode Toggle: Timeline History vs Semantic Vector Memory */}
          <div className="p-0.5 rounded-full bg-[var(--bg-subtle)] border border-[var(--border-hairline)] flex items-center gap-0.5">
            <button
              type="button"
              onClick={() => setMode('history')}
              className={`h-8 px-3 rounded-full text-[12px] font-medium flex items-center gap-1.5 transition cursor-pointer ${
                mode === 'history'
                  ? 'bg-[var(--bg-active)] text-[var(--text-primary)] shadow-[var(--shadow-tab)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <History className="w-3.5 h-3.5" />
              <span>时间线</span>
            </button>
            <button
              type="button"
              onClick={() => setMode('semantic')}
              className={`h-8 px-3 rounded-full text-[12px] font-medium flex items-center gap-1.5 transition cursor-pointer ${
                mode === 'semantic'
                  ? 'bg-[var(--bg-active)] text-[var(--tint)] shadow-[var(--shadow-tab)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>语义记忆 ({memStats.count})</span>
            </button>
          </div>

          <div data-part="inputs" className="entry h-9 w-[290px] px-3 rounded-full bg-[var(--bg-subtle)] border border-[var(--border-hairline)] flex items-center gap-2">
            <Search className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={
                mode === 'semantic'
                  ? '用自然语言搜回忆，如“丽江雪山民宿”...'
                  : '搜索历史标题或网址...'
              }
              className="flex-1 bg-transparent text-[12.5px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
            />
          </div>

          {(mode === 'history' ? items.length > 0 : memStats.count > 0) && (
            <motion.button
              whileTap={{ scale: 0.95 }}
              onClick={() => void handleClearAll()}
              className="h-9 px-3.5 rounded-full bg-rose-500/12 hover:bg-rose-500/20 border border-rose-500/25 text-rose-600 dark:text-rose-300 text-[12px] font-medium flex items-center gap-1.5 cursor-pointer transition"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>{mode === 'semantic' ? '清空索引' : '清空历史'}</span>
            </motion.button>
          )}
        </div>
      </div>

      {/* Main Content */}
      <div className="flex-1 overflow-y-auto px-8 py-6">
        {mode === 'semantic' ? (
          semanticItems.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center text-[var(--text-muted)]">
              <Brain className="w-10 h-10 opacity-30 mb-3" />
              <div className="text-[14px] font-medium text-[var(--text-secondary)]">
                {searchingSemantic
                  ? '正在本地检索语义向量...'
                  : query
                    ? '未召回语义相关的已访问网页'
                    : '暂无本地语义记忆'}
              </div>
              <div className="text-[12px] mt-1">
                浏览任意网页 2 秒后，Lucent 会在本机离线提取语义向量，全程零隐私上传
              </div>
            </div>
          ) : (
            <div className="max-w-[900px] mx-auto space-y-2.5">
              {semanticItems.map((m) => (
                <div
                  key={m.id}
                  data-warm-url={m.url}
                  onClick={() => void window.lucent.createTab(m.url, true)}
                  className="group p-4 rounded-2xl bg-[var(--bg-subtle)] hover:bg-[var(--bg-hover)] border border-[var(--border-hairline)] transition cursor-pointer space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <Globe className="w-4 h-4 text-[var(--tint)] shrink-0" />
                      <span className="text-[13.5px] font-semibold text-[var(--text-primary)] truncate">
                        {m.title}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {typeof m.score === 'number' && (
                        <span className="px-2 py-0.5 rounded-full bg-[var(--tint-soft)] text-[var(--tint)] text-[10.5px] font-semibold tabular-nums">
                          {m.score}% 语义匹配
                        </span>
                      )}
                      <span className="text-[11px] text-[var(--text-muted)] tabular-nums">
                        {new Date(m.visitedAt).toLocaleDateString('zh-CN')}
                      </span>
                      <ExternalLink className="w-3.5 h-3.5 text-[var(--text-muted)] opacity-0 group-hover:opacity-100 transition" />
                    </div>
                  </div>
                  <p className="text-[12px] text-[var(--text-secondary)] leading-relaxed line-clamp-2">
                    {m.snippet}
                  </p>
                  <div className="text-[10.5px] text-[var(--text-muted)] truncate">{m.url}</div>
                </div>
              ))}
            </div>
          )
        ) : grouped.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center text-[var(--text-muted)]">
            <History className="w-10 h-10 opacity-30 mb-3" />
            <div className="text-[14px] font-medium text-[var(--text-secondary)]">
              {query ? '未找到匹配的历史记录' : '暂无浏览历史'}
            </div>
            <div className="text-[12px] mt-1">浏览任意网页后将自动记录在此</div>
          </div>
        ) : (
          <div className="max-w-[880px] mx-auto space-y-6">
            {grouped.map(([day, list]) => (
              <section key={day} className="space-y-2">
                <div className="text-[12px] font-semibold text-[var(--text-muted)] px-2">{day}</div>
                <div className="visit-list well rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] divide-y divide-[var(--border-hairline)] overflow-hidden">
                  {list.map((item) => (
                    <div
                      key={item.id}
                      data-warm-url={item.url}
                      onClick={() => void window.lucent.createTab(item.url, true)}
                      className="group px-4 py-2.5 flex items-center gap-3 hover:bg-[var(--bg-hover)] transition cursor-pointer"
                    >
                      <span className="text-[11px] text-[var(--text-muted)] tabular-nums w-11 shrink-0">
                        {new Date(item.visitedAt).toLocaleTimeString('zh-CN', {
                          hour: '2-digit',
                          minute: '2-digit',
                          hour12: false
                        })}
                      </span>
                      <div className="w-5 h-5 flex items-center justify-center shrink-0">
                        {item.favicon ? (
                          <img src={item.favicon} alt="" className="w-4 h-4 rounded-sm" />
                        ) : (
                          <Globe className="w-4 h-4 text-[var(--text-muted)]" />
                        )}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="text-[13px] font-medium text-[var(--text-primary)] truncate">
                          {item.title}
                        </div>
                        <div className="text-[11px] text-[var(--text-muted)] truncate">
                          {item.url}
                        </div>
                      </div>
                      {item.visitCount > 1 && (
                        <span className="px-2 py-0.5 rounded-full bg-[var(--bg-active)] text-[10.5px] text-[var(--text-secondary)] shrink-0">
                          {item.visitCount} 次
                        </span>
                      )}
                      <ExternalLink className="w-3.5 h-3.5 text-[var(--text-muted)] opacity-0 group-hover:opacity-100 transition shrink-0" />
                      <button
                        onClick={(e) => {
                          e.stopPropagation()
                          void handleRemove(item.id)
                        }}
                        title="删除记录"
                        className="p-1.5 rounded-full hover:bg-rose-500/15 text-[var(--text-muted)] hover:text-rose-500 opacity-0 group-hover:opacity-100 transition cursor-pointer shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </section>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
