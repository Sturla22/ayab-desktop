import { rectangle, type Point, type ImageSource } from './trace'

export type Region = { x: number; y: number; w: number; h: number; corners?: Point[] }

// Work on a bounded luminance map. Shaded charts on graph paper and separate
// motifs on white paper need different minimum ink densities.
export function detectCharts(image: ImageSource) {
  const scale = Math.max(1, Math.ceil(Math.max(image.width, image.height) / 1100))
  const w = Math.floor(image.width / scale),
    h = Math.floor(image.height / scale)
  const pixels = new Uint8Array(w * h),
    hist = new Uint32Array(256)
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * image.width + x) * scale * 4
      const v = ((3 * image.data[i] + 6 * image.data[i + 1] + image.data[i + 2]) / 10) | 0
      pixels[y * w + x] = v
      hist[v]++
    }
  let paper = 255,
    bright = 0
  while (paper > 0 && (bright += hist[paper]) < pixels.length * 0.12) paper--
  if (paper < 130) return []
  const stack = new Int32Array(w * h)
  const found: Region[] = []
  function components(threshold: number, radius: number, density: number) {
    const sum = new Uint32Array(w * h)
    for (let y = 0; y < h; y++) {
      let count = 0
      for (let x = 0; x < w; x++) {
        const i = y * w + x
        if (pixels[i] < threshold) count++
        sum[i] = (y ? sum[i - w] : 0) + count
      }
    }
    const cols = new Uint32Array(w),
      rows = new Uint32Array(h)
    const mask = new Uint8Array(w * h)
    const area = (2 * radius + 1) ** 2
    for (let y = radius + 1; y < h - radius; y++)
      for (let x = radius + 1; x < w - radius; x++) {
        const a = (y - radius - 1) * w + x,
          b = (y + radius) * w + x
        const ink = sum[b + radius] - sum[b - radius - 1] - sum[a + radius] + sum[a - radius - 1]
        if (ink >= density * area) mask[y * w + x] = 1
      }
    for (let i = 0; i < mask.length; i++) {
      if (!mask[i]) continue
      let top = h,
        bottom = 0,
        left = w,
        right = 0,
        n = 1,
        size = 0
      stack[0] = i
      mask[i] = 0
      while (n) {
        const p = stack[--n],
          x = p % w,
          y = (p / w) | 0
        top = Math.min(top, y)
        bottom = Math.max(bottom, y)
        left = Math.min(left, x)
        right = Math.max(right, x)
        size++
        cols[x]++
        rows[y]++
        for (const k of [p - 1, p + 1, p - w, p + w])
          if (mask[k]) {
            mask[k] = 0
            stack[n++] = k
          }
      }
      const firstX = left,
        firstY = top,
        lastX = right,
        lastY = bottom
      if (density > 0.5) {
        const minCol = (bottom - top + 1) * 0.95,
          minRow = (right - left + 1) * 0.68
        while (left < right && cols[left] < minCol) left++
        while (right > left && cols[right] < minCol) right--
        while (top < bottom && rows[top] < minRow) top++
        while (bottom > top && rows[bottom] < minRow) bottom--
      }
      cols.fill(0, firstX, lastX + 1)
      rows.fill(0, firstY, lastY + 1)
      const width = right - left + 1,
        height = bottom - top + 1
      if (
        width > w * 0.93 ||
        height > h * 0.93 ||
        Math.min(width, height) < Math.max(18, Math.min(w, h) * 0.045) ||
        width * height < w * h * 0.006 ||
        size < width * height * 0.15
      )
        continue
      const pad = density > 0.5 ? radius : -radius
      found.push({
        x: (left - pad) * scale,
        y: (top - pad) * scale,
        w: (width + 2 * pad) * scale,
        h: (height + 2 * pad) * scale,
      })
    }
  }
  if (paper >= 230) components(paper * 0.87, 2, 0.92)
  if (!found.length && paper >= 230 && Math.min(w, h) >= 100) {
    const ruled = ruledPage(pixels, w, h, scale, paper * 0.86)
    if (ruled) found.push(ruled)
  }
  if (!found.length) components(paper * 0.6, Math.max(2, Math.round(Math.min(w, h) * 0.009)), 0.045)
  return found
    .sort((a, b) => b.w * b.h - a.w * a.h)
    .slice(0, 16)
    .sort((a, b) => a.y - b.y || a.x - b.x)
}

