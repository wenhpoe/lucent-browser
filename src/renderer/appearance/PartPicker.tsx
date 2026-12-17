import React from 'react'
import { ArrowLeft, ChevronDown, Layers, RotateCcw } from 'lucide-react'
import { choices, parts, withChoice, type Overrides, type Part } from '@shared/glass'


export function PartLink({ open, count, paused }: {
  open: () => void
  count: number
  paused: boolean
}) {
  return (
    <button type="button" onClick={open} disabled={paused}
      className="part-link flex items-center w-full mt-3 py-2 px-3 rounded-xl well gap-2">
      <Layers size={15} />
      <span className="label">组件材质</span>
      <span className="ml-auto hint">
        {paused ? '不透明模式下已暂停' : count ? count + ' 项已单独设置' : '全部跟随全局'}
      </span>
      {!paused && <span className="-rotate-90"><ChevronDown size={14} /></span>}
    </button>
  )
}

interface PickerProps {
  selected: Overrides
  change: (next: Overrides) => void
  back: () => void
  globalLabel: string
}

function FinishRow({ part, name, selected, change }: Pick<PickerProps, 'selected' | 'change'> & {
  part: Part
  name: string
}) {
  const id = React.useId()
  const active = selected[part] ?? 'auto'
  return (
    <div className="finish-row hover:bg-[var(--subtle)] rounded-lg" role="radiogroup" aria-label={name}>
      <span className={active === 'auto' ? 'faint' : 'font-semibold'}>{name}</span>
      {choices.map(([key, label]) => (
        <label key={key} title={name + ' · ' + label} className="finish-cell">
          <input type="radio" name={id} value={key} aria-label={label}
            checked={active === key} onChange={() => change(withChoice(selected, part, key))} />
        </label>
      ))}
    </div>
  )
}

export function PartPicker({ selected, change, back, globalLabel }: PickerProps) {
  const count = Object.keys(selected).length
  return (
    <div className="flex min-h-0 flex-col px-4 pb-2">
      <div className="flex items-center gap-2 shrink-0">
        <button type="button" className="flex items-center justify-center size-7 rounded-full well"
          aria-label="返回全局材质" title="返回全局材质" onClick={back}>
          <ArrowLeft size={15} />
        </button>
        <h3 className="font-semibold text-sm">组件材质</h3>
        <button type="button" className="ml-auto text-xs flex items-center gap-1.5 py-1.5 px-2 rounded-lg well"
          onClick={() => change({})} disabled={!count}>
          <RotateCcw size={13} />全部跟随全局
        </button>
      </div>
      <p className="hint mt-2 mb-3 shrink-0" aria-live="polite">
        全局使用{globalLabel}，{count ? count + ' 项已单独设置。' : '全部组件跟随全局。'}
      </p>
      <div className="finish-row well rounded-xl shrink-0 text-xs font-medium">
        <span>组件</span>
        {choices.map(([key, label]) => <span className="text-center" key={key}>{label}</span>)}
      </div>
      <div className="scroller overflow-y-auto min-h-0 pt-1">
        {parts.map(([part, name]) => (
          <FinishRow key={part} part={part} name={name} selected={selected} change={change} />
        ))}
      </div>
      <p className="hint mt-2 pb-1 shrink-0">切换全局纹理时，单独设置的组件保留原有质感。</p>
    </div>
  )
}
