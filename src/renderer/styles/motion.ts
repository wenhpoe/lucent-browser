/**
 * Unified Lucent Optical Motion Primitives (Apple / visionOS physics):
 * All panel, stage, pill, and card transitions share identical curves so the
 * entire browser feels cohesive, responsive, and locked to 60–120fps.
 */

export const EASE_APPLE_OUT = [0.22, 1, 0.36, 1] as const
export const EASE_APPLE_IN_OUT = [0.32, 0.72, 0, 1] as const

export const SPRING_PILL = {
  type: 'spring' as const,
  stiffness: 520,
  damping: 38,
  mass: 0.72
}

export const SPRING_PANEL = {
  type: 'spring' as const,
  stiffness: 430,
  damping: 36,
  mass: 0.76
}

export const SPRING_POPOVER = {
  type: 'spring' as const,
  stiffness: 500,
  damping: 34,
  mass: 0.68
}

export const TRANSITION_SIDEBAR = {
  duration: 0.235,
  ease: EASE_APPLE_OUT,
  opacity: { duration: 0.16, ease: EASE_APPLE_OUT }
} as const

export const TRANSITION_STAGE = {
  duration: 0.2,
  ease: EASE_APPLE_OUT
} as const

export const TRANSITION_FAST = {
  duration: 0.16,
  ease: EASE_APPLE_OUT
} as const
