// Original static wallpaper for Lucent's 月照青屿 theme. All distances are in design pixels.
export type Paint = CanvasRenderingContext2D
export type Random = () => number
export type Point = [number, number]
export const width = 1440
export const height = 900
export const shore = 555
export const moon = { x: 468, y: 226, r: 42 }

export function seeded(seed: number): Random {
  let state = seed
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 4294967296
  }
}

export function fade(ctx: Paint, top: number, bottom: number, stops: [number, string][]) {
  const paint = ctx.createLinearGradient(0, top, 0, bottom)
  for (const [offset, color] of stops) paint.addColorStop(offset, color)
  return paint
}

export function light(ctx: Paint, x: number, y: number, rx: number, ry: number, color: string) {
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(rx, ry)
  const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, 1)
  glow.addColorStop(0, color)
  glow.addColorStop(1, 'transparent')
  ctx.fillStyle = glow
  ctx.fillRect(-1, -1, 2, 2)
  ctx.restore()
}

export function silhouette(ctx: Paint, ridge: Point[], floor: number, paint: string | CanvasGradient) {
  ctx.fillStyle = paint
  ctx.beginPath()
  ctx.moveTo(ridge[0][0], floor)
  for (const [x, y] of ridge) ctx.lineTo(x, y)
  ctx.lineTo(ridge[ridge.length - 1][0], floor)
  ctx.closePath()
  ctx.fill()
}

function jagged(points: Point[], rough: number, random: Random) {
  const path: Point[] = []
  function divide([x, y]: Point, [x2, y2]: Point, amp: number) {
    if (x2 - x < 1.3) {
      path.push([x, y])
      return
    }
    const fraction = .4 + random() * .2
    const mid: Point = [x + fraction * (x2 - x), y + fraction * (y2 - y) + amp * (random() - .5)]
    divide([x, y], mid, amp * .63)
    divide(mid, [x2, y2], amp * .63)
  }
  points.slice(1).forEach((point, i) => divide(points[i], point, rough))
  path.push(points[points.length - 1])
  return path
}

function nightSky(ctx: Paint, random: Random) {
  ctx.fillStyle = fade(ctx, 0, shore, [
    [0, '#031320'], [.31, '#0b3040'], [.67, '#205761'], [.86, '#66928d'], [1, '#b5c1ac']
  ])
  ctx.fillRect(0, 0, width, shore)
  light(ctx, 1098, 140, 770, 420, '#30687852')
  light(ctx, 320, 418, 518, 315, '#a5cfbd63')
  light(ctx, moon.x, moon.y, 240, 236, '#75bda335')
  for (let i = 0; i < 660; i++) {
    const x = random() * width
    const y = random() * 360
    const k = random() ** 4
    ctx.fillStyle = 'rgba(241,255,247,' + ((.18 + k * .68) * (1 - y / 390)) + ')'
    ctx.beginPath()
    ctx.arc(x, y, .24 + .77 * k, 0, Math.PI * 2)
    ctx.fill()
    if (k > .95) light(ctx, x, y, 3.5, 3.5, '#d4fff766')
  }
  light(ctx, moon.x, moon.y, 138, 138, '#ffeabb40')
  light(ctx, moon.x, moon.y, 61, 61, '#f7ca8640')
  ctx.save()
  ctx.beginPath()
  ctx.arc(moon.x, moon.y, moon.r, 0, 2 * Math.PI)
  ctx.clip()
  ctx.fillStyle = fade(ctx, moon.y - moon.r, moon.y + moon.r, [[0, '#fffee7'], [1, '#ffe2ac']])
  ctx.fillRect(moon.x - 44, moon.y - 44, 88, 88)
  for (let i = 0; i < 95; i++) {
    const size = 2 + random() * 13
    light(ctx, moon.x - 50 + random() * 100, moon.y - 50 + random() * 100, size, size, '#97794d12')
  }
  ctx.restore()
}

