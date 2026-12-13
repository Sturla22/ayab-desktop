// Rows are stored in knitting order (bottom first). Yarn IDs are zero-based.
export type Pattern = { rows: readonly (readonly number[])[]; colors: string[] }
export type Mode = 'slip' | 'single' | 'classic' | 'circular' | 'middle' | 'pluto'
export type Settings = {
  machine: number
  start: number
  end?: number
  copies: number
  mirror: boolean
  offset: number
  mode: Mode
  repeat?: boolean
  silent?: boolean
  continuous?: boolean
  range?: [number, number]
  // Absolute design pass to select first on a fresh controller connection.
  resume?: number
  selectionDirection?: number
  align?: 'left' | 'center' | 'right'
}
export type Pass = { row: number; yarn: number; ordinal: number; count: number; blank: boolean }
export type Job = ReturnType<typeof plan>

function separation(mode: Mode, n: number, row: number, k: number, count: number) {
  if (mode === 'single') return { yarn: 0, blank: false }
  if (mode === 'classic' && n === 2) return { yarn: (row + k) % 2, blank: false }
  const last = k === count - 1
  if (mode === 'middle')
    return {
      yarn: k === 0 ? row % 2 : last ? (row + 1) % 2 : Math.floor((k + 3) / 2),
      blank: !last && k % 2 === 1,
    }
  if (mode === 'pluto')
    return {
      yarn: n - 1 - Math.floor(((row * count + k + 1) % (2 * n)) / 2),
      blank: k > 0 && !last && k % 2 === 0,
    }
  return { yarn: k >> 1, blank: k % 2 === 1 }
}

export function plan(pattern: Pattern, settings: Settings) {
  const { machine, start, copies, mirror, offset, mode, range, align } = settings
  const { colors } = pattern
  const height = pattern.rows.length,
    full = pattern.rows[0]?.length * copies
  const bed = machine === 2 ? 112 : 200
  const [left, right] = range ?? [0, bed - 1]
  const width = Math.min(full, right - left + 1)
  const space = right - left + 1 - full
  const origin =
    left + (align === 'left' ? 0 : align === 'right' ? space : Math.ceil(space / 2)) + offset
  const first = Math.max(left, origin)
  const ribber = mode !== 'slip' && mode !== 'single'
  const n = Math.max(2, colors.length)
  if (
    ![machine, start, copies, offset, left, right].every(Number.isInteger) ||
    machine < 0 ||
    machine > 2 ||
    !height ||
    height > 2000 ||
    start < 1 ||
    start > height ||
    copies < 1 ||
    width < 2 ||
    left < 0 ||
    right >= bed ||
    full > bed ||
    origin > right - width + 1 ||
    origin + full < left + width ||
    !colors.length ||
    n > (mode === 'single' || mode === 'circular' ? 2 : 6) ||
    !['single', 'slip', 'classic', 'middle', 'pluto', 'circular'].includes(mode)
  )
    throw Error('Check the pattern width, needle position and start row.')
  const cycle: Pass[] = []
  const rows = pattern.rows.map((original, i) => {
    if (
      original.length * copies !== full ||
      original.some((y) => !Number.isInteger(y) || y < 0 || y >= colors.length)
    )
      throw Error('Invalid stitch data.')
    // Stitch IDs are immutable. Palette edits change colors, never the rows.
    let row = original
    if (copies !== 1 || mirror || width !== full) {
      const transformed = new Array<number>(width)
      for (let x = 0; x < width; x++) {
        const pos = first - origin + x
        transformed[x] = original[(mirror ? full - 1 - pos : pos) % original.length]
      }
      row = transformed
    }
    const used: number[] = []
    if (mode === 'slip') {
      let present = 0
      for (const id of row) present |= 1 << id
      for (let y = 0; y < colors.length; y++) if (present & (1 << y)) used.push(y)
    }
    const count =
      mode === 'slip'
        ? 2 * used.length
        : mode === 'single'
          ? 1
          : mode === 'circular' || (mode === 'classic' && n > 2)
            ? 2 * n
            : 2 * n - 2
    for (let k = 0; k < count; k++) {
      const selection =
        mode === 'slip' ? { yarn: used[k >> 1], blank: false } : separation(mode, n, i, k, count)
      cycle.push({
        row: i + 1,
        ordinal: k + 1,
        count,
        yarn: selection.yarn,
        blank: selection.blank,
      })
    }
    return row
  })
  const end = settings.end ?? height
  if (!Number.isInteger(end) || end < start || end > height || (end < height && settings.repeat))
    throw Error('Choose a valid final design row or turn off repeat.')
  const passes =
    start === 1 && end === height ? cycle : cycle.filter((p) => p.row >= start && p.row <= end)
  const resume = settings.resume ?? 0
  if (!Number.isSafeInteger(resume) || resume < 0 || (!settings.repeat && resume >= passes.length))
    throw Error('Choose a pass in this pattern.')
  return {
    resume,
    end,
    selectionDirection: settings.selectionDirection,
    rows,
    passes,
    cycle,
    width,
    height,
    colors,
    first,
    bed,
    machine,
    mode,
    ribber,
    n,
    left: range && ribber ? left : first,
    right: range && ribber ? right : first + width - 1,
    repeat: settings.repeat,
    flags: (settings.silent ? 0 : 2) | (settings.continuous ? 1 : 0),
  }
}

