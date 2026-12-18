import React, { useState } from 'react'
import {
  Camera, Check, CheckCheck, CircleStop, Download, ExternalLink, FolderOpen, Hand,
  Lock, PackageOpen, Pause, Play, ShieldCheck, TriangleAlert, X
} from 'lucide-react'
import type { FileDecision, FileLocation, TaskFile } from '@shared/ai-files'
import { useBrowserStore } from '@renderer/store/use-browser-store'
import { fileSummary, fileTone, sizeLabel, stages, type FileEntry } from './file-view'

function PathRow({ label, path, detail, tone = 'normal' }: {
  label: string; path: string; detail?: string; tone?: string
}) {
  const Icon = tone === 'notice' ? Lock : FolderOpen
  return (
    <div className="file-panel rounded-xl p-2.5 bg-[var(--bg-subtle)]">
      <div className="flex items-center gap-1.5 text-[11px] text-[var(--text-secondary)]">
        <Icon className={'file-' + tone} size={13} />{label}
      </div>
      <p className={'mt-1 break-all leading-4 font-medium file-' + tone}>{path}</p>
      {detail && <p className="mt-1 text-[11px] leading-4 text-[var(--text-secondary)]">{detail}</p>}
    </div>
  )
}

function space(location: FileLocation) {
  return '内置卷 · ' + location.bus + ' · 可用 ' + sizeLabel(location.available)
}

function Progress({ file }: { file: TaskFile }) {
  const item = useBrowserStore(s => s.downloads.find(d => d.id === file.downloadId))
  if (file.stage !== 'saving') return null
  const ratio = item && item.totalBytes > 0 ? Math.min(100, 100 * item.receivedBytes / item.totalBytes) : null
  return (
    <div className="file-panel rounded-2xl p-3 space-y-2 bg-[var(--bg-subtle)]">
      <div className="flex gap-2 justify-between">
        <strong className="break-all">{file.filename}</strong>
        <span className="file-normal shrink-0">{item?.isPaused ? '已暂停' : '静默下载'}</span>
      </div>
      {item && <p>{sizeLabel(item.receivedBytes)} / {ratio === null ? '总大小未知' : sizeLabel(item.totalBytes) + ' · ' + Math.round(ratio) + '%'}</p>}
      <div role="progressbar" aria-label="文件下载进度" aria-valuenow={ratio ?? undefined}
        className="h-1.5 bg-[var(--bg-hover)] rounded-full overflow-hidden">
        {ratio !== null && <div className="h-full rounded-full bg-[var(--tint)]" style={{ width: ratio + '%' }} />}
      </div>
      <PathRow label="已选择下载目录" path={file.location.directory} detail={space(file.location)} />
    </div>
  )
}

function FileBody({ file }: { file: TaskFile }) {
  switch (file.stage) {
    case 'before': return <>
      <p>将根据卷类型和可用空间为本次任务创建独立目录。人工下载设置保持不变。</p>
      <div className="space-y-2">
        <PathRow label="推荐保存位置" path={file.location.directory} tone="success" detail={space(file.location)} />
        {file.fallback && <PathRow label="备用位置" path={file.fallback.directory} detail={space(file.fallback)} />}
        {window.lucent.platform === 'win32' && <PathRow label="已排除的位置" path="E 盘" tone="notice" detail="外接工作盘 · AI 禁止写入" />}
      </div>
      <div className="file-panel rounded-xl p-2.5">
        <strong className="flex gap-1.5 items-center"><ShieldCheck size={14} className="file-success" />本次路径检查</strong>
        <p className="mt-1.5 wrap-anywhere">文件来源为 {file.host}。保存前会重新检查目标位置。</p>
      </div>
    </>
    case 'saving': return <Progress file={file} />
    case 'pictures': return <>
      <div className="file-panel rounded-2xl p-3 bg-[var(--bg-subtle)]">
        交付目录<p className="mt-1 break-all font-semibold file-normal">{file.directory}</p>
        <div className="mt-3 grid grid-cols-2 gap-2">
          {file.names.map(name => <div key={name} className="file-panel rounded-xl bg-[var(--bg-active)] p-2">
            <div className="h-12 rounded-lg flex items-center justify-center bg-[var(--bg-subtle)]"><Camera size={18} /></div>
            <p className="mt-1.5 break-all font-medium">{name}</p>
          </div>)}
        </div>
      </div>
      <div><p className="flex gap-1.5 items-center file-success"><Check size={13} />{file.names.length} 张截图已保存</p>
        <p className="mt-1 text-[var(--text-secondary)]">仅保存本次要求交付的截图。</p></div>
    </>
    case 'saved': return <PathRow label="实际保存位置" path={file.path} detail={sizeLabel(file.bytes)} tone="success" />
    case 'blocked': return <div className="file-panel rounded-2xl p-3 space-y-2">
      <strong className="flex gap-2 items-center text-[13px]"><Lock size={16} className="file-notice" />
        {/^e:/i.test(file.requested) ? '没有写入 E 盘' : '已阻止写入'}
      </strong>
      <p>{file.reason}</p>
      <PathRow label="被拒绝的目标" path={file.requested} tone="notice" />
      {file.alternate && <PathRow label="安全替代位置" path={file.alternate} tone="success" detail="本次任务专用目录" />}
    </div>
    case 'takeover': return <div className="file-panel rounded-2xl p-3 space-y-2">
      <strong className="flex gap-2 items-center text-[13px]"><Hand size={16} className="file-notice" />需要人工操作</strong>
      <p>{file.reason}</p>
      {file.directory && <PathRow label="已准备的安装位置" path={file.directory} detail="交还后将重新核对结果" />}
    </div>
    default: return <SoftwareBody file={file} />
  }
}

