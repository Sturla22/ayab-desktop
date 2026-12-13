// Rows are stored in knitting order (bottom first). Yarn IDs are zero-based.
export type Pattern = { rows: number[][]; colors: string[] }
export type Settings = {
  machine: number
  start: number
  copies: number
  mirror: boolean
  offset: number
  slip: boolean
}
export type Pass = { row: number; yarn: number; ordinal: number; count: number }
export type Job = ReturnType<typeof plan>

export function plan(pattern: Pattern, settings: Settings) {
  const { machine, start, copies, mirror, offset, slip } = settings
  const { colors } = pattern
  const height = pattern.rows.length,
    width = pattern.rows[0]?.length * copies
  const bed = machine === 2 ? 112 : 200
  const first = Math.round((bed - width) / 2) + offset
  if (
    ![machine, start, copies, offset].every(Number.isInteger) ||
    machine < 0 ||
    machine > 2 ||
    !height ||
    height > 2000 ||
    start < 1 ||
    start > height ||
    copies < 1 ||
    width < 2 ||
    first < 0 ||
    first + width > bed ||
    colors.length < 1 ||
    colors.length > (slip ? 6 : 2)
  )
    throw Error('Check the pattern width, needle position and start row.')
  const passes: Pass[] = []
  const rows = pattern.rows.map((original, i) => {
    if (
      original.length * copies !== width ||
      original.some((y) => !Number.isInteger(y) || y < 0 || y >= colors.length)
    )
      throw Error('Invalid stitch data.')
    const row = Array.from({ length: width }, (_, x) => original[x % original.length])
    if (mirror) row.reverse()
    if (i + 1 >= start) {
      const used = slip ? colors.map((_, y) => y).filter((y) => row.includes(y)) : [0]
      const count = slip ? used.length * 2 : 1
      for (let j = 0; j < count; j++)
        passes.push({ row: i + 1, yarn: used[j >> 1], ordinal: j + 1, count })
    }
    return row
  })
  return { rows, passes, width, height, colors, first, bed, machine, slip }
}

export function mask(job: Job, index: number) {
  const bits = Array<number>(job.bed / 8).fill(0)
  const pass = job.passes[index]
  if (pass)
    job.rows[pass.row - 1].forEach((y, x) => {
      const needle = x + job.first
      if (y === pass.yarn) bits[needle >> 3] |= 1 << (needle % 8)
    })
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
export function indexPixels(pixels: number[][], limit: number): Pattern {
  const weights = new Map<number, number>()
  for (const row of pixels) for (const c of row) weights.set(c, (weights.get(c) ?? 0) + 1)
  const values = [...weights.keys()]
  const dist = (a: number, b: number) =>
    ((a >> 16) - (b >> 16)) ** 2 +
    (((a >> 8) & 255) - ((b >> 8) & 255)) ** 2 +
    ((a & 255) - (b & 255)) ** 2
  let palette = values.slice(0, limit)
  if (values.length > limit) {
    palette = []
    const nearest = values.map(() => 1e6)
    while (palette.length < limit) {
      let best = -1,
        choice = 0
      values.forEach((v, i) => {
        if (palette.length) nearest[i] = Math.min(nearest[i], dist(v, palette[palette.length - 1]))
        const score = nearest[i] * Math.sqrt(weights.get(v)!)
        if (score > best) {
          best = score
          choice = v
        }
      })
      palette.push(choice)
    }
    for (let n = 0; n < 6; n++) {
      const sums = palette.map(() => [0, 0, 0, 0])
      for (const color of values) {
        const s = sums[closest(color)],
          w = weights.get(color)!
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
    let winner = 0
    for (let i = 1; i < palette.length; i++)
      if (dist(c, palette[i]) < dist(c, palette[winner])) winner = i
    return winner
  }
  const map = new Map<number, number>(),
    colors: string[] = []
  for (const v of values) {
    const color = rgb(palette[closest(v)])
    if (!colors.includes(color)) colors.push(color)
    map.set(v, colors.indexOf(color))
  }
  return { colors, rows: pixels.map((row) => row.map((v) => map.get(v)!)) }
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