// Keep ribber yarn rotations running across repeats, even with an odd image height.
export function passAt(job: Job, index: number): Pass | undefined {
  if (index < job.passes.length || !job.repeat) return job.passes[index]
  const offset = index - job.passes.length
  const pass = job.cycle[offset % job.cycle.length]
  if (!job.ribber) return pass
  const row = pass.row - 1 + job.height * (1 + Math.floor(offset / job.cycle.length))
  return { ...pass, ...separation(job.mode, job.n, row, pass.ordinal - 1, pass.count) }
}

export function mask(job: Job, index: number) {
  const bits = Array<number>(job.bed / 8).fill(0)
  const pass = passAt(job, index)
  if (!pass || pass.blank) return bits
  const row = job.rows[pass.row - 1]
  // Ribber yarn zero also selects the unused needles either side of the artwork.
  const background = job.ribber && pass.yarn === 0
  if (background) bits.fill(255)
  for (let i = 0; i < row.length; i++) {
    if ((row[i] === pass.yarn) !== background) {
      const x = job.first + i
      bits[x >> 3] ^= 1 << (x % 8)
    }
  }
  return bits
}

export function needle(i: number, bed: number) {
  return i < bed / 2 ? 'L' + (bed / 2 - i) : 'R' + (i - bed / 2 + 1)
}

export function rgb(n: number) {
  return '#' + n.toString(16).padStart(6, '0')
}

// Preserve flat artwork exactly. For photos reduce the weighted color histogram
// before assigning yarn numbers, so their order is independent of mirroring.
export function indexPixels(pixels: number[][], limit: number, printed = false) {
  const histogram = new Map<number, number>()
  for (const row of pixels) for (const c of row) histogram.set(c, (histogram.get(c) ?? 0) + 1)
  const values = [...histogram.keys()]
  const dist = (a: number, b: number) => {
    const r = (a >> 16) - (b >> 16)
    const g = ((a >> 8) & 255) - ((b >> 8) & 255)
    const blue = (a & 255) - (b & 255)
    // Emphasize ink color over shadows on a printed page.
    const chroma = printed ? (r - g) ** 2 + (g - blue) ** 2 + (blue - r) ** 2 : 0
    return r * r + g * g + blue * blue + chroma
  }
  let palette = values.slice(0, limit)
  if (values.length > limit) {
    palette = []
    const counts = values.map((v) => histogram.get(v)!)
    const nearest = new Uint32Array(values.length).fill(1e6)
    while (palette.length < limit) {
      let best = -1,
        choice = 0
      values.forEach((v, i) => {
        if (palette.length) nearest[i] = Math.min(nearest[i], dist(v, palette[palette.length - 1]))
        const score = nearest[i] * Math.sqrt(counts[i])
        if (score > best) {
          best = score
          choice = v
        }
      })
      palette.push(choice)
    }
    for (let n = 0; n < 6; n++) {
      const sums = palette.map(() => [0, 0, 0, 0])
      for (let i = 0; i < values.length; i++) {
        const color = values[i]
        const s = sums[closest(color)],
          w = counts[i]
        s[0] += (color >> 16) * w
        s[1] += ((color >> 8) & 255) * w
        s[2] += (color & 255) * w
        s[3] += w
      }
      palette = sums.map(([r, g, b, w], i) =>
        w ? (Math.round(r / w) << 16) | (Math.round(g / w) << 8) | Math.round(b / w) : palette[i],
      )
    }
  }
  function closest(c: number) {
    let winner = 0,
      best = dist(c, palette[0])
    for (let i = 1; i < palette.length; i++) {
      const d = dist(c, palette[i])
      if (d < best) {
        best = d
        winner = i
      }
    }
    return winner
  }
  // Counts are no longer needed. Reuse the histogram for pixel to yarn lookup.
  const swatches = palette.map(rgb)
  const colors: string[] = []
  for (const v of values) {
    const color = swatches[closest(v)]
    if (!colors.includes(color)) colors.push(color)
    histogram.set(v, colors.indexOf(color))
  }
  return { colors, rows: pixels.map((row) => row.map((v) => histogram.get(v)!)) }
}

// An original 20-needle repeat. Each character represents one stitch.
export function garden() {
  const tile = [
    '....................',
    '...o...o...o...o...o',
    '..o.o.o.o.o.o.o.o.o.',
    '...o...o...o...o...o',
    '....................',
    'xx...+...xx...+...xx',
    '.xx.+++..xx..+++..xx',
    '....+.+......+.+....',
    '.........oo.........',
    '...ooo..oooo..ooo...',
    '...oooo..oo..oooo...',
    '.+..oooo.oo.oooo..+.',
    '+++..ooo.oo.ooo..+++',
    '.+......+..+......+.',
    '..o..oo..++..oo..o..',
    '.ooooooo++++ooooooo.',
    '.ooooooo++++ooooooo.',
    '..o..oo..++..oo..o..',
    '.+......+..+......+.',
    '+++..ooo.oo.ooo..+++',
    '.+..oooo.oo.oooo..+.',
    '...oooo..oo..oooo...',
    '...ooo..oooo..ooo...',
    '.........oo.........',
    '....+.+......+.+....',
    '.xx.+++..xx..+++..xx',
    'xx...+...xx...+...xx',
    '....................',
    '...o...o...o...o...o',
    '..o.o.o.o.o.o.o.o.o.',
    '...o...o...o...o...o',
    '....................',
  ]
  const ink = [0x174053, 0xf9e8c6, 0xe96748, 0x55b6a8]
  return tile.map((line) => Array.from(line.repeat(3), (c) => ink['.o+x'.indexOf(c)]))
}