function SoftwareBody({ file }: { file: TaskFile }) {
  if (!('product' in file)) return <p className="break-words">{fileSummary(file)}</p>
  const { product } = file
  const name = product.name + ' ' + product.version
  if (file.stage === 'verified') return (
    <div className="file-panel rounded-2xl p-3 bg-[var(--bg-subtle)] space-y-2">
      <strong className="flex items-center gap-2 text-[13px]"><CheckCheck size={17} className="file-success" />{name} 已安装</strong>
      <p>版本、发布者和实际安装目录已复查</p>
      <PathRow label="实际安装位置" path={product.directory} tone="success" />
      <p className="flex gap-1.5 items-center file-success"><ShieldCheck size={13} />
        {file.existing ? '已找到满足要求的版本' : '安装包完整性已验证 · ' + sizeLabel(file.bytes)}
      </p>
    </div>
  )
  return <>
    <div className="file-panel rounded-2xl p-3 bg-[var(--tint-soft)]">
      <strong className="flex items-center gap-2 text-[13px]"><PackageOpen size={16} className="file-normal" />
        {file.stage === 'permit' ? '准备安装' : '正在安装'}
      </strong>
      <dl className="mt-2 grid grid-cols-[74px_minmax(0,1fr)] gap-y-1 text-[11px]">
        {[['产品', name], ['发布者', product.publisher], ['来源', product.source],
          ['平台', product.platform], ['安装位置', product.directory]].map(([label, value]) => (
          <React.Fragment key={label}>
            <dt className="text-[var(--text-secondary)]">{label}</dt><dd className="break-all">{value}</dd>
          </React.Fragment>
        ))}
      </dl>
    </div>
    <div className="file-panel flex gap-2 rounded-xl p-2.5">
      <TriangleAlert className="file-notice shrink-0" size={15} />
      <p>安装会更改这台电脑上的文件。Lucent 不会代替你确认管理员权限，也不会自动重启电脑。</p>
    </div>
  </>
}

function Steps({ file }: { file: TaskFile }) {
  if (['failed', 'cancelled', 'interrupted', 'checking'].includes(file.stage)) return null
  const installation = 'product' in file || file.stage === 'takeover'
  const labels = installation ? ['检查安装状态', '选择安全目录', '下载并校验文件', '安装后验证']
    : ['检查存储位置', '选择安全目录', file.stage === 'pictures' ? '保存交付截图' : '保存文件', '核对保存结果']
  const index = ['pictures', 'saved', 'verified'].includes(file.stage) ? 4 : installation ? 3 : file.stage === 'saving' ? 2 : 1
  const waiting = ['blocked', 'takeover', 'permit', 'before'].includes(file.stage)
  return <ol className="space-y-1.5">
    {labels.map((label, n) => <li key={label} className="flex items-center gap-2 rounded-lg px-2 py-1.5 bg-[var(--bg-subtle)]">
      <span className="grid place-items-center size-4 rounded-full border border-[var(--border-hairline)] text-[11px]">
        {n < index ? <Check className="file-success" size={11} /> : n + 1}
      </span>
      <span className={n < index ? 'line-through text-[var(--text-secondary)]' : ''}>{label}</span>
      {n === index && <span className="ml-auto file-normal text-[11px]">{waiting ? '等待处理' : '进行中'}</span>}
    </li>)}
  </ol>
}

