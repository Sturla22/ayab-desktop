import { msg } from './i18n'
import { bedWidth, models } from './machines'
import { passAt, plan } from './pattern'
import { type Project, sectionSettings, validPhoto, validateProject, yarnsFor } from './project'
import { panelProject, type Gauge } from './calculations'

// The chart and its controller cursor remain ordinary v1 projects. Instructions
// are manual reminders on design rows and never change the controller plan.
export type Instruction = {
  row: number
  every: number
  times: number
  kind: 'note' | 'increase' | 'decrease' | 'hold'
  side: 'left' | 'right' | 'both'
  count: number
  text: string
}
export type Entry = { date: string; text: string; photo?: string }
export type Piece = {
  project: Project
  done: boolean
  link?: number
  mirrored?: boolean
  castOn?: number
  goal?: number
  instructions: Instruction[]
  journal: Entry[]
}
export type Garment = { version: 2; title: string; active: number; pieces: Piece[] }
export type Work = Project | Garment
export const maxPieces = 64
export const maxProjectBytes = 64_000_000
const families = models.map((m) => m.family)
export function piece(project: Project): Piece {
  return { project, done: false, instructions: [], journal: [] }
}
export function activeProject(work: Work) {
  return work.version === 2 ? work.pieces[work.active].project : work
}
const whole = (x: number, max: number) => Number.isInteger(x) && x >= 1 && x <= max
export function validateWork(work: Work) {
  if (work?.version === 1) return validateProject(work, families)
  const invalid = () => {
    throw Error(msg('Invalid garment project.'))
  }
  if (
    work?.version !== 2 ||
    typeof work.title !== 'string' ||
    !Array.isArray(work.pieces) ||
    !whole(work.pieces.length, maxPieces) ||
    !Number.isInteger(work.active) ||
    work.active < 0 ||
    work.active >= work.pieces.length
  )
    return invalid()
  let active: ReturnType<typeof validateProject> | undefined
  for (const [i, p] of work.pieces.entries()) {
    if (
      !p ||
      typeof p.done !== 'boolean' ||
      (p.link !== undefined && (!Number.isInteger(p.link) || p.link < 0 || p.link >= i)) ||
      (p.mirrored !== undefined && typeof p.mirrored !== 'boolean') ||
      [p.castOn, p.goal].some((n) => n !== undefined && !whole(n, 200)) ||
      !Array.isArray(p.instructions) ||
      p.instructions.length > 2000 ||
      p.instructions.some(
        (s) =>
          !s ||
          !whole(s.row, 2000) ||
          !whole(s.every, 2000) ||
          !whole(s.times, 2000) ||
          !whole(s.count, 200) ||
          !['note', 'increase', 'decrease', 'hold'].includes(s.kind) ||
          !['left', 'right', 'both'].includes(s.side) ||
          typeof s.text !== 'string' ||
          (s.kind === 'note' && !s.text.trim()),
      ) ||
      !Array.isArray(p.journal) ||
      p.journal.some(
        (e) =>
          !e ||
          typeof e.date !== 'string' ||
          typeof e.text !== 'string' ||
          (e.photo !== undefined && !validPhoto(e.photo)),
      )
    )
      return invalid()
    const source = validateProject(p.project, families)
    if (i === work.active) active = source
  }
  return active!
}

export function currentRow(project: Project) {
  const job = plan(yarnsFor(project.pixels, project.settings.mode, project.limit), project.settings)
  return passAt(job, project.position.index)!.row
}

export function instructionText(s: Instruction) {
  if (s.kind === 'note') return s.text
  const kind =
    s.kind === 'hold' ? msg('Hold') : s.kind === 'increase' ? msg('Increase') : msg('Decrease')
  const edge = s.side === 'both' ? msg('Each side') : s.side === 'left' ? msg('Left') : msg('Right')
  return [kind + ' ' + s.count, edge, s.text].filter(Boolean).join(' · ')
}
export function shapingAt(p: Piece, row: number) {
  return p.instructions
    .filter((s) => {
      const index = (row - s.row) / s.every
      return s.kind !== 'note' && Number.isInteger(index) && index >= 0 && index < s.times
    })
    .map(instructionText)
    .join(' · ')
}

