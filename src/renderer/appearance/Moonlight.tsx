import React from 'react'
import {
  fade, height, light, moon, mountainLake, seeded, shore, silhouette, width,
  type Paint, type Point, type Random
} from './Landscape'

function pine(ctx: Paint, rng: Random, x: number, y: number, h: number, tint: string) {
  const lean = (rng() - .5) * h * .11
  ctx.fillStyle = tint
  ctx.beginPath()
  ctx.moveTo(x - .013 * h, y)
  ctx.lineTo(x + lean, y - h)
  ctx.lineTo(x + .013 * h, y)
  const span = .085 + rng() * .105
  for (let i = 0; i < 46; i++) {
    const side = i % 2 ? -1 : 1
    const level = .014 + i / 55
    const length = h * span * level ** .72 * (.55 + rng() * .56)
    const start = x + (1 - level) * lean
    const top = y - h + level * h
    ctx.moveTo(start, top)
    for (let j = 1; j <= 5; j++) {
      ctx.lineTo(start + length * j / 5 * side, top + length * (.1 * j + .26 * rng()))
    }
    ctx.lineTo(start + .55 * length * side, top + .76 * length)
    ctx.lineTo(start, top + h * .047)
  }
  ctx.fill()
}

function cabin(ctx: Paint, x: number, y: number) {
  ctx.save()
  ctx.translate(x, y)
  ctx.fillStyle = '#081d23'
  ctx.fillRect(-25, -22, 52, 23)
  ctx.fillStyle = '#2b2b29'
  ctx.fillRect(-26, -21, 31, 21)
  for (let i = 0; i < 7; i++) {
    ctx.fillStyle = i < 5 ? '#ffda92' : '#f6aa5b'
    ctx.fillRect(-22 + i * 5, -16, 4, 10)
    ctx.fillRect(-22 + i * 5, -19, 4, 2)
  }
  ctx.fillStyle = '#092129'
  ctx.fillRect(13, -40, 4, 12)
  silhouette(ctx, [[-34,-20],[-13,-38],[14,-38],[33,-20]], -20, '#061a22')
  ctx.strokeStyle = '#7e9583'
  ctx.lineWidth = 1.2
  ctx.beginPath()
  ctx.moveTo(-34, -20)
  ctx.lineTo(-13, -38)
  ctx.lineTo(14, -38)
  ctx.stroke()
  ctx.fillStyle = '#151b1a'
  ctx.fillRect(-31, -3, 62, 3)
  light(ctx, -8, -11, 52, 35, '#f694384e')
  light(ctx, -9, -13, 24, 10, '#ffb25254')
  ctx.restore()
}

function island(ctx: Paint, rng: Random) {
  const points: Point[] = [
    [964, 646], [1003, 639], [1021, 632], [1052, 631], [1080, 620], [1138, 618],
    [1179, 606], [1220, 610], [1268, 604], [1303, 617], [1350, 626], [1380, 642], [1402, 647]
  ]
  for (let i = 0; i < 112; i++) {
    const x = 991 + rng() * 394
    const rise = Math.max(0, Math.sin(Math.PI * (x - 991) / 394))
    const h = (9 + rng() ** 2 * 115) * rise
    const level = x < 1120 ? .55 : x > 1300 ? .78 : 1
    pine(ctx, rng, x, 646 - 30 * rise, h * level, i < 55 ? '#0f3439' : '#09272f')
  }
  silhouette(ctx, points, 647, fade(ctx, 600, 647, [[0,'#0d2a30'],[1,'#04161f']]))
  pine(ctx, rng, 1187, 620, 169, '#051c24')
  pine(ctx, rng, 1236, 617, 188, '#061d25')
  pine(ctx, rng, 1284, 621, 122, '#061d25')
  pine(ctx, rng, 1156, 620, 97, '#08232a')
  pine(ctx, rng, 1042, 639, 84, '#0b2930')
  cabin(ctx, 1100, 622)
  for (let i = 0; i < 105; i++) {
    const x = 977 + rng() * 420
    const size = 2 + rng() ** 2 * 19
    const y = 644 + rng() * 4
    ctx.fillStyle = i % 4 ? '#071c21' : '#0b252c'
    ctx.beginPath()
    ctx.ellipse(x, y, size, size * .4, rng() * .4 - .2, 0, 2 * Math.PI)
    ctx.fill()
  }
  for (let i = 0; i < 10; i++) {
    const x = 1080 - i * 9
    light(ctx, x, 621 + i * 1.7, 4, 4, '#f0a453cc')
    ctx.fillStyle = '#ffeeae'
    ctx.fillRect(x, 620 + i * 1.75, 1.3, 1.3)
  }
}

