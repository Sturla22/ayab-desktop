import { colorDistance, indexPixels, rgb } from './pattern'

export type Point = { x: number; y: number }
export type ImageSource = Pick<ImageData, 'width' | 'height' | 'data'>
export type TraceMode = 'art' | 'blocks' | 'symbols' | 'card' | 'fabric'
export type Weave = { x: number[]; y: number[] }
export type TraceOptions = {
  weave?: Weave
  bend?: number
  normalize?: boolean
  invert?: boolean
  colorInk?: boolean
  templates?: Point[]
  suggest?: Point[]
  onAmbiguous?: (x: number, y: number, alternative: number) => void
}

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

function shiftAt(offsets: number[], t: number) {
  const index = Math.min(1, Math.max(0, t)) * (offsets.length - 1)
  const a = Math.floor(index)
  return offsets[a] + (index - a) * (offsets[Math.ceil(index)] - offsets[a])
}
// Map the unit square onto the four outside corners of a photographed chart.
// The preview grid and the sampler must use exactly the same perspective.
export function project([a, b, c, d]: Point[], bend = 0, weave?: Weave) {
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
    if (weave) {
      const dx = shiftAt(weave.x, v)
      v += shiftAt(weave.y, u)
      u += dx
    }
    v += bend * 4 * u * (1 - u)
    const scale = 1 + g * u + h * v
    return {
      x: (a.x + (b.x - a.x + g * b.x) * u + (d.x - a.x + h * d.x) * v) / scale,
      y: (a.y + (b.y - a.y + g * b.y) * u + (d.y - a.y + h * d.y) * v) / scale,
    }
  }
}

