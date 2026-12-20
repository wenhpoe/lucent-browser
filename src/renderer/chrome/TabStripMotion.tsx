import React from 'react'
import { AnimatePresence } from 'framer-motion'
import { EASE_APPLE_OUT } from '@renderer/styles/motion'

interface Props {
  strip: React.RefObject<HTMLDivElement | null>
  space: string
  count: number
  enabled: boolean
  children: React.ReactNode
}

type Positions = Map<HTMLElement, number>

const targetSelector = '[data-tab-face], button[data-part="tabs"]'
const easing = 'cubic-bezier(' + EASE_APPLE_OUT.join(',') + ')'

// React's snapshot phase sees the old flex widths, even when closing the active
// tab changes the density. Only measure the strip on removal, never on loading ticks.
export class TabStripMotion extends React.Component<Props, unknown, Positions | null> {
  private running = new Map<HTMLElement, Animation>()

  getSnapshotBeforeUpdate(previous: Props): Positions | null {
    const { strip, enabled, space, count } = this.props
    const root = strip.current
    if (!root || !enabled || !previous.enabled || previous.space !== space ||
        previous.count === count || !previous.count) return null

    const positions = new Map<HTMLElement, number>()
    const removing = previous.count > count
    for (const face of root.querySelectorAll<HTMLElement>(targetSelector)) {
      positions.set(face, removing ? face.getBoundingClientRect().left : 0)
    }
    return positions
  }

  componentDidUpdate(previous: Props, _state: unknown, positions: Positions | null): void {
    const { strip, enabled, space, count } = this.props
    if (!enabled || previous.space !== space) this.stop()
    const root = strip.current
    if (!positions || !root) return
    this.stop()
    const bounds = root.getBoundingClientRect()
    const moves = new Map<HTMLElement, Keyframe>()
    for (const face of root.querySelectorAll<HTMLElement>(targetSelector)) {
      const start = positions.get(face)
      if (count > previous.count && start !== undefined) continue
      const rect = face.getBoundingClientRect()
      if (rect.right <= bounds.left || rect.left >= bounds.right) continue
      if (start === undefined) {
        moves.set(face, { opacity: 0, translate: '0 3px', scale: 0.965 })
      } else if (Math.abs(start - rect.left) >= 1) {
        moves.set(face, { translate: (start - rect.left) + 'px 0' })
      }
    }
    for (const [face, from] of moves) {
      const animation = face.animate([from, { translate: '0 0', opacity: 1, scale: 1 }], {
        duration: positions.has(face) ? 175 : 160,
        easing
      })
      this.running.set(face, animation)
      animation.onfinish = () => {
        if (this.running.get(face) === animation) this.running.delete(face)
      }
    }
  }

  private stop(): void {
    for (const animation of this.running.values()) animation.cancel()
    this.running.clear()
  }

  componentWillUnmount(): void {
    this.stop()
  }

  render(): React.ReactNode {
    return <AnimatePresence mode="popLayout" initial={false}>{this.props.children}</AnimatePresence>
  }
}