export function instructionAt(p: Piece, row: number, upcoming = false): string {
  const due: string[] = []
  let next = Infinity
  for (const s of p.instructions) {
    if (!whole(s.every, 2000)) continue
    const n = Math.max(0, Math.ceil((row - s.row) / s.every))
    if (n >= s.times) continue
    const at = s.row + n * s.every
    if (at === row) due.push(instructionText(s))
    else if (at <= p.project.pixels.length) next = Math.min(next, at)
  }
  if (due.length || !upcoming || !Number.isFinite(next)) return due.join(' · ')
  return msg('Row {0}', next) + ' · ' + instructionAt(p, next)
}

export function checkPiece(p: Piece) {
  const { pixels, settings } = p.project
  const bed = bedWidth(settings.machine)
  const height = pixels.length
  const sections = p.project.sections
  const start = p.castOn ?? sections[0]?.width ?? pixels[0].length * settings.copies
  const changes = new Int32Array(height + 1)
  const issues: string[] = []
  for (const s of p.instructions) {
    if (!whole(s.every, 2000)) {
      issues.push(msg('Every N rows'))
      continue
    }
    const last = s.row + (s.times - 1) * s.every
    if (last > height) issues.push(msg('Row {0}', last) + ' · ' + msg('Check the final row'))
    if (s.kind === 'note') continue
    const delta = s.count * (s.side === 'both' ? 2 : 1) * (s.kind === 'increase' ? 1 : -1)
    for (let row = s.row; row <= Math.min(height, last); row += s.every) changes[row] += delta
  }
  const mismatch = (expected: number, planned: number) =>
    msg(
      'Expected {0} stitches, planned {1}. Difference {2}.',
      expected,
      planned,
      Math.abs(expected - planned),
    )
  // When both plans are supplied, catch a transfer on the wrong row
  // even when the stitch totals agree at the end.
  const manual = p.instructions.some((s) => s.kind !== 'note')
  let checkSections = sections.length > 0
  let section = 0
  let count = start
  for (let row = 0; row <= height; row++) {
    count += changes[row]
    if (count < 2 || count > bed) {
      issues.push(
        msg('Row {0}', row) + ' · ' + msg('Choose between 2 and {0} working needles.', bed),
      )
      break
    }
    if (row && checkSections) {
      if (sections[section]?.through < row) section++
      const expected = sections[section]?.width
      // Without written shaping steps the section plan itself sets the width.
      if (!manual && section > 0 && expected !== undefined) count = expected
      if (expected !== undefined && count !== expected) {
        issues.push(msg('Row {0}', row) + ' · ' + mismatch(expected, count))
        checkSections = false
      }
    }
  }
  if (p.goal !== undefined && p.goal !== count) issues.push(mismatch(p.goal, count))
  return { start, count, issues }
}

// Links are refreshed explicitly. A finished partner or one already on the
// machine cannot be overwritten by a change to its source.
export function copyPiece(source: Piece, title: string, link?: number, mirrored = false): Piece {
  const { project, castOn, goal, instructions } = structuredClone(source)
  if (project.sections.length && project.settings.range)
    project.settings = sectionSettings(
      project.settings,
      project.sections,
      0,
      project.pixels[0].length,
    )
  project.title = title
  project.position = { index: 0, finished: false, direction: 0, interrupted: '' }
  if (mirrored) {
    const s = project.settings
    s.mirror = !s.mirror
    const bed = bedWidth(s.machine)
    const [left, right] = s.range ?? [0, bed - 1]
    if (s.range) s.range = [bed - 1 - right, bed - 1 - left]
    const spare = right - left + 1 - project.pixels[0].length * s.copies
    s.offset = 0 - s.offset - (s.align === 'center' ? Math.abs(spare % 2) : 0)
    if (s.align !== 'center') s.align = s.align === 'left' ? 'right' : 'left'
    for (const step of instructions)
      if (step.side !== 'both') step.side = step.side === 'left' ? 'right' : 'left'
  }
  return { ...piece(project), castOn, goal, instructions, link, mirrored }
}

