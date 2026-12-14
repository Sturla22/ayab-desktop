import { msg } from './i18n'
import { changeOrder } from './guidance'
import { needle, passAt, plan, type Job, type Pattern } from './pattern'
import { sectionSettings, yarnsFor, type Project, type Section } from './project'

// Measurements use centimetres internally. Row gauge always counts design rows.
export type Gauge = [number, number]
export function swatch(stitches: number, rows: number, width: number, height: number): Gauge {
  const result: Gauge = [(10 * stitches) / width, (10 * rows) / height]
  if (!result.every((x) => Number.isFinite(x) && x >= 0.1 && x <= 1000))
    throw Error(msg('Check the counts and measured dimensions of your swatch.'))
  return result
}
export function convert(stitches: number, rows: number, from: Gauge, to: Gauge) {
  return [Math.round((stitches * to[0]) / from[0]), Math.round((rows * to[1]) / from[1])]
}
export function needles(width: number, bed: number) {
  if (width < 2 || width > bed) throw Error(msg('Choose between 2 and {0} working needles.', bed))
  const start = Math.ceil((bed - width) / 2)
  return needle(start, bed) + ' – ' + needle(start + width - 1, bed)
}
export type Fit = { width: number; copies: number; padding: number; label: string }
export function fitOptions(target: number, tile: number, bed: number): Fit[] {
  const width = Math.round(target)
  if (target > bed + 1e-8)
    throw Error(
      msg(
        'This needs {0} needles. Use a narrower panel or split the piece. The bed holds {1}.',
        Math.ceil(target),
        bed,
      ),
    )
  needles(width, bed)
  const fits: Fit[] = []
  const copies = Math.floor(width / tile),
    extra = width % tile
  if (extra) {
    fits.push({ width, copies: copies + 1, padding: 0, label: msg('Center crop') })
    if (copies) fits.push({ width, copies, padding: extra, label: msg('Plain edges') })
  }
  for (const n of [copies, copies + 1]) {
    if (n && n * tile <= bed && (extra || n === copies))
      fits.push({
        width: n * tile,
        copies: n,
        padding: 0,
        label: n === 1 ? msg('1 whole repeat') : msg('{0} whole repeats', n),
      })
  }
  return fits
}
export function centered(width: number, tile: number): Fit {
  return { width, copies: Math.ceil(width / tile), padding: 0, label: msg('Centered') }
}

// Distribute paired edge transfers between straight end sections, never mid-row.
export function taper(from: number, to: number, rows: number, bed: number): Section[] {
  needles(from, bed)
  needles(to, bed)
  if (!Number.isInteger(rows) || rows < 1 || rows > 2000)
    throw Error(msg('Choose 1–2,000 design rows.'))
  const steps = Math.abs(to - from) / 2
  if (!Number.isInteger(steps))
    throw Error(msg('Paired shaping needs an even change in width. Adjust one end by a stitch.'))
  if (steps >= rows) throw Error(msg('Allow at least one design row at each width.'))
  return Array.from({ length: steps + 1 }, (_, i) => ({
    through: Math.round(((i + 1) * rows) / (steps + 1)),
    width: from + 2 * i * Math.sign(to - from),
  }))
}
export function tileChart(pattern: Pattern, fit: Fit, height: number, mirror: boolean, edge = 0) {
  if (height < 1 || height > 2000 || !Number.isInteger(height))
    throw Error(msg('Choose 1–2,000 design rows.'))
  const tile = pattern.rows[0].length
  const left = Math.floor(fit.padding / 2)
  const trim = Math.floor((tile * fit.copies - fit.width + fit.padding) / 2)
  return Array.from({ length: height }, (_, i) => {
    const line = pattern.rows[i % pattern.rows.length]
    return Array.from({ length: fit.width }, (_, x) => {
      if (x < left || x >= left + fit.width - fit.padding) return edge
      const id = (x - left + trim) % tile
      return line[mirror ? tile - 1 - id : id]
    })
  })
}