function clouds(ctx: Paint, random: Random) {
  for (let i = 0; i < 53; i++) {
    const x = random() * width
    const y = 160 + random() * 340
    const length = 40 + random() * 270
    for (let j = 0; j < 7; j++) {
      const offset = (random() - .5) * length
      light(ctx, x + offset, y + 9 * random() + offset * .041,
        30 + random() * length, 1 + 12 * random(), '#aeebe709')
    }
  }
  for (let i = 0; i < 12; i++) {
    light(ctx, 396 + random() * 170, 241 + 16 * random(), 80 + random() * 74, 1.2 + random() * 3.7, '#a7c6b826')
  }
}

function ridge(ctx: Paint, random: Random, anchors: Point[], colors: [string, string], rough: number) {
  const path = jagged(anchors, rough, random)
  const top = Math.min(...anchors.map(p => p[1]))
  const paint = fade(ctx, top, shore, [[0, colors[0]], [1, colors[1]]])
  silhouette(ctx, path, shore, paint)
  ctx.save()
  ctx.clip()
  for (let i = 2; i < path.length; i += 3) {
    const [x, y] = path[i]
    const side = x > moon.x ? -1 : 1
    const slope = (path[i - 2][1] - y) * side
    if (slope < .7) continue
    ctx.fillStyle = 'rgba(175,228,212,' + (random() * .06) + ')'
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.lineTo(x + side * (random() * 86), y + random() * 90 + 12)
    ctx.lineTo(x - side * (random() * 6), y)
    ctx.closePath()
    ctx.fill()
  }
  ctx.restore()
  return path
}

function treeline(ctx: Paint, path: Point[], random: Random, size: number, color: string) {
  ctx.fillStyle = color
  ctx.beginPath()
  for (const [x, y] of path) {
    const h = (size * random() ** 2 + 2) * Math.min(1, (shore - y) / 85)
    if (h < 1) continue
    ctx.moveTo(x - h * .13, y + 2)
    ctx.lineTo(x + h * (random() - .5) * .1, y - h)
    ctx.lineTo(x + h * .14, y + 2)
  }
  ctx.fill()
}

export function mountainLake(ctx: Paint, random: Random) {
  nightSky(ctx, random)
  clouds(ctx, random)
  ridge(ctx, random, [
    [0, 235], [140, 308], [225, 283], [354, 376], [408, 357], [489, 386],
    [618, 305], [683, 332], [804, 269], [892, 323], [1004, 282], [1075, 302],
    [1200, 216], [1334, 269], [1440, 195]
  ], ['#1c4551', '#86aba0'], 26)
  light(ctx, 486, 431, 486, 151, '#fce4ac6d')
  ridge(ctx, random, [
    [0, 240], [114, 330], [176, 318], [285, 379], [369, 412], [456, 469],
    [609, 408], [752, 340], [834, 376], [980, 313], [1120, 367], [1310, 294], [1440, 304]
  ], ['#133c48', '#5d918e'], 24)
  light(ctx, 445, 485, 650, 88, '#e2e4bc80')
  const mid = ridge(ctx, random, [
    [0, 299], [80, 348], [158, 351], [272, 432], [351, 447], [520, 508], [634, 495],
    [761, 442], [951, 396], [1037, 352], [1142, 324], [1260, 255], [1440, 307]
  ], ['#0b2c3b', '#356669'], 17)
  treeline(ctx, mid, random, 8, '#244853')
  light(ctx, 627, 531, 745, 82, '#b5d8c494')
  const near = ridge(ctx, random, [
    [0, 350], [113, 408], [226, 446], [308, 490], [418, 522], [490, 551],
    [692, 562], [914, 484], [1084, 416], [1167, 423], [1266, 362], [1440, 269]
  ], ['#041b29', '#163e46'], 11)
  treeline(ctx, near, random, 25, '#0b2b34')
  for (let i = 0; i < 70; i++) {
    light(ctx, 200 + random() * 1300, 516 + random() * 44, 150 + random() * 180,
      2 + random() * 13, '#9dc5b923')
  }
  light(ctx, 480, 545, 270, 25, '#f8d89b78')
}
