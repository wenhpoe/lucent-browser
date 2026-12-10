import React, { useId } from 'react'
import { motion } from 'framer-motion'

interface LucentMarkProps {
  size?: number
  thinking?: boolean
  className?: string
}

/**
 * Lucent Browser Flagship Emblem — Concept 03 (Porcelain Dichroic Wing).
 * Pearl-alabaster ceramic squircle tile carrying an asymmetric sculpted 3D folded
 * cyan-aqua & iridescent violet-rose glass wing with soft caustic glow.
 */
export function LucentMark({
  size = 22,
  thinking = false,
  className = ''
}: LucentMarkProps): React.JSX.Element {
  const uid = useId().replace(/:/g, '')

  return (
    <motion.div
      whileHover={{ scale: 1.09, y: -0.5 }}
      transition={{ type: 'spring', stiffness: 420, damping: 24 }}
      style={{ width: size, height: size }}
      className={`relative inline-flex items-center justify-center shrink-0 select-none ${className}`}
    >
      <svg
        width={size}
        height={size}
        viewBox="0 0 64 64"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="overflow-visible"
      >
        <defs>
          {/* Gallery Pearl-Alabaster Ceramic Base */}
          <linearGradient id={`${uid}-tile`} x1="6" y1="4" x2="58" y2="60" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#ffffff" />
            <stop offset="58%" stopColor="#f2f6fc" />
            <stop offset="100%" stopColor="#dfe8f6" />
          </linearGradient>

          {/* Subtle Sculpted Porcelain Rim */}
          <linearGradient id={`${uid}-rim`} x1="32" y1="2" x2="32" y2="62" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0.95" />
            <stop offset="50%" stopColor="#cbd5e1" stopOpacity="0.45" />
            <stop offset="100%" stopColor="#94a3b8" stopOpacity="0.55" />
          </linearGradient>

          {/* Soft Blue-Violet Caustic Shadow on Ceramic Floor */}
          <radialGradient id={`${uid}-caustic`} cx="52%" cy="62%" r="36%">
            <stop offset="0%" stopColor="#60a5fa" stopOpacity="0.34" />
            <stop offset="55%" stopColor="#a78bfa" stopOpacity="0.16" />
            <stop offset="100%" stopColor="#60a5fa" stopOpacity="0" />
          </radialGradient>

          {/* Rear Curled Violet-Rose Dichroic Wing */}
          <linearGradient id={`${uid}-rear`} x1="48" y1="18" x2="28" y2="48" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#e879f9" />
            <stop offset="46%" stopColor="#a855f7" />
            <stop offset="82%" stopColor="#60a5fa" />
            <stop offset="100%" stopColor="#22d3ee" />
          </linearGradient>

          {/* Primary Sweeping Irregular Glacier-Aqua -> Opal-Lavender Front Wing */}
          <linearGradient id={`${uid}-front`} x1="14" y1="14" x2="46" y2="48" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#60a5fa" />
            <stop offset="34%" stopColor="#22d3ee" />
            <stop offset="68%" stopColor="#a78bfa" />
            <stop offset="100%" stopColor="#f472b6" />
          </linearGradient>

          {/* Crisp Glass Specular Catchlight Ridge */}
          <linearGradient id={`${uid}-spec`} x1="16" y1="16" x2="34" y2="34" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0.95" />
            <stop offset="65%" stopColor="#e0f2fe" stopOpacity="0.55" />
            <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
          </linearGradient>
        </defs>

        {/* Continuous Pearl Ceramic Squircle */}
        <rect
          x="2"
          y="2"
          width="60"
          height="60"
          rx="16"
          fill={`url(#${uid}-tile)`}
          stroke={`url(#${uid}-rim)`}
          strokeWidth="1.6"
        />

        {/* Soft Caustic Glow Beneath Sculpture */}
        <circle cx="33" cy="39" r="21" fill={`url(#${uid}-caustic)`} />

        {/* Sculpted Asymmetric 3D Dichroic Folded Wing */}
        <motion.g
          style={{ originX: '32px', originY: '32px' }}
          animate={
            thinking
              ? { y: [0, -1.5, 0], scale: [1, 1.045, 1], rotate: [0, 3, -2, 0] }
              : { y: 0, scale: 1, rotate: 0 }
          }
          transition={
            thinking
              ? { duration: 2.6, repeat: Infinity, ease: 'easeInOut' }
              : { type: 'spring', stiffness: 320, damping: 24 }
          }
        >
          {/* Rear counter-curving translucent amethyst-aqua ribbon */}
          <path
            d="M44.5 21.5 C48.2 21.8 48.8 29.5 45.8 36.8 C43.2 43.2 35.8 47.4 29.8 46.2 C26.6 45.6 26.8 41.8 30.2 39.8 C36.2 36.4 40.4 31.4 41.6 24.8 C42.1 22.4 43.0 21.4 44.5 21.5 Z"
            fill={`url(#${uid}-rear)`}
            fillOpacity="0.9"
          />

          {/* Primary sweeping irregular 3D liquid-glass front wing */}
          <path
            d="M17.2 16.4 C21.8 14.4 29.8 17.8 34.4 24.4 C39.4 31.6 42.6 40.4 46.0 44.4 C47.0 45.6 45.8 47.0 43.6 46.4 C34.8 44.0 24.4 38.4 18.8 29.2 C15.2 23.4 14.6 17.6 17.2 16.4 Z"
            fill={`url(#${uid}-front)`}
            fillOpacity="0.94"
          />

          {/* Glossy studio softbox highlight curving across the front belly */}
          <path
            d="M18.6 18.6 C22.2 17.4 27.6 19.8 31.2 24.8 C27.2 24.6 22.8 23.4 19.6 21.2 C18.2 20.2 17.8 19.0 18.6 18.6 Z"
            fill={`url(#${uid}-spec)`}
          />

          {/* Crisp optical glass rim line */}
          <path
            d="M17.6 16.8 C22.0 15.0 29.6 18.2 34.2 24.6 C38.8 31.2 42.0 39.2 45.2 44.0"
            stroke="#ffffff"
            strokeWidth="1.2"
            strokeOpacity="0.72"
            strokeLinecap="round"
          />
        </motion.g>
      </svg>
    </motion.div>
  )
}
