import React, { useRef, useState, useSyncExternalStore } from 'react'
import { AnimatePresence, motion, useMotionValue, useReducedMotionConfig, useSpring, useTransform, type MotionValue } from 'framer-motion'
import { EASE_APPLE_OUT, TRANSITION_SIDEBAR } from '@renderer/styles/motion'
import { Command, Compass, Pin, Settings, Terminal, Tv } from 'lucide-react'
import { useBrowserStore } from '@renderer/store/use-browser-store'
import { LucentMark } from '@renderer/components/LucentMark'

export interface DockAppItem {
  id: string
  label: string
  icon: React.ReactNode
  badgeDot?: boolean
  dividerBefore?: boolean
  onClick: () => void
}

function GitHubSvg(): React.JSX.Element {
  return (
    <svg viewBox="0 0 24 24" className="w-[21px] h-[21px] fill-current">
      <path d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0 1 12 6.844a9.59 9.59 0 0 1 2.504.337c1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.02 10.02 0 0 0 22 12.017C22 6.484 17.522 2 12 2Z" />
    </svg>
  )
}

function FeatherBookSvg(): React.JSX.Element {
  return (
    <svg viewBox="0 0 24 24" className="w-[20px] h-[20px] stroke-current fill-none" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H19a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H6.5a1 1 0 0 1 0-5H20" />
      <path d="M8 7h6" />
      <path d="M8 11h8" />
    </svg>
  )
}

function DockIconButton({
  item,
  mouseX,
  pinned,
  togglePin,
  drop
}: {
  pinned: boolean
  togglePin: () => void
  drop: (id: string) => void
  item: DockAppItem
  mouseX: MotionValue<number>
}): React.JSX.Element {
  const reduced = useReducedMotionConfig()
  const ref = useRef<HTMLButtonElement>(null)
  const [hovered, setHovered] = useState(false)

  const distance = useTransform(mouseX, (val) => {
    const rect = ref.current?.getBoundingClientRect()
    if (!rect) return 200
    return val - (rect.left + rect.width / 2)
  })

  const rawSize = useTransform(distance, [-120, 0, 120], [42, 58, 42])
  const size = useSpring(rawSize, { stiffness: 360, damping: 24, mass: 0.45 })
  const rawY = useTransform(distance, [-120, 0, 120], [0, -10, 0])
  const y = useSpring(rawY, { stiffness: 360, damping: 24, mass: 0.45 })

  return (
    <div className="relative flex items-center" data-dock-item={item.id}
      draggable={!pinned} onDragStart={event => {
        event.dataTransfer.effectAllowed = 'move'
        event.dataTransfer.setData('application/x-lucent-dock', item.id)
        setHovered(false)
      }}
      onDragOver={event => {
        if (!pinned && event.dataTransfer.types.includes('application/x-lucent-dock')) event.preventDefault()
      }}
      onDrop={event => {
        const id = event.dataTransfer.getData('application/x-lucent-dock')
        if (!id || pinned) return
        event.preventDefault()
        drop(id)
      }}>
      {item.dividerBefore && <div className="w-[1px] h-7 bg-[var(--glass-divider)] mx-1.5" />}

      <div className="relative flex flex-col items-center">
        <AnimatePresence>
          {hovered && (
            <motion.div
              initial={{ opacity: 0, y: 4, scale: 0.92 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 4, scale: 0.94 }}
              transition={{ duration: 0.14 }}
              className="pointer-events-none absolute -top-11 whitespace-nowrap px-2.5 py-1 rounded-full liquid-glass-strong text-[11px] font-medium text-[var(--text-primary)]"
            >
              {item.label} · 右键{pinned ? '取消固定' : '固定'}
            </motion.div>
          )}
        </AnimatePresence>

        <motion.button
          ref={ref}
          style={reduced ? { width: 42, height: 42, y: 0 } : { width: size, height: size, y }}
          whileTap={reduced ? undefined : { scale: 0.94 }}
          onMouseEnter={() => setHovered(true)}
          onMouseLeave={() => setHovered(false)}
          aria-label={item.label}
          onContextMenu={event => {
            event.preventDefault()
            togglePin()
          }}
          onClick={item.onClick}
          className="relative rounded-[14px] liquid-glass-tile flex items-center justify-center text-[var(--text-primary)] cursor-pointer"
        >
          {item.icon}
          {pinned && <Pin className="absolute left-1 top-1 text-[var(--tint)]" size={10} />}
          {item.badgeDot && (
            <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-amber-400 ring-2 ring-white/70" />
          )}
        </motion.button>
      </div>
    </div>
  )
}

