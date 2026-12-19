import React, { useMemo, useRef, useState } from 'react'
import { motion } from 'framer-motion'
import {
  Bookmark,
  Check,
  Copy,
  Download,
  Edit3,
  ExternalLink,
  Folder,
  Globe,
  LayoutTemplate,
  Plus,
  Search,
  Trash2,
  Upload,
  X
} from 'lucide-react'
import type { BookmarkItem } from '@shared/types'
import { GlassCard } from '@renderer/components/GlassCard'
import { useBrowserStore } from '@renderer/store/use-browser-store'

export function BookmarksPage(): React.JSX.Element {
  const bookmarks = useBrowserStore((s) => s.bookmarks)
  const showBookmarksBar = useBrowserStore(s => s.browser.showBookmarksBar)
  const pushToast = useBrowserStore((s) => s.pushToast)
  const [query, setQuery] = useState('')
  const [activeFolder, setActiveFolder] = useState<string>('全部')
  const [visibleLimit, setVisibleLimit] = useState(80)
  const [adding, setAdding] = useState(false)
  const [newTitle, setNewTitle] = useState('')
  const [newUrl, setNewUrl] = useState('')
  const [newFolder, setNewFolder] = useState('默认收藏')
  const [editing, setEditing] = useState<BookmarkItem | null>(null)
  const [editTitle, setEditTitle] = useState('')
  const [editUrl, setEditUrl] = useState('')
  const [editFolder, setEditFolder] = useState('')
  const htmlInputRef = useRef<HTMLInputElement>(null)

  const folders = useMemo(() => {
    const counts = new Map<string, number>()
    for (const b of bookmarks) {
      const f = b.folder || '默认收藏'
      counts.set(f, (counts.get(f) ?? 0) + 1)
    }
    return Array.from(counts.entries()).map(([name, count]) => ({ name, count }))
  }, [bookmarks])

  const filtered = useMemo(() => {
    const terms = query.toLocaleLowerCase().trim().split(/\s+/)
    return bookmarks.filter((b) => {
      if (activeFolder !== '全部' && (b.folder || '默认收藏') !== activeFolder) return false
      const text = [b.title, b.url, b.folder].join(' ').toLocaleLowerCase()
      return terms.every(term => text.includes(term))
    })
  }, [bookmarks, query, activeFolder])

  const handleAdd = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault()
    const url = newUrl.trim()
    if (!url) return
    const normalized = /^https?:\/\//i.test(url) ? url : `https://${url}`
    await window.lucent.toggleBookmark(
      normalized,
      newTitle.trim() || normalized,
      undefined,
      newFolder.trim() || '默认收藏'
    )
    setNewTitle('')
    setNewUrl('')
    setAdding(false)
    pushToast('已添加书签', 'success')
  }

  const handleSaveEdit = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault()
    if (!editing) return
    await window.lucent.updateBookmark(editing.id, {
      title: editTitle.trim() || editing.title,
      url: editUrl.trim() || editing.url,
      folder: editFolder.trim() || '默认收藏'
    })
    setEditing(null)
    pushToast('书签已更新', 'success')
  }

  const handleImportHtml = async (e: React.ChangeEvent<HTMLInputElement>): Promise<void> => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    const html = await file.text()
    const res = await window.lucent.importBookmarksHtml(html)
    if (res.imported > 0) {
      pushToast(`成功导入 ${res.imported} 个书签（保留文件夹结构）`, 'success')
    } else {
      pushToast('未发现可导入的新书签（支持 Chrome / Edge / Firefox HTML 文件）', 'warn')
    }
  }

  const handleExportHtml = async (): Promise<void> => {
    const html = await window.lucent.exportBookmarksHtml()
    const blob = new Blob([html], { type: 'text/html;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `lucent-bookmarks-${new Date().toISOString().slice(0, 10)}.html`
    a.click()
    URL.revokeObjectURL(url)
    pushToast('已导出标准 Chrome 兼容 HTML 书签文件', 'success')
  }

  return (
    <div className="w-full h-full flex flex-col overflow-hidden select-text">
      <input
        ref={htmlInputRef}
        type="file"
        accept=".html,.htm,text/html"
        onChange={(e) => void handleImportHtml(e)}
        className="hidden"
      />

      {/* Header */}
      <div className="px-8 py-5 border-b border-[var(--border-hairline)] flex flex-wrap items-center justify-between gap-4 shrink-0">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-[var(--bg-subtle)] flex items-center justify-center text-[var(--text-primary)]">
            <Bookmark className="w-4.5 h-4.5" />
          </div>
          <div>
            <h1 className="text-[17px] font-semibold text-[var(--text-primary)]">书签管理</h1>
            <p className="text-[11.5px] text-[var(--text-muted)]">
              共收藏 {bookmarks.length} 个网页 · {folders.length} 个文件夹 · Ctrl+Shift+B 切换常驻书签栏
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <div className="h-9 w-[220px] px-3 rounded-full bg-[var(--bg-subtle)] border border-[var(--border-hairline)] flex items-center gap-2">
            <Search className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" />
            <input
              type="text"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value)
                setVisibleLimit(80)
              }}
              placeholder="搜索书签或文件夹..."
              className="flex-1 bg-transparent text-[12px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none min-w-0"
            />
          </div>

          <button
            type="button"
            onClick={() => void window.lucent.toggleBookmarksBar()}
            className={`h-9 px-3 rounded-full border text-[12px] flex items-center gap-1.5 cursor-pointer transition ${
              showBookmarksBar
                ? 'bg-[var(--tint-soft)] border-[var(--tint-border)] text-[var(--tint)] font-medium'
                : 'bg-[var(--bg-subtle)] hover:bg-[var(--bg-hover)] border-[var(--border-hairline)] text-[var(--text-primary)]'
            }`}
          >
            <LayoutTemplate className="w-3.5 h-3.5" />
            <span>{showBookmarksBar ? '书签栏已开启' : '显示书签栏'}</span>
          </button>

          <button
            type="button"
            onClick={() => htmlInputRef.current?.click()}
            title="从 Chrome / Edge / Firefox 导入 HTML 书签"
            className="h-9 px-3 rounded-full bg-[var(--bg-subtle)] hover:bg-[var(--bg-hover)] border border-[var(--border-hairline)] text-[12px] text-[var(--text-primary)] flex items-center gap-1.5 cursor-pointer transition"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>导入 HTML</span>
          </button>

          {bookmarks.length > 0 && (
            <button
              type="button"
              onClick={() => void handleExportHtml()}
              title="导出 Chrome 标准书签 HTML 文件"
              className="h-9 px-3 rounded-full bg-[var(--bg-subtle)] hover:bg-[var(--bg-hover)] border border-[var(--border-hairline)] text-[12px] text-[var(--text-primary)] flex items-center gap-1.5 cursor-pointer transition"
            >
              <Download className="w-3.5 h-3.5" />
              <span>导出</span>
            </button>
          )}

          <motion.button
            whileTap={{ scale: 0.95 }}
            onClick={() => setAdding((v) => !v)}
            className="h-9 px-3.5 rounded-full lucent-cta text-[12px] font-medium flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>添加书签</span>
          </motion.button>
        </div>
      </div>

      {/* Folder Filter Pills */}
      <div className="px-8 py-3 border-b border-[var(--border-hairline)] bg-[var(--bg-subtle)]/35 flex items-center gap-1.5 overflow-x-auto no-scrollbar shrink-0">
        <button
          type="button"
          onClick={() => {
            setActiveFolder('全部')
            setVisibleLimit(80)
          }}
          className={`h-7 px-3 rounded-full text-[11.5px] font-medium transition cursor-pointer shrink-0 ${
            activeFolder === '全部'
              ? 'lucent-cta'
              : 'bg-[var(--bg-active)]/75 text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
          }`}
        >
          全部 ({bookmarks.length})
        </button>
        {folders.map((f) => (
          <button
            key={f.name}
            type="button"
            onClick={() => {
              setActiveFolder(f.name)
              setVisibleLimit(80)
            }}
            className={`h-7 px-3 rounded-full text-[11.5px] font-medium flex items-center gap-1.5 transition cursor-pointer shrink-0 ${
              activeFolder === f.name
                ? 'lucent-cta'
                : 'bg-[var(--bg-active)]/75 text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Folder className="w-3 h-3" />
            <span>
              {f.name} ({f.count})
            </span>
          </button>
        ))}
      </div>

      {/* Inline Add Bookmark Form */}
      {adding && (
        <form
          onSubmit={(e) => void handleAdd(e)}
          className="px-8 py-3.5 border-b border-[var(--border-hairline)] bg-[var(--bg-subtle)] flex flex-wrap items-center gap-2.5"
        >
          <input
            type="text"
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            placeholder="标题（可选）"
            className="w-[180px] h-9 px-3 rounded-xl bg-[var(--bg-active)] border border-[var(--border-hairline)] text-[12.5px] text-[var(--text-primary)] focus:outline-none"
          />
          <input
            type="text"
            value={newUrl}
            onChange={(e) => setNewUrl(e.target.value)}
            placeholder="网址，如 https://github.com"
            className="flex-1 min-w-[220px] h-9 px-3 rounded-xl bg-[var(--bg-active)] border border-[var(--border-hairline)] text-[12.5px] text-[var(--text-primary)] focus:outline-none"
          />
          <input
            type="text"
            value={newFolder}
            onChange={(e) => setNewFolder(e.target.value)}
            placeholder="文件夹名（如 工作）"
            className="w-[150px] h-9 px-3 rounded-xl bg-[var(--bg-active)] border border-[var(--border-hairline)] text-[12.5px] text-[var(--text-primary)] focus:outline-none"
          />
          <button
            type="submit"
            className="h-9 px-4 rounded-xl lucent-cta text-[12px] font-medium cursor-pointer"
          >
            保存
          </button>
          <button
            type="button"
            onClick={() => setAdding(false)}
            className="h-9 px-3 rounded-xl bg-[var(--bg-hover)] text-[12px] text-[var(--text-secondary)] cursor-pointer"
          >
            取消
          </button>
        </form>
      )}

      {/* Inline Edit Bookmark Bar */}
      {editing && (
        <form
          onSubmit={(e) => void handleSaveEdit(e)}
          className="px-8 py-3 border-b border-[var(--tint-border)] bg-[var(--tint-soft)] flex flex-wrap items-center gap-2.5"
        >
          <span className="text-[11.5px] font-semibold text-[var(--tint)]">编辑书签</span>
          <input
            type="text"
            value={editTitle}
            onChange={(e) => setEditTitle(e.target.value)}
            className="w-[180px] h-8 px-2.5 rounded-lg bg-[var(--bg-active)] border border-[var(--border-hairline)] text-[12px] text-[var(--text-primary)] focus:outline-none"
          />
          <input
            type="text"
            value={editUrl}
            onChange={(e) => setEditUrl(e.target.value)}
            className="flex-1 min-w-[200px] h-8 px-2.5 rounded-lg bg-[var(--bg-active)] border border-[var(--border-hairline)] text-[12px] text-[var(--text-primary)] focus:outline-none"
          />
          <input
            type="text"
            value={editFolder}
            onChange={(e) => setEditFolder(e.target.value)}
            placeholder="文件夹"
            className="w-[140px] h-8 px-2.5 rounded-lg bg-[var(--bg-active)] border border-[var(--border-hairline)] text-[12px] text-[var(--text-primary)] focus:outline-none"
          />
          <button
            type="submit"
            className="h-8 px-3 rounded-lg lucent-cta text-[11.5px] font-medium flex items-center gap-1 cursor-pointer"
          >
            <Check className="w-3 h-3" />
            <span>更新</span>
          </button>
          <button
            type="button"
            onClick={() => setEditing(null)}
            className="w-7 h-7 rounded-full hover:bg-black/10 flex items-center justify-center text-[var(--text-muted)] cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </form>
      )}

      {/* Bookmarks Grid */}
      <div className="flex-1 overflow-y-auto px-8 py-6">
        {filtered.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center text-[var(--text-muted)]">
            <Bookmark className="w-10 h-10 opacity-30 mb-3" />
            <div className="text-[14px] font-medium text-[var(--text-secondary)]">
              {query ? '未找到匹配的书签' : '还没有收藏任何书签'}
            </div>
            <div className="text-[12px] mt-1">
              按 Ctrl+D 快速收藏，或点击上方「导入 HTML」一键迁移 Chrome / Edge 收藏夹
            </div>
          </div>
        ) : (
          <div className="max-w-[960px] mx-auto space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {filtered.slice(0, visibleLimit).map((item, idx) => (
                <GlassCard
                  key={item.id}
                  delay={Math.min(idx * 0.01, 0.12)}
                  data-warm-url={item.url}
                  onClick={() => void window.lucent.createTab(item.url, true)}
                  className="p-3.5"
                >
                  <div className="group flex items-start gap-3">
                    <div className="w-9 h-9 rounded-xl bg-[var(--bg-subtle)] flex items-center justify-center shrink-0">
                      {item.favicon ? (
                        <img src={item.favicon} alt="" className="w-4.5 h-4.5 rounded-sm" />
                      ) : (
                        <Globe className="w-4.5 h-4.5 text-[var(--text-muted)]" />
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="text-[13.5px] font-semibold text-[var(--text-primary)] truncate">
                          {item.title}
                        </span>
                        <span className="px-1.5 py-0.2 rounded-full bg-[var(--bg-subtle)] text-[9.5px] text-[var(--text-muted)] shrink-0">
                          {item.folder || '默认收藏'}
                        </span>
                      </div>
                      <div className="text-[11px] text-[var(--text-muted)] truncate mt-0.5">
                        {item.url}
                      </div>
                    </div>
                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        onClick={(e) => {
                          e.stopPropagation()
                          setEditing(item)
                          setEditTitle(item.title)
                          setEditUrl(item.url)
                          setEditFolder(item.folder || '默认收藏')
                        }}
                        title="编辑书签与所属文件夹"
                        className="p-1.5 rounded-full hover:bg-[var(--bg-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)] opacity-0 group-hover:opacity-100 transition cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={(e) => {
                          e.stopPropagation()
                          void navigator.clipboard.writeText(item.url)
                          pushToast('书签网址已复制', 'success')
                        }}
                        title="复制网址"
                        className="p-1.5 rounded-full hover:bg-[var(--bg-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)] opacity-0 group-hover:opacity-100 transition cursor-pointer"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={(e) => {
                          e.stopPropagation()
                          void window.lucent.removeBookmark(item.id)
                        }}
                        title="移除书签"
                        className="p-1.5 rounded-full hover:bg-rose-500/15 text-[var(--text-muted)] hover:text-rose-500 opacity-0 group-hover:opacity-100 transition cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                      <ExternalLink className="w-3.5 h-3.5 text-[var(--text-muted)] ml-0.5" />
                    </div>
                  </div>
                </GlassCard>
              ))}
            </div>

            {filtered.length > visibleLimit && (
              <div className="flex justify-center pt-2 pb-6">
                <button
                  type="button"
                  onClick={() => setVisibleLimit((n) => n + 120)}
                  className="h-9 px-5 rounded-full bg-[var(--bg-active)] hover:bg-[var(--bg-hover)] border border-[var(--border-hairline)] text-[12px] font-medium text-[var(--text-primary)] cursor-pointer transition"
                >
                  加载更多书签（已显示 {visibleLimit} / {filtered.length}）
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
