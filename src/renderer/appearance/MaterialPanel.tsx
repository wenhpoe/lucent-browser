import React from 'react'
import { Check, Info, TriangleAlert, Tv } from 'lucide-react'
import type { Appearance, GlassSettings } from '@shared/glass'
import type { ThemeId, UiCustomizationSettings } from '@shared/types'
import { ANIME_THEMES, CLASSIC_THEMES, SPACE_THEMES } from '../styles/themes'
import { movies, useSceneMotion } from './Scenes'
import { isEdition } from './Editions'
import { PartLink, PartPicker } from './PartPicker'

const modes = ['不透明', '内部毛玻璃', '系统毛玻璃']
const keys = ['solid', 'internal', 'system'] as const
const presets = [
  { name: '轻度磨砂', transparency: 22, blur: 30 },
  { name: '经典毛玻璃', transparency: 32, blur: 55 },
  { name: '高度通透', transparency: 72, blur: 75 }
]
const styles = { solid: 'matte', internal: 'liquid-glass', system: 'system-glass' } as const
interface Glass {
  theme: ThemeId
  mode: typeof keys[number]
  texture: GlassSettings['glassTexture']
  parts: GlassSettings['glassParts']
  transparency: number
  blur: number
}
interface StudioProps {
  value: Glass
  change: (patch: Partial<Glass>) => void
  unsupported: boolean
  film: boolean
  playing: boolean
  play: (on: boolean) => void
}

function level(field: 'glassOpacity' | 'glassBlur', value: number) {
  window.lucentOverlay.triggerPopoverAction({ type: 'ui-level', field, value })
}

export function Toggle({ on, label, change }: {
  on: boolean
  label: string
  change: (value: boolean) => void
}) {
  return (
    <button type="button" role="switch" className="toggle" aria-label={label}
      aria-checked={on} onClick={() => change(!on)}><span /></button>
  )
}

function Segments({ title, names, active, choose }: {
  title: string
  names: string[]
  active: number
  choose: (index: number) => void
}) {
  return (
    <div role="group" aria-label={title} className="well flex gap-1 p-1 rounded-xl mt-1.5">
      {names.map((name, i) => (
        <button key={name} type="button" aria-pressed={active === i}
          className={active === i ? 'chosen' : 'faint'} onClick={() => choose(i)}>
          {name}
        </button>
      ))}
    </div>
  )
}

function Slider({ label, value, change, min = 0, max = 100 }: {
  label: string
  value: number
  change: (value: number) => void
  min?: number
  max?: number
}) {
  const percent = (value - min) * 100 / (max - min) + '%'
  return (
    <label className="block mt-3">
      <span className="flex items-center justify-between label">
        {label}
        <output className="text-[var(--tint)] tabular-nums">{value}%</output>
      </span>
      <input type="range" aria-label={label} min={min} max={max} value={value}
        className="slider block" onChange={e => change(e.currentTarget.valueAsNumber)}
        style={{ background: 'linear-gradient(to right, var(--tint) ' + percent + ', var(--line) ' + percent + ')' }} />
    </label>
  )
}

const textures = [
  { id: 'smooth', label: '平滑' },
  { id: 'water', label: '水波纹' }
] as const

function TexturePicker({ value, change }: Pick<StudioProps, 'value' | 'change'>) {
  const colors = SPACE_THEMES[value.theme].swatch
  const sample = 'linear-gradient(145deg, ' + colors.join(', ') + ')'
  return (
    <div className="flex items-center gap-4 mb-3">
      <h3 className="label">玻璃纹理</h3>
      <div role="group" aria-label="玻璃纹理" className="well flex flex-1 gap-1 p-1 rounded-xl">
        {textures.map(({ id, label }) => {
          const selected = value.texture === id
          return (
            <button key={id} type="button" aria-pressed={selected}
              className={'texture-choice ' + (selected ? 'chosen' : 'faint')}
              onClick={() => change({ texture: id })}>
              <span aria-hidden="true" className="texture-sample" style={{ backgroundImage: sample }}>
                {id === 'water' && <span className="texture-water" />}
              </span>
              {label}
              <span className="size-3.5">{selected && <Check size={14} />}</span>
            </button>
          )
        })}
      </div>
    </div>
  )
}

function Materials({ value, change, unsupported, openParts }:
  Pick<StudioProps, 'value' | 'change' | 'unsupported'> & { openParts: () => void }) {
  const { mode, transparency, blur } = value
  const preset = presets.findIndex(p => p.transparency === transparency && p.blur === blur)
  const fallback = unsupported && mode === 'system'
  const hint = mode === 'solid' ? '已关闭玻璃效果，切回毛玻璃时恢复上次的纹理和参数。'
    : fallback ? '当前系统不支持桌面毛玻璃，已自动使用内部毛玻璃。'
    : mode === 'system' ? '透出桌面与后方窗口。桌面模糊强度由系统控制。'
    : '透出 Lucent 的空间主题，网页内容保持原样。'
  return (
    <section className="divider pb-3">
      <h3 className="label">界面材质</h3>
      <Segments title="界面材质" names={modes} active={keys.indexOf(mode)}
        choose={i => change({ mode: keys[i] })} />
      <p className="hint flex gap-1.5 items-center mt-2" role="status">
        {fallback ? <TriangleAlert size={14} /> : <Info size={14} />} {hint}
      </p>
      <PartLink open={openParts} count={Object.keys(value.parts).length} paused={mode === 'solid'} />
      {mode !== 'solid' && (
        <div className="mt-3">
          <TexturePicker value={value} change={change} />
          <div className="flex items-center justify-between">
            <h3 className="label">玻璃预设</h3>
            {preset < 0 && <span className="hint">自定义</span>}
          </div>
          <Segments title="玻璃预设" names={presets.map(p => p.name)} active={preset}
            choose={i => change({ transparency: presets[i].transparency, blur: presets[i].blur })} />
          <Slider label="透明度" value={transparency} change={n => level('glassOpacity', 100 - n)} />
          <Slider label={mode === 'system' && !fallback ? '界面模糊程度' : '模糊程度'}
            value={blur} change={n => level('glassBlur', n)} />
          <div className="hint flex justify-between"><span>0% · 清晰</span><span>100% · 柔化</span></div>
        </div>
      )}
    </section>
  )
}

