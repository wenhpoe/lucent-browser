// One static normal map for the whole window. The UI above the glass stays sharp.
const width = 960
const height = 612
const tau = Math.PI * 2

function ripple(x: number, y: number, radius: number) {
  const distance = Math.sqrt(x * x + y * y * 3.8)
  if (distance >= radius) return 0
  const t = distance / radius
  const envelope = Math.sin(Math.PI * t) * (1.45 - t)
  return envelope * Math.sin(distance * (.255 - .093 * t))
}

function surface(x: number, y: number) {
  const u = x * tau / width
  const v = y * tau / height
  const swell = Math.sin(3 * u + 2 * v + Math.cos(3 * v))
  const drift = Math.sin(6 * u - 4 * v + 1.7 * swell)
  const px = x + 7 * drift + 3 * Math.sin(9 * u + 8 * v)
  const py = y + 4 * swell + 2 * Math.cos(7 * u - 5 * v) + Math.sin(17 * u + 6 * v)
  const chop = Math.sin(11 * v + 1.8 * drift + Math.cos(6 * u))
  const wind = .47 * chop + .21 * Math.sin(19 * v + 7 * u + 2 * swell + chop)
  return wind + .085 * Math.sin(31 * v - 9 * u + 1.3 * drift)
    + ripple(px - 324, py - 446, 335)
    + .8 * ripple(px - 756, py - 144, 303)
    + .56 * ripple(px - 56, py - 195, 215)
}

function shade(pixels: Uint8ClampedArray, offset: number, slope: number) {
  const glint = slope > 0
  const level = Math.min(1, Math.abs(slope))
  pixels[offset] = glint ? 248 : 12
  pixels[offset + 1] = glint ? 254 : 48
  pixels[offset + 2] = glint ? 255 : 86
  pixels[offset + 3] = 255 * (glint ? level * (.14 + .55 * level ** 2) : level * .34)
}

export function waterTexture() {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')
  if (!context) return 'none'
  const image = context.createImageData(width, height)
  const stride = width + 1
  const heights = new Float32Array(stride * (height + 1))
  for (let y = 0; y <= height; y++) {
    for (let x = 0; x <= width; x++) {
      heights[y * stride + x] = surface(x, y)
    }
  }
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * stride + x
      const dx = heights[i + 1] - heights[i]
      const dy = heights[i + stride] - heights[i]
      shade(image.data, 4 * (y * width + x), 1.8 * dy + .92 * dx)
    }
  }
  context.putImageData(image, 0, 0)
  return 'url(' + canvas.toDataURL('image/png') + ')'
}