function Actions({ entry }: { entry: FileEntry }) {
  const { file, task } = entry
  const [busy, setBusy] = useState(false)
  const toast = useBrowserStore(s => s.pushToast)
  const download = useBrowserStore(s => s.downloads.find(d => d.id === file.downloadId))
  const api = window.lucent
  const run = async (operation: () => Promise<unknown>) => {
    if (busy) return
    setBusy(true)
    try {
      await operation()
    } catch (err) {
      toast(err instanceof Error ? err.message : '操作失败，请重试', 'warn')
    } finally {
      setBusy(false)
    }
  }
  const act = (action: FileDecision) => () => api.aiFileAction(task.id, file.id, action)
  const btn = (label: string, Icon: typeof Check, operation: () => Promise<unknown>, primary = false) => (
    <button type="button" disabled={busy} onClick={() => void run(operation)}
      className={'task-file-button' + (primary ? ' task-file-button-primary' : '')}><Icon size={13} />{label}</button>
  )
  if (file.stage === 'saving' && download?.state === 'progressing') return <div className="flex gap-2">
    {btn(download.isPaused ? '继续下载' : '暂停下载', download.isPaused ? Play : Pause, () => api.togglePauseDownload(download.id))}
    {btn('取消下载', X, () => api.cancelDownload(download.id))}
  </div>
  return <div className="grid grid-cols-2 gap-2 empty:hidden">
    {file.stage === 'before' && btn('开始下载', Download, act('start'), true)}
    {file.stage === 'permit' && btn('允许本次安装', Check, act('allow'), true)}
    {(file.stage === 'permit' || file.stage === 'before') && btn('拒绝', X, act('reject'))}
    {file.stage === 'blocked' && file.alternate && btn('改用安全位置', FolderOpen, act('alternate'), true)}
    {file.stage === 'blocked' && file.alternate && btn('交给我处理', Hand, act('manual'))}
    {file.stage === 'verified' && btn('打开软件', ExternalLink, act('launch'), true)}
    {['verified', 'pictures', 'saved'].includes(file.stage) && (
      <div className={file.stage === 'verified' ? 'contents' : 'col-span-2 flex justify-end'}>
        {btn(file.stage === 'pictures' ? '打开交付目录' : '打开目录', FolderOpen, act('folder'), file.stage !== 'verified')}
      </div>
    )}
    {file.stage === 'takeover' && btn(file.controlled ? '交还给 Agent' : '接管页面', Hand,
      () => api.agentControlAction(file.controlled ? 'handback' : 'takeover', task.spaceId), true)}
    {file.stage === 'takeover' && btn('终止任务', CircleStop, () => api.agentControlAction('stop', task.spaceId))}
  </div>
}

export function TaskFileResults({ entry }: { entry: FileEntry }) {
  const { file } = entry
  const tone = fileTone(file)
  const Icon = tone === 'success' ? CheckCheck : tone === 'normal' ? PackageOpen : TriangleAlert
  return (
    <article data-file-stage={file.stage} className="file-ui space-y-3 text-[11.5px] leading-[1.5]">
      <header className="flex gap-2 items-start">
        <span className={'size-8 shrink-0 rounded-xl bg-[var(--bg-subtle)] grid place-items-center file-' + tone}>
          <Icon size={16} />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex gap-2 items-center">
            <h2 className="font-semibold truncate text-[14px]" title={file.title}>{file.title}</h2>
            <span className={'shrink-0 rounded-full px-2 py-0.5 text-[11px] bg-[var(--bg-subtle)] file-' + tone}>{stages[file.stage][1]}</span>
          </div>
          <p className="text-[var(--text-secondary)] mt-1">AI 任务 · 本次操作独立记录</p>
        </div>
      </header>
      <FileBody file={file} />
      <Steps file={file} />
      <Actions key={file.id + file.stage} entry={entry} />
    </article>
  )
}
