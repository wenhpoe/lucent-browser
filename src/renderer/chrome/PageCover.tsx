import React, { useEffect, useState } from 'react'
import { CirclePause, Moon, RefreshCw, WifiOff } from 'lucide-react'
import type { TabInfo } from '@shared/types'

function Recovery({ tab }: { tab: TabInfo }) {
  const [image, setImage] = useState<string>()
  const [slow, setSlow] = useState(false)
  const pending = tab.pageCover === 'initial' || tab.pageCover === 'restore'
  const restore = tab.pageCover === 'restore'
  const error = tab.networkError
  useEffect(() => {
    if (!pending) return
    let cancelled = false
    const timer = setTimeout(() => setSlow(true), 1200)
    if (restore) void window.lucent.getTabThumbnail(tab.id).then(url => {
      if (!cancelled) setImage(url)
    }).catch(() => {
      if (!cancelled) setImage(undefined)
    })
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [pending, restore, tab.id])
  const title = pending ? restore ? '正在恢复「' + tab.title + '」' : '正在打开网页' :
    error === 'ERR_INTERNET_DISCONNECTED' ? '网络连接已断开' : error ? '暂时无法打开网页' : '已停止加载'
  const host = URL.canParse(tab.url) ? new URL(tab.url).hostname : ''
  const Icon = pending ? Moon : error ? WifiOff : CirclePause
  return <div className="page-cover absolute inset-0 grid place-items-center bg-[var(--bg-surface-solid)] text-[var(--text-primary)]">
    {image && <img alt="" className="absolute inset-0 size-full object-cover blur-[9px] opacity-[.18] pointer-events-none" src={image} />}
    {(!pending || slow || restore) && <section className="relative max-w-[90%] text-center" role="status">
      <Icon className="mx-auto mb-4" size={32} />
      <h2 className="text-[22px] font-semibold truncate">{title}</h2>
      <p className="text-sm text-[var(--text-secondary)] my-3 truncate">
        {image ? '当前显示上次浏览画面' : error ? '检查网络连接后，可以重新打开 ' + host : host}
      </p>
      <div className="flex items-center justify-center gap-3 mt-5 text-[13px]">
        <button className="rounded-full px-4 py-2 bg-[var(--bg-hover)] cursor-pointer"
          onClick={() => pending ? void window.lucent.stop(tab.id) : void window.lucent.createTab('lucent://newtab', true)}>
          {pending ? '停止加载' : '新标签页'}
        </button>
        {(!pending || slow) && <button className="lucent-cta flex items-center gap-2 rounded-full px-4 py-2 cursor-pointer"
          onClick={() => void window.lucent.reload(tab.id)}><RefreshCw size={14} />重新加载</button>}
      </div>
      {error && <p className="mt-5 text-xs text-[var(--text-muted)]">{error}</p>}
    </section>}
  </div>
}

export function PageCover({ tab }: { tab: TabInfo }) {
  return tab.pageCover ? <Recovery key={tab.id + tab.pageCover} tab={tab} /> : null
}
