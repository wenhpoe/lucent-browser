import React, { useCallback, useEffect, useState } from 'react'
import { motion } from 'framer-motion'
import { ExternalLink, FolderOpen, Plus, Puzzle, Trash2 } from 'lucide-react'
import type { ChromeExtensionInfo } from '@shared/types'
import { GlassCard } from '@renderer/components/GlassCard'
import { useBrowserStore } from '@renderer/store/use-browser-store'

/**
 * #10 Chrome Extensions Manager (lucent://extensions)
 * Supports loading unpacked Chromium extensions via Electron session.loadExtension.
 */
export function ExtensionsPage(): React.JSX.Element {
  const pushToast = useBrowserStore((s) => s.pushToast)
  const [items, setItems] = useState<ChromeExtensionInfo[]>([])
  const [loading, setLoading] = useState(false)
  const [query, setQuery] = useState('')
  const filtered = items.filter(ext => [ext.name, ext.path, ext.description, ext.loadError].join(' ')
    .toLowerCase().includes(query.trim().toLowerCase()))

  const refresh = useCallback(async () => {
    const list = await window.lucent.extensionsList()
    setItems(list)
  }, [])

  useEffect(() => {
    void refresh()
    const unsub = window.lucent.onExtensionsUpdated((next) => setItems(next))
    return unsub
  }, [refresh])

  const handleLoadUnpacked = async (): Promise<void> => {
    setLoading(true)
    try {
      const res = await window.lucent.extensionsInstallDialog()
      if (res.ok) {
        await refresh()
      }
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="w-full h-full flex flex-col overflow-hidden select-text">
      {/* Header */}
      <div className="px-8 py-5 border-b border-[var(--border-hairline)] flex flex-wrap items-center justify-between gap-4 shrink-0">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-[var(--tint-soft)] text-[var(--tint)] flex items-center justify-center">
            <Puzzle className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-[17px] font-semibold text-[var(--text-primary)]">
              Chrome 扩展程序
            </h1>
            <p className="text-[11.5px] text-[var(--text-muted)] mt-0.5">
              已安装 {items.length} 个扩展 · 支持直接加载解压后的 Chromium / Chrome 扩展目录（含 manifest.json）
            </p>
          </div>
        </div>

        <motion.button
          whileTap={{ scale: 0.95 }}
          disabled={loading}
          onClick={() => void handleLoadUnpacked()}
          className="h-9 px-4 rounded-full lucent-cta text-[12px] font-medium flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>加载已解压的扩展程序</span>
        </motion.button>
      </div>

      {/* Info Banner */}
      <div className="px-8 pt-5 shrink-0">
        <div className="max-w-[960px] mx-auto px-4 py-3 rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] text-[11.5px] text-[var(--text-secondary)] leading-relaxed flex items-center gap-3">
          <FolderOpen className="w-4 h-4 text-[var(--tint)] shrink-0" />
          <span>
            提示：将任意 Chrome 扩展的 <code className="px-1 rounded bg-[var(--code-bg)]">.crx</code> 或源码解压成文件夹（包含{' '}
            <code className="px-1 rounded bg-[var(--code-bg)]">manifest.json</code>），点击右上角按钮选择该目录即可实时生效，无需重启浏览器。
          </span>
        </div>
      </div>

      <input className="mx-8 mt-3 rounded-xl px-3 py-2 bg-[var(--bg-subtle)] text-sm" value={query}
        onChange={event => setQuery(event.target.value)} placeholder="搜索扩展、目录或错误" />
      <div className="flex-1 overflow-y-auto px-8 py-5">
        {filtered.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center text-[var(--text-muted)] py-12">
            <Puzzle className="w-11 h-11 opacity-25 mb-3" />
            <div className="text-[14.5px] font-medium text-[var(--text-secondary)]">
              {query ? '没有匹配的扩展' : '还没有安装任何 Chrome 扩展'}
            </div>
            <div className="text-[12px] mt-1 max-w-[380px]">
              点击右上角「加载已解压的扩展程序」即可挂载翻译、脚本、页面增强等 Chromium 扩展。
            </div>
          </div>
        ) : (
          <div className="max-w-[960px] mx-auto grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {filtered.map((ext, idx) => (
              <GlassCard key={ext.path} delay={Math.min(idx * 0.03, 0.2)} className="p-4 space-y-3">
                {ext.loadError && <div role="alert" className="text-rose-500 text-xs break-all">{ext.loadError} · {ext.path}</div>}
                <div className="flex items-start gap-3">
                  <div className="w-11 h-11 rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] flex items-center justify-center shrink-0 overflow-hidden">
                    {ext.iconDataUrl ? (
                      <img src={ext.iconDataUrl} alt="" className="w-7 h-7 object-contain" />
                    ) : (
                      <Puzzle className="w-5 h-5 text-[var(--tint)]" />
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-[14px] font-semibold text-[var(--text-primary)] truncate">
                        {ext.name}
                      </span>
                      <span className="px-1.5 py-0.5 rounded-full bg-[var(--bg-subtle)] text-[10px] font-mono text-[var(--text-muted)] shrink-0">
                        v{ext.version}
                      </span>
                    </div>
                    <div className="text-[11.5px] text-[var(--text-secondary)] line-clamp-2 mt-0.5">
                      {ext.description || '已加载的 Chromium 扩展程序'}
                    </div>
                    <div className="text-[10.5px] text-[var(--text-muted)] font-mono truncate mt-1">
                      ID: {ext.id}
                    </div>
                  </div>
                </div>

                <div className="pt-2.5 border-t border-[var(--border-hairline)] flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    {ext.popupPath && ext.enabled && (
                      <button
                        type="button"
                        onClick={() => void window.lucent.extensionsOpenPopup(ext.id)}
                        className="h-7 px-2.5 rounded-full bg-[var(--tint-soft)] text-[var(--tint)] text-[11px] font-medium flex items-center gap-1 cursor-pointer hover:opacity-85"
                      >
                        <ExternalLink className="w-3 h-3" />
                        <span>打开弹窗</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        void window.lucent.extensionsRemove(ext.id).then((list) => {
                          setItems(list)
                          pushToast(`已移除扩展「${ext.name}」`, 'info')
                        })
                      }}
                      className="h-7 px-2.5 rounded-full bg-rose-500/10 hover:bg-rose-500/20 text-rose-500 text-[11px] font-medium flex items-center gap-1 cursor-pointer transition"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>移除</span>
                    </button>
                  </div>

                  {/* Enable / Disable Toggle */}
                  <button
                    type="button"
                    role="switch"
                    aria-checked={ext.enabled}
                    onClick={() =>
                      void window.lucent.extensionsToggle(ext.id, !ext.enabled).then((list) => {
                        setItems(list)
                        const failure = list.find(row => row.path === ext.path)?.loadError
                        if (failure) return pushToast(failure, 'warn')
                        pushToast(
                          !ext.enabled ? `已启用「${ext.name}」` : `已停用「${ext.name}」`,
                          'info'
                        )
                      })
                    }
                    className={`w-10 h-5.5 rounded-full p-0.5 transition cursor-pointer ${
                      ext.enabled ? 'bg-[var(--tint)]' : 'bg-[var(--bg-hover)]'
                    }`}
                  >
                    <div
                      className={`w-4.5 h-4.5 rounded-full bg-white shadow transition-transform ${
                        ext.enabled ? 'translate-x-[18px]' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>
              </GlassCard>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
