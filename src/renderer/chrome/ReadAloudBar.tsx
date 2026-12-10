import React, { useEffect, useRef, useState } from 'react'
import { Pause, Play, SkipBack, SkipForward, Volume2, X } from 'lucide-react'
import type { FocusGuardState } from '@shared/types'

/**
 * Zero-asset procedural Web Audio ambient sound engine (Rain / Fireplace / Cafe)
 * for Focus Guard Pomodoro mode — 0 MB bundle bloat, works 100% offline.
 */
class AmbientSoundPlayer {
  private ctx: AudioContext | null = null
  private gain: GainNode | null = null
  private source: AudioBufferSourceNode | null = null
  private mode: FocusGuardState['ambientSound'] = 'off'

  setMode(next: FocusGuardState['ambientSound']): void {
    if (this.mode === next) return
    this.stop()
    this.mode = next
    if (next === 'off') return
    try {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
      const ctx = new Ctx()
      const sampleRate = ctx.sampleRate
      const length = sampleRate * 4
      const buffer = ctx.createBuffer(1, length, sampleRate)
      const data = buffer.getChannelData(0)

      // Pink-ish noise generation
      let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1
        b0 = 0.99886 * b0 + white * 0.0555179
        b1 = 0.99332 * b1 + white * 0.0750759
        b2 = 0.96900 * b2 + white * 0.1538520
        b3 = 0.86650 * b3 + white * 0.3104856
        b4 = 0.55000 * b4 + white * 0.5329522
        b5 = -0.7616 * b5 - white * 0.0168980
        let sample = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.045
        b6 = white * 0.115926
        if (next === 'fireplace' && Math.random() < 0.00045) {
          sample += (Math.random() - 0.5) * 0.55 // Subtle cozy wood crackle
        }
        data[i] = sample
      }

      const src = ctx.createBufferSource()
      src.buffer = buffer
      src.loop = true

      const filter = ctx.createBiquadFilter()
      if (next === 'rain') {
        filter.type = 'bandpass'
        filter.frequency.value = 1150
        filter.Q.value = 0.55
      } else if (next === 'fireplace') {
        filter.type = 'lowpass'
        filter.frequency.value = 420
      } else {
        filter.type = 'lowpass'
        filter.frequency.value = 780
      }

      const gain = ctx.createGain()
      gain.gain.value = 0.24

      src.connect(filter)
      filter.connect(gain)
      gain.connect(ctx.destination)
      src.start()

      this.ctx = ctx
      this.gain = gain
      this.source = src
    } catch {
      // Ignore autoplay errors
    }
  }

  stop(): void {
    try {
      this.source?.stop()
      this.source?.disconnect()
      this.gain?.disconnect()
      void this.ctx?.close()
    } catch {
      // Ignore
    }
    this.source = null
    this.gain = null
    this.ctx = null
    this.mode = 'off'
  }
}

export const sharedAmbientPlayer = new AmbientSoundPlayer()

interface ReadAloudBarProps {
  open: boolean
  activeTabId: string | null
  onClose: () => void
  onToast: (msg: string, tone?: 'info' | 'success' | 'warn') => void
}

