import React from 'react'
import { Bookmark, Check, ChevronDown, FolderOpen, X } from 'lucide-react'
import type { BookmarkItem } from '@shared/types'

interface EditorProps {
  bookmarks: BookmarkItem[]
  tab: Pick<BookmarkItem, 'url' | 'title'>
  bookmarkId?: string
}

export function BookmarkEditor({ bookmarks, tab, bookmarkId }: EditorProps) {
  const entry = bookmarks.find(item => bookmarkId ? item.id === bookmarkId : item.url === tab.url)
  const folders = Array.from(new Set(['默认收藏', ...bookmarks.map(item => item.folder || '默认收藏')]))
  const dismiss = () => window.lucentOverlay.dismiss()
  const [name, rename] = React.useState(entry?.title || tab.title || tab.url)
  const [folder, move] = React.useState(entry?.folder || folders[0])
  const [open, expand] = React.useState(false)
  return (
    <div className="bookmark-layer fixed inset-0" onMouseDown={e => {
      if (e.target === e.currentTarget) dismiss()
    }}>
    <form className="bookmark-editor glass floating liquid-glass-strong" data-part="popup"
      onKeyDown={e => {
        if (e.key !== 'Escape') return
        e.stopPropagation()
        if (open) expand(false)
        else dismiss()
      }}
      onSubmit={e => {
        e.preventDefault()
        if (name.trim()) window.lucentOverlay.triggerPopoverAction({
          type: 'bookmark-save', id: bookmarkId, url: tab.url, title: name.trim(), folder
        })
      }}>
      <div className="flex items-center gap-2.5 mb-5">
        <span className="seal"><Bookmark size={17} /></span>
        <h3 className="text-[16px] font-semibold">{entry ? '编辑收藏' : '添加收藏'}</h3>
        <button type="button" className="tool-key ml-auto" aria-label="关闭" onClick={dismiss}>
          <X />
        </button>
      </div>
      <label className="block label">名称
        <input className="entry block mt-2 w-full" data-part="inputs"
          value={name} autoFocus maxLength={256} onFocus={() => expand(false)} onChange={e => rename(e.target.value)} />
      </label>
      <div className="relative mt-4">
        <div className="label mb-2">文件夹</div>
        <button type="button" data-part="inputs" className="entry flex w-full items-center gap-2"
          aria-expanded={open} aria-label={'选择文件夹，' + folder} onClick={() => expand(!open)}>
          <FolderOpen size={16} /> <span className="truncate">{folder}</span>
          <span className="ml-auto"><ChevronDown size={14} /></span>
        </button>
        {open && (
          <div className="folder-menu glass floating max-h-36 overflow-auto" data-part="popup">
            {folders.map(title => <button key={title} type="button" onClick={() => { move(title); expand(false) }}>
              {title}{title === folder && <Check size={14} />}
            </button>)}
          </div>
        )}
      </div>
      <div className="flex gap-3 justify-end mt-6">
        <button type="button" className="push" data-part="buttons" onClick={dismiss}>取消</button>
        <button type="submit" className="push ink" disabled={!name.trim()}>
          <Check size={15} /> 保存
        </button>
      </div>
    </form>
    </div>
  )
}