const dockKey = 'lucent.dock.order'
function listenDock(update: () => void) {
  window.addEventListener('storage', update)
  return () => window.removeEventListener('storage', update)
}

export function LiquidDock({
  privateMode,
  sidebarOpen,
  onOpenUrl,
  onOpenAi,
  onOpenCommand,
  onOpenSettings,
  needsApiKey
}: {
  privateMode: boolean
  sidebarOpen: boolean
  onOpenUrl: (url: string) => void
  onOpenAi: () => void
  onOpenCommand: () => void
  onOpenSettings: () => void
  needsApiKey: boolean
}): React.JSX.Element {
  const reduced = useReducedMotionConfig()
  const mouseX = useMotionValue(Infinity)

  const items: DockAppItem[] = [
    {
      id: 'github',
      label: 'GitHub',
      icon: <GitHubSvg />,
      onClick: () => onOpenUrl('https://github.com')
    },
    {
      id: 'explore',
      label: 'Google 探索',
      icon: <Compass className="w-[20px] h-[20px]" />,
      onClick: () => onOpenUrl('https://www.google.com')
    },
    {
      id: 'bilibili',
      label: 'Bilibili',
      icon: <Tv className="w-[19px] h-[19px]" />,
      onClick: () => onOpenUrl('https://www.bilibili.com')
    },
    {
      id: 'zhihu',
      label: '知乎阅读',
      icon: <FeatherBookSvg />,
      onClick: () => onOpenUrl('https://www.zhihu.com')
    },
    {
      id: 'hn',
      label: 'Hacker News',
      icon: <Terminal className="w-[19px] h-[19px]" />,
      onClick: () => onOpenUrl('https://news.ycombinator.com')
    },
    {
      id: 'ai',
      label: 'Lucent AI 助手',
      dividerBefore: true,
      icon: <LucentMark size={23} />,
      onClick: onOpenAi
    },
    {
      id: 'cmd',
      label: '命令面板 (Ctrl+K)',
      icon: <Command className="w-[19px] h-[19px]" />,
      onClick: onOpenCommand
    },
    {
      id: 'settings',
      label: needsApiKey ? '设置 · 配置 API Key' : '偏好设置',
      badgeDot: needsApiKey,
      icon: <Settings className="w-[19px] h-[19px]" />,
      onClick: onOpenSettings
    }
  ]

  const [temporary, setTemporary] = useState('')
  const stored = useSyncExternalStore(listenDock, () => privateMode ? temporary : localStorage.getItem(dockKey) ?? '')
  const [sorted, fixed = ''] = stored.split('|')
  const byId = new Map(items.map(item => [item.id, item]))
  const order = [...new Set([...sorted.split(','), ...byId.keys()])].filter(id => byId.has(id))
  const pins = new Set(fixed.split(',').filter(id => byId.has(id)))
  const save = (ids: string[]) => {
    const value = ids.join(',') + '|' + [...pins].join(',')
    if (privateMode) return setTemporary(value)
    try {
      localStorage.setItem(dockKey, value)
      window.dispatchEvent(new Event('storage'))
    } catch {
      useBrowserStore.getState().pushToast('无法保存 Dock 布局', 'warn')
    }
  }
  const move = (from: string, to: string) => {
    if (from === to || pins.has(from) || !byId.has(from)) return
    const free = order.filter(id => !pins.has(id))
    const target = free.indexOf(to)
    free.splice(free.indexOf(from), 1)
    free.splice(target, 0, from)
    save(order.map(id => pins.has(id) ? id : free.shift()!))
  }

  return (
    <motion.div
      layout={reduced ? false : 'position'}
      layoutDependency={sidebarOpen}
      initial={reduced ? false : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.24, ease: EASE_APPLE_OUT, layout: TRANSITION_SIDEBAR }}
      onMouseMove={reduced ? undefined : (e) => mouseX.set(e.clientX)}
      onMouseLeave={() => mouseX.set(Infinity)}
      className="glass isle-dock liquid-glass-dock flex items-end gap-2 px-3 py-2 rounded-[22px] h-[60px]"
    >
      {order.map((id, index) => (
        <DockIconButton key={id} item={{ ...byId.get(id)!, dividerBefore: index === 5 }} mouseX={mouseX}
          pinned={pins.has(id)} drop={from => move(from, id)} togglePin={() => {
            if (pins.has(id)) pins.delete(id)
            else pins.add(id)
            save(order)
          }} />
      ))}
    </motion.div>
  )
}
