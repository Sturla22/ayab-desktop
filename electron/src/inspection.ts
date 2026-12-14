import { type Job, type Pattern, mask, passAt } from './pattern'
import { selectionSide, type Span } from './guidance'
import { findRepeat, checkRepeat } from './trace-repeat'

export type Finding = { x: number; row: number; yarn: number; length?: number }
export function inspect(job: Job, spans: Span[]) {
  const rows = job.rows.map((row) => [...row])
  const topDown = rows.slice().reverse()
  const [width, height] = findRepeat(topDown)
  const repeat = checkRepeat(topDown, width, height)
    .slice(0, 500)
    .map(({ x, y, yarn }) => ({ x, row: rows.length - y, yarn }))
  const isolated: Finding[] = [],
    mirror: Finding[] = []
  let pairs = 0,
    different = 0
  rows.forEach((r, y) => {
    for (let x = 0; x < r.length; x++) {
      const opposite = r.length - 1 - x
      if (x < opposite) {
        pairs++
        if (r[x] !== r[opposite]) {
          different++
          if (mirror.length < 500) mirror.push({ x, row: y + 1, yarn: r[opposite] })
        }
      }
      if (!x || !y || y === rows.length - 1 || x === r.length - 1 || isolated.length >= 500)
        continue
      const yarn = r[x - 1]
      if (r[x] === yarn || r[x + 1] !== yarn) continue
      if (
        [y - 1, y + 1].every(
          (i) => rows[i][x - 1] === yarn && rows[i][x] === yarn && rows[i][x + 1] === yarn,
        )
      )
        isolated.push({ x, row: y + 1, yarn })
    }
  })
  // A symmetrical background alone is weak evidence. Require matching non-background pairs.
  if (
    different > pairs * 0.08 ||
    !rows.some((r) =>
      r.some((v, x) => v !== r[0] && x < r.length / 2 - 0.5 && v === r[r.length - x - 1]),
    )
  )
    mirror.length = 0
  const start = passAt(job, 0)!.row
  const floats = spans
    .filter((s) => job.repeat || (s.row >= start && s.row <= job.end))
    .sort((a, b) => b.length - a.length)
    .slice(0, 500)
    .map((s) => ({
      row: s.row,
      x: s.start + Math.floor(s.length / 2),
      yarn: s.yarn,
      length: s.length,
    }))
  return { width, height, floats, isolated, mirror, repeat }
}

export function contrastWarnings(colors: string[]) {
  const light = colors.map((c) => {
    const [r, g, b] = [1, 3, 5]
      .map((i) => parseInt(c.slice(i, i + 2), 16) / 255)
      .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
    return 0.2126 * r + 0.7152 * g + 0.0722 * b
  })
  const pairs: string[] = []
  light.forEach((v, i) =>
    light.slice(0, i).forEach((w, j) => {
      if ((Math.max(v, w) + 0.05) / (Math.min(v, w) + 0.05) < 1.5)
        pairs.push(j + 1 + ' ↔ ' + (i + 1))
    }),
  )
  return pairs
}

// A selection traverse precedes the knitting traverse. The physical direction
// can only be known after calibration. In practice the user chooses a side.
export function bedState(job: Job, i: number, first: number) {
  const pass = passAt(job, i)
  if (!pass) return
  const bytes = mask(job, i, pass)
  const selected = Array.from({ length: job.right - job.left + 1 }, (_, k) => {
    const n = job.left + k
    return !!(bytes[n >> 3] & (1 << (n & 7)))
  })
  return { pass, selected, side: first ? selectionSide(first, i) : undefined }
}
export function rowIndex(job: Job, row: number, current: number) {
  if (!Number.isInteger(row) || row < 1 || row > job.end) return
  const offset = job.starts[row - 1] - job.firstPass
  if (!job.repeat) return offset < 0 ? undefined : offset
  const lap = Math.floor((job.firstPass + current) / job.cycleLength)
  return offset + Math.max(lap, offset < 0 ? 1 : 0) * job.cycleLength
}

export function baseColumn(job: Job, pattern: Pattern, mirror: boolean, x: number) {
  const col = (job.first - job.origin + x) % pattern.rows[0].length
  return mirror ? pattern.rows[0].length - 1 - col : col
}
