import React from 'react'
import type { DownloadItemInfo } from '@shared/types'
import { motion } from 'framer-motion'
import {
  CheckCircle2,
  Download,
  File,
  FolderOpen,
  Pause,
  Play,
  Trash2,
  X,
  XCircle
} from 'lucide-react'
import { useBrowserStore } from '@renderer/store/use-browser-store'
import { TaskFileResults } from '../sidebar/TaskFileResults'
import { fileEntries, selectedEntry } from '../sidebar/file-view'

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB']
  let idx = 0
  let v = bytes
  while (v >= 1024 && idx < units.length - 1) {
    v /= 1024
    idx++
  }
  return `${v.toFixed(idx === 0 ? 0 : 1)} ${units[idx]}`
}

export function DownloadsPage(): React.JSX.Element {
  const downloads = useBrowserStore((s) => s.downloads)
  const setDownloads = useBrowserStore((s) => s.setDownloads)
  const pushToast = useBrowserStore((s) => s.pushToast)
  const tasks = useBrowserStore(s => s.browser.aiTasks)
  const selection = useBrowserStore(s => s.selectedFileId)
  const select = useBrowserStore(s => s.selectFile)
  const entries = fileEntries(tasks)
  const current = selectedEntry(entries, selection)
  const [query, setQuery] = React.useState('')
  const filtered = downloads.filter(item => [item.filename, item.url, item.savePath].join(' ').toLowerCase().includes(query.trim().toLowerCase()))
  const matches = (item: DownloadItemInfo) => current && item.id === current.file.downloadId && item.taskId === current.task.id
  const attached = filtered.find(matches)
  const byDownload = new Map(entries.filter(e => e.file.downloadId).reverse().map(e => [e.file.downloadId, e]))
  const rows = attached ? [attached, ...filtered.filter(item => item !== attached)] : filtered
  const list = React.useRef<HTMLDivElement>(null)
  React.useLayoutEffect(() => {
    if (list.current && selection) list.current.scrollTop = 0
  }, [selection])
  const expanded = current && <TaskFileResults key={current.file.id} entry={current} />
  React.useEffect(() => {
    const refresh = () => {
      const before = useBrowserStore.getState().downloads
      void window.lucent.listDownloads().then(items => {
        if (before === useBrowserStore.getState().downloads) setDownloads(items)
      }).catch(() => pushToast('无法读取下载记录', 'warn'))
    }
    refresh()
    window.addEventListener('focus', refresh)
    return () => window.removeEventListener('focus', refresh)
  }, [setDownloads, pushToast])

  const handleClearFinished = async (): Promise<void> => {
    const next = await window.lucent.clearFinishedDownloads()
    setDownloads(next)
    pushToast('已清理已完成下载记录', 'info')
  }

  return (
    <div className="downloads-page w-full h-full flex flex-col overflow-hidden select-text">
      {/* Header */}
      <div className="px-8 py-5 border-b border-[var(--border-hairline)] flex items-center justify-between gap-4 shrink-0">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-[var(--bg-subtle)] flex items-center justify-center text-[var(--text-primary)]">
            <Download className="w-4.5 h-4.5" />
          </div>
          <div>
            <h1 className="text-[17px] font-semibold text-[var(--text-primary)]">下载管理器</h1>
            <p className="text-[11.5px] text-[var(--text-muted)]">
              共 {downloads.length} 项记录 · 支持暂停、恢复与定位文件夹
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <motion.button
            whileTap={{ scale: 0.95 }}
            onClick={() => void window.lucent.openDownloadsDir()}
            className="h-9 px-3.5 rounded-full bg-[var(--bg-subtle)] hover:bg-[var(--bg-hover)] border border-[var(--border-hairline)] text-[12px] font-medium text-[var(--text-primary)] flex items-center gap-1.5 cursor-pointer transition"
          >
            <FolderOpen className="w-3.5 h-3.5" />
            <span>打开下载文件夹</span>
          </motion.button>
          {downloads.length > 0 && (
            <motion.button
              whileTap={{ scale: 0.95 }}
              onClick={() => void handleClearFinished()}
              className="h-9 px-3.5 rounded-full bg-[var(--bg-subtle)] hover:bg-rose-500/15 text-[12px] font-medium text-[var(--text-secondary)] hover:text-rose-500 flex items-center gap-1.5 cursor-pointer transition"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>清除已结束</span>
            </motion.button>
          )}
        </div>
      </div>

      <input type="search" aria-label="搜索下载" className="mx-8 mt-3 rounded-xl px-3 py-2 bg-[var(--bg-subtle)] text-sm" value={query}
        onChange={event => setQuery(event.target.value)} placeholder="搜索文件、目录或下载地址" />
      <div ref={list} className="flex-1 overflow-y-auto px-8 py-6">
        {expanded && !attached && <div className="file-panel max-w-[840px] mx-auto mb-2.5 rounded-2xl bg-[var(--bg-subtle)] p-4">
          {expanded}
        </div>}
        {filtered.length === 0 && expanded && !query ? null : filtered.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center text-[var(--text-muted)]">
            <Download className="w-10 h-10 opacity-30 mb-3" />
            <div className="text-[14px] font-medium text-[var(--text-secondary)]">{query ? '没有匹配的下载记录' : '暂无下载记录'}</div>
            <div className="text-[12px] mt-1">在网页点击下载文件或右键保存图片后，进度将显示在这里</div>
          </div>
        ) : (
          <div className="max-w-[840px] mx-auto space-y-2.5">
            {rows.map((item) => {
              const related = byDownload.get(item.id)
              const pct =
                item.totalBytes > 0
                  ? Math.min(100, Math.round((item.receivedBytes / item.totalBytes) * 100))
                  : item.state === 'completed'
                    ? 100
                    : 0

              return (
                <div
                  key={item.id}
                  className="p-4 rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)]"
                >
                  <div className="flex items-center gap-4">
                    <div className="w-10 h-10 rounded-xl bg-[var(--bg-active)] flex items-center justify-center text-[var(--text-primary)] shrink-0">
                      <File className="w-5 h-5" />
                    </div>

                    <div className="flex-1 min-w-0 space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="text-[13.5px] font-semibold text-[var(--text-primary)] truncate">
                          {item.filename}
                        </span>
                        {item.state === 'completed' && (
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                        )}
                        {(item.state === 'cancelled' || item.state === 'interrupted') && (
                          <XCircle className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                        )}
                      </div>

                      <div className="text-[11px] text-[var(--text-muted)] truncate">
                        {item.state === 'progressing'
                          ? `${formatBytes(item.receivedBytes)} / ${formatBytes(item.totalBytes)} (${pct}%)${item.isPaused ? ' · 已暂停' : ''}`
                          : item.state === 'completed'
                            ? `${formatBytes(item.totalBytes || item.receivedBytes)} · 已完成`
                            : item.state === 'cancelled'
                              ? '已取消'
                              : '下载已中断'}
                      </div>

                      {item.state === 'progressing' && (
                        <div className="h-1.5 w-full rounded-full bg-[var(--bg-hover)] overflow-hidden">
                          <div
                            style={{ width: `${pct}%` }}
                            className="h-full bg-[var(--tint)] rounded-full transition-all duration-200"
                          />
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {item.state === 'progressing' ? (
                        <>
                          <button
                            onClick={() => void window.lucent.togglePauseDownload(item.id)}
                            title={item.isPaused ? '继续下载' : '暂停下载'}
                            className="h-8 w-8 rounded-full bg-[var(--bg-active)] hover:bg-[var(--bg-hover)] flex items-center justify-center text-[var(--text-primary)] cursor-pointer"
                          >
                            {item.isPaused ? (
                              <Play className="w-3.5 h-3.5" />
                            ) : (
                              <Pause className="w-3.5 h-3.5" />
                            )}
                          </button>
                          <button
                            onClick={() => void window.lucent.cancelDownload(item.id)}
                            title="取消下载"
                            className="h-8 w-8 rounded-full bg-[var(--bg-active)] hover:bg-rose-500/20 flex items-center justify-center text-rose-500 cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </>
                      ) : item.missing ? <span className="text-xs text-rose-500">文件已移动或无法访问</span> : item.state === 'completed' && item.savePath ? (
                        <>
                          <button
                            onClick={() => void window.lucent.openDownloadedFile(item.savePath)}
                            className="h-8 px-3 rounded-full lucent-cta text-[11.5px] font-medium cursor-pointer"
                          >
                            打开文件
                          </button>
                          <button
                            onClick={() => void window.lucent.showDownloadInFolder(item.savePath)}
                            title="在文件夹中显示"
                            className="h-8 w-8 rounded-full bg-[var(--bg-active)] hover:bg-[var(--bg-hover)] flex items-center justify-center text-[var(--text-primary)] cursor-pointer"
                          >
                            <FolderOpen className="w-3.5 h-3.5" />
                          </button>
                        </>
                      ) : null}
                    </div>
                  </div>
                  {item === attached ? expanded : related && related.task.id === item.taskId && (
                    <button className="mt-2 text-[var(--tint)] text-[12px] cursor-pointer"
                      onClick={() => select(related.file.id)}>查看 AI 任务 · {related.file.title}</button>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
