import { indexPixels } from './pattern'

export type Point = { x: number; y: number }
export type ImageSource = Pick<ImageData, 'width' | 'height' | 'data'>
export type TraceMode = 'art' | 'blocks' | 'symbols'

export function rectangle(x: number, y: number, width: number, height: number) {
  return [
    { x, y },
    { x: x + width, y },
    { x: x + width, y: y + height },
    { x, y: y + height },
  ]
}

export function validCrop(corners: Point[]) {
  return corners.every((a, i) => {
    const b = corners[(i + 1) % 4],
      c = corners[(i + 2) % 4]
    return (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x) >= 1
  })
}

// Map the unit square onto the four outside corners of a photographed chart.
// The preview grid and the sampler must use exactly the same perspective.
export function project([a, b, c, d]: Point[]) {
  const dx = b.x - c.x,
    dy = b.y - c.y,
    ex = d.x - c.x,
    ey = d.y - c.y
  const sx = a.x - b.x + c.x - d.x,
    sy = a.y - b.y + c.y - d.y
  const det = dx * ey - dy * ex
  const g = (sx * ey - sy * ex) / det,
    h = (dx * sy - dy * sx) / det
  return (u: number, v: number) => {
    const scale = 1 + g * u + h * v
    return {
      x: (a.x + (b.x - a.x + g * b.x) * u + (d.x - a.x + h * d.x) * v) / scale,
      y: (a.y + (b.y - a.y + g * b.y) * u + (d.y - a.y + h * d.y) * v) / scale,
    }
  }
}

function sampler(image: ImageSource, corners: Point[]) {
  const map = project(corners)
  return (u: number, v: number) => {
    const { x, y } = map(u, v)
    const col = Math.max(0, Math.min(image.width - 1, Math.floor(x)))
    const row = Math.max(0, Math.min(image.height - 1, Math.floor(y)))
    return (row * image.width + col) * 4
  }
}

function light(data: Uint8ClampedArray, i: number) {
  return (data[i] * 3 + data[i + 1] * 6 + data[i + 2]) / 10
}

// A chart has many aligned color transitions at multiples of one cell.
// Score integer stitch counts by how well edges align with cell boundaries.
export function gridSize(image: ImageSource, corners: Point[], bed: number) {
  const sample = sampler(image, corners),
    data = image.data
  function estimate(horizontal: boolean, limit: number) {
    const n = 1024
    const edges = new Float64Array(n)
    for (let line = 0; line < 128; line++) {
      const across = (line + 0.5) / 128
      let previous = 0
      for (let i = 0; i < n; i++) {
        const t = (i + 0.5) / n
        const p = horizontal ? sample(t, across) : sample(across, t)
        const brightness = light(data, p)
        if (i) edges[i] += Math.max(0, Math.abs(brightness - previous) - 6)
        previous = brightness
      }
    }
    const total = edges.reduce((a, b) => a + b, 0)
    if (!total) return 0
    let best = 0.12,
      count = 0
    for (let k = 3; k <= Math.min(limit, n / 4); k++) {
      let alignment = 0
      for (let i = 1; i < n; i++) alignment += edges[i] * Math.cos((2 * Math.PI * i * k) / n)
      const score = alignment / total
      if (score > best) {
        best = score
        count = k
      }
    }
    return count
  }
  return [estimate(true, bed), estimate(false, 256)]
}

export type Chart = { rows: number[][]; colors: string[] }
export function trace(
  image: ImageSource,
  corners: Point[],
  width: number,
  height: number,
  mode: TraceMode,
  colors: number,
  cutoff: number,
): Chart {
  const sample = sampler(image, corners),
    data = image.data
  const symbols = mode === 'symbols'
  // Stay inside printed cells. For continuous artwork average the whole patch.
  const steps = symbols ? 7 : mode === 'blocks' ? 3 : 5
  const span = symbols ? 0.63 : mode === 'blocks' ? 0.42 : 1
  const total = steps * steps
  function cell(x: number, y: number) {
    let red = 0,
      green = 0,
      blue = 0,
      ink = 0,
      center = 0,
      sumX = 0,
      sumY = 0,
      radius = 0
    for (let j = 0; j < steps; j++)
      for (let i = 0; i < steps; i++) {
        const dx = (i + 0.5) / steps - 0.5,
          dy = (j + 0.5) / steps - 0.5
        const p = sample((x + 0.5 + span * dx) / width, (y + 0.5 + span * dy) / height)
        if (symbols) {
          if (light(data, p) < cutoff) {
            ink++
            sumX += i
            sumY += j
            radius += i * i + j * j
            if (Math.abs(dx) < 0.22 && Math.abs(dy) < 0.22) center++
          }
        } else {
          red += data[p]
          green += data[p + 1]
          blue += data[p + 2]
        }
      }
    if (symbols) {
      // Blank, central dot, diagonal cross, filled square.
      if (center < 3 && ink < 5) return 0
      if (colors === 2) return 1
      if (ink >= 40) return 3
      // A cross has longer arms than a dot. Measure spread around the
      // ink centroid so slight misalignment doesn't turn dots into crosses.
      const spread = radius / ink - (sumX * sumX + sumY * sumY) / (ink * ink)
      return spread > 2.6 ? 2 : 1
    }
    if (colors === 2) return 3 * red + 6 * green + blue < cutoff * 10 * total ? 1 : 0
    return (
      (Math.round(red / total) << 16) | (Math.round(green / total) << 8) | Math.round(blue / total)
    )
  }
  // Keep canvas order while editing. Reverse exactly once on import into AYAB.
  const rows = Array.from({ length: height }, (_, y) =>
    Array.from({ length: width }, (_, x) => cell(x, y)),
  )
  if (colors === 2) return { rows, colors: ['#ffffff', '#000000'] }
  if (symbols) return { rows, colors: ['#ffffff', '#33866e', '#e6a928', '#54332f'] }
  return indexPixels(rows, colors, mode === 'blocks')
}
