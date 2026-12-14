import { bedWidth } from './machines'
import { msg } from './i18n'
import { indexPixels, plan, type Mode, type Settings } from './pattern'

export type Section = { through: number; width: number }
export type Position = { index: number; finished: boolean; direction: number; interrupted: string }
export type Swatch = { name: string; tension: string; notes: string; photo?: string }
export type Project = {
  swatch?: Swatch
  tension?: string
  version: 1
  title: string
  pixels: number[][]
  colors: string[]
  machineIndex: number
  settings: Settings
  limit: number
  names: string[]
  slots: string[]
  notes: [number, string][]
  gauge: [number | null, number | null]
  sections: Section[]
  position: Position
}

// The same yarn ordering must be used for fresh images and restored projects.
export function yarnsFor(pixels: number[][], mode: Mode, limit: number) {
  const count = mode === 'single' || mode === 'circular' ? 2 : limit
  const source = indexPixels(pixels, count)
  if (mode === 'slip') return source
  const counts = source.colors.map(() => 0)
  for (const row of source.rows) for (const id of row) counts[id]++
  const light = (i: number) => {
    const c = parseInt(source.colors[i].slice(1), 16)
    return (c >> 16) * 299 + ((c >> 8) & 255) * 587 + (c & 255) * 114
  }
  const order = counts
    .map((_, i) => i)
    .sort((a, b) => (mode === 'single' ? 0 : counts[b] - counts[a]) || light(a) - light(b))
  const colors = order.map((i) => source.colors[i])
  while (colors.length < count) colors.push('#ffffff')
  return { colors, rows: source.rows.map((row) => row.map((i) => order.indexOf(i))) }
}

export function sectionsFor(text: string, height: number, bed: number) {
  const sections: Section[] = []
  for (const line of text.split('\n')) {
    if (!line.trim()) continue
    const match = line.trim().match(/^(\d+)\s+(\d+)$/)
    const through = Number(match?.[1]),
      width = Number(match?.[2])
    if (
      !match ||
      through <= (sections.at(-1)?.through ?? 0) ||
      through > height ||
      width < 2 ||
      width > bed
    )
      throw Error(
        msg(
          'Enter increasing end rows up to {0} and widths of 2–{1} needles, one pair per line.',
          height,
          bed,
        ),
      )
    sections.push({ through, width })
  }
  return sections
}

export function sectionSettings(
  s: Settings,
  sections: Section[],
  index: number,
  designWidth: number,
) {
  const { through, width } = sections[index]
  const bed = bedWidth(s.machine)
  const left = Math.ceil((bed - width) / 2)
  if (width > designWidth * s.copies && ['single', 'slip'].includes(s.mode))
    throw Error(msg('Increase Repeats to cover {0} needles before loading this section.', width))
  return {
    ...s,
    start: index ? sections[index - 1].through + 1 : 1,
    end: through,
    range: [left, left + width - 1] as [number, number],
    align: 'center' as const,
    offset: 0,
    repeat: false,
  }
}

function integer(n: number, min: number, max: number) {
  return Number.isSafeInteger(n) && n >= min && n <= max
}
export function validPhoto(photo: string) {
  return (
    typeof photo === 'string' &&
    photo.length <= 2000000 &&
    /^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(photo)
  )
}

export function validateProject(p: Project, machines: number[]) {
  const invalid = () => {
    throw Error(msg('Invalid or incompatible AYAB project. Choose an intact version 1 project.'))
  }
  if (
    p?.version !== 1 ||
    typeof p.title !== 'string' ||
    !Array.isArray(p.pixels) ||
    (p.tension !== undefined && typeof p.tension !== 'string') ||
    !p.settings ||
    !p.position
  )
    return invalid()
  const { settings: s, pixels, position: pos, swatch } = p
  if (
    swatch !== undefined &&
    (!swatch ||
      typeof swatch.name !== 'string' ||
      typeof swatch.tension !== 'string' ||
      typeof swatch.notes !== 'string' ||
      (swatch.photo !== undefined && !validPhoto(swatch.photo)))
  )
    return invalid()
  const height = pixels.length,
    width = pixels[0]?.length
  const bed = bedWidth(s.machine)
  if (
    !integer(p.machineIndex, 0, machines.length - 1) ||
    machines[p.machineIndex] !== s.machine ||
    !integer(width, 2, bed) ||
    !integer(height, 1, 2000) ||
    !integer(p.limit, 2, 6) ||
    pixels.some(
      (row) =>
        !Array.isArray(row) || row.length !== width || row.some((v) => !integer(v, 0, 0xffffff)),
    ) ||
    !['left', 'center', 'right'].includes(s.align ?? '') ||
    [s.mirror, s.repeat, s.silent, s.continuous, pos.finished].some(
      (v) => typeof v !== 'boolean',
    ) ||
    (s.range !== undefined &&
      (!Array.isArray(s.range) ||
        s.range.length !== 2 ||
        s.range.some((v) => !integer(v, 0, bed - 1)))) ||
    ![p.names, p.slots].every(
      (a) => Array.isArray(a) && a.length <= 6 && a.every((v) => typeof v === 'string'),
    ) ||
    !Array.isArray(p.notes) ||
    !p.notes.every(
      (n) => Array.isArray(n) && integer(n[0], 1, height) && typeof n[1] === 'string',
    ) ||
    !Array.isArray(p.gauge) ||
    p.gauge.length !== 2 ||
    p.gauge.some((v) => v !== null && (!Number.isFinite(v) || v <= 0)) ||
    !Array.isArray(p.sections) ||
    p.sections.some((v) => !v || !integer(v.through, 1, height) || !integer(v.width, 2, bed)) ||
    !integer(pos.direction, -1, 1) ||
    typeof pos.interrupted !== 'string' ||
    !integer(pos.index, 0, Number.MAX_SAFE_INTEGER - 1)
  )
    return invalid()
  sectionsFor(p.sections.map((s) => s.through + ' ' + s.width).join('\n'), height, bed)
  const source = yarnsFor(pixels, s.mode, p.limit)
  if (
    !Array.isArray(p.colors) ||
    p.colors.length !== source.colors.length ||
    p.colors.some((v) => typeof v !== 'string' || !/^#[\da-f]{6}$/i.test(v))
  )
    return invalid()
  const job = plan(source, { ...s, resume: pos.index })
  if (pos.finished && (job.repeat || pos.index !== job.passCount - 1)) return invalid()
  return source
}