function reflect(ctx: Paint, rng: Random, axis: number, source: HTMLCanvasElement) {
  ctx.save()
  for (let dy = 0; dy < height - axis; dy++) {
    const p = dy / (height - axis)
    const d = (rng() - .5) * (2 + 12 * p) + Math.sin(.42 * dy) * (1 + p * 1.6)
    const sy = Math.min(axis - 1, axis - dy + d * 2.2 - 1)
    ctx.globalAlpha = .76 - p * .68
    ctx.drawImage(source, 0, sy, width, 1, d * 1.25, axis + dy, width, 1)
  }
  ctx.restore()
}

function trail(ctx: Paint, rng: Random, x: number, y: number, scale: number) {
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(scale, scale)
  light(ctx, 0, 1, 105, 315, '#f6cc8345')
  for (let i = 0; i < 1500; i++) {
    const t = rng() ** 1.6
    const dy = t * 360
    const dx = (rng() + rng() + rng() - 1.5) * (23 + 118 * t)
    const a = (.24 + .73 * rng()) * (1 - t) * Math.exp(-Math.abs(dx) * .028)
    ctx.fillStyle = 'rgba(255,229,161,' + a + ')'
    ctx.fillRect(dx, dy, (1 + 12 * rng()) * (.38 + t), .35 + 1.2 * rng())
  }
  ctx.restore()
}

function lake(ctx: Paint, rng: Random) {
  ctx.fillStyle = fade(ctx, shore, height, [[0, '#327174'], [.38, '#12434e'], [1, '#052432']])
  ctx.fillRect(0, shore, width, height - shore)
  reflect(ctx, rng, shore, ctx.canvas)
  ctx.fillStyle = fade(ctx, shore, height, [[0, '#1f59625e'], [.77, '#002531a6'], [1, '#011826a1']])
  ctx.fillRect(0, shore, width, height - shore)
  light(ctx, moon.x, shore, 420, 105, '#c3ded081')
  trail(ctx, rng, moon.x, shore, 1)
  // Reflect only the treeline and cabin so the surrounding water has no hard edges.
  const islet = document.createElement('canvas')
  islet.width = width
  islet.height = 656
  const land = islet.getContext('2d')
  if (land) {
    island(land, rng)
    ctx.drawImage(islet, 0, 0)
    reflect(ctx, rng, 648, islet)
  } else {
    island(ctx, rng)
  }
  trail(ctx, rng, 1090, 648, .38)
  for (let i = 0; i < 19200; i++) {
    const x = rng() * width
    const t = rng() ** 1.4
    const y = shore + t * (height - shore)
    if (x > 960 && x < 1400 && y < 648) continue
    ctx.fillStyle = i % 4 === 0 ? '#94bcb61d' : '#02142018'
    ctx.fillRect(x, y, rng() * (10 + 56 * t), .35 + t * .9)
  }
}

function finish(ctx: Paint, rng: Random) {
  const edge = ctx.createRadialGradient(694, 376, 270, 715, 415, 855)
  edge.addColorStop(0, 'transparent')
  edge.addColorStop(1, '#00131ed4')
  ctx.fillStyle = edge
  ctx.fillRect(0, 0, width, height)
  const frame = ctx.getImageData(0, 0, width, height)
  for (let i = 0; i < frame.data.length; i += 4) {
    const grain = (rng() + rng() - 1) * 6.5
    frame.data[i] += grain
    frame.data[i + 1] += grain
    frame.data[i + 2] += grain
  }
  ctx.putImageData(frame, 0, 0)
}

export function Moonlight() {
  const canvas = React.useRef<HTMLCanvasElement>(null)
  React.useLayoutEffect(() => {
    const ctx = canvas.current?.getContext('2d', { alpha: false })
    if (!ctx) return
    const rng = seeded(3219)
    mountainLake(ctx, rng)
    lake(ctx, rng)
    finish(ctx, rng)
  }, [])
  return (
    <canvas ref={canvas} aria-hidden="true" width={width} height={height}
      className="absolute inset-0 h-full w-full object-cover pointer-events-none" />
  )
}
