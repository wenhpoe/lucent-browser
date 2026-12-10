import React, { useEffect, useState } from 'react'
import { Copy, ExternalLink, Image as ImageIcon, Link2, Plus, Trash2, Type, X } from 'lucide-react'
import type { DropShelfItem } from '@shared/types'

interface DropShelfDrawerProps {
  open: boolean
  onClose: () => void
  onToast: (msg: string, tone?: 'info' | 'success' | 'warn') => void
}

export function DropShelfDrawer({
  open,
  onClose,
  onToast
}: DropShelfDrawerProps): React.JSX.Element | null {
  const [items, setItems] = useState<DropShelfItem[]>([])
  const [dragOver, setDragOver] = useState(false)
  const [manualText, setManualText] = useState('')

  useEffect(() => {
    void window.lucent.shelfList().then(setItems)
    return window.lucent.onShelfUpdated(setItems)
  }, [])

  if (!open) return null

  const handleDrop = async (e: React.DragEvent<HTMLElement>): Promise<void> => {
    e.preventDefault()
    setDragOver(false)

    // 1. Dropped image file
    const file = e.dataTransfer.files?.[0]
    if (file && file.type.startsWith('image/')) {
      const reader = new FileReader()
      reader.onload = async () => {
        if (typeof reader.result === 'string') {
          await window.lucent.shelfAdd({
            kind: 'image',
            content: reader.result,
            title: file.name || '拖入图片'
          })
          onToast('图片已暂存到磁吸箱', 'success')
        }
      }
      reader.readAsDataURL(file)
      return
    }

    // 2. Dropped URL or text from any webpage
    const uri = e.dataTransfer.getData('text/uri-list') || ''
    const plain = e.dataTransfer.getData('text/plain') || ''
    const content = (uri || plain).trim()
    if (!content) return
    const isUrl = /^https?:\/\/\S+$/i.test(content)
    await window.lucent.shelfAdd({
      kind: isUrl ? 'url' : 'text',
      content,
      title: isUrl ? content.replace(/^https?:\/\/(www\.)?/i, '').slice(0, 38) : content.slice(0, 38)
    })
    onToast('内容已暂存到磁吸箱', 'success')
  }

  const addManual = async (): Promise<void> => {
    const val = manualText.trim()
    if (!val) return
    const isUrl = /^https?:\/\/\S+$/i.test(val)
    await window.lucent.shelfAdd({
      kind: isUrl ? 'url' : 'text',
      content: val,
      title: val.slice(0, 38)
    })
    setManualText('')
  }

  return (
    <aside
      onDragOver={(e) => {
        e.preventDefault()
        setDragOver(true)
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(e) => void handleDrop(e)}
      className={`w-[280px] h-full rounded-[22px] liquid-glass-sheet flex flex-col shrink-0 overflow-hidden transition border ${
        dragOver ? 'border-[var(--tint)] ring-2 ring-[var(--tint)]/40' : 'border-[var(--border-hairline)]'
      }`}
    >
      <div className="px-3.5 py-2.5 border-b border-[var(--border-hairline)] flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="text-[13px] font-semibold text-[var(--text-primary)]">
            磁吸暂存箱 · 剪贴板
          </div>
          <div className="text-[10.5px] text-[var(--text-muted)]">
            拖入网页文字/链接/图片，随时拖出使用
          </div>
        </div>
        <div className="flex items-center gap-1">
          {items.length > 0 && (
            <button
              type="button"
              onClick={() => void window.lucent.shelfClear(false)}
              title="清空暂存箱"
              className="w-7 h-7 rounded-full hover:bg-rose-500/15 text-[var(--text-muted)] hover:text-rose-500 flex items-center justify-center cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="w-7 h-7 rounded-full hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] flex items-center justify-center cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Quick Drop & Add Zone */}
      <div className="p-2.5 border-b border-[var(--border-hairline)] space-y-2 bg-[var(--bg-subtle)]/50">
        <div
          className={`px-3 py-2.5 rounded-xl border border-dashed text-center text-[11px] transition ${
            dragOver
              ? 'border-[var(--tint)] bg-[var(--tint-soft)] text-[var(--tint)] font-medium'
              : 'border-[var(--border-hairline)] text-[var(--text-muted)]'
          }`}
        >
          {dragOver ? '松开鼠标即可暂存到这里' : '把左侧网页上的文字、链接或图片拖到这里'}
        </div>
        <div className="flex gap-1.5">
          <input
            value={manualText}
            onChange={(e) => setManualText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void addManual()
            }}
            placeholder="或直接输入暂存备忘..."
            className="flex-1 h-7 px-2.5 rounded-lg bg-[var(--bg-active)] border border-[var(--border-hairline)] text-[11.5px] text-[var(--text-primary)] outline-none"
          />
          <button
            type="button"
            onClick={() => void addManual()}
            className="h-7 px-2.5 rounded-lg lucent-cta text-[11px] font-medium flex items-center cursor-pointer"
          >
            <Plus className="w-3 h-3" />
          </button>
        </div>
      </div>

      {/* Items Feed (Every card is draggable back out to webpages!) */}
      <div className="flex-1 overflow-y-auto p-2.5 space-y-2">
        {items.length === 0 ? (
          <div className="py-12 text-center text-[11.5px] text-[var(--text-muted)]">
            复制任意文字或拖入网页素材，都会自动沉淀在这里
          </div>
        ) : (
          items.map((item) => (
            <div
              key={item.id}
              draggable
              onDragStart={(e) => {
                e.dataTransfer.setData('text/plain', item.content)
                if (item.kind === 'url') e.dataTransfer.setData('text/uri-list', item.content)
              }}
              className="group p-2.5 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] hover:border-[var(--tint-border)] space-y-1.5 cursor-grab active:cursor-grabbing transition"
            >
              <div className="flex items-center justify-between gap-1.5">
                <span className="inline-flex items-center gap-1 text-[10px] font-medium text-[var(--tint)]">
                  {item.kind === 'image' ? (
                    <ImageIcon className="w-3 h-3" />
                  ) : item.kind === 'url' ? (
                    <Link2 className="w-3 h-3" />
                  ) : (
                    <Type className="w-3 h-3" />
                  )}
                  <span>{item.fromClipboard ? '剪贴板' : '暂存'}</span>
                </span>
                <div className="flex items-center gap-0.5 opacity-80 group-hover:opacity-100">
                  {item.kind === 'url' && (
                    <button
                      type="button"
                      onClick={() => void window.lucent.createTab(item.content, true)}
                      title="新标签打开"
                      className="w-6 h-6 rounded-full hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] flex items-center justify-center cursor-pointer"
                    >
                      <ExternalLink className="w-3 h-3" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void window.lucent.shelfCopy(item.id)}
                    title="复制"
                    className="w-6 h-6 rounded-full hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] flex items-center justify-center cursor-pointer"
                  >
                    <Copy className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void window.lucent.shelfRemove(item.id)}
                    title="删除"
                    className="w-6 h-6 rounded-full hover:bg-rose-500/15 text-[var(--text-muted)] hover:text-rose-500 flex items-center justify-center cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              </div>

              {item.kind === 'image' ? (
                <img
                  src={item.content}
                  alt={item.title || ''}
                  className="w-full max-h-[120px] object-cover rounded-lg border border-[var(--border-hairline)]"
                />
              ) : (
                <div className="text-[11.5px] text-[var(--text-primary)] line-clamp-3 break-words leading-snug">
                  {item.content}
                </div>
              )}
            </div>
          ))
        )}
      </div>
    </aside>
  )
}