// A continuous dark frame separated from the artwork by white space is
// useful for measuring perspective. Require a consistent band on ALL sides.
export function chartCorners(image: ImageSource, r: Region) {
  if (r.corners) return r.corners.map((p) => ({ ...p }))
  const bounds = rectangle(r.x, r.y, r.w, r.h)
  if (Math.min(r.w, r.h) < 100) return bounds
  function side(vertical: boolean, end: boolean) {
    const depth = vertical ? r.w : r.h
    const extent = vertical ? r.h : r.w
    const edges: number[] = [],
      gaps: number[] = []
    let slope = 0,
      variance = 0,
      mean = 0
    for (let i = 0; i < 40; i++) {
      const t = (i + 0.5) / 50 + 0.1
      const across = Math.floor(extent * t)
      function light(d: number) {
        const k = end ? depth - d - 1 : d
        const x = r.x + (vertical ? k : across),
          y = r.y + (vertical ? across : k)
        return image.data[(y * image.width + x) * 4 + 1]
      }
      let d = 0
      while (d < depth * 0.1 && light(d) > 90) d++
      const start = d
      while (d < depth * 0.15 && light(d) <= 130) d++
      if (d - start < 3 || d - start > depth * 0.06) return
      const pos = end ? depth - d : d
      mean += pos / 40
      slope += (t - 0.5) * pos
      variance += (t - 0.5) ** 2
      edges.push(pos)
      let gap = 0
      while (gap < depth * 0.12 && light(d + gap) > 130) gap++
      gaps.push(gap)
    }
    slope /= variance
    if (
      edges.some(
        (p, i) => Math.abs(p - mean - slope * ((i + 0.5) / 50 - 0.4)) > Math.max(2, depth * 0.005),
      )
    )
      return
    const margin = gaps.sort((a, b) => a - b)[2]
    if (margin < 2 || margin > depth * 0.08) return
    return { m: slope / extent, b: mean + (end ? -margin : margin) - slope / 2 }
  }
  const left = side(true, false),
    right = side(true, true),
    top = side(false, false),
    bottom = side(false, true)
  if (!left || !right || !top || !bottom) return bounds
  return [left, right, right, left].map((v, i) => {
    const h = i < 2 ? top : bottom
    const x = (v.b + v.m * h.b) / (1 - v.m * h.m)
    return { x: r.x + x, y: r.y + h.m * x + h.b }
  })
}

// For a pale ruled chart filling most of a scan, find the four extremes
// where two rules meet. Ignore isolated specks and dashed selection borders.
function ruledPage(
  data: Uint8Array,
  w: number,
  h: number,
  scale: number,
  threshold: number,
): Region | undefined {
  const corners = []
  for (const [sx, sy] of [
    [1, 1],
    [-1, 1],
    [-1, -1],
    [1, -1],
  ]) {
    let best = Infinity,
      corner
    for (let j = 0; j < h * 0.28; j++)
      for (let i = 0; i < w * 0.28; i++) {
        if (i + j >= best) break
        const x = sx === 1 ? i : w - 1 - i,
          y = sy === 1 ? j : h - 1 - j
        const k = y * w + x
        if (data[k] > threshold) continue
        let hit = true
        for (let n = 1; n <= 4; n++) {
          if (data[k + sx * n] > threshold || data[k + sy * w * n] > threshold) {
            hit = false
            break
          }
        }
        if (hit) {
          best = i + j
          corner = { x: (x + Number(sx < 0)) * scale, y: (y + Number(sy < 0)) * scale }
        }
      }
    if (!corner) return
    corners.push(corner)
  }
  const [a, b, c, d] = corners
  // Require a large, nearly rectangular chart with consistent tilt on opposing sides.
  if (
    Math.abs(b.y - a.y) < 3 ||
    Math.abs(b.y - a.y - (c.y - d.y)) > h * scale * 0.04 ||
    Math.abs(d.x - a.x - (c.x - b.x)) > w * scale * 0.04 ||
    Math.abs((b.y - a.y) / (b.x - a.x) + (d.x - a.x) / (d.y - a.y)) > 0.08
  )
    return
  const x = Math.min(a.x, d.x),
    y = Math.min(a.y, b.y)
  return { x, y, w: Math.max(b.x, c.x) - x, h: Math.max(c.y, d.y) - y, corners }
}
