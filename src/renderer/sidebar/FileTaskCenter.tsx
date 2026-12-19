import React from 'react'
import { GlassDropdown } from '@renderer/components/GlassDropdown'
import { useBrowserStore } from '@renderer/store/use-browser-store'
import { TaskFileResults } from './TaskFileResults'
import { fileEntries, fileSummary, fileTone, selectedEntry, stages } from './file-view'

export function FileTaskCenter({ children }: { children: React.ReactNode }) {
  const tasks = useBrowserStore(s => s.browser.aiTasks)
  const selected = useBrowserStore(s => s.selectedFileId)
  const select = useBrowserStore(s => s.selectFile)
  const entries = fileEntries(tasks)
  const current = selectedEntry(entries, selected)
  if (!current) return <>{children}</>
  const { task, file } = current
  const onDownloads = useBrowserStore(({ browser }) =>
    browser.tabs.find(t => t.id === browser.activeTabId)?.url.startsWith('lucent://downloads')
  )
  const [label, status, caption] = stages[file.stage]
  const category = file.stage === 'blocked' && /^e:/i.test(file.requested) ? 'E 盘拦截' : label
  const detailInPage = onDownloads
  const title = 'product' in file ? file.product.name + ' ' + file.product.version : file.title
  return (
    <section className="file-ui flex-1 min-h-0 overflow-y-auto p-3.5 space-y-3 text-[12px]">
      <header className="flex items-center justify-between gap-2 pb-1">
        <div className="min-w-0">
          <h2 className="font-semibold text-[14px]">AI 任务中心</h2>
          <p className="mt-1 text-[11.5px] text-[var(--text-secondary)]">{caption}</p>
        </div>
        {entries.length > 1 ? <GlassDropdown align="right" value={file.id} onChange={select}
          className="file-picker shrink-0" options={entries.map(({ file: row }) => ({
            value: row.id, label: row.stage === 'blocked' && /^e:/i.test(row.requested) ? 'E 盘拦截' : stages[row.stage][0],
            hint: row.title + ' · ' + fileSummary(row)
          }))} /> : <span className="task-file-button cursor-default!">{category}</span>}
      </header>
      <article className="border border-[var(--border-hairline)] rounded-2xl p-3 bg-[var(--bg-subtle)]"
        data-file-summary={file.stage} aria-live="polite">
        <div className="flex items-center gap-2">
          <span className={'size-2 rounded-full bg-current shrink-0 file-' + fileTone(file)} />
          <strong className="flex-1 min-w-0 truncate" title={title}>{title}</strong>
          <span className={'shrink-0 text-[11px] file-' + fileTone(file)}>{status}</span>
        </div>
        <p className="mt-2 text-[11.5px] leading-5 text-[var(--text-secondary)] wrap-anywhere">{fileSummary(file)}</p>
      </article>
      {!detailInPage && <TaskFileResults key={file.id} entry={current} />}
      <details className="file-history" open={tasks?.some(t => t.id !== task.id && t.state === 'waiting')}>
        <summary className="cursor-pointer text-[var(--text-secondary)] py-1">任务记录与工具</summary>
        {children}
      </details>
    </section>
  )
}
