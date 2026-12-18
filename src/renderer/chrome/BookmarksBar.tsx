import React, { useMemo, useState } from 'react'
import { Bookmark, Folder, Globe, Plus, Settings2, X } from 'lucide-react'
import { useBrowserStore } from '@renderer/store/use-browser-store'

/**
 * Zero-Box Minimalist 26px Bookmarks Strip (Ctrl+Shift+B).
 * Pure borderless text links resting directly on the anodized window chassis.
 */
export function BookmarksBar(): React.JSX.Element {
  const bookmarks = useBrowserStore((s) => s.bookmarks)
  const activeTabId = useBrowserStore((s) => s.browser.activeTabId)
  const cornerStyle = useBrowserStore((s) => s.settings.ui?.cornerStyle ?? 'pill')
  const [selectedFolder, setSelectedFolder] = useState<string>('全部')

  const folders = useMemo(() => {
    const set = new Set<string>()
    for (const bm of bookmarks) {
      set.add(bm.folder || '默认收藏')
    }
    return ['全部', ...Array.from(set)]
  }, [bookmarks])

  const visibleBookmarks = useMemo(() => {
    if (selectedFolder === '全部') return bookmarks.slice(0, 28)
    return bookmarks.filter((b) => (b.folder || '默认收藏') === selectedFolder).slice(0, 28)
  }, [bookmarks, selectedFolder])

  const openUrl = (url: string, newTab: boolean): void => {
    if (newTab || !activeTabId) {
      void window.lucent.createTab(url, true)
    } else {
      void window.lucent.navigate(activeTabId, url)
    }
  }

  return (
    <div className="h-[26px] w-full flex items-center select-none app-no-drag shrink-0">
      <div
        className={`w-full h-full px-2 ${cornerStyle === 'soft' ? 'rounded-[9px]' : 'rounded-full'} lucent-glass-whisper flex items-center gap-1.5 overflow-hidden`}
      >
      {/* Quiet Borderless Folder Tabs */}
      {folders.length > 2 && (
        <div className="flex items-center gap-1 pr-2 border-r border-[var(--glass-divider)]/60 shrink-0">
          {folders.slice(0, 5).map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setSelectedFolder(f)}
              className={`h-[20px] px-1.5 rounded-md text-[11px] flex items-center gap-1 transition cursor-pointer ${
                selectedFolder === f
                  ? 'text-[var(--text-primary)] font-semibold bg-[var(--bg-hover)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]/60'
              }`}
            >
              {f !== '全部' && <Folder className="w-2.5 h-2.5 opacity-70" />}
              <span className="max-w-[76px] truncate">{f}</span>
            </button>
          ))}
        </div>
      )}

      {/* Pure Borderless Horizontal Bookmarks */}
      <div
        onWheel={(e) => {
          if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
            e.currentTarget.scrollLeft += e.deltaY
          }
        }}
        className="flex-1 flex items-center gap-1 overflow-x-auto no-scrollbar min-w-0"
      >
        {visibleBookmarks.length === 0 ? (
          <div className="px-1 text-[11px] text-[var(--text-muted)] flex items-center gap-1.5">
            <Bookmark className="w-2.5 h-2.5 opacity-60" />
            <span>书签栏为空 · Ctrl+D 收藏当前网页</span>
          </div>
        ) : (
          visibleBookmarks.map((bm) => (
            <button
              key={bm.id}
              type="button"
              data-warm-url={bm.url}
              onClick={(e) => openUrl(bm.url, e.ctrlKey || e.metaKey)}
              onAuxClick={(e) => {
                if (e.button === 1) {
                  e.preventDefault()
                  openUrl(bm.url, true)
                }
              }}
              title={`${bm.title}\n${bm.url}（中键或 Ctrl+点击在新标签打开）`}
              className="h-[20px] px-1.5 rounded-md hover:bg-[var(--bg-hover)]/75 flex items-center gap-1.5 text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition cursor-pointer shrink-0 max-w-[162px]"
            >
              {bm.favicon ? (
                <img src={bm.favicon} alt="" className="w-3 h-3 rounded-xs shrink-0" />
              ) : (
                <Globe className="w-2.5 h-2.5 opacity-55 shrink-0" />
              )}
              <span className="truncate">{bm.title}</span>
            </button>
          ))
        )}
      </div>

      {/* Subtle Hover-Only Right Controls */}
      <div className="flex items-center gap-0.5 pl-1 shrink-0 opacity-60 hover:opacity-100 transition-opacity">
        <button
          type="button"
          onClick={() => void window.lucent.toggleBookmark()}
          title="收藏当前网页 (Ctrl+D)"
          className="w-5 h-5 rounded-md hover:bg-[var(--bg-hover)] flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer transition"
        >
          <Plus className="w-2.5 h-2.5" />
        </button>
        <button
          type="button"
          onClick={() => void window.lucent.createTab('lucent://bookmarks', true)}
          title="书签管理器"
          className="w-5 h-5 rounded-md hover:bg-[var(--bg-hover)] flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer transition"
        >
          <Settings2 className="w-2.5 h-2.5" />
        </button>
        <button
          type="button"
          onClick={() => void window.lucent.toggleBookmarksBar()}
          title="隐藏书签栏 (Ctrl+Shift+B)"
          className="w-5 h-5 rounded-md hover:bg-[var(--bg-hover)] flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer transition"
        >
          <X className="w-2.5 h-2.5" />
        </button>
      </div>
      </div>
    </div>
  )
}