// Reindex the same way a reopened project will, keeping feeder and yarn labels
// attached to their colors even when a border changes the order of first use.
export function panelProject(
  base: Project,
  rows: number[][],
  gauge: Gauge,
  sections: Section[],
  name: string,
): Project {
  const ids = new Set(rows.flat())
  const palette = base.colors.map((c) => parseInt(c.slice(1), 16))
  if (new Set([...ids].map((i) => palette[i])).size !== ids.size)
    throw Error(msg('Give each yarn a distinct color before creating a panel.'))
  const pixels = rows.map((row) => row.map((id) => palette[id]))
  const source = yarnsFor(pixels, base.settings.mode, base.limit)
  const order = source.colors.map((c) => palette.indexOf(parseInt(c.slice(1), 16)))
  const width = rows[0].length
  const s = {
    ...base.settings,
    copies: 1,
    offset: 0,
    mirror: false,
    repeat: false,
    continuous: false,
    align: 'center' as const,
    range: undefined,
    start: 1,
    end: undefined,
  }
  const settings = sections.length ? sectionSettings(s, sections, 0, width) : s
  plan(source, settings)
  return {
    ...base,
    swatch: undefined,
    title: base.title + ' · ' + name,
    gauge,
    pixels,
    sections,
    settings,
    colors: source.colors,
    names: order.map((i) => base.names[i] ?? ''),
    slots: order.map((i) => base.slots[i] ?? ''),
    notes: base.notes.filter(([r]) => r <= rows.length),
    position: { index: 0, direction: 0, interrupted: '', finished: false },
  }
}

// Plan only the rows of each section so the work stays linear in garment area.
export function sectionWork(pattern: Pattern, sections: Section[], base: Project) {
  if (!['single', 'slip'].includes(base.settings.mode))
    throw Error(msg('Choose Fair Isle or multicolor slip for shaped single-bed panels.'))
  return sections.map(({ width, through }, i) => {
    const start = i ? sections[i - 1].through : 0
    const part = { ...pattern, rows: pattern.rows.slice(start, through) }
    const job = plan(part, {
      ...base.settings,
      copies: 1,
      mirror: false,
      offset: 0,
      align: 'center',
      range: [0, width - 1],
      repeat: false,
      start: 1,
      end: undefined,
    })
    return {
      start: start + 1,
      through,
      width,
      passes: job.passCount,
      changes: Math.max(0, changeOrder(job).length - 1),
    }
  })
}
export function workload(job: Job, start: number, count: number) {
  if (
    !Number.isSafeInteger(start) ||
    !Number.isInteger(count) ||
    count < 1 ||
    count > 500000 ||
    (!job.repeat && start + count > job.passCount)
  )
    throw Error(msg('Choose a run of 1–500,000 passes within the job.'))
  let changes = 0
  if (job.mode !== 'single') {
    let last = passAt(job, start)!.yarn
    for (let i = 1; i < count; i++) {
      const yarn = passAt(job, start + i)!.yarn
      if (yarn !== last) changes++
      last = yarn
    }
  }
  return { passes: count, changes }
}