function sampler(image: ImageSource, corners: Point[], bend = 0, weave?: Weave) {
  const map = project(corners, bend, weave)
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
export function gridSize(image: ImageSource, corners: Point[], bed: number, bend = 0) {
  const sample = sampler(image, corners, bend),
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
        if (i)
          edges[i] += Math.max(
            0,
            Math.abs(data[p] - data[previous]) - 8,
            Math.abs(data[p + 1] - data[previous + 1]) - 8,
            Math.abs(data[p + 2] - data[previous + 2]) - 8,
          )
        previous = p
      }
    }
    const total = edges.reduce((a, b) => a + b, 0)
    if (!total) return 0
    // Rule out harmonics at the source pixel frequency.
    const size = dimensions(corners)[horizontal ? 0 : 1]
    let best = 0.12,
      count = 0
    for (let k = 3; k <= Math.min(limit, n / 4, size / 3); k++) {
      let aligned = 0,
        shifted = 0
      for (let i = 1; i < n; i++) {
        if (!edges[i]) continue
        const angle = (2 * Math.PI * i * k) / n
        aligned += edges[i] * Math.cos(angle)
        shifted += edges[i] * Math.sin(angle)
      }
      // On a small scan a one-pixel crop error can be a quarter of a cell.
      // Blend periodicity with alignment so half-cell offsets still score zero.
      const score = (Math.hypot(aligned, shifted) + aligned) / (2 * total)
      if (score > best * (count ? 1.08 : 1)) {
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
  options: TraceOptions = {},
): Chart {
  const sample = sampler(image, corners, options.bend, options.weave),
    data = image.data
  const symbols = mode === 'symbols'
  const gain = options.normalize ? paperGain(image, sample) : () => 1
  const card = mode === 'card'
  const binary =
    colors === 2 && !options.colorInk && mode !== 'fabric' && !options.templates && !options.suggest
  const templates = symbols ? options.templates?.map(({ x, y }) => glyph(x, y)) : undefined
  function glyph(x: number, y: number) {
    const bits = new Uint8Array(49)
    const scale = gain((x + 0.5) / width, (y + 0.5) / height)
    for (let k = 0; k < 49; k++) {
      const p = sample(
        (x + 0.5 + ((k % 7) - 3) * 0.1) / width,
        (y + 0.5 + (Math.floor(k / 7) - 3) * 0.1) / height,
      )
      bits[k] = Number(light(data, p) * scale < cutoff)
    }
    return bits
  }
  if (symbols && options.suggest) {
    // Sample at most 4096 cells. Choose frequent, distinct representatives
    // before asking the user to associate the marks with yarns.
    const marks = new Map<
      string,
      { at: Point; bits: Uint8Array; count: number; distance: number }
    >()
    const stride = Math.max(1, (width * height) / 4096)
    for (let i = 0; i < width * height; i += stride) {
      const x = Math.floor(i) % width,
        y = Math.floor(i / width)
      const bits = glyph(x, y)
      const key = bits.join('')
      const seen = marks.get(key)
      if (seen) seen.count++
      else marks.set(key, { at: { x, y }, bits, count: 1, distance: 49 })
    }
    const choices: Point[] = []
    while (choices.length < colors) {
      let best = 0,
        choice
      for (const mark of marks.values()) {
        const score = mark.distance * Math.sqrt(mark.count)
        if (score > best) {
          best = score
          choice = mark
        }
      }
      if (!choice) break
      choices.push(choice.at)
      for (const mark of marks.values()) {
        let d = 0
        for (let i = 0; i < 49; i++) d += choice.bits[i] ^ mark.bits[i]
        mark.distance = Math.min(mark.distance, d)
      }
    }
    options.suggest.push(...choices)
  }
  // Stay inside printed cells. For continuous artwork average the whole patch.
  const steps = symbols ? 7 : mode === 'blocks' ? 3 : 5
  const span = symbols ? 0.63 : mode === 'blocks' ? 0.42 : mode === 'fabric' ? 0.76 : 1
  const total = steps * steps
  function cell(x: number, y: number) {
    const u = (x + 0.5) / width,
      v = (y + 0.5) / height
    const scale = gain(u, v)
    if (card) {
      // Sample an annulus around the center. A printed pilot dot alone
      // should not pass as a punched hole.
      let dark = 0
      for (let k = 0; k < 16; k++) {
        const angle = (k * Math.PI) / 8
        const p = sample(
          u + (0.21 * Math.cos(angle)) / width,
          v + (0.21 * Math.sin(angle)) / height,
        )
        if (light(data, p) * scale < cutoff) dark++
      }
      return Number(options.invert ? dark < 8 : dark > 8)
    }
    if (templates?.length) {
      const mark = glyph(x, y)
      let best = Infinity,
        second = Infinity,
        alternative = 0,
        choice = 0
      templates.forEach((t, id) => {
        // A slightly displaced cross may overlap very little of its example.
        // Compare ink coverage as well as shape, keeping the same 0–49 scale.
        let different = 0,
          balance = 0
        for (let j = 0; j < 49; j++) {
          different += mark[j] ^ t[j]
          balance += mark[j] - t[j]
        }
        const d = (different + 3 * Math.abs(balance)) / 4
        if (d < best) {
          second = best
          alternative = choice
          best = d
          choice = id
        } else if (d < second) {
          second = d
          alternative = id
        }
      })
      // Exact matches include the examples themselves. Review near-ties only.
      if (best > 0 && second - best <= 1) options.onAmbiguous?.(x, y, alternative)
      return choice
    }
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
          if (light(data, p) * scale < cutoff) {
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
    if (binary) {
      const diff = ((3 * red + 6 * green + blue) * scale) / (10 * total) - cutoff
      if (Math.abs(diff) < 12) options.onAmbiguous?.(x, y, diff < 0 ? 0 : 1)
      return diff < 0 ? 1 : 0
    }
    red = Math.min(255 * total, red * scale)
    green = Math.min(255 * total, green * scale)
    blue = Math.min(255 * total, blue * scale)
    return (
      (Math.round(red / total) << 16) | (Math.round(green / total) << 8) | Math.round(blue / total)
    )
  }
  // Keep canvas order while editing. Reverse exactly once on import into AYAB.
  const rows = Array.from({ length: height }, (_, y) =>
    Array.from({ length: width }, (_, x) => cell(x, y)),
  )
  if (templates?.length) return { rows, colors: symbolPalette.slice(0, colors) }
  if (binary || card) return { rows, colors: ['#ffffff', '#000000'] }
  if (symbols) return { rows, colors: symbolPalette.slice(0, 4) }
  const result = options.templates
    ? { colors: options.templates.map((p) => rgb(rows[p.y][p.x])), rows }
    : indexPixels(rows, colors, mode === 'blocks')
  if (!options.templates && !options.suggest && !options.onAmbiguous) return result
  const palette = result.colors.map((c) => parseInt(c.slice(1), 16))
  const closest = palette.map(() => Infinity)
  rows.forEach((row, y) =>
    row.forEach((pixel, x) => {
      let first = Infinity,
        second = Infinity,
        choice = 0,
        alternative = 0
      palette.forEach((c, i) => {
        const d = colorDistance(pixel, c, mode === 'blocks')
        if (d < first) {
          second = first
          alternative = choice
          first = d
          choice = i
        } else if (d < second) {
          second = d
          alternative = i
        }
      })
      if (options.templates) result.rows[y][x] = choice
      if (options.suggest && first < closest[choice]) {
        options.suggest[choice] = { x, y }
        closest[choice] = first
      }
      if (first > 0 && first >= second * 0.75 && choice === result.rows[y][x])
        options.onAmbiguous?.(x, y, alternative)
    }),
  )
  return result
}

export const symbolPalette = ['#ffffff', '#33866e', '#e6a928', '#54332f', '#5560ad', '#cb5470']

export function dimensions([a, b, c, d]: Point[]) {
  const length = (p: Point, q: Point) => Math.hypot(p.x - q.x, p.y - q.y)
  return [(length(a, b) + length(c, d)) / 2, (length(a, d) + length(b, c)) / 2]
}

function padded(
  image: ImageSource,
  corners: Point[],
  left: number,
  top: number,
  right = left,
  bottom = top,
) {
  return corners.map(({ x, y }, i) => ({
    x: Math.max(0, Math.min(image.width, x + (i === 0 || i === 3 ? -left : right))),
    y: Math.max(0, Math.min(image.height, y + (i < 2 ? -top : bottom))),
  }))
}

// Keep the user's crop. When edge placement changes the estimate, offer
// the other plausible sizes instead of silently changing the selection.
export function gridChoices(image: ImageSource, corners: Point[], bed: number, bend = 0) {
  const choices: number[][] = []
  for (const margin of [0, 2, -2]) {
    const crop = margin ? padded(image, corners, margin, margin) : corners
    if (!validCrop(crop)) continue
    const [w, h] = gridSize(image, crop, bed, bend)
    if (w && h && !choices.some(([x, y]) => x === w && y === h)) choices.push([w, h])
  }
  return choices
}

// A crop can be shifted as well as too wide or narrow. Fit each pair of
// edges together, limiting the search to less than half a cell on each side.
export function snapGrid(
  image: ImageSource,
  corners: Point[],
  width: number,
  height: number,
  bend = 0,
) {
  const size = dimensions(corners)
  function offsets(horizontal: boolean, count: number) {
    const reach = Math.min(6, Math.floor((size[horizontal ? 0 : 1] / count) * 0.45))
    const stride = Math.max(1, Math.ceil(count / 64))
    let best = 0,
      distance = 0,
      shift = [0, 0]
    for (let start = -reach; start <= reach; start++)
      for (let end = -reach; end <= reach; end++) {
        const crop = horizontal
          ? padded(image, corners, start, 0, end, 0)
          : padded(image, corners, 0, start, 0, end)
        if (!validCrop(crop)) continue
        const sample = sampler(image, crop, bend)
        const at = (t: number, f: number) =>
          light(image.data, horizontal ? sample(t, f) : sample(f, t))
        let score = 0
        for (let k = 1; k < count; k += stride)
          for (let l = 0; l < 32; l++) {
            const f = (l + 0.5) / 32
            // A gray rule looks dark on paper and light on filled cells.
            // Ignore ordinary color changes between adjacent cells.
            const a = at((k - 0.3) / count, f),
              b = at((k + 0.3) / count, f)
            const line = at(k / count, f)
            score += Math.max(0, Math.min(a, b) - line, line - Math.max(a, b))
          }
        const move = Math.max(Math.abs(start), Math.abs(end))
        if (score > best || (score === best && move < distance)) {
          best = score
          distance = move
          shift = [start, end]
        }
      }
    return shift
  }
  const [left, right] = offsets(true, width)
  const [top, bottom] = offsets(false, height)
  const adjusted = padded(image, corners, left, top, right, bottom)
  return validCrop(adjusted) ? adjusted : corners
}

// Estimate white paper in overlapping patches, then interpolate the gain.
// Limit amplification in solid ink regions.
function paperGain(image: ImageSource, sample: ReturnType<typeof sampler>) {
  const n = 8,
    gains: number[] = []
  for (let y = 0; y <= n; y++)
    for (let x = 0; x <= n; x++) {
      const patch: number[] = []
      for (let j = -5; j <= 5; j++)
        for (let i = -5; i <= 5; i++) {
          const u = (x + i / 5) / n,
            v = (y + j / 5) / n
          if (u >= 0 && u <= 1 && v >= 0 && v <= 1) patch.push(light(image.data, sample(u, v)))
        }
      patch.sort((a, b) => a - b)
      const paper = patch[Math.floor(0.9 * patch.length)]
      gains.push(paper < 75 ? 1 : Math.min(2, 245 / paper))
    }
  return (u: number, v: number) => {
    const x = u * n,
      y = v * n,
      i = Math.floor(x),
      j = Math.floor(y)
    const start = j * (n + 1) + i
    const blend = (k: number) => gains[k] + (x - i) * (gains[k + 1] - gains[k])
    return blend(start) * (1 - y + j) + blend(start + n + 1) * (y - j)
  }
}

// A physical card has a mark at each cell center, including small guide holes.
// Prefer the fundamental over higher harmonics and ignore the joining edges.
export function cardRows(
  image: ImageSource,
  corners: Point[],
  columns: number,
  bend = 0,
  lightHoles = false,
) {
  const sample = sampler(image, corners, bend)
  const [w, h] = dimensions(corners)
  const expected = (h * columns) / w
  const n = Math.min(1024, Math.ceil(h))
  const profile = new Float64Array(n)
  for (let i = 0; i < n; i++)
    for (let x = 0; x < columns; x++) {
      const at = (dx: number) => light(image.data, sample((x + 0.5 + dx) / columns, (i + 0.5) / n))
      const contrast = (at(-0.43) + at(0.43)) / 2 - at(0)
      profile[i] += Math.max(0, (lightHoles ? -contrast : contrast) - 10)
    }
  const total = profile.reduce((a, b) => a + b, 0)
  let rows = 0,
    best = 0.15 * total
  for (
    let r = Math.max(2, Math.floor(expected * 0.55));
    r <= Math.min(n / 3, expected * 1.7);
    r++
  ) {
    let score = 0
    for (let i = 0; i < n; i++) score -= profile[i] * Math.cos((2 * Math.PI * r * (i + 0.5)) / n)
    if (score > best) {
      rows = r
      best = score
    }
  }
  return rows
}

// Autocorrelate short, high-pass profiles across the knit. Reject weak
// texture and prefer the first strong peak over doubled stitch pitches.
export function fabricSize(image: ImageSource, corners: Point[], bed: number, gaugeRatio: number) {
  const sample = sampler(image, corners),
    size = dimensions(corners)
  function count(horizontal: boolean, limit: number) {
    const n = Math.min(1024, Math.floor(size[horizontal ? 0 : 1]))
    const max = Math.min(100, Math.floor(n / 3))
    const min = Math.max(3, Math.ceil(n / limit))
    const scores = new Float64Array(max + 2)
    const line = new Float64Array(n)
    for (let j = 0; j < 20; j++) {
      const f = (j + 0.5) / 20
      for (let i = 0; i < n; i++) {
        const t = (i + 0.5) / n
        line[i] = light(image.data, horizontal ? sample(t, f) : sample(f, t))
      }
      let energy = 0
      for (let i = 0; i < n - 1; i++) {
        line[i] -= line[i + 1]
        energy += line[i] ** 2
      }
      if (energy < 12 * n) continue
      for (let lag = min - 1; lag <= max + 1; lag++) {
        let dot = 0
        for (let i = 0; i < n - 1 - lag; i++) dot += line[i] * line[i + lag]
        scores[lag] += dot / energy
      }
    }
    let best = 3,
      period = 0
    for (let i = min; i <= max; i++)
      if (scores[i] > best && scores[i] >= scores[i - 1] && scores[i] >= scores[i + 1]) {
        best = scores[i] * 1.2
        const curve = 2 * scores[i] - scores[i - 1] - scores[i + 1]
        period = i + (curve ? (scores[i + 1] - scores[i - 1]) / (2 * curve) : 0)
      }
    return period ? Math.min(limit, Math.round(n / period)) : 0
  }
  const cols = count(true, bed),
    rows = count(false, 2000)
  const ratio = (gaugeRatio * size[1]) / size[0]
  if (cols) return [cols, Math.min(2000, Math.max(1, Math.round(cols * ratio)))]
  if (rows) return [Math.min(bed, Math.max(2, Math.round(rows / ratio))), rows]
  return [0, 0]
}

// Measure how the phase of the repeating loop texture changes across strips.
// Remove the linear trend already covered by the four manually placed corners.
export function followFabric(
  image: ImageSource,
  corners: Point[],
  width: number,
  height: number,
): Weave | undefined {
  const sample = sampler(image, corners)
  const size = dimensions(corners)
  function axis(horizontal: boolean, count: number, across: number) {
    if (count < 4 || across < 4 || size[horizontal ? 0 : 1] / count < 4) return
    const strips = Math.min(64, across)
    const phase: number[] = []
    const tau = Math.PI * 2
    let strong = 0
    for (let strip = 0; strip < strips; strip++) {
      let cos = 0,
        sin = 0,
        energy = 0
      for (let j = 0; j < 5; j++) {
        const f = (strip + (j + 0.5) / 5) / strips
        let prev = 0
        for (let k = 0; k < count; k++) {
          for (let i = 0; i < 8; i++) {
            const t = (k + (i + 0.5) / 8) / count
            const value = light(image.data, horizontal ? sample(t, f) : sample(f, t))
            if (i || k) {
              const change = Math.max(-50, Math.min(50, value - prev))
              cos += change * Math.cos((tau * i) / 8)
              sin += change * Math.sin((tau * i) / 8)
              energy += Math.abs(change)
            }
            prev = value
          }
        }
      }
      // A short run is more likely to look periodic by chance.
      const coherence = Math.max(0.09, 0.4 / Math.sqrt(count))
      const good = energy > count * 20 && Math.hypot(cos, sin) > energy * coherence
      if (good) strong++
      const last = phase.at(-1) ?? 0
      const angle = Math.atan2(sin, cos) / tau
      phase.push(good ? angle + Math.round(last - angle) : last)
    }
    if (strong < strips * 0.7) return
    const offsets = phase.map((v, i) => {
      const baseline = phase[0] + ((phase[strips - 1] - phase[0]) * i) / (strips - 1)
      const smooth = ((phase[i - 1] ?? v) + 2 * v + (phase[i + 1] ?? v)) / 4
      return (smooth - baseline) / count
    })
    offsets[0] = offsets[strips - 1] = 0
    // A sudden jump or a fold needs a smaller crop instead.
    if (
      offsets.some(
        (v, i) => Math.abs(v) * count > 2 || (i && Math.abs(v - offsets[i - 1]) * strips > 0.55),
      )
    )
      return
    return offsets
  }
  const x = axis(true, width, height),
    y = axis(false, height, width)
  if (x || y) return { x: x ?? [0], y: y ?? [0] }
}

// Invert the preview map for a click on the photographed legend example.
export function cellAt(
  corners: Point[],
  bend: number,
  width: number,
  height: number,
  p: Point,
  weave?: Weave,
) {
  const map = project(corners, bend, weave)
  let u = 0.5,
    v = 0.5
  for (let i = 0; i < 8; i++) {
    const a = map(u, v),
      b = map(u + 0.001, v),
      c = map(u, v + 0.001)
    const bx = b.x - a.x,
      by = b.y - a.y,
      cx = c.x - a.x,
      cy = c.y - a.y
    const det = bx * cy - by * cx
    u += (0.001 * ((p.x - a.x) * cy - (p.y - a.y) * cx)) / det
    v += (0.001 * ((p.y - a.y) * bx - (p.x - a.x) * by)) / det
  }
  if (u >= 0 && u < 1 && v >= 0 && v < 1)
    return { x: Math.floor(u * width), y: Math.floor(v * height) }
}

export function cardPattern(rows: number[][], trim: boolean, first: number) {
  let top = 0,
    end = rows.length
  if (trim) {
    const solid = (i: number) => rows[i].every((id) => id === 1)
    if (end > 2 && solid(0) && solid(1)) top = 2
    if (end - top > 2 && solid(end - 1) && solid(end - 2)) end -= 2
  }
  const count = end - top
  const offset = Number.isInteger(first) && first >= 1 && first <= count ? first - 1 : 0
  const sourceRow = (y: number) => top + ((y + count - offset) % count)
  return { rows: Array.from({ length: count }, (_, y) => rows[sourceRow(y)]), sourceRow }
}

// Reuse painted corrections only within the current aligned crop. Match the
// original ink shape (or mean colour) as well as the original class. Ambiguous
// examples cancel each other. Suggestions never paint over user edits.
export function similarCorrections(
  image: ImageSource,
  corners: Point[],
  before: number[][],
  after: number[][],
  symbols: boolean,
  cutoff: number,
  bend = 0,
  weave?: Weave,
) {
  const w = before[0].length,
    h = before.length
  const sample = sampler(image, corners, bend, weave)
  function key(x: number, y: number) {
    let shape = 0,
      r = 0,
      g = 0,
      b = 0
    for (let j = -2; j <= 2; j++)
      for (let i = -2; i <= 2; i++) {
        const pos = sample((x + 0.5 + i * 0.15) / w, (y + 0.5 + j * 0.15) / h)
        if (symbols) shape = shape * 2 + Number(light(image.data, pos) < cutoff)
        else {
          r += image.data[pos]
          g += image.data[pos + 1]
          b += image.data[pos + 2]
        }
      }
    return symbols
      ? shape
      : Math.floor(r / 400) * 256 + Math.floor(g / 400) * 16 + Math.floor(b / 400)
  }
  const edits = new Map<number, Map<number, number>>()
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const from = before[y][x],
        to = after[y][x]
      if (from === to) continue
      if (!edits.has(from)) edits.set(from, new Map())
      const votes = edits.get(from)!,
        id = key(x, y)
      votes.set(id, votes.has(id) && votes.get(id) !== to ? -1 : to)
    }
  const suggestions = []
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const from = before[y][x]
      if (from !== after[y][x] || !edits.has(from)) continue
      const yarn = edits.get(from)!.get(key(x, y))
      if (yarn !== undefined && yarn >= 0) suggestions.push({ x, y, yarn })
      if (suggestions.length === 500) return suggestions
    }
  return suggestions
}
