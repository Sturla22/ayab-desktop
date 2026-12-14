import { msg } from './i18n'
import { Job, passAt, Pattern } from './pattern'

export function location(job: Job, index: number) {
  const pass = passAt(job, index)
  if (!pass) return msg('End of pattern')
  const repeat =
    index < job.passCount ? 1 : 2 + Math.floor((index - job.passCount) / job.cycleLength)
  return msg(
    '{0}Row {1} · Pass {2}/{3} · {4}{5}',
    job.repeat ? msg('Repeat {0}', repeat) + ' · ' : '',
    pass.row,
    pass.ordinal,
    pass.count,
    job.mode === 'single' ? msg('Both yarns') : msg('Yarn {0}', pass.yarn + 1),
    pass.blank ? ' ' + msg('· Blank') : '',
  )
}

// Direction of the selection traverse, one physical pass ahead of knitting.
export function selectionSide(first: number, index: number) {
  return (index % 2 === 0 ? first : -first) === 1 ? 'left' : 'right'
}
export function changeOrder(job: Job) {
  const changes: number[] = []
  if (job.mode !== 'single')
    for (let i = 0; i < job.passCount; i++) {
      const { yarn } = passAt(job, i)!
      if (yarn !== changes.at(-1)) changes.push(yarn)
    }
  return changes
}
export function yarnCue(job: Job, index: number, first = false) {
  const current = passAt(job, index)
  if (!current) return false
  if (first || index === 0) return true
  return job.mode !== 'single' && passAt(job, index - 1)?.yarn !== current.yarn
}
export function sizeEstimate(job: Job, stitches: number, rows: number) {
  if (!(stitches > 0 && rows > 0)) return ''
  // Gauge is measured in design rows of a swatch in this knitting mode.
  const width = job.right - job.left + 1
  return (
    ((width * 10) / stitches).toFixed(1) + ' × ' + ((job.height * 10) / rows).toFixed(1) + ' cm'
  )
}

export type Span = { row: number; start: number; length: number; yarn: number }
export function floats(job: Job, threshold: number) {
  const spans: Span[] = []
  if (job.ribber) return spans
  job.rows.forEach((row, r) => {
    const last: number[] = []
    row.forEach((yarn, x) => {
      const previous = last[yarn]
      if (previous !== undefined && x - previous - 1 >= threshold)
        spans.push({ row: r + 1, start: previous + 1, length: x - previous - 1, yarn })
      last[yarn] = x
    })
  })
  return spans
}

export function reductions(pixels: number[][], palette: string[], rows: Pattern['rows']) {
  const colors = palette.map((c) => parseInt(c.slice(1), 16))
  let changed = 0
  const original = new Set<number>()
  pixels.forEach((row, r) =>
    row.forEach((color, x) => {
      original.add(color)
      if (color !== colors[rows[r][x]]) changed++
    }),
  )
  return { changed, original: original.size }
}
