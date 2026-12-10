import React, { useState } from 'react'
import { motion } from 'framer-motion'

interface GlassCardProps {
  children: React.ReactNode
  onClick?: () => void
  className?: string
  iridescent?: boolean
  delay?: number
}

/**
 * Interactive liquid glass card with smooth cursor-following specular sheen
 * and tactile spring elevation.
 */
export function GlassCard({
  children,
  onClick,
  className = '',
  iridescent = false,
  delay = 0
}: GlassCardProps): React.JSX.Element {
  const [spot, setSpot] = useState({ x: 50, y: 50, active: false })

  const handleMove = (e: React.MouseEvent<HTMLDivElement>): void => {
    const rect = e.currentTarget.getBoundingClientRect()
    setSpot({
      x: ((e.clientX - rect.left) / rect.width) * 100,
      y: ((e.clientY - rect.top) / rect.height) * 100,
      active: true
    })
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay, type: 'spring', stiffness: 360, damping: 28 }}
      whileHover={onClick ? { y: -3, scale: 1.012 } : { y: -1 }}
      whileTap={onClick ? { scale: 0.985 } : undefined}
      onMouseMove={handleMove}
      onMouseLeave={() => setSpot((s) => ({ ...s, active: false }))}
      onClick={onClick}
      className={`relative overflow-hidden rounded-2xl ${
        iridescent ? 'lucent-iridescent-subtle shadow-[var(--shadow-card)]' : 'lucent-panel'
      } ${onClick ? 'cursor-pointer' : ''} ${className}`}
    >
      {/* Dynamic cursor optical sheen */}
      <div
        style={{
          opacity: spot.active ? 1 : 0,
          background: `radial-gradient(240px circle at ${spot.x}% ${spot.y}%, var(--specular), transparent 70%)`
        }}
        className="pointer-events-none absolute inset-0 transition-opacity duration-300 opacity-0 mix-blend-soft-light"
      />
      <div className="relative z-10">{children}</div>
    </motion.div>
  )
}