export function fabricArea(sections: Section[], gauge: Gauge) {
  let start = 0,
    cells = 0
  for (const { through, width } of sections) {
    cells += (through - start) * width
    start = through
  }
  return (cells * 100) / (gauge[0] * gauge[1])
}
export function yarnBudget(
  area: number,
  sampleArea: number,
  grams: number,
  reserve: number,
  stock: number,
  core: number,
  meters: number,
  second = 0,
) {
  if (core > stock) throw Error(msg('The empty cone cannot weigh more than the full cone.'))
  const estimated = (area / sampleArea) * grams
  const required = estimated * (1 + reserve / 100)
  const length = required / (100 / meters + (second ? 100 / second : 0))
  return {
    estimated,
    required,
    length,
    available: stock - core,
    remaining: stock - core - required,
  }
}
export function pickups(slots: number, count: number) {
  if (count > slots) throw Error(msg('More pickups than edge positions. Check the band gauge.'))
  return Array.from({ length: count }, (_, i) => Math.floor((i * slots) / count) + 1)
}
export function holes(length: number, count: number, width: number, margin: number) {
  const spare = length - 2 * margin - count * width
  if (spare < count - 1)
    throw Error(msg('Leave at least one stitch or row between openings and room for both margins.'))
  return Array.from({ length: count }, (_, i) => {
    const start =
      1 +
      margin +
      i * width +
      (count === 1 ? Math.floor(spare / 2) : Math.round((i * spare) / (count - 1)))
    return [start, start + width - 1]
  })
}
export function shapingEdges(
  width: number,
  depth: number,
  opening: number,
  arm: number,
  neckDepth: number,
  round: boolean,
) {
  if (arm * 2 + opening >= width || neckDepth > depth || (width - opening) % 2)
    throw Error(
      msg(
        'Leave space for both shoulders. Check neck depth and use matching odd or even widths for the neck and panel.',
      ),
    )
  // Worksheet for a symmetrical upper panel, bottom up. One entry per row.
  return Array.from({ length: depth }, (_, i) => {
    const neckRow = i + 1 - depth + neckDepth
    const t = Math.max(0, neckRow / neckDepth)
    const gap =
      neckRow <= 0
        ? 0
        : 2 * Math.round((opening * (round ? Math.sqrt(t * (2 - t)) : t) - (width % 2)) / 2) +
          (width % 2)
    const inset = Math.round(arm * Math.min(1, (3 * (i + 1)) / depth))
    return { row: i + 1, inset, gap }
  }).filter(
    (r, i, a) => !i || i === depth - 1 || r.gap !== a[i - 1].gap || r.inset !== a[i - 1].inset,
  )
}

// Locations refer to the original row, before any transfers. Reserve one
// stitch per interval on increases and two per pair on decreases.
export function transfers(from: number, to: number) {
  const count = Math.abs(to - from)
  const span = to > from ? 1 : 2
  if (!count || count > from - 1 || count * span > from)
    throw Error(msg('Use different widths and split large changes across several rows.'))
  return Array.from({ length: count }, (_, i) =>
    to > from ? Math.round(((i + 1) * from) / (count + 1)) : Math.floor(((i + 0.5) * from) / count),
  )
}

// One straight-stockinette wedge. Keep a full working stitch at the turn.
export function wedge(width: number, span: number, rows: number) {
  if (span >= width || rows % 2 || rows / 2 > span)
    throw Error(
      msg(
        'Use an even row count, one or more stitches per pair and a wedge narrower than the piece.',
      ),
    )
  return Array.from({ length: rows / 2 }, (_, i) => {
    const held = Math.round(((i + 1) * span) / (rows / 2))
    return [2 * i + 1 + '–' + (2 * i + 2), held, width - held]
  })
}

// A flat, seamed mitten with a separate thumb tube. The opening spans both
// edges of the flat hand, so its depth is half the thumb circumference.
export function mitten(
  width: number,
  height: number,
  openingStart: number,
  openingDepth: number,
  tipRows: number,
  bed: number,
) {
  const end = height - tipRows
  if (
    ![height, width, openingStart, openingDepth, tipRows].every(Number.isInteger) ||
    height > 2000 ||
    width < 6 ||
    tipRows < 2 ||
    openingStart < 1 ||
    openingDepth < 1 ||
    openingStart + openingDepth >= end
  )
    throw Error(msg('Check the thumb opening and tip length.'))
  const final = width - 2 * Math.min(tipRows - 1, Math.floor(width / 3))
  return taper(width, final, tipRows, bed).map((s) => ({ ...s, through: end + s.through }))
}
