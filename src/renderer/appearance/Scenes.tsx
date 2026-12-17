import React, { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { BackdropQualityMode, ThemeId } from '@shared/types'
import type { GlassSettings } from '@shared/glass'
import { Pause, Play } from 'lucide-react'
import { WebGLFluidBackdrop } from '../components/WebGLFluidBackdrop'
import { isEdition, type Edition } from './Editions'
import { Moonlight } from './Moonlight'

export const movies = {
  aurora: {
    poster: new URL('../assets/scenes/aurora.jpg', import.meta.url).href,
    src: new URL('../assets/scenes/aurora.mp4', import.meta.url).href
  },
  dawn: {
    poster: new URL('../assets/scenes/dawn.jpg', import.meta.url).href,
    src: new URL('../assets/scenes/dawn.mp4', import.meta.url).href
  },
  neon: {
    poster: new URL('../assets/scenes/neon.jpg', import.meta.url).href,
    src: new URL('../assets/scenes/neon.mp4', import.meta.url).href
  },
  coast: {
    poster: new URL('../assets/scenes/coast.jpg', import.meta.url).href,
    src: new URL('../assets/scenes/coast.mp4', import.meta.url).href
  },
  meadow: {
    poster: new URL('../assets/scenes/meadow.jpg', import.meta.url).href,
    src: new URL('../assets/scenes/meadow.mp4', import.meta.url).href
  },
  whale: {
    poster: new URL('../assets/scenes/whale.jpg', import.meta.url).href,
    src: new URL('../assets/scenes/whale.mp4', import.meta.url).href
  },
  abyss: {
    poster: new URL('../assets/scenes/abyss.jpg', import.meta.url).href,
    src: new URL('../assets/scenes/abyss.mp4', import.meta.url).href
  },
  festival: {
    poster: new URL('../assets/scenes/festival.jpg', import.meta.url).href,
    src: new URL('../assets/scenes/festival.mp4', import.meta.url).href
  }
} satisfies Record<Edition, { poster: string; src: string }>

const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)')
function subscribeMotion(change: () => void) {
  const query = reduced()
  query.addEventListener('change', change)
  return () => query.removeEventListener('change', change)
}

export function useSceneMotion(motion: GlassSettings['sceneMotion'], software = false): boolean {
  const reduce = useSyncExternalStore(subscribeMotion, () => reduced().matches)
  return motion === 'on' || (motion === 'auto' && !reduce && !software)
}

function Scene({ id, playing }: { id: Edition; playing: boolean }) {
  const ref = useRef<HTMLVideoElement>(null)
  const [unavailable, setUnavailable] = useState(false)
  const [decoded, setDecoded] = useState(false)
  const scene = movies[id]
  useEffect(() => {
    const video = ref.current
    if (!video || !playing || unavailable) return
    let disposed = false
    const update = () => {
      if (document.hidden) {
        video.pause()
        return
      }
      if (!video.src) video.src = scene.src
      video.play().catch(error => {
        if (disposed || error.name === 'AbortError') return
        console.warn('Scene playback unavailable', id, error)
        setUnavailable(true)
      })
    }
    document.addEventListener('visibilitychange', update)
    update()
    return () => {
      disposed = true
      document.removeEventListener('visibilitychange', update)
      video.pause()
    }
  }, [id, scene, playing, unavailable])
  return (
    <div className="scene" aria-hidden="true">
      <img decoding="sync" alt="" src={scene.poster} />
      {!unavailable && (playing || decoded) && (
        <video ref={ref} muted loop playsInline preload="none"
          style={{ opacity: decoded ? 1 : 0 }}
          onLoadedData={() => setDecoded(true)} onError={() => setUnavailable(true)} />
      )}
    </div>
  )
}

interface BackdropProps {
  theme: ThemeId
  ui: GlassSettings
  systemActive: boolean
  quality: BackdropQualityMode
  software: boolean
  home: boolean
  occluded: boolean
}

export function Backdrop({ theme, ui, systemActive, quality, software, home, occluded }: BackdropProps) {
  const motion = useSceneMotion(ui.sceneMotion, software)
  if (systemActive || ui.surfaceStyle === 'matte') return null
  let content: React.ReactNode
  if (theme === 'moonlight') content = <Moonlight />
  else if (isEdition(theme)) {
    content = <Scene key={theme} id={theme} playing={motion && home && quality !== 'static'} />
  } else {
    content = <WebGLFluidBackdrop theme={theme} quality={quality}
      occludedByWebpage={occluded} softwareRender={software} />
  }
  return <>{content}<div className="water-plane" aria-hidden="true" /></>
}

export function SceneButton({ motion, software }: { motion: GlassSettings['sceneMotion']; software: boolean }) {
  const playing = useSceneMotion(motion, software)
  const label = playing ? '暂停背景' : '播放背景'
  return (
    <button className="scene-control" aria-label={label} title={label}
      onClick={() => window.lucent.setSceneMotion(playing ? 'off' : 'on')}>
      {playing ? <Pause size={14} fill="currentColor" /> : <Play size={14} fill="currentColor" />}
    </button>
  )
}