export function ReadAloudBar({
  open,
  activeTabId,
  onClose,
  onToast
}: ReadAloudBarProps): React.JSX.Element | null {
  const [blocks, setBlocks] = useState<Array<{ id: number; text: string }>>([])
  const [index, setIndex] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [rate, setRate] = useState(1.1)
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([])
  const [selectedVoice, setSelectedVoice] = useState('')
  const indexRef = useRef(0)
  const blocksRef = useRef<Array<{ id: number; text: string }>>([])
  const playingRef = useRef(false)
  const tabIdRef = useRef<string | null>(activeTabId)

  useEffect(() => {
    tabIdRef.current = activeTabId
  }, [activeTabId])

  useEffect(() => {
    const loadVoices = (): void => {
      const list = window.speechSynthesis?.getVoices?.() ?? []
      const sorted = [...list].sort((a, b) => {
        const aZh = /zh|chinese/i.test(a.lang) ? 0 : 1
        const bZh = /zh|chinese/i.test(b.lang) ? 0 : 1
        return aZh - bZh
      })
      setVoices(sorted)
      if (!selectedVoice && sorted.length > 0) {
        const natural = sorted.find((v) => /xiaoxiao|yunxi|tingting|natural|neural/i.test(v.name))
        setSelectedVoice((natural || sorted[0]).name)
      }
    }
    loadVoices()
    window.speechSynthesis?.addEventListener?.('voiceschanged', loadVoices)
    return () => {
      window.speechSynthesis?.removeEventListener?.('voiceschanged', loadVoices)
    }
  }, [selectedVoice])

  const speakAt = (idx: number, currentRate = rate, voiceName = selectedVoice): void => {
    const list = blocksRef.current
    if (!window.speechSynthesis || idx < 0 || idx >= list.length) {
      playingRef.current = false
      setPlaying(false)
      void window.lucent.ttsHighlightBlock(null, tabIdRef.current ?? undefined)
      return
    }
    window.speechSynthesis.cancel()
    const blk = list[idx]
    indexRef.current = idx
    setIndex(idx)
    playingRef.current = true
    setPlaying(true)
    void window.lucent.ttsHighlightBlock(blk.id, tabIdRef.current ?? undefined)

    const utt = new SpeechSynthesisUtterance(blk.text)
    utt.rate = currentRate
    const v = voices.find((x) => x.name === voiceName)
    if (v) utt.voice = v
    utt.onend = () => {
      if (!playingRef.current) return
      if (indexRef.current + 1 < blocksRef.current.length) {
        speakAt(indexRef.current + 1, currentRate, voiceName)
      } else {
        playingRef.current = false
        setPlaying(false)
        void window.lucent.ttsHighlightBlock(null, tabIdRef.current ?? undefined)
      }
    }
    utt.onerror = () => {
      playingRef.current = false
      setPlaying(false)
    }
    window.speechSynthesis.speak(utt)
  }

  useEffect(() => {
    if (!open) {
      window.speechSynthesis?.cancel()
      playingRef.current = false
      setPlaying(false)
      void window.lucent.ttsHighlightBlock(null, tabIdRef.current ?? undefined)
      return
    }
    let cancelled = false
    void window.lucent.ttsExtractBlocks(activeTabId ?? undefined).then((list) => {
      if (cancelled) return
      if (!list || list.length === 0) {
        onToast('当前页面未检测到可朗读正文段落', 'warn')
        onClose()
        return
      }
      blocksRef.current = list
      setBlocks(list)
      speakAt(0)
    })
    return () => {
      cancelled = true
      window.speechSynthesis?.cancel()
      void window.lucent.ttsHighlightBlock(null, tabIdRef.current ?? undefined)
    }
  }, [open, activeTabId])

  if (!open) return null

  const togglePlay = (): void => {
    if (playing) {
      playingRef.current = false
      setPlaying(false)
      window.speechSynthesis?.cancel()
    } else {
      speakAt(indexRef.current)
    }
  }

  return (
    <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-[110] px-3.5 py-2 rounded-2xl liquid-glass-strong border border-[var(--border-hairline)] shadow-2xl flex items-center gap-3 text-[var(--text-primary)]">
      <div className="flex items-center gap-1.5 text-[12px] font-semibold text-[var(--tint)] shrink-0">
        <Volume2 className="w-4 h-4" />
        <span>听网页</span>
      </div>

      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={() => speakAt(Math.max(0, index - 1))}
          className="w-7 h-7 rounded-full hover:bg-[var(--bg-hover)] flex items-center justify-center cursor-pointer"
        >
          <SkipBack className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={togglePlay}
          className="w-8 h-8 rounded-full lucent-cta flex items-center justify-center cursor-pointer"
        >
          {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 fill-current" />}
        </button>
        <button
          type="button"
          onClick={() => speakAt(Math.min(blocks.length - 1, index + 1))}
          className="w-7 h-7 rounded-full hover:bg-[var(--bg-hover)] flex items-center justify-center cursor-pointer"
        >
          <SkipForward className="w-3.5 h-3.5" />
        </button>
      </div>

      <span className="text-[11px] text-[var(--text-muted)] tabular-nums shrink-0">
        第 {index + 1}/{Math.max(1, blocks.length)} 段
      </span>

      <div className="flex items-center gap-1 text-[11px]">
        {[0.9, 1.1, 1.35, 1.6].map((r) => (
          <button
            key={r}
            type="button"
            onClick={() => {
              setRate(r)
              if (playing) speakAt(indexRef.current, r, selectedVoice)
            }}
            className={`px-1.5 py-0.5 rounded-md cursor-pointer ${
              Math.abs(rate - r) < 0.05 ? 'bg-[var(--tint-soft)] text-[var(--tint)] font-semibold' : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
            }`}
          >
            {r}x
          </button>
        ))}
      </div>

      {voices.length > 0 && (
        <select
          value={selectedVoice}
          onChange={(e) => {
            setSelectedVoice(e.target.value)
            if (playing) speakAt(indexRef.current, rate, e.target.value)
          }}
          className="h-7 max-w-[150px] px-2 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-hairline)] text-[11px] text-[var(--text-primary)] outline-none"
        >
          {voices.slice(0, 20).map((v) => (
            <option key={v.name} value={v.name}>
              {v.name.slice(0, 24)}
            </option>
          ))}
        </select>
      )}

      <button
        type="button"
        onClick={onClose}
        className="w-7 h-7 rounded-full hover:bg-[var(--bg-hover)] text-[var(--text-muted)] flex items-center justify-center cursor-pointer"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  )
}
