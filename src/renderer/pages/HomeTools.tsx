import React, { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { ArrowUpRight, CalendarDays, Check, CloudSun, History, ListChecks, X } from 'lucide-react'
import { useBrowserStore } from '../store/use-browser-store'
import type { UiCustomizationSettings } from '@shared/types'

function localDate(date: Date) {
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()].map(v => String(v).padStart(2, '0')).join('-')
}

function subscribe(callback: () => void) {
  window.addEventListener('storage', callback)
  return () => window.removeEventListener('storage', callback)
}

function useLocal(key: string) {
  const value = useSyncExternalStore(subscribe, () => localStorage.getItem(key) ?? '')
  const save = (next: string) => {
    try {
      if (next) localStorage.setItem(key, next)
      else localStorage.removeItem(key)
      window.dispatchEvent(new Event('storage'))
      return true
    } catch {
      useBrowserStore.getState().pushToast('无法保存，请检查本地存储空间', 'warn')
      return false
    }
  }
  return [value, save] as const
}

function ContinueBrowsing() {
  const recent = useBrowserStore(({ browser }) => browser.tabs.reduce<typeof browser.tabs[number] | undefined>((best, tab) => {
    if (tab.isInternal || tab.pageCover || tab.loadStage === 'failed' || !/^https?:\/\//i.test(tab.url)) return best
    if (tab.spaceId !== browser.activeSpaceId || tab.containerId || tab.id === browser.activeTabId) return best
    return !best || (tab.lastActiveAt ?? 0) > (best.lastActiveAt ?? 0) ? tab : best
  }, undefined))
  if (!recent) return null
  return <button className="liquid-glass-strong home-chip" title={recent.title}
    onClick={() => void window.lucent.switchTab(recent.id)}>
    <History size={15} />继续浏览<strong className="truncate max-w-[220px]">{recent.title}</strong><ArrowUpRight size={14} />
  </button>
}

function Weather({ open, toggle }: { open: boolean; toggle: () => void }) {
  const [city, save] = useLocal('lucent.home.city')
  const [report, setReport] = useState('')
  useEffect(() => {
    setReport('')
    if (!city) return
    let disposed = false
    const refresh = async () => {
      const value = await window.lucent.cityWeather(city).catch(() => '天气暂不可用')
      if (!disposed) setReport(value)
    }
    void refresh()
    const timer = setInterval(refresh, 900_000)
    return () => {
      disposed = true
      clearInterval(timer)
    }
  }, [city])
  return <>
    <button className="home-chip liquid-glass-strong" onClick={toggle}><CloudSun size={15} />
      <span className="truncate">{city ? report || city : '设置城市'}</span>
    </button>
    {open && <form className="home-popover liquid-glass-strong" onSubmit={event => {
      event.preventDefault()
      const name = String(new FormData(event.currentTarget).get('city') ?? '').trim()
      if (save(name)) toggle()
    }}>
      <p>城市名将发送给 Open-Meteo 获取天气。清空后保存可停止查询。</p>
      <div className="flex gap-2 mt-2"><input name="city" defaultValue={city} placeholder="输入城市名" maxLength={48} />
        <button>保存</button></div>
    </form>}
  </>
}

function Planner({ agenda, open, toggle, now }: {
  agenda: boolean; open: boolean; toggle: () => void; now: Date
}) {
  const label = agenda ? '日程' : '待办'
  const [date, setDate] = useState('')
  const day = date || localDate(now)
  const [content, save] = useLocal(agenda ? 'lucent.home.agenda.' + day : 'lucent.home.tasks')
  const entries = content.split('\n').filter(Boolean)
  const Icon = agenda ? CalendarDays : ListChecks
  return <>
    <button className="home-chip liquid-glass-strong" onClick={toggle}>
      <Icon size={15} />{agenda && day === localDate(now) ? '今日' : ''}{label} {entries.length}
    </button>
    {open && <div className="home-popover liquid-glass-strong">
      {agenda && <input type="date" aria-label="日程日期" value={day} onChange={e => setDate(e.target.value)} />}
      <form className="flex gap-2 my-2" onSubmit={e => {
        e.preventDefault()
        const data = new FormData(e.currentTarget)
        const text = String(data.get('text') ?? '').trim()
        if (!text) return
        const next = [...entries, (agenda ? data.get('time') + ' ' : '') + text]
        if (agenda) next.sort()
        if (save(next.join('\n'))) e.currentTarget.reset()
      }}>
        {agenda && <input type="time" required name="time" aria-label="日程时间" defaultValue="09:00" />}
        <input name="text" maxLength={120} placeholder={'添加' + label} required />
        <button>添加</button>
      </form>
      {entries.map((text, i) => <div className="flex items-center justify-between py-1 gap-2" key={i}>
        <span className="break-all">{text}</span>
        <button aria-label={agenda ? '删除日程' : '完成待办'}
          onClick={() => save(entries.filter((_, j) => i !== j).join('\n'))}>
          {agenda ? <X size={15} /> : <Check size={15} />}
        </button>
      </div>)}
      <small className="text-[var(--text-muted)]">仅保存在本机</small>
    </div>}
  </>
}

export function HomeTools({ ui, hidden, now }: { ui: UiCustomizationSettings; hidden: boolean; now: Date }) {
  const [open, setOpen] = useState('')
  const root = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const outside = (e: PointerEvent) => { if (!root.current?.contains(e.target as Node)) setOpen('') }
    const escape = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen('') }
    window.addEventListener('pointerdown', outside)
    window.addEventListener('keydown', escape)
    return () => {
      window.removeEventListener('pointerdown', outside)
      window.removeEventListener('keydown', escape)
    }
  }, [open])
  const control = (key: string) => ({ open: open === key, toggle: () => setOpen(open === key ? '' : key) })
  return <div className="home-tools" hidden={hidden} ref={root}>
    {ui.continueBrowsing !== false && <ContinueBrowsing />}
    <div className="flex justify-center gap-2 max-w-full">
      {ui.weather && <Weather {...control('weather')} />}
      {ui.agenda && <Planner agenda now={now} {...control('agenda')} />}
      {ui.tasks && <Planner agenda={false} now={now} {...control('tasks')} />}
    </div>
  </div>
}
