import React, { useRef, useState } from 'react'
import { AnimatePresence, motion, useMotionValue, useSpring, useTransform, type MotionValue } from 'framer-motion'
import { Command, Compass, Settings, Terminal, Tv } from 'lucide-react'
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
  mouseX
}: {
  item: DockAppItem
  mouseX: MotionValue<number>
}): React.JSX.Element {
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
    <div className="relative flex items-center">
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
              {item.label}
            </motion.div>
          )}
        </AnimatePresence>

        <motion.button
          ref={ref}
          style={{ width: size, height: size, y }}
          whileTap={{ scale: 0.9 }}
          onMouseEnter={() => setHovered(true)}
          onMouseLeave={() => setHovered(false)}
          onClick={item.onClick}
          className="relative rounded-[14px] liquid-glass-tile flex items-center justify-center text-[var(--text-primary)] cursor-pointer"
        >
          {item.icon}
          {item.badgeDot && (
            <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-amber-400 ring-2 ring-white/70" />
          )}
        </motion.button>
      </div>
    </div>
  )
}

export function LiquidDock({
  onOpenUrl,
  onOpenAi,
  onOpenCommand,
  onOpenSettings,
  needsApiKey
}: {
  onOpenUrl: (url: string) => void
  onOpenAi: () => void
  onOpenCommand: () => void
  onOpenSettings: () => void
  needsApiKey: boolean
}): React.JSX.Element {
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

  return (
    <motion.div
      initial={{ opacity: 0, y: 24 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: 0.16, type: 'spring', stiffness: 320, damping: 28 }}
      onMouseMove={(e) => mouseX.set(e.clientX)}
      onMouseLeave={() => mouseX.set(Infinity)}
      className="glass isle-dock liquid-glass-dock flex items-end gap-2 px-3 py-2 rounded-[22px] h-[60px]"
    >
      {items.map((item) => (
        <DockIconButton key={item.id} item={item} mouseX={mouseX} />
      ))}
    </motion.div>
  )
}