function ThemeSwatches({ value, change, anime }: Pick<StudioProps, 'value' | 'change'> & { anime: boolean }) {
  const choices = anime ? ANIME_THEMES : CLASSIC_THEMES
  return (
    <div className={'grid mt-2 swatch-set ' + (anime ? 'anime-swatches gap-1.5 grid-cols-5' : 'gap-2 grid-cols-4')}>
      {choices.map(theme => {
        const active = value.theme === theme.id
        const movie = isEdition(theme.id) ? movies[theme.id] : undefined
        const sample = movie ? { backgroundImage: 'url(' + movie.poster + ')' }
          : theme.id === 'moonlight' ? undefined : { background: 'linear-gradient(135deg, ' + theme.swatch.join(', ') + ')' }
        return (
          <button key={theme.id} type="button" aria-pressed={active} title={theme.name}
            className="rounded-xl text-left p-1.5 border min-w-0"
            onClick={() => change({ theme: theme.id })}
            style={{ borderColor: active ? 'var(--tint)' : 'var(--line)' }}>
            <span className={'flex items-center justify-end h-9 p-1 rounded-lg mb-1.5 ' +
              (movie ? 'scene-swatch' : theme.id === 'moonlight' ? 'moon-swatch' : '')} style={sample}>
              {active && (
                <span className="rounded-full p-0.5 text-slate-900 bg-white"><Check size={12} /></span>
              )}
            </span>
            <span className="block font-medium text-xs text-center">{theme.name}</span>
          </button>
        )
      })}
    </div>
  )
}

function Themes({ value, change, film, playing, play }: StudioProps) {
  const [expanded, setExpanded] = React.useState(false)
  const anime = ANIME_THEMES.some(t => t.id === value.theme)
  const pick = (next: Partial<Glass>) => {
    setExpanded(false)
    change(next)
  }
  return (
    <section className="divider pb-3">
      {!anime && (
        <div className="mb-3">
          <h3 className="label">空间主题</h3>
          <ThemeSwatches value={value} change={pick} anime={false} />
        </div>
      )}
      <div className="flex items-center justify-between">
        <h3 className="label">{anime ? '空间主题 · 动漫场景' : '动漫场景'}</h3>
        {anime && (
          <button type="button" className="hint" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
            {expanded ? '收起其他主题' : '其他主题'}
          </button>
        )}
      </div>
      <ThemeSwatches value={value} change={pick} anime />
      {anime && expanded && <ThemeSwatches value={value} change={pick} anime={false} />}
      {film && (
        <div className="motion-option">
          <Tv size={15} />动态背景
          <Toggle label="动态背景" on={playing} change={play} />
        </div>
      )}
    </section>
  )
}

interface PanelProps {
  ui: UiCustomizationSettings
  theme: ThemeId
  appearance?: Appearance
  patch: (change: Partial<GlassSettings>) => void
  children: React.ReactNode
}

export function MaterialPanel({ ui, theme, appearance, patch, children }: PanelProps) {
  const [parts, setParts] = React.useState(false)
  const playing = useSceneMotion(ui.sceneMotion, appearance?.graphicsTier === 'software')
  const mode = keys.find(key => styles[key] === ui.surfaceStyle) ?? 'internal'
  const value: Glass = {
    mode, theme, texture: ui.glassTexture, parts: ui.glassParts,
    transparency: 100 - ui.glassOpacity, blur: ui.glassBlur
  }
  const change = (next: Partial<Glass>) => {
    if (next.theme) {
      window.lucentOverlay.executeCommand({ type: 'set-theme', theme: next.theme })
      return
    }
    const updates: Partial<GlassSettings> = {}
    if (next.mode) updates.surfaceStyle = styles[next.mode]
    if (next.texture) updates.glassTexture = next.texture
    if (next.blur !== undefined) updates.glassBlur = next.blur
    if (next.transparency !== undefined) updates.glassOpacity = 100 - next.transparency
    patch(updates)
  }
  if (parts && mode !== 'solid') {
    return <PartPicker selected={ui.glassParts} change={glassParts => patch({ glassParts })}
      globalLabel={ui.glassTexture === 'water' ? '水波纹' : ui.glassBlur ? '平滑磨砂' : '透明玻璃'}
      back={() => setParts(false)} />
  }
  const unsupported = !appearance?.systemActive
  const film = isEdition(theme) && mode !== 'solid' && unsupported &&
    !appearance?.staticBackdrop
  return (
    <>
      <Themes value={value} change={change} unsupported={unsupported} film={film} playing={playing}
        play={on => patch({ sceneMotion: on ? 'on' : 'off' })} />
      <Materials value={value} change={change} unsupported={unsupported} openParts={() => setParts(true)} />
      {children}
    </>
  )
}