// Resize a copy of the entire chart, independent of the active section.
// Use the original yarn IDs, including a user's palette changes.
export function resizePiece(p: Piece, width: number, height: number, gauge: Gauge): Piece {
  const base = p.project
  const { settings: s } = base
  const bed = bedWidth(s.machine)
  if (!whole(width, bed) || width < 2 || !whole(height, 2000))
    throw Error(msg('Choose 2–{0} stitches and 1–2,000 rows.', bed))
  if (!gauge.every((n) => Number.isFinite(n) && n > 0))
    throw Error(msg('Enter a positive stitch and row gauge.'))
  const source = yarnsFor(base.pixels, s.mode, base.limit)
  const oldWidth = source.rows[0].length * s.copies,
    oldHeight = source.rows.length
  const x = (n: number) => Math.round((n * width) / oldWidth)
  const y = (n: number) => (n === 1 ? 1 : Math.max(1, Math.round((n * height) / oldHeight)))
  const rows = Array.from({ length: height }, (_, i) => {
    const row = source.rows[Math.floor(((i + 0.5) * oldHeight) / height)]
    return Array.from({ length: width }, (_, j) => {
      const col = Math.floor(((j + 0.5) * oldWidth) / width) % row.length
      return row[s.mirror ? row.length - 1 - col : col]
    })
  })
  const sections = base.sections.map((a) => ({
    width: x(a.width),
    through: a.through === oldHeight ? height : y(a.through + 1) - 1,
  }))
  const project = panelProject(base, rows, gauge, sections, msg('Converted'))
  project.notes = base.notes.map(([r, n]) => [y(r), n])
  if (new Set(project.notes.map(([r]) => r)).size !== project.notes.length)
    throw Error(msg('Check row notes'))
  const copy = piece(project)
  if (p.castOn) copy.castOn = x(p.castOn)
  if (p.goal) copy.goal = x(p.goal)
  // Map each occurrence before grouping equal intervals. Rounding one
  // interval and repeating it can move the last transfer by many rows.
  for (const a of p.instructions) {
    let run: Instruction | undefined
    let previous = 0
    for (let i = 0; i < a.times; i++) {
      const row = y(a.row + i * a.every)
      if (row <= previous || row > height) throw Error(msg('Check the final row'))
      const gap = row - previous
      if (run && (run.times === 1 || run.every === gap)) {
        run.every = gap
        run.times++
      } else {
        run = {
          ...a,
          row,
          times: 1,
          every: 1,
          count: a.kind === 'note' ? 1 : Math.max(1, x(a.count)),
        }
        copy.instructions.push(run)
        if (copy.instructions.length > 2000) throw Error(msg('Project is too large.'))
      }
      previous = row
    }
  }
  validateWork({ version: 2, title: project.title, active: 0, pieces: [copy] })
  return copy
}

// The swatch notebook doubles as the reusable machine and yarn library.
// Keep the receiving chart and reject a mismatched technique or bed.
export function useSetup(p: Project, profile: Project): Project {
  if (p.settings.mode !== profile.settings.mode || p.colors.length !== profile.colors.length)
    throw Error(msg('Choose the same knitting mode and number of yarns.'))
  const next = {
    ...p,
    machineIndex: profile.machineIndex,
    settings: { ...p.settings, machine: profile.settings.machine },
    gauge: profile.gauge,
    tension: profile.tension,
    swatch: undefined,
    names: profile.names,
    slots: profile.slots,
    colors: profile.colors,
  }
  if (
    p.position.index ||
    p.position.interrupted ||
    p.position.finished ||
    (p.settings.range && next.settings.machine !== p.settings.machine)
  )
    throw Error(msg('Check the pattern width, needle position and start row.'))
  validateProject(next, families)
  return next
}
