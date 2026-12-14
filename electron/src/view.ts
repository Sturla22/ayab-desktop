import { models, bedWidth, bulkySample } from './machines'
import { dictionary } from './reading'
import { joinPhotos } from './studio'
import { garmentDialog } from './garment-ui'
import {
  maxPieces,
  maxProjectBytes,
  activeProject,
  validateWork,
  type Work,
  type Garment,
  checkPiece,
  instructionAt,
  shapingAt,
  piece,
  useSetup,
} from './garment'
import { notebook } from './notebook'
import { assistant, recoveryPicture } from './assistant'
import { baseColumn, rowIndex } from './inspection'
import { msg, setMessages } from './i18n'
import { calculators, downloadProject } from './calculator-ui'
import {
  type Project,
  type Section,
  type Position,
  yarnsFor,
  sectionsFor,
  sectionSettings,
} from './project'
import { readProject, readWork, storeWork } from './storage'
import {
  Library,
  Calculator,
  Scan,
  Crop,
  Settings as Gear,
  Wrench,
  SlidersHorizontal,
  createIcons,
  createElement,
  FolderOpen,
  Download,
  ChevronDown,
  MessageSquare,
  CircleHelp,
  RotateCcw,
  RotateCw,
  Pencil,
  Flower2,
  Layers,
  Grid3x3,
  Minus,
  Plus,
  Maximize2,
  StepBack,
  StepForward,
  X,
  RefreshCw,
  ExternalLink,
  ArrowRight,
  ArrowLeft,
  Play,
  Pause,
  Square,
  Check,
  Usb,
} from 'lucide'
import { garden, passAt, type Pass, Mode, needle, plan, Job, Pattern, Settings } from './pattern'
import {
  changeOrder,
  floats,
  location,
  reductions,
  selectionSide,
  sizeEstimate,
  yarnCue,
} from './guidance'
import { editPixels } from './stitch-editor'
import { setupTour } from './tour'
import { traceDialog } from './trace-dialog'
import { draw, strip } from './fabric'
import type { Progress } from './protocol'

createIcons({
  icons: {
    Library,
    Calculator,
    Scan,
    Crop,
    Settings: Gear,
    Wrench,
    SlidersHorizontal,
    FolderOpen,
    Download,
    ChevronDown,
    MessageSquare,
    CircleHelp,
    RotateCcw,
    RotateCw,
    Pencil,
    Flower2,
    Layers,
    Grid3x3,
    Minus,
    Plus,
    Maximize2,
    StepBack,
    StepForward,
    X,
    RefreshCw,
    ExternalLink,
  },
})
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
const input = (id: string) => $<HTMLInputElement>(id)
const btn = (id: string) => $<HTMLButtonElement>(id)
const dialog = (id: string) => $<HTMLDialogElement>(id)
const text = (id: string, s: string) => ($(id).textContent = s)
const icon = (shape: typeof Play) => createElement(shape)
let pixels = garden(),
  title = 'Nordic bloom',
  source: Pattern,
  pattern: Pattern,
  job: Job,
  settings: Settings
let range: Settings['range'], endRow: number | undefined
let align: Settings['align'] = 'center'
let slipLimit = 4,
  fabric = true,
  zoom = 1,
  index = 0,
  finished = false,
  playing = 0,
  port = '',
  hardware: Progress | undefined
function ask(subject: string, message: string, action?: string) {
  const d = dialog('notice')
  text('subject', subject)
  text('message', message)
  text('okay', action ?? msg('OK'))
  $('cancel').hidden = action === undefined
  d.returnValue = ''
  d.showModal()
  return new Promise<boolean>((resolve) => (d.onclose = () => resolve(d.returnValue === 'ok')))
}
function value(id: string, min: number, max: number) {
  const el = input(id)
  el.min = String(min)
  el.max = String(max)
  const v = Math.min(max, Math.max(min, Math.round(el.valueAsNumber || 0)))
  el.value = String(v)
  return v
}
let names: string[] = [],
  slots: string[] = []
let notes = new Map<number, string>()
let measured: Project['gauge'] = [null, null]
let spans: ReturnType<typeof floats> = []
let firstDirection = 0,
  sessionStart = 0
let interrupted = ''
let lastVersion = '',
  versionPort = ''
function yarnLabel(y: number) {
  return (
    String(y + 1) +
    (names[y] ? ' · ' + names[y] : '') +
    (slots[y] ? ' ' + msg('· feeder {0}', slots[y]) : '')
  )
}
function orderText(sequence: number[]) {
  if (job.mode === 'single') return msg('Load both yarns together.')
  return msg(
    'Yarn order · {0}{1}',
    sequence
      .slice(0, 12)
      .map((i) => i + 1)
      .join(' → '),
    sequence.length > 12 ? ' …' : '',
  )
}
function gauge() {
  const size = sizeEstimate(job, input('gaugeX').valueAsNumber, input('gaugeY').valueAsNumber)
  text(
    'estimate',
    size ? msg('One full chart · {0}', size) : msg('Enter your gauge for a size estimate.'),
  )
}
for (const id of ['gaugeX', 'gaugeY']) $(id).oninput = gauge
$('review').onclick = () => {
  input('gaugeX').value = String(measured[0] ?? '')
  input('gaugeY').value = String(measured[1] ?? '')
  const sequence = changeOrder(job)
  text(
    'totals',
    msg(
      '{0} design rows · {1} passes · {2} yarn changes{3}',
      job.end - settings.start + 1,
      job.passCount,
      Math.max(0, sequence.length - 1),
      job.repeat ? ' ' + msg('before repeating') : '',
    ),
  )
  text('order', orderText(sequence))
  $('yarnSetup').replaceChildren()
  job.colors.forEach((color, i) => {
    const label = document.createElement('label')
    label.append(ball(color), String(i + 1))
    for (const [key, placeholder, v] of [
      ['name', msg('Yarn name'), names[i]],
      ['slot', msg('Feeder'), slots[i]],
    ]) {
      const el = document.createElement('input')
      el.id = key + i
      el.type = 'text'
      el.placeholder = placeholder
      el.ariaLabel = msg('Yarn {0} {1}', i + 1, placeholder)
      el.maxLength = key === 'name' ? 24 : 5
      el.value = v || ''
      label.append(el)
    }
    $('yarnSetup').append(label)
  })
  const stats = reductions(pixels, source.colors, source.rows)
  text(
    'conversion',
    msg(
      '{0} source colors → {1} yarns. {2} pixels changed by color reduction.',
      stats.original,
      job.colors.length,
      stats.changed.toLocaleString(),
    ),
  )
  input('showFloats').disabled = job.ribber || !spans.length
  const longest = spans.reduce((a, b) => (a.length > b.length ? a : b), spans[0])
  text(
    'floats',
    job.ribber
      ? msg('Float analysis is for single-bed work.')
      : longest
        ? msg(
            '{0} long floats. Longest spans {1} stitches on row {2}, yarn {3}.',
            spans.length,
            longest.length,
            longest.row,
            longest.yarn + 1,
          )
        : msg('No internal floats of six or more stitches.'),
  )
  input('notes').value = Array.from(notes, ([r, s]) => r + ' ' + s).join('\n')
  gauge()
  input('speak').defaultChecked = input('speak').checked
  input('showFloats').defaultChecked = input('showFloats').checked
  dialog('guide').returnValue = ''
  dialog('guide').showModal()
}
dialog('guide').onclose = () => {
  if (dialog('guide').returnValue !== 'apply') {
    input('gaugeX').value = String(measured[0] ?? '')
    input('gaugeY').value = String(measured[1] ?? '')
    for (const key of ['showFloats', 'speak']) input(key).checked = input(key).defaultChecked
  }
}
$('guideDone').onclick = () => {
  const gx = input('gaugeX'),
    gy = input('gaugeY')
  if (!gx.validity.valid || !gy.validity.valid || Boolean(gx.value) !== Boolean(gy.value))
    return void ask(
      msg('Check swatch gauge'),
      msg('Enter positive values for both stitches and design rows, or leave both blank.'),
    )
  const next = new Map<number, string>()
  for (const line of input('notes').value.split('\n')) {
    if (!line.trim()) continue
    const match = line.trim().match(/^(\d+)\s+(.+)$/)
    if (!match || +match[1] < 1 || +match[1] > job.height || next.has(+match[1]))
      return void ask(
        msg('Check row notes'),
        msg(
          'Use one line per design row, starting with a unique row number from 1 to {0}.',
          job.height,
        ),
      )
    next.set(+match[1], match[2])
  }
  dirty = true
  measured = [gx.valueAsNumber || null, gy.valueAsNumber || null]
  notes = next
  names = job.colors.map((_, i) => input('name' + i).value.trim())
  slots = job.colors.map((_, i) => input('slot' + i).value.trim())
  if (input('showFloats').checked && !input('showFloats').disabled) fabric = false
  savePreferences()
  dialog('guide').close('apply')
  preview()
  render()
}
async function sample(titleText: string, rows: number[][], mode: Mode) {
  dialog('library').close()
  if (!(await leaveGarment())) return
  input('mode').value = mode
  input('repeat').checked = input('mirror').checked = false
  input('align').value = align = 'center'
  pixels = rows
  title = titleText
  defaults()
}
$('bulkyDiamond').onclick = () => sample('KH-270 · ' + msg('Diamond'), bulkySample(false), 'slip')
$('bulkyEdge').onclick = () => sample('KH-270 · ' + msg('Full bed'), bulkySample(true), 'single')
$('firstSwatch').onclick = () => {
  const rows = Array.from({ length: 12 }, (_, y) =>
    Array.from({ length: 16 }, (_, x) => (((x >> 1) + (y >> 1)) % 2 ? 0xe96748 : 0x174053)),
  )
  sample(msg('First swatch'), rows, 'single')
}
document.addEventListener('paste', (e) => {
  if (document.querySelector('dialog[open]') || hardware || playing) return
  const file = Array.from(e.clipboardData?.files ?? []).find((f) => f.type.startsWith('image/'))
  if (file) {
    e.preventDefault()
    void load(file)
  }
})
let garment: Garment | undefined
let tension: string | undefined
function reminder({ row, ordinal }: Pass, upcoming = false) {
  const part = garment?.pieces[garment.active]
  const instruction = part && ordinal === 1 ? instructionAt(part, row, upcoming) : ''
  return [notes.get(row), instruction].filter(Boolean).join(' · ')
}

function nextPassInstructions(i: number) {
  const p = passAt(job, i)!
  const details =
    job.mode === 'single'
      ? ''
      : [names[p.yarn], slots[p.yarn] ? msg('feeder {0}', slots[p.yarn]) : '']
          .filter(Boolean)
          .join(' · ')
  return [
    msg('Knit next · {0}', location(job, i)),
    details,
    reminder(p),
    firstDirection ? msg('Start selection at the {0}.', msg(selectionSide(firstDirection, i))) : '',
  ]
    .filter(Boolean)
    .join('\n')
}
$('recoverRow').oninput = () => {
  const n = rowIndex(job, input('recoverRow').valueAsNumber, index)
  input('restartIndex').value = n === undefined ? '' : String(n + 1)
  restartPreview()
}
function restartPreview() {
  $('recoverPicture').replaceChildren()
  const i = input('restartIndex').valueAsNumber - 1
  btn('setPass').disabled = !Number.isSafeInteger(i) || i < 0 || (!job.repeat && i >= job.passCount)
  if (btn('setPass').disabled) {
    text('restartPreview', msg('Choose a valid pass in this job.'))
    return -1
  }
  text(
    'restartPreview',
    (i ? msg('Last completed · {0}', location(job, i - 1)) + '\n' : '') + nextPassInstructions(i),
  )
  if (document.activeElement !== input('recoverRow'))
    input('recoverRow').value = String(passAt(job, i)!.row)
  $('recoverPicture').replaceChildren(recoveryPicture(job, i, firstDirection, machineIndex))
  return i
}
$('recover').onclick = () => {
  stopPlaying()
  input('recoverRow').max = String(job.end)
  input('restartIndex').value = String(index + 1)
  text(
    'interrupted',
    interrupted ||
      msg(
        'Choose the pass to knit after the last completed pass. Check the needles before restarting.',
      ),
  )
  restartPreview()
  dialog('restart').showModal()
}
$('restartIndex').oninput = restartPreview
$('setPass').onclick = () => {
  const next = restartPreview()
  if (next < 0) return
  interrupted = ''
  jump(next)
  dialog('restart').close()
}
function checkpoint() {
  if (hardware && hardware.line >= 0) {
    interrupted = stopDescription(hardware)
  }
  hardware = undefined
  jump(index)
}
function alertPass(first = false) {
  if (input('quiet').checked) return
  const p = passAt(job, index)!
  const message = [
    yarnCue(job, index, first)
      ? job.mode === 'single'
        ? msg('Load both yarns')
        : msg('Yarn {0}', yarnLabel(p.yarn))
      : '',
    p.ordinal === 1 ? reminder(p) : '',
  ]
    .filter(Boolean)
    .join('. ')
  if (!message) return
  if (input('speak').checked && window.speechSynthesis) {
    const language = document.documentElement.lang.split('-')[0]
    const voice = speechSynthesis
      .getVoices()
      .find((v) => v.localService && v.lang.split(/[-_]/)[0] === language)
    if (voice) {
      const speech = new SpeechSynthesisUtterance(message)
      speech.rate = input('speechRate').valueAsNumber
      speech.voice = voice
      speech.lang = voice.lang
      speech.onerror = (ev) => {
        if (!['canceled', 'interrupted'].includes(ev.error)) cue()
      }
      speechSynthesis.cancel()
      speechSynthesis.speak(speech)
      return
    }
  }
  cue()
}

function resetPattern(keepYarns = false) {
  if (hardware) return
  if (['single', 'circular'].includes(input('mode').value)) input('limit').value = '2'
  const next = yarnsFor(pixels, input('mode').value as Mode, value('limit', 2, 6))
  // Modes sort the same yarns differently. Match the original RGB, never the
  // user's display color, and consume each padded white slot only once.
  const previous = keepYarns ? [...source.colors] : []
  const ids = next.colors.map((color) => {
    const i = previous.indexOf(color)
    if (i >= 0) previous[i] = ''
    return i
  })
  const colors = next.colors.map((color, i) => (ids[i] < 0 ? color : pattern.colors[ids[i]]))
  names = keepYarns ? ids.map((i) => names[i] ?? '') : []
  slots = keepYarns ? ids.map((i) => slots[i] ?? '') : []
  source = next
  pattern = { ...source, colors }
  rebuild()
}
function offsetLimits(space: number, alignment: Settings['align']) {
  const base = alignment === 'left' ? 0 : alignment === 'right' ? space : Math.ceil(space / 2)
  return [Math.min(0, space) - base, Math.max(0, space) - base] as const
}

// One pixel per stitch for both the bed map and PNG export.
function paintChart(canvas: HTMLCanvasElement, job: Job) {
  canvas.width = job.width
  canvas.height = job.height
  const ctx = canvas.getContext('2d')!
  job.rows.forEach((r, i) =>
    r.forEach((y, x) => {
      ctx.fillStyle = job.colors[y]
      ctx.fillRect(x, job.height - i - 1, 1, 1)
    }),
  )
}

// The green bar is the working range. The artwork can be narrower on a ribber.
function bedMap(id: string, preview: Job) {
  const map = $(id)
  const canvas = map.querySelector('canvas')!
  const rail = map.querySelector<HTMLElement>('.working')!
  const { bed, left, right, first, width } = preview
  const percent = (n: number) => (100 * n) / bed + '%'
  paintChart(canvas, preview)
  canvas.style.left = percent(first)
  canvas.style.width = percent(width)
  canvas.style.height = 'auto'
  rail.style.left = percent(left)
  rail.style.width = percent(right - left + 1)
  map.style.setProperty('--pitch', percent(1))
  map.title =
    msg('Pattern preview') + ' · ' + needle(first, bed) + ' – ' + needle(first + width - 1, bed)
}
function rebuild(preserve = false) {
  dirty = true
  stopPlaying()
  const machine = Number(input('machine').value),
    bed = bedWidth(machine)
  const copies = value('copies', 1, Math.floor(bed / pixels[0].length))
  const space = (range ? range[1] - range[0] + 1 : bed) - pixels[0].length * copies
  const offset = value('offset', ...offsetLimits(space, align))
  const mode = input('mode').value as Mode
  select('mode').title = select('mode').selectedOptions[0].text
  input('limit').disabled = mode === 'single' || mode === 'circular'
  const start = value('start', 1, pixels.length)
  if (endRow && (endRow < start || endRow >= pixels.length)) endRow = undefined
  settings = {
    machine,
    copies,
    start,
    end: endRow,
    mirror: input('mirror').checked,
    offset,
    mode,
    range,
    align,
    repeat: input('repeat').checked,
    silent: input('silent').checked,
    continuous: input('continuous').checked,
  }
  job = plan(pattern, settings)
  spans = floats(job, 6)
  setupMode()
  if (!preserve) {
    interrupted = ''
    firstDirection = sessionStart = 0
    index = 0
    finished = false
  }
  savePreferences()
  $('rangeSetup').ariaPressed = String(!!range || !!endRow || !!job.repeat || align !== 'center')
  $('steps').style.setProperty(
    '--needles',
    (job.right - job.left + 1) * value('stitch', 1, 32) + 'px',
  )
  const { width, height } = job
  const heading = garment ? title + ' · ' + garment.title : title
  text('name', heading)
  $('name').title = $('stationName').title = heading
  text('size', msg('{0} stitches × {1} rows', width, height))
  text(
    'passCount',
    (job.repeat ? '∞ · ' : '') +
      job.passCount.toLocaleString() +
      (job.passCount === 1 ? ' ' + msg('pass') : ' ' + msg('passes')) +
      (endRow ? ' ' + msg('· through row {0}', endRow) : ''),
  )
  text('unselected', mode === 'single' ? msg('Yarn 2') : msg('Slip'))
  text('left', 'L' + bed / 2)
  text('right', 'R' + bed / 2)
  text('needles', needle(job.left, bed) + ' – ' + needle(job.right, bed))
  $('chartEdges').firstElementChild!.textContent = needle(job.first, bed)
  $('chartEdges').lastElementChild!.textContent = needle(job.first + job.width - 1, bed)
  palette()
  preview()
  render()
}
function ball(color: string) {
  const shape = document.createElement('span')
  shape.className = 'ball'
  shape.style.setProperty('--yarn', color)
  return shape
}
function palette() {
  bedMap('bed', job)
  $('yarns').replaceChildren()
  job.colors.forEach((c, i) => {
    const label = document.createElement('label'),
      code = document.createElement('small'),
      color = document.createElement('input')
    const sample = ball(c)
    color.type = 'color'
    color.value = c
    code.textContent = c.toUpperCase()
    color.ariaLabel = msg('Yarn {0}', i + 1)
    label.append(sample, msg('Yarn {0}', i + 1), code, color)
    color.onchange = () => {
      if (hardware) return
      dirty = true
      job.colors[i] = color.value
      sample.style.setProperty('--yarn', color.value)
      code.textContent = color.value.toUpperCase()
      bedMap('bed', job)
      preview()
      render()
    }
    $('yarns').append(label)
  })
}
// Compare both layouts against the same outer box. Measuring the resized
// preview instead would make the pass chart flip back and forth.
let visiblePasses = 5
function arrangePreview(ratio: number) {
  const main = document.querySelector('main')!
  const sideWidth = Math.max(390, Math.round(main.clientWidth * 0.39))
  const width = main.clientWidth - 42
  const height = main.clientHeight - 106
  const row = parseFloat(getComputedStyle(main).getPropertyValue('--step'))
  const available = height - 72
  const side = width - sideWidth
  const beside =
    side >= 550 &&
    Math.min(side / ratio, height) > 1.1 * Math.min(width / ratio, available - 3 * row)
  main.classList.toggle('beside', beside)
  main.style.setProperty('--pass-width', sideWidth + 'px')
  // Prefer more context when there is room without shrinking the design.
  if (beside) visiblePasses = main.clientHeight >= 850 ? 9 : main.clientHeight >= 670 ? 7 : 5
  else visiblePasses = available - 5 * row >= width / ratio - row / 2 ? 5 : 3
}
function preview() {
  const aspect = Number(input('aspect').value)
  const ratio = measured[0] && measured[1] ? measured[0] / measured[1] : 0.76
  const stitchRatio = fabric ? ratio : aspect
  arrangePreview(job.width / (job.height * stitchRatio))
  const v = $('viewport')
  const pad = getComputedStyle(v)
  const w = v.clientWidth - 2 - parseFloat(pad.paddingLeft) * 2
  const h = v.clientHeight - 2 - parseFloat(pad.paddingTop) - parseFloat(pad.paddingBottom)
  if (w <= 0 || h <= 0) return
  const scale = Math.min(w / job.width, h / job.height / stitchRatio) * zoom
  const canvas = $<HTMLCanvasElement>('knit')
  canvas.classList.toggle('chart', !fabric)
  const accessible = input('safeColors').checked
  const colors = accessible
    ? ['#101820', '#fffdf4', '#0072b2', '#e69f00', '#cc79a7', '#00835c'].slice(0, job.colors.length)
    : job.colors
  draw(canvas, { ...job, colors }, fabric, scale, stitchRatio)
  $('safeNotice').hidden = !accessible
  if (accessible && !fabric && scale * stitchRatio >= 14 && scale >= 13) {
    const ctx = canvas.getContext('2d')!,
      dx = canvas.width / job.width,
      dy = canvas.height / job.height
    ctx.font = 'bold ' + Math.floor(Math.min(dx, dy) * 0.65) + 'px sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    job.rows.forEach((r, i) =>
      r.forEach((v, x) => {
        ctx.fillStyle = [0, 2, 5].includes(v) ? '#ffffff' : '#101820'
        ctx.fillText(String(v + 1), (x + 0.5) * dx, (job.height - i - 0.5) * dy)
      }),
    )
  }
  if (!fabric && input('showFloats').checked) {
    const ctx = canvas.getContext('2d')!
    const dx = canvas.width / job.width,
      dy = canvas.height / job.height
    ctx.fillStyle = '#ef3f36'
    for (const span of spans)
      ctx.fillRect(
        span.start * dx,
        (job.height - span.row + 0.7) * dy,
        span.length * dx,
        Math.max(1, dy * 0.25),
      )
  }
  text('fit', Math.round(zoom * 100) + '%')
  btn('minus').disabled = zoom <= 0.5
  btn('plus').disabled = zoom >= 4
  $('fabric').ariaPressed = String(fabric)
  $('chart').ariaPressed = String(!fabric)
}
function stopPlaying() {
  clearInterval(playing)
  playing = 0
}
function jump(i: number) {
  if (hardware) return
  stopPlaying()
  // Browsing the pass list cannot confirm what the carriage actually knitted.
  index = job.repeat ? Math.max(0, i) : Math.min(Math.max(0, i), job.passCount - 1)
  finished = !interrupted && !job.repeat && i >= job.passCount
  render()
}
function render() {
  autosave()
  const pass = passAt(job, index)!,
    prev = passAt(job, index - 1),
    later = passAt(job, index + 1)
  const lap = index < job.passCount ? 0 : 1 + Math.floor((index - job.passCount) / job.cycleLength)
  text('sensors', hardware?.sensors ?? (job.repeat ? msg('Repeat {0}', lap + 1) : ''))
  const phase = hardware?.phase
  const preparing = hardware && hardware.line < 1 ? hardware : undefined
  // The carriage selects on its way out and knits that selection on the return.
  const direction = (i: number) => selectionSide(firstDirection || -1, i) === 'right'
  btn('recover').disabled = !!hardware || !!playing
  text('recover', interrupted ? msg('Recover') : msg('Go to pass'))
  const transition = shapeCue(pass.row)
  const note = [reminder(pass, !transition), transition].filter(Boolean).join(' · ')
  $('memo').hidden = !note || finished
  text('memo', note || '')
  $('memo').title = note || ''
  const locked = !!hardware || !!playing
  $<HTMLFieldSetElement>('setup').disabled = locked
  for (const key of [
    'projects',
    'calculate',
    'open',
    'traceFile',
    'demo',
    'takeTour',
    'device',
    'browse',
    'edit',
    'prefs',
    'utilities',
  ])
    btn(key).disabled = locked
  $('transport').hidden = !!hardware
  btn('prev').disabled = index === 0 && !finished
  btn('forward').disabled = finished
  text('row', msg('Row {0} of {1}', pass.row, job.height))
  text('pass', msg('Pass {0} of {1}', pass.ordinal, pass.count))
  const action =
    job.mode === 'single'
      ? index && !preparing
        ? msg('Keep both yarns')
        : msg('Load both yarns')
      : preparing
        ? msg('Prepare yarn {0}', yarnLabel(pass.yarn))
        : !prev
          ? msg('Load yarn {0}', yarnLabel(pass.yarn))
          : prev.yarn === pass.yarn
            ? msg('Keep yarn {0}', yarnLabel(pass.yarn))
            : msg('Change to yarn {0}', yarnLabel(pass.yarn))
  const prompt =
    (pass.blank ? msg('Ribber return') : msg('Knit')) +
    (direction(index) ? ' ' + msg('left to right') : ' ' + msg('right to left'))
  const phases: Record<string, string> = {
    info: msg('Waiting for controller…'),
    init: msg('Initializing machine…'),
    calibrate: msg('Move past the turn mark to initialize'),
    start: msg('Waiting for the machine…'),
    select: msg('Waiting for the first selection…'),
    opening: msg('Opening connection…'),
  }
  $('action').title = action
  text(
    'action',
    finished
      ? endRow
        ? msg('Section complete')
        : msg('Pattern complete')
      : phase && phases[phase]
        ? phases[phase]
        : action,
  )
  const next =
    later && job.mode !== 'single'
      ? later.yarn === pass.yarn
        ? '   ' + msg('·   Same yarn next pass')
        : '   ' + msg('·   Next yarn {0}', later.yarn + 1)
      : ''
  text(
    'next',
    interrupted && !hardware
      ? msg('Confirm the last completed pass before moving.')
      : finished
        ? endRow
          ? shapeCue(pass.row) || msg('Set the next width and start on row {0}', endRow + 1)
          : msg('All passes complete')
        : preparing
          ? preparing.line === 0
            ? preparing.direction === 1
              ? msg('Selection pass · Move right')
              : msg('Selection pass · Move left')
            : (port.startsWith('ws') ? 'Wi-Fi · ' : 'USB · ') + (preparing.version || port)
          : prompt + (later ? next : '   ' + msg('·   Final pass')),
  )
  $('thread').replaceChildren(ball(job.colors[pass.yarn] ?? '#ffffff'))
  const button = btn('play')
  const finish = phase === 'last'
  button.replaceChildren(
    icon(hardware ? (finish ? Check : Square) : playing ? Pause : port ? Usb : Play),
    hardware
      ? finish
        ? msg('Finish last pass')
        : msg('Disconnect')
      : interrupted
        ? msg('Review restart')
        : playing
          ? msg('Pause')
          : port
            ? msg('Start knitting')
            : finished
              ? msg('Replay')
              : index
                ? msg('Resume')
                : msg('Start simulation'),
  )
  if (finished && nextSection() >= 0) button.replaceChildren(icon(StepForward), msg('Next section'))
  $('progress').firstElementChild!.setAttribute(
    'style',
    'width:' +
      (finished
        ? 100
        : (lap
            ? ((index - job.passCount) % job.cycleLength) / job.cycleLength
            : index / job.passCount) * 100) +
      '%',
  )
  $('cursor').hidden = (!index && !playing && !hardware) || finished
  $('cursor').style.top = ((job.height - pass.row) / job.height) * 100 + '%'
  $('cursor').style.height = 100 / job.height + '%'
  const arrow = direction(index) ? msg('Move right →') : msg('← Move left')
  station(
    preparing
      ? preparing.line === 0
        ? preparing.direction === 1
          ? msg('Select right →')
          : msg('← Select left')
        : msg('Wait')
      : pass.blank
        ? msg('Return · {0}', arrow)
        : arrow,
    $('action').textContent!,
  )
  if (!$('station').hidden) return
  const steps = $('steps')
  steps.replaceChildren()
  const length = job.repeat ? Infinity : job.passCount
  const count = visiblePasses
  const start = Math.max(0, Math.min(length - count, index - Math.floor(count / 2)))
  for (let i = start; i < Math.min(length, start + count); i++) {
    const p = passAt(job, i)!,
      color = job.colors[p.yarn] ?? '#ffffff'
    const row = document.createElement('button')
    row.className = 'step' + (i === index ? ' current' : '')
    row.disabled = !!hardware
    row.onclick = () => jump(i)
    const id = document.createElement('b'),
      chart = document.createElement('canvas')
    id.textContent = job.mode !== 'single' ? String(p.yarn + 1) : '1+2'
    id.style.backgroundColor = color
    const c = parseInt(color.slice(1), 16)
    id.style.color =
      (c >> 16) * 0.299 + ((c >> 8) & 255) * 0.587 + (c & 255) * 0.114 > 149 ? '#16313b' : 'white'
    row.append(id, msg('Row {0}', p.row))
    const counter = document.createElement('span')
    counter.textContent =
      (p.blank ? msg('Blank') + ' ' : msg('Pass') + ' ') + p.ordinal + '/' + p.count
    row.append(counter, icon(direction(i) ? ArrowRight : ArrowLeft), chart)
    chart.onmousemove = (e) => {
      const x = job.left + Math.floor((e.offsetX / chart.clientWidth) * (job.right - job.left + 1))
      chart.title = needle(x, job.bed)
    }
    steps.append(row)
    strip(chart, job, i)
  }
}
function simulate() {
  if (playing) stopPlaying()
  else {
    interrupted = ''
    if (finished) {
      index = 0
      finished = false
    }
    alertPass(true)
    playing = window.setInterval(() => {
      if (!job.repeat && index === job.passCount - 1) {
        finished = true
        stopPlaying()
      } else {
        index++
        alertPass()
      }
      render()
    }, 1100)
  }
  render()
}
async function leaveGarment() {
  return (
    !garment ||
    (await ask(
      msg('Garment project'),
      msg('Save a project file before replacing this garment.'),
      msg('Continue'),
    ))
  )
}
async function load(file?: File | string, traceFile = false) {
  if (
    !file ||
    hardware ||
    playing ||
    dialog('garment').open ||
    dialog('calculators').open ||
    dialog('trace').open ||
    dialog('tour').open
  )
    return
  try {
    const path = typeof file === 'string' ? file : window.ayab.path(file)
    if (typeof file === 'string' || /\.(tiff?|pat|stp|cut)$/i.test(file.name)) {
      const data = await window.ayab.image(path)
      file = new File([data.bytes], data.name)
    }
    if (/\.ayab\.json$/i.test(file.name)) {
      if (file.size > maxProjectBytes) throw Error(msg('Project is too large.'))
      const projectData = JSON.parse(await file.text())
      if (hardware || playing) return
      if (!(await leaveGarment())) return
      restore(projectData)
      if (path) void window.ayab.remember(path)
      if (interrupted) btn('recover').click()
      return true
    }
    const img = await createImageBitmap(file)
    const bed = bedWidth(Number(input('machine').value))
    const w = img.width,
      h = img.height
    const tracing =
      traceFile || w > bed || h > 2000 || /\.jpe?g$/i.test(file.name) || file.type === 'image/jpeg'
    const canvas = document.createElement('canvas')
    try {
      if (hardware || playing || dialog('trace').open || dialog('tour').open) return
      if (w < 2) throw Error(msg('Choose an image at least two pixels wide.'))
      // Bound the working raster for large phone photos. Preserve stitch-sized images exactly.
      const scale = Math.min(1, 3072 / Math.max(w, h))
      canvas.width = Math.max(2, Math.round(w * scale))
      canvas.height = Math.max(1, Math.round(h * scale))
      const ctx = canvas.getContext('2d')!
      ctx.fillStyle = '#fff'
      ctx.fillRect(0, 0, canvas.width, canvas.height)
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
    } finally {
      img.close()
    }
    const image = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height)
    const next = tracing
      ? await traceDialog(canvas, image, file.name + ' · ' + w + ' × ' + h, bed, traceFile)
      : Array.from({ length: h }, (_, r) =>
          Array.from({ length: w }, (_, x) => {
            const k = ((h - 1 - r) * w + x) * 4
            return image.data[k] * 65536 + image.data[k + 1] * 256 + image.data[k + 2]
          }),
        )
    if (!next || hardware || playing || !(await leaveGarment())) return
    pixels = next
    if (tracing) {
      input('mirror').checked = false
      fabric = false
    }
    title = file.name.replace(/\.[^.]+$/, '')
    defaults(tracing)
    if (path) void window.ayab.remember(path)
    return true
  } catch (err) {
    void ask(
      msg('Could not open file'),
      err instanceof Error ? err.message : msg('Choose a PNG, JPEG, BMP or WebP image.'),
    )
  }
}
function defaults(traced = false) {
  garment = undefined
  tension = undefined
  swatch = undefined
  measured = [null, null]
  input('gaugeX').value = input('gaugeY').value = ''
  for (const k of ['start', 'copies']) input(k).value = '1'
  input('offset').value = '0'
  endRow = undefined
  sections = []
  notes.clear()
  original = pixels
  past.length = future.length = 0
  dimensions()
  range = undefined
  const distinct = new Set<number>()
  for (const row of pixels) {
    for (const color of row) distinct.add(color)
    if (distinct.size >= 6) break
  }
  if (traced && distinct.size > 2 && ['single', 'circular'].includes(input('mode').value))
    input('mode').value = 'slip'
  slipLimit = Math.min(6, Math.max(2, distinct.size))
  input('limit').value = String(slipLimit)
  zoom = 1
  resetPattern()
}
function coach(step = 0) {
  if (hardware || playing || document.querySelector('dialog[open]')) return
  assistant({
    job,
    project: project(),
    reminder,
    mode: select('mode').selectedOptions[0].text,
    spans,
    step,
    open(id, returnStep) {
      if (id === 'guide') return openGuide()
      if (id === 'open' || id === 'traceFile') guidedFile = true
      btn(id).click()
      if (id === 'rangeSetup' || id === 'review' || id === 'pixelEdit') {
        const panel = document.querySelector<HTMLDialogElement>('dialog[open]')
        panel?.addEventListener('close', () => coach(returnStep), { once: true })
      }
    },
    async correct(item) {
      const x = baseColumn(job, pattern, settings.mirror, item.x)
      const next = await editPixels(pattern, title, value('limit', 2, 6), {
        x,
        y: job.height - item.row,
        yarn: item.yarn,
      })
      if (next) await applyPixelEdits(next)
      coach(1)
    },
  })
}
$('coach').onclick = () => coach()
$('combine').onclick = () => {
  const guided = !dialog('projectMenu').open
  dialog('projectMenu').close()
  joinPhotos(
    (file) =>
      void load(file, true).then((loaded) => {
        if (guided) coach(loaded ? 1 : 0)
      }),
  )
}
let guidedFile = false
input('file').oncancel = () => {
  if (guidedFile) coach()
  guidedFile = false
  forceTrace = false
}
let forceTrace = false
$('open').onclick = () => {
  forceTrace = false
  input('file').click()
}
$('traceFile').onclick = () => {
  forceTrace = true
  input('file').click()
}
input('file').onchange = () => {
  const follow = guidedFile
  guidedFile = false
  void load(input('file').files?.[0], forceTrace).then((loaded) => {
    if (follow) coach(loaded ? 1 : 0)
  })
  forceTrace = false
  input('file').value = ''
}
$('demo').onclick = async () => {
  dialog('about').close()
  if (!(await leaveGarment())) return
  pixels = garden()
  title = msg('Nordic bloom')
  defaults()
}
document.ondragover = (e) => {
  e.preventDefault()
  if (!hardware && !playing && !dialog('tour').open) $('drop').classList.add('dragging')
}
document.ondragleave = (e) => {
  if (!e.relatedTarget) $('drop').classList.remove('dragging')
}
document.ondrop = (e) => {
  e.preventDefault()
  $('drop').classList.remove('dragging')
  if (!document.querySelector('dialog[open]')) void load(e.dataTransfer?.files[0])
}
$('save').onclick = () => {
  const canvas = document.createElement('canvas')
  paintChart(canvas, job)
  const a = document.createElement('a')
  a.download = title + '.png'
  a.href = canvas.toDataURL()
  a.click()
}
let machineIndex = 0
$('machine').onchange = () => {
  const select = $<HTMLSelectElement>('machine')
  const bed = bedWidth(Number(select.value))
  if (pixels[0].length * settings.copies > bed) {
    select.selectedIndex = machineIndex
    return void ask(msg('Too many stitches'), msg('The KH-270 supports up to 112 needles.'))
  }
  if (sections.some((s) => s.width > bed)) {
    select.selectedIndex = machineIndex
    return void ask(
      msg('Garment too wide'),
      msg('Narrow the planned sections before switching to a smaller bed.'),
    )
  }
  // Ranges use zero-based bed indices. Preserve the L/R needle numbers.
  if (range) {
    const shift = (bed - job.bed) / 2
    if (range[0] + shift < 0 || range[1] + shift >= bed) {
      select.selectedIndex = machineIndex
      return void ask(
        msg('Needle bed'),
        msg('Check the pattern width, needle position and start row.'),
      )
    }
    range = [range[0] + shift, range[1] + shift]
  }
  machineIndex = select.selectedIndex
  rebuild()
}
$('limit').onchange = () => {
  slipLimit = value('limit', 2, 6)
  resetPattern(true)
}
$('mode').onchange = () => {
  input('limit').value = String(slipLimit)
  resetPattern(true)
}
for (const k of ['start', 'mirror', 'copies', 'offset']) $(k).onchange = () => rebuild()
$('revert').onclick = () => {
  dirty = true
  pattern.colors = [...source.colors]
  job.colors = pattern.colors
  palette()
  preview()
  render()
}
$('fabric').onclick = () => {
  fabric = true
  preview()
  render()
}
$('chart').onclick = () => {
  fabric = false
  preview()
  render()
}
$('fit').onclick = () => {
  zoom = 1
  preview()
}
$('plus').onclick = () => {
  zoom += 0.25
  preview()
}
$('minus').onclick = () => {
  zoom -= 0.25
  preview()
}
$('focus').onclick = () => {
  const table = document.querySelector<HTMLElement>('.passes')!
  table.hidden = !table.hidden
  document.querySelector('aside')!.hidden = table.hidden
  $('focus').ariaPressed = String(table.hidden)
  $('focus').title = table.hidden ? msg('Show setup and passes') : msg('Enlarge preview')
  $('focus').querySelector('span')!.textContent = table.hidden ? msg('Restore') : msg('Enlarge')
}
$('prev').onclick = () => jump(finished ? index : index - 1)
$('forward').onclick = () => jump(index + 1)
$('reset').onclick = () => jump(0)
document.onkeydown = (e) => {
  if (e.key === 'Escape' && !$('station').hidden && !document.querySelector('dialog[open]'))
    return setStation(false)
  if (
    hardware ||
    !input('shortcuts').checked ||
    (e.target as HTMLElement).matches('input,select,textarea')
  )
    return
  const modal = document.querySelector('dialog[open]')
  const key = e.key.toLowerCase()
  if (e.metaKey || e.ctrlKey) {
    if (playing) return
    if ((key === 'z' || key === 'y') && (!modal || (e.target as HTMLElement).closest('#editor'))) {
      e.preventDefault()
      btn(key === 'y' || e.shiftKey ? 'redo' : 'undo').click()
    } else if (!modal && (key === 'o' || key === 's')) {
      e.preventDefault()
      btn(key === 'o' ? 'open' : e.shiftKey ? 'saveProject' : 'save').click()
    }
    return
  }
  if (modal) return
  if (!playing && !e.altKey && key === 'k') {
    coach()
    return
  }
  if (e.key === 'ArrowLeft') btn('prev').click()
  if (e.key === 'ArrowRight') btn('forward').click()
  if (
    e.key === ' ' &&
    !interrupted &&
    !port &&
    !(e.target as HTMLElement).matches('button:focus-visible')
  ) {
    e.preventDefault()
    btn('play').click()
  }
}
$('help').onclick = () => dialog('about').showModal()
function openGuide() {
  const active = document.activeElement?.closest('dialog')
  const topic = active?.dataset.topic ?? (hardware || !$('station').hidden ? 'knitting' : 'start')
  if (active === dialog('about')) active.close()
  void window.ayab
    .userGuide(topic, input('language').value)
    .catch(
      () =>
        void ask(
          msg('Guide unavailable'),
          msg('Could not open the bundled guide. Check the AYAB installation.'),
        ),
    )
}
$('openGuide').onclick = $('traceHelp').onclick = openGuide
window.addEventListener(
  'keydown',
  (e) => {
    if (e.key !== 'F1') return
    e.preventDefault()
    if (!e.repeat) openGuide()
  },
  true,
)
$('manualLink').onclick = () => window.ayab.visit('manual')
for (const key of ['releases', 'firmware']) $(key).onclick = () => window.ayab.visit(key)
const ports = $<HTMLSelectElement>('port')
let scanning = false
let scanTimer = 0
function usbHint() {
  const list = [...ports.options]
  const uno = list.filter((o) => o.dataset.uno === 'yes')
  text(
    'usbHint',
    uno.length
      ? uno.length === 1
        ? msg('Found one possible Uno controller. Select it and check for AYAB firmware.')
        : msg(
            'Found {0} possible Uno controllers. Select one and check for AYAB firmware.',
            uno.length,
          )
      : list.some((o) => o.value && !o.value.startsWith('ws'))
        ? msg('Choose your USB device to check for AYAB firmware.')
        : msg('Plug in a USB controller or continue in Simulation.'),
  )
  btn('verifyUSB').disabled =
    !ports.value || ports.value.startsWith('ws') || !!input('url').value.trim()
}
async function refresh() {
  if (scanning) return
  scanning = true
  try {
    const candidates = await window.ayab.usb()
    if (!dialog('connection').open) return
    const selected = ports.value
    const existing = [...ports.options].filter((o) => o.value && !o.value.startsWith('ws'))
    if (
      candidates.length !== existing.length ||
      candidates.some((p, i) => existing[i].value !== p.path || existing[i].text !== p.label)
    ) {
      for (const o of existing) o.remove()
      for (const p of candidates) {
        const option = new Option(p.label, p.path)
        if (p.uno) option.dataset.uno = 'yes'
        ports.add(option)
      }
      ports.value = selected
      if (ports.selectedIndex < 0) ports.value = ''
    }
    usbHint()
  } catch {
    text('usbHint', msg('Cannot list USB ports. Check permissions and refresh.'))
    btn('verifyUSB').disabled = true
  } finally {
    scanning = false
  }
}
$('device').onclick = () => {
  input('url').value = ''
  ports.replaceChildren(new Option(msg('Simulation'), ''))
  if (port) ports.add(new Option(port, port, false, true))
  usbHint()
  dialog('connection').showModal()
  void refresh()
  scanTimer = window.setInterval(refresh, 1800)
}
dialog('connection').onclose = () => clearInterval(scanTimer)
$('refresh').onclick = refresh
$('url').oninput = usbHint
$('verifyUSB').onclick = () => {
  if (btn('verifyUSB').disabled) return
  port = ports.value
  text('deviceName', port)
  dialog('connection').close()
  void diagnose(true)
}
dialog('connection').querySelector('form')!.onsubmit = (event) => {
  const url = input('url').value.trim()
  if (url && (!/^wss?:\/\//.test(url) || !URL.canParse(url))) {
    event.preventDefault()
    void ask(msg('Connection'), msg('Use a WebSocket address such as ws://machine.local/ws'))
    return
  }
  port = url || ports.value
  text('deviceName', port || msg('Simulation'))
  render()
}
function failure(message: string) {
  if (dialog('diagnostics').open) {
    dialog('diagnostics').close()
    void ask(msg('Test stopped'), message)
    return
  }
  checkpoint()
  void ask(
    msg('Knitting stopped'),
    message + (interrupted ? ' ' + msg('Use Recover to confirm your next pass.') : ''),
  )
}
window.ayab.failure(failure)
window.ayab.progress((progress) => {
  if (progress.version) {
    lastVersion = progress.version
    versionPort = port
  }
  if (dialog('diagnostics').open) {
    text(
      'state',
      progress.phase === 'test'
        ? msg('Connected · API 6 · Firmware {0}', progress.version)
        : progress.phase + ' · ' + progress.version,
    )
    if (progress.phase === 'test' && readSensors) {
      readSensors = false
      void window.ayab
        .command(42)
        .then(() => window.ayab.command(43))
        .catch((err) => failure(String(err)))
    }
    if (progress.phase === 'test') text('guideTest', diagnosticHint(progress.result || ''))
    $<HTMLFieldSetElement>('commands').disabled = progress.phase !== 'test'
    if (progress.result) {
      text('log', progress.result)
      $('log').scrollTop = $('log').scrollHeight
    }
    return
  }
  if (!hardware) return
  if (progress.line === hardware.line && progress.phase === hardware.phase) {
    hardware = progress
    text('sensors', progress.sensors || '')
    return
  }
  if (progress.line >= 0) interrupted = ''
  const advance = progress.line !== hardware.line && progress.line > 0
  hardware = progress
  if (progress.direction) firstDirection = progress.direction * (sessionStart % 2 ? -1 : 1)
  index = sessionStart + Math.max(0, progress.line - 1)
  if (advance) alertPass(progress.line === 1)
  render()
})
$('play').onclick = async () => {
  if (interrupted && !hardware) return btn('recover').click()
  if (!hardware && finished && nextSection() >= 0) {
    const i = nextSection()
    if (
      await ask(
        msg('Ready for row {0}?', endRow! + 1),
        shapeCue(endRow!) + '. ' + msg('Check the working needles before the new selection pass.'),
        msg('Load section'),
      )
    ) {
      try {
        loadSection(sections, i)
      } catch (e) {
        void ask(msg('Check section'), (e as Error).message)
      }
    }
    return
  }
  if (!port) return simulate()
  if (hardware) {
    const atEnd = hardware.phase === 'last'
    const done =
      atEnd &&
      (await ask(
        msg('Last pass complete?'),
        msg('Confirm only after knitting the final pass. Cancel to keep the recovery position.'),
        msg('Finish'),
      ))
    if (
      !done &&
      !(await ask(
        msg('Pause and disconnect?'),
        msg('Stop the carriage. The current pass will be saved for recovery.'),
        msg('Disconnect'),
      ))
    )
      return
    await window.ayab.stop()
    if (done) {
      hardware = undefined
      interrupted = ''
      void storeWork({ machine: undefined, machinePosition: undefined }).catch(storageError)
      firstDirection = 0
      jump(job.passCount)
    } else checkpoint()
  } else {
    if (garment) {
      const part = garment.pieces[garment.active]
      const { issues } = checkPiece({ ...part, project: project() })
      if (issues.length) {
        await ask(msg('Check stitches'), issues.join('\n'))
        return
      }
    }
    const start = finished ? 0 : index
    const selectionDirection = firstDirection * (start % 2 ? -1 : 1)
    const instructions = [
      port + ' · ' + $('needles').textContent,
      start
        ? msg('Confirm last completed · {0}', location(job, start - 1))
        : msg('Begin with a selection pass.'),
      nextPassInstructions(start),
      msg('Check carriage, settings and needles before moving.'),
    ]
      .filter(Boolean)
      .join('\n')
    if (
      !(await ask(
        start ? msg('Resume from this pass?') : msg('Start knitting?'),
        instructions,
        msg('Connect'),
      ))
    )
      return
    index = sessionStart = start
    finished = false
    hardware = { phase: 'opening', line: -1, direction: 0, version: '' }
    render()
    try {
      await window.ayab.start(port, pattern, { ...settings, resume: start, selectionDirection })
    } catch (err) {
      failure(String(err))
    }
  }
}

// Dialogs keep setup and editing out of the knitting workspace.
const select = (id: string) => $<HTMLSelectElement>(id)
for (const el of document.querySelectorAll<HTMLElement>('[data-close]'))
  el.onclick = () => el.closest('dialog')!.close()
let audio: AudioContext | undefined
function cue() {
  if (input('quiet').checked) return
  audio ??= new AudioContext()
  const tone = audio.createOscillator(),
    gain = audio.createGain()
  gain.gain.value = 0.06
  tone.connect(gain).connect(audio.destination)
  tone.start()
  tone.stop(audio.currentTime + 0.09)
}

$('largeText').onchange = savePreferences
const prefKeys = [
  'contrast',
  'safeColors',
  'bilingual',
  'shortcuts',
  'speechRate',
  'largeText',
  'mode',
  'align',
  'mirror',
  'repeat',
  'aspect',
  'stitch',
  'silent',
  'quiet',
  'speak',
  'continuous',
  'autoUpdate',
  'language',
]
function savePreferences() {
  const prefs: Record<string, string | boolean | number> = { machine: machineIndex }
  for (const id of prefKeys)
    prefs[id] = input(id).type === 'checkbox' ? input(id).checked : input(id).value
  localStorage.setItem('preferences', JSON.stringify(prefs))
}
$('prefs').onclick = () => dialog('preferences').showModal()
dialog('preferences').onclose = async () => {
  await translate()
  rebuild(true)
}
$('rotateFlip').onclick = () => btn('edit').click()
function placementPreview() {
  const manual = input('manual').checked
  const bed = job.bed
  const left = manual ? select('from').selectedIndex : 0
  const right = manual ? select('to').selectedIndex : bed - 1
  const available = right - left + 1
  const copies = input('placeCopies')
  const offset = input('placeOffset')
  const alignment = input('align').value as Settings['align']
  const [min, max] = offsetLimits(available - pixels[0].length * copies.valueAsNumber, alignment)
  offset.min = String(min)
  offset.max = String(max)
  btn('fitCopies').disabled = available < pixels[0].length
  const invalid = available < 2 || !copies.validity.valid || !offset.validity.valid
  btn('place').disabled = invalid
  $('bedPreview').hidden = invalid
  if (invalid) {
    text('firstNeedle', '—')
    text('lastNeedle', '—')
    text('bedWidth', '')
    text(
      'designNeedles',
      available < 2
        ? msg('Choose at least two needles, from left to right.')
        : msg('Check the pattern width, needle position and start row.'),
    )
    return
  }
  const proposed = plan(pattern, {
    ...settings,
    align: alignment,
    range: manual ? [left, right] : undefined,
    copies: copies.valueAsNumber,
    offset: offset.valueAsNumber,
    mirror: input('placeMirror').checked,
  })
  bedMap('bedPreview', proposed)
  text('firstNeedle', needle(proposed.left, bed))
  text('lastNeedle', needle(proposed.right, bed))
  text('bedWidth', proposed.right - proposed.left + 1 + ' ' + msg('stitches'))
  text('designNeedles', $('bedPreview').title)
  if (!manual) {
    select('from').selectedIndex = proposed.left
    select('to').selectedIndex = proposed.right
  }
}
$('fitCopies').onclick = () => {
  const available = input('manual').checked
    ? select('to').selectedIndex - select('from').selectedIndex + 1
    : job.bed
  input('placeCopies').value = String(Math.floor(available / pixels[0].length))
  input('placeOffset').value = '0'
  placementPreview()
}
for (const id of ['align', 'from', 'to', 'placeCopies', 'placeOffset', 'placeMirror'])
  $(id).oninput = () => {
    if (id !== 'placeOffset' && id !== 'placeMirror') input('placeOffset').value = '0'
    placementPreview()
  }
$('rangeSetup').onclick = () => {
  const bed = job.bed
  for (const id of ['from', 'to']) {
    select(id).replaceChildren(
      ...Array.from({ length: bed }, (_, i) => new Option(needle(i, bed), String(i))),
    )
    select(id).selectedIndex = id === 'from' ? (range?.[0] ?? 0) : (range?.[1] ?? bed - 1)
    select(id).disabled = !range
  }
  input('manual').checked = !!range
  input('align').value = align!
  input('repeat').checked = !!job.repeat
  input('endRow').value = endRow ? String(endRow) : ''
  input('endRow').min = String(settings.start)
  input('endRow').max = String(job.height)
  input('endRow').disabled = !!job.repeat
  input('placeCopies').max = input('copies').max
  input('placeCopies').value = String(settings.copies)
  input('placeMirror').checked = settings.mirror
  input('placeOffset').value = String(settings.offset)
  text('bedLeft', needle(0, bed))
  text('bedRight', needle(bed - 1, bed))
  placementPreview()
  dialog('placement').showModal()
}
$('manual').onchange = () => {
  select('from').disabled = select('to').disabled = !input('manual').checked
  input('placeOffset').value = '0'
  placementPreview()
}
$('repeat').onchange = () => (input('endRow').disabled = input('repeat').checked)
$('place').onclick = () => {
  const l = select('from').selectedIndex,
    r = select('to').selectedIndex
  if (input('manual').checked && l >= r)
    return void ask(msg('Needle bed'), msg('Choose at least two needles, from left to right.'))
  if (!input('repeat').checked && !input('endRow').validity.valid)
    return void ask(
      msg('Check the final row'),
      msg('Choose a whole row between the start row and the top of the chart.'),
    )
  endRow = input('repeat').checked ? undefined : input('endRow').valueAsNumber || undefined
  range = input('manual').checked ? [l, r] : undefined
  align = input('align').value as Settings['align']
  input('offset').value = input('placeOffset').value
  input('copies').value = input('placeCopies').value
  input('mirror').checked = input('placeMirror').checked
  dialog('placement').close()
  rebuild()
}
dialog('placement').onclose = () => {
  input('align').value = align!
  input('repeat').checked = !!job.repeat
}

let original = pixels
// Image operations replace pixel arrays. Keep their references together with
// the setup and cursor that interpret them, without copying other pieces.
const past: Project[] = [],
  future: Project[] = []
function dimensions() {
  text('dimensions', msg('{0} stitches × {1} rows', pixels[0].length, pixels.length))
  btn('undo').disabled = !past.length
  btn('redo').disabled = !future.length
}
$('edit').onclick = () => {
  dimensions()
  dialog('editor').showModal()
}
function edit(next: number[][]) {
  past.push(project())
  if (past.length > 12) past.shift()
  future.length = 0
  pixels = next
  endRow = undefined
  sections = []
  notes.clear()
  resetPattern()
  dimensions()
}
function moveEdit(from: Project[], to: Project[]) {
  if (playing || hardware || !from.length) return
  const target = from.at(-1)!
  const current = project()
  restore(snapshot({ ...target, title, tension }), true)
  from.pop()
  to.push(current)
  dimensions()
}
$('undo').onclick = () => moveEdit(past, future)
$('redo').onclick = () => moveEdit(future, past)
async function applyPixelEdits(next: number[][]) {
  if (hardware || playing) return
  if (
    (notes.size ||
      sections.length ||
      index ||
      endRow ||
      finished ||
      names.some(Boolean) ||
      slots.some(Boolean)) &&
    !(await ask(
      msg('Edit pixels'),
      msg(
        'Applying edits resets the pass, yarn assignments, row notes and sections. Save a project copy first if you need them.',
      ),
      msg('Apply'),
    ))
  )
    return
  edit(next)
}
$('pixelEdit').onclick = async () => {
  if (hardware || playing) return
  dialog('editor').close()
  const next = await editPixels(pattern, title, value('limit', 2, 6))
  if (next) await applyPixelEdits(next)
}
$('original').onclick = () => {
  // Rotation can make an originally wide chart fit a smaller machine.
  if (original[0].length > job.bed)
    return void ask(msg('Too many stitches'), msg('The KH-270 supports up to 112 needles.'))
  edit(original)
}
for (const el of document.querySelectorAll<HTMLElement>('[data-edit]'))
  el.onclick = () => {
    const op = el.dataset.edit
    const w = pixels[0].length,
      h = pixels.length
    const [l, r, t, b] = ['Left', 'Right', 'Top', 'Bottom'].map((s) =>
      value('reflect' + s, 0, 2000),
    )
    const dx = value('across', 1, 200),
      dy = value('up', 1, 2000)
    const rotate = op === 'left' || op === 'right',
      expand = op === 'stretch' || op === 'repeat'
    const width = rotate ? h : expand ? w * dx : op === 'reflect' ? w * (1 + l + r) : w
    const height = rotate ? w : expand ? h * dy : op === 'reflect' ? h * (1 + t + b) : h
    if (width > job.bed || width < 2 || height > 2000)
      return void ask(msg('Image size'), msg('Use 2–{0} stitches and up to 2,000 rows.', job.bed))
    function pixel(x: number, y: number) {
      switch (op) {
        case 'left':
          return pixels[h - 1 - x][y]
        case 'right':
          return pixels[x][w - 1 - y]
        case 'horizontal':
          return pixels[y][w - 1 - x]
        case 'vertical':
          return pixels[h - 1 - y][x]
        case 'invert':
          return pixels[y][x] ^ 0xffffff
        case 'stretch':
          return pixels[Math.floor(y / dy)][Math.floor(x / dx)]
        case 'reflect': {
          const coordinate = (i: number, n: number, offset: number) =>
            (Math.floor(i / n) + offset) % 2 ? n - 1 - (i % n) : i % n
          return pixels[coordinate(y, h, b)][coordinate(x, w, l)]
        }
        default:
          return pixels[y % h][x % w]
      }
    }
    edit(
      Array.from({ length: height }, (_, y) =>
        Array.from({ length: width }, (_, x) => pixel(x, y)),
      ),
    )
  }

let catalog: string[] = []
function library() {
  const query = input('search').value.toLowerCase()
  const tiles = $('tiles')
  tiles.replaceChildren()
  for (const name of catalog.filter((s) => s.toLowerCase().includes(query))) {
    const button = document.createElement('button'),
      img = new Image(),
      label = document.createElement('span')
    img.loading = 'lazy'
    img.src = '../dist/patterns/' + name.split('/').map(encodeURIComponent).join('/')
    label.textContent = name.slice(0, -4).replace('/', ' · ')
    button.title = name
    button.append(img, label)
    button.onclick = async () => {
      dialog('library').close()
      await img.decode()
      const canvas = document.createElement('canvas')
      canvas.width = img.naturalWidth
      canvas.height = img.naturalHeight
      canvas.getContext('2d')!.drawImage(img, 0, 0)
      canvas.toBlob((blob) => {
        if (blob) void load(new File([blob], name.replace('/', ' ')))
      })
    }
    tiles.append(button)
  }
  if (!tiles.childElementCount) tiles.textContent = msg('No matching patterns')
}
$('search').oninput = library
$('browse').onclick = async () => {
  $('bulkySamples').hidden = job.machine !== 2
  text('bulkyDiamond', 'KH-270 · ' + msg('Diamond') + ' · 28 × 16 · ' + msg('Multicolor slip'))
  text('bulkyEdge', 'KH-270 · ' + msg('Full bed') + ' · 112 × 8 · ' + msg('Two-color Fair Isle'))
  $('recent').replaceChildren()
  for (const path of await window.ayab.history()) {
    const button = document.createElement('button')
    button.title = path
    button.textContent = path.split(/[\\/]/).pop()!
    button.onclick = () => {
      dialog('library').close()
      void load(path)
    }
    $('recent').append(button)
  }
  library()
  dialog('library').showModal()
}
ports.onchange = () => {
  input('url').value = ''
  usbHint()
}
$('scan').onclick = async () => {
  btn('scan').disabled = true
  try {
    const urls = await window.ayab.discover()
    for (const url of urls)
      if (![...ports.options].some((o) => o.value === url)) ports.add(new Option(url, url))
    if (!urls.length)
      void ask('Wi-Fi', msg('No AYAB controllers found. You can enter a WebSocket address below.'))
  } catch (e) {
    void ask(msg('Discovery failed'), String(e))
  } finally {
    btn('scan').disabled = false
  }
}
$('feedback').onclick = () => {
  text('copyStatus', '')
  input('share').checked = false
  text(
    'reportData',
    [
      select('machine').selectedOptions[0].text,
      select('mode').selectedOptions[0].text,
      $('needles').textContent,
      port ? (port.startsWith('ws') ? 'Wi-Fi' : 'USB') : msg('Simulation'),
      port && versionPort === port ? 'API 6 · FW ' + lastVersion : msg('FW unknown'),
      location(job, index),
    ].join(' · '),
  )
  text(
    'context',
    msg('Includes app version and operating system. No files or images are attached.'),
  )
  dialog('report').showModal()
}
$('copyReport').onclick = () => sendFeedback('copy')
$('submit').onclick = () => sendFeedback('github')
dialog('report').oninput = () => text('copyStatus', '')
async function sendFeedback(action: 'copy' | 'github') {
  const title = input('summary').value.trim(),
    body = input('details').value.trim()
  if (action === 'copy' ? !body && !title : !title || !body)
    return void ask(msg('Feedback'), msg('Add a summary and details first.'))
  btn('copyReport').disabled = btn('submit').disabled = true
  try {
    const result = await window.ayab.feedback(
      title,
      body + (input('share').checked ? '\n\n' + $('reportData').textContent : ''),
      action,
    )
    if (action === 'copy') return text('copyStatus', result.message)
    dialog('report').close()
    if (result.created) input('summary').value = input('details').value = ''
    void ask(msg('Feedback'), result.message)
  } catch (e) {
    void ask(msg('Could not submit'), String(e))
  } finally {
    btn('copyReport').disabled = btn('submit').disabled = false
  }
}
let versionLabel: (() => string) | undefined
async function updates() {
  btn('updates').disabled = true
  versionLabel = () => msg('Checking GitHub…')
  text('versions', versionLabel())
  try {
    const result = await window.ayab.check()
    versionLabel = () =>
      'Electron ' +
      result.version +
      (result.newer
        ? ' ' + msg('→ {0} available', result.latest)
        : result.latest
          ? ' ' + msg('· Up to date')
          : ' ' + msg('· No release found')) +
      ' ' +
      msg('· Uno R3 firmware') +
      ' ' +
      result.firmware
    btn('download').disabled = !result.latest
    $('utilities').classList.toggle('update', result.newer)
    $<HTMLOptionElement>('released').disabled = !result.available
    text('released', 'Brother · Uno R3 · GitHub ' + result.firmware)
  } catch (e) {
    versionLabel = () => msg('Update check failed. {0}', String(e))
  } finally {
    text('versions', versionLabel())
    btn('updates').disabled = false
  }
}
$('utilities').onclick = () => {
  text(
    'chosen',
    (port
      ? port +
        (versionPort === port
          ? ' ' + msg('· Last seen FW {0}', lastVersion)
          : ' ' + msg('· Run Test AYAB device for the installed version.'))
      : '') || msg('Select a controller to run tests or flash firmware.'),
  )
  btn('diagnose').disabled = !port
  btn('flash').disabled = !port || port.startsWith('ws')
  dialog('tools').showModal()
}
$('change').onclick = () => {
  dialog('tools').close()
  btn('device').click()
}
$('updates').onclick = updates
$('download').onclick = () => window.ayab.download()
$('flash').onclick = async () => {
  btn('flash').disabled = true
  try {
    text('chosen', msg('Waiting for confirmation or firmware installation…'))
    const result = await window.ayab.flash(port, input('board').value)
    if (result) versionPort = ''
    text('chosen', result ? msg('Flashing complete.') : msg('Cancelled'))
  } catch (e) {
    text('chosen', port)
    void ask(msg('Flashing failed'), String(e))
  } finally {
    btn('flash').disabled = false
  }
}
function diagnosticHint(log: string) {
  if (!/EOL_R(?:_K)?: (?:\d+|HIGH|LOW)/.test(log))
    return msg(
      '1 · Read Hall sensors. Compare readings with the carriage away from and over each turn mark.',
    )
  if (!/ENC_C: (?:HIGH|LOW)/.test(log))
    return msg(
      '2 · Read encoders while moving slowly. A and B should toggle. Use Auto read to compare samples.',
    )
  return msg(
    '3 · Compare readings in the log. Bare Uno inputs can float. On the machine, check needle selection against the first swatch.',
  )
}
let readSensors = false
$('diagnose').onclick = () => void diagnose(false)
async function diagnose(autoRead: boolean) {
  readSensors = autoRead
  dialog('tools').close()
  $<HTMLFieldSetElement>('commands').disabled = true
  text('guideTest', msg('Waiting for the API 6 handshake…'))
  text('state', msg('Connecting to {0}', port))
  text('log', '')
  dialog('diagnostics').showModal()
  try {
    await window.ayab.start(port, pattern, settings, true)
  } catch (e) {
    dialog('diagnostics').close()
    void ask(msg('Cannot start test'), String(e))
  }
}
function coils(on: boolean) {
  for (const el of document.querySelectorAll('#coils button')) el.ariaPressed = String(on)
}
dialog('diagnostics').onclose = () => {
  coils(false)
  void window.ayab.stop()
}
for (const el of document.querySelectorAll<HTMLElement>('[data-code]'))
  el.onclick = () => {
    const code = Number(el.dataset.code)
    if (code === 46) coils(false)
    void window.ayab.command(code)
  }
for (let i = 0; i < 16; i++) {
  const button = document.createElement('button')
  button.textContent = String(i)
  button.onclick = () => {
    const on = button.ariaPressed !== 'true'
    button.ariaPressed = String(on)
    void window.ayab.command(40, i, Number(on))
  }
  $('coils').append(button)
}
$('allOn').onclick = () => {
  coils(true)
  void window.ayab.command(41, 255, 255)
}
$('allOff').onclick = () => {
  coils(false)
  void window.ayab.command(41, 0, 0)
}

// Snapshot the original static labels once, before project data or filenames
// are rendered. Dynamic controls call msg when they are drawn.
const labels = new Map<Node, string>()
function collectLabels() {
  const remember = (node: Node) => {
    const label = node instanceof Attr ? node.value : node.textContent?.trim().replace(/\s+/g, ' ')
    if (label && /[a-z]/i.test(label)) labels.set(node, label)
  }
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
  while (walker.nextNode()) remember(walker.currentNode)
  for (const el of document.querySelectorAll('[title],[aria-label],[placeholder]')) {
    for (const attr of el.attributes)
      if (['title', 'aria-label', 'placeholder'].includes(attr.name) && attr.value !== '100%')
        remember(attr)
  }
}
async function translate() {
  const locale = select('language').value || 'en_US'
  const messages = await window.ayab.language(locale)
  setMessages(messages)
  document.documentElement.classList.toggle('contrast', input('contrast').checked)
  $('glossary').onclick = () => dictionary()
  $('translationProblem').hidden = locale === 'en_US'
  $('translationProblem').onclick = () => dictionary(messages)
  document.documentElement.lang = locale.replace('_', '-')
  for (const [node, label] of labels) {
    const translated = msg(label)
    node.textContent =
      node instanceof Attr &&
      node.name === 'title' &&
      input('bilingual').checked &&
      label !== translated
        ? translated + ' · ' + label
        : translated
  }
  for (const [node, label] of labels) {
    const b = node.parentElement?.closest('button')
    if (!b || b.hasAttribute('data-lucide') || labels.has(b.getAttributeNode('title')!)) continue
    if (b.dataset.english) {
      b.removeAttribute('title')
      delete b.dataset.english
    }
    if (input('bilingual').checked && msg(label) !== label && !b.title) {
      b.title = msg(label) + ' · ' + label
      b.dataset.english = 'true'
    }
  }
  text('deviceName', port || msg('Simulation'))
  if (versionLabel) text('versions', versionLabel())
}
let swatch: Project['swatch']
$('swatches').onclick = () => {
  dialog('projectMenu').close()
  notebook(
    project(),
    (g) => {
      measured = g
      input('gaugeX').value = String(g[0])
      input('gaugeY').value = String(g[1])
      dirty = true
      preview()
      render()
    },
    (profile) => {
      const next = useSetup(project(), profile)
      restore(snapshot(next))
    },
  )
}
let beforePanel: Work | undefined
$('calcMenu').onclick = () => {
  dialog('projectMenu').close()
  btn('calculate').click()
}
$('undoPanel').onclick = async () => {
  if (
    !beforePanel ||
    !(await ask(
      msg('Restore earlier project?'),
      msg(
        'This replaces your current work with the project from before the last panel was created.',
      ),
      msg('Restore'),
    ))
  )
    return
  dialog('projectMenu').close()
  restore(beforePanel)
  beforePanel = undefined
  $('undoPanel').hidden = true
}
$('calculate').onclick = () => {
  if (hardware || playing) return
  calculators(project(), pattern, job, index, finished, openGuide, async (next, g) => {
    if (hardware || playing) return
    if (next) {
      if (garment && garment.pieces.length >= maxPieces) {
        await ask(msg('Add a piece'), msg('Project is too large.'))
        return
      }
      if (
        !(await ask(
          garment ? msg('Add a piece') : msg('Create a new panel?'),
          garment
            ? next.title
            : msg(
                'This replaces the current draft, placement and section plan. Check yarn numbers before knitting. Restore the previous project from Project until you close AYAB or make another panel.',
              ),
          msg('Create panel'),
        ))
      )
        return
      if (hardware || playing) return
      const current = snapshot()
      beforePanel = structuredClone(current)
      if (current.version === 2) {
        current.active = current.pieces.push(piece(next)) - 1
        restore(current)
      } else restore(next)
      $('undoPanel').hidden = false
    } else {
      measured = g
      input('gaugeX').value = String(g[0])
      input('gaugeY').value = String(g[1])
      dirty = true
      preview()
      render()
    }
    dialog('calculators').close()
  })
}
let sections: Section[] = []
let ready = false
let previousPosition = ''
let dirty = true
function position(): Position {
  return {
    index,
    finished,
    direction: firstDirection,
    interrupted: hardware && hardware.line >= 0 ? stopDescription(hardware) : interrupted,
  }
}
function project(): Project {
  return {
    version: 1,
    tension,
    swatch,
    title,
    pixels,
    colors: pattern.colors,
    machineIndex,
    settings,
    limit: slipLimit,
    names,
    slots,
    notes: [...notes],
    sections,
    gauge: measured,
    position: position(),
  }
}
function snapshot(current = project()): Work {
  if (!garment) return current
  const pieces = garment.pieces.slice()
  pieces[garment.active] = { ...pieces[garment.active], project: current }
  return { ...garment, pieces }
}
function stopDescription(status: Progress) {
  return (
    msg('At stop ·') +
    ' ' +
    location(job, index) +
    '\n' +
    (status.line === 0
      ? msg('First selection only.')
      : msg('Next selection · {0}', location(job, index + 1))) +
    '\n' +
    msg('Check the last completed pass on the machine before reconnecting.')
  )
}
function storageError() {
  text('storageState', msg('Autosave failed. Save a project file before closing.'))
  $('projects').classList.add('saveWarning')
  $('projects').title = msg('Autosave failed. Save a project file.')
  dirty = true
}
function autosave() {
  if (!ready) return
  const pos = position()
  const key = JSON.stringify(pos)
  if (!dirty && previousPosition === key) return
  const changes: Record<string, unknown> = { draftPosition: pos }
  if (dirty) changes.draft = snapshot()
  if (hardware && hardware.line >= 0) {
    if (hardware.line === 0 || dirty) changes.machine = changes.draft ?? snapshot()
    changes.machinePosition = pos
  }
  previousPosition = key
  dirty = false
  void storeWork(changes).catch(storageError)
}
function restore(work: Work, keepHistory = false) {
  const restored = validateWork(work)
  const p = activeProject(work)
  garment = work.version === 2 ? work : undefined
  tension = p.tension ?? p.swatch?.tension
  const s = p.settings
  machineIndex = select('machine').selectedIndex = p.machineIndex
  for (const id of ['start', 'mode', 'copies', 'offset'] as const) input(id).value = String(s[id])
  for (const id of ['repeat', 'mirror', 'silent', 'continuous'] as const)
    input(id).checked = !!s[id]
  input('align').value = align = s.align!
  range = s.range
  endRow = s.end
  slipLimit = p.limit
  input('limit').value = String(['single', 'circular'].includes(s.mode) ? 2 : slipLimit)
  swatch = p.swatch
  measured = p.gauge
  input('gaugeX').value = String(p.gauge[0] ?? '')
  input('gaugeY').value = String(p.gauge[1] ?? '')
  pixels = p.pixels
  if (!keepHistory) {
    original = pixels
    past.length = future.length = 0
    dimensions()
  }
  title = p.title
  source = restored
  pattern = { ...source, colors: p.colors }
  names = p.names
  slots = p.slots
  sections = p.sections
  notes = new Map(p.notes)
  index = p.position.index
  firstDirection = p.position.direction
  finished = p.position.finished
  interrupted = p.position.interrupted
  port = ''
  text('deviceName', msg('Simulation'))
  zoom = 1
  rebuild(true)
}
$('pieces').onclick = () => {
  dialog('projectMenu').close()
  garmentDialog(
    snapshot(),
    (g, samePiece) => {
      restore(g, samePiece)
      if (interrupted) queueMicrotask(() => btn('recover').click())
    },
    ask,
  )
}
$('projects').onclick = async () => {
  try {
    const pending = await readWork<Position>('machinePosition')
    btn('lastMachine').disabled = !pending
    text(
      'lastMachine',
      pending ? msg('Recover last machine session') : msg('No unfinished machine session'),
    )
  } catch {
    storageError()
  }
  dialog('projectMenu').showModal()
}
$('lastMachine').onclick = async () => {
  try {
    const pending = await readProject('machine')
    if (!pending || hardware || playing) return
    dialog('projectMenu').close()
    if (!(await leaveGarment())) return
    restore(pending)
    btn('recover').click()
  } catch {
    void ask(msg('Recovery unavailable'), msg('The saved machine job could not be opened.'))
  }
}
$('openProject').onclick = () => input('projectFile').click()
$('projectFile').onchange = () => {
  const file = input('projectFile').files?.[0]
  input('projectFile').value = ''
  if (file) {
    dialog('projectMenu').close()
    void load(file)
  }
}
$('saveProject').onclick = () => {
  try {
    downloadProject(snapshot())
  } catch (e) {
    void ask(msg('Save project file'), (e as Error).message)
    return
  }
  dialog('projectMenu').close()
}

function setupMode() {
  const advanced = btn('advanced').ariaPressed === 'true'
  const custom = settings.copies !== 1 || settings.offset !== 0 || settings.mirror
  for (const el of document.querySelectorAll<HTMLElement>('.extraSetup'))
    el.hidden = !advanced && !custom
  $('simpleTip').hidden = advanced
  text(
    'simpleTip',
    job.mode === 'slip'
      ? msg('One yarn at a time. Knit out and back before changing yarn.')
      : job.mode === 'single'
        ? msg('Use both yarns on each pass.')
        : msg('This technique uses a ribber.'),
  )
  text('advanced', advanced ? msg('Simple setup') : msg('Advanced'))
}
$('advanced').onclick = () => {
  btn('advanced').ariaPressed = String(btn('advanced').ariaPressed !== 'true')
  localStorage.setItem('advanced', btn('advanced').ariaPressed!)
  setupMode()
}

function setStation(show: boolean) {
  $('station').hidden = !show
  btn('stationToggle').ariaPressed = String(show)
  if (show) {
    if (!document.fullscreenElement) void document.body.requestFullscreen().catch(() => {})
    btn('leaveStation').focus()
  } else {
    if (document.fullscreenElement) void document.exitFullscreen()
    btn('stationToggle').focus()
  }
  render()
}
$('stationToggle').onclick = () => setStation(true)
$('leaveStation').onclick = () => setStation(false)
document.onfullscreenchange = () => {
  if (!document.fullscreenElement && !$('station').hidden) setStation(false)
}
$('stationRecover').onclick = () => btn('recover').click()
function station(move: string, action: string) {
  if ($('station').hidden) return
  const p = passAt(job, index)!
  text(
    'stationDevice',
    hardware ? msg('Connected · {0}', port) : port ? msg('Offline · {0}', port) : msg('Simulation'),
  )
  text('stationName', $('name').textContent!)
  text(
    'stationCount',
    $('row').textContent +
      '  ·  ' +
      $('pass').textContent +
      (job.repeat
        ? '  ' +
          msg(
            '·  Repeat {0}',
            index < job.passCount ? 1 : 2 + Math.floor((index - job.passCount) / job.cycleLength),
          )
        : ''),
  )
  const offline = !hardware && !!port
  text(
    'stationMove',
    finished
      ? action
      : interrupted
        ? msg('Check the last pass')
        : offline
          ? msg('Ready to connect')
          : move,
  )
  $('stationYarn').replaceChildren()
  if (!finished) {
    for (const id of job.mode === 'single' ? [0, 1] : [p.yarn])
      $('stationYarn').append(ball(job.colors[id]))
    $('stationYarn').append(action)
  }
  let next = ''
  if (!finished && job.mode !== 'single' && job.colors.length > 1) {
    const limit = Math.min(job.cycleLength, job.repeat ? Infinity : job.passCount - index - 1)
    for (let k = 1; k <= limit; k++) {
      const later = passAt(job, index + k)!
      if (later.yarn !== p.yarn) {
        next =
          msg('In') +
          ' ' +
          k +
          (k === 1 ? ' ' + msg('pass') : ' ' + msg('passes')) +
          ' · ' +
          msg('Yarn {0}', yarnLabel(later.yarn))
        break
      }
    }
  }
  text(
    'stationChange',
    finished
      ? $('next').textContent!
      : next || (!job.repeat && index === job.passCount - 1 ? msg('Final pass') : ''),
  )
  text('stationNote', finished ? '' : $('memo').textContent || '')
  btn('stationRecover').disabled = btn('recover').disabled
  text('stationRecover', interrupted ? msg('Recover') : msg('Choose pass'))
}

for (const id of ['earlier', 'rowStart', 'later'])
  $(id).onclick = () => {
    const i = restartPreview()
    if (i < 0) return
    const dest =
      id === 'rowStart' ? i - passAt(job, i)!.ordinal + 1 : i + (id === 'earlier' ? -1 : 1)
    if (dest >= 0 && passAt(job, dest)) {
      input('restartIndex').value = String(dest + 1)
      restartPreview()
    }
  }

function loadSection(proposed: Section[], i: number) {
  const s = sectionSettings(settings, proposed, i, pixels[0].length)
  plan(pattern, s)
  sections = proposed
  range = s.range
  endRow = s.end
  input('start').value = String(s.start)
  input('offset').value = '0'
  input('repeat').checked = false
  input('align').value = align = s.align
  rebuild()
}
function nextSection() {
  if (!endRow || job.repeat) return -1
  const i = sections.findIndex((s) => s.through === endRow && s.width === job.right - job.left + 1)
  return i >= 0 && sections[i + 1] ? i + 1 : -1
}
function shapeCue(row: number) {
  if (!endRow || row !== endRow || job.repeat) return ''
  const i = nextSection()
  if (i < 0) return ''
  const next = sections[i]
  const delta = next.width - sections[i - 1].width
  // A width change alone cannot tell us which edge the knitter specified.
  const written = garment && shapingAt(garment.pieces[garment.active], row + 1)
  const change =
    written ||
    (Math.abs(delta) === 2
      ? (delta > 0 ? msg('Increase') : msg('Decrease')) + ' ' + msg('one each side')
      : msg('Set {0} needles', next.width))
  return msg(
    '{0} · {1} · {2} stitches',
    finished ? msg('Before reconnecting') : msg('After the final pass'),
    change,
    next.width,
  )
}
function listSections() {
  $('sectionList').replaceChildren()
  try {
    const proposed = sectionsFor(input('sectionText').value, job.height, job.bed)
    const x = input('gaugeX').valueAsNumber,
      y = input('gaugeY').valueAsNumber
    text(
      'shapeStatus',
      x > 0 && y > 0
        ? msg('Sizes use your swatch gauge. Choose a section to save and load it.')
        : msg('Enter a gauge in Plan yarns to see sizes. Choose a section to save and load it.'),
    )
    proposed.forEach(({ through, width }, i) => {
      const start = i ? proposed[i - 1].through + 1 : 1
      const b = document.createElement('button')
      const previous = proposed[i - 1]?.width ?? width
      const change = width - previous
      b.textContent =
        msg('Rows') +
        ' ' +
        start +
        '–' +
        through +
        ' · ' +
        width +
        ' ' +
        msg('stitches') +
        (change ? ' (' + (change > 0 ? '+' : '') + change + ')' : '') +
        (x > 0 && y > 0
          ? ' · ' +
            ((width * 10) / x).toFixed(1) +
            ' × ' +
            (((through - start + 1) * 10) / y).toFixed(1) +
            ' cm'
          : '')
      b.onclick = () => {
        try {
          loadSection(proposed, i)
          dialog('shaping').close()
        } catch (err) {
          text('shapeStatus', (err as Error).message)
        }
      }
      $('sectionList').append(b)
    })
    btn('saveSections').disabled = false
    return proposed
  } catch (err) {
    text('shapeStatus', (err as Error).message)
    btn('saveSections').disabled = true
  }
}
$('shape').onclick = () => {
  dialog('projectMenu').close()
  input('sectionText').value = sections.map((s) => s.through + ' ' + s.width).join('\n')
  listSections()
  dialog('shaping').showModal()
}
$('sectionText').oninput = listSections
$('saveSections').onclick = () => {
  const proposed = listSections()
  if (!proposed) return
  sections = proposed
  dirty = true
  render()
  dialog('shaping').close()
}

// Text length depends on language, accessibility settings and the connection.
// Collapse captions in priority order. The icons keep their titles and targets.
function fitToolbar() {
  const header = document.querySelector('header')!
  const captions = [
    '.brand',
    '.typeSize',
    '#feedback',
    '#utilities',
    '#save',
    '#calculate',
    '#projects',
    '#browse',
    '#edit',
    '#traceFile',
  ].map((selector) => header.querySelector<HTMLElement>(selector + ' span')!)
  const fit = () => {
    if (!header.clientWidth) return
    for (const caption of captions) caption.hidden = false
    for (const caption of captions) {
      if ($('help').getBoundingClientRect().right <= header.clientWidth - 5) break
      caption.hidden = true
    }
  }
  const observer = new ResizeObserver(fit)
  for (const target of [header, $('open'), $('deviceName')]) observer.observe(target)
  fit()
}

async function init() {
  window.speechSynthesis?.getVoices()
  const data = await window.ayab.catalog()
  catalog = data.names
  for (const model of models)
    select('machine').add(new Option('Brother ' + model.name, String(model.family)))
  collectLabels()
  for (const lang of data.locales) {
    const code = lang.replace('_', '-')
    select('language').add(
      new Option(new Intl.DisplayNames(code, { type: 'language' }).of(code), lang),
    )
  }
  const prefs = JSON.parse(localStorage.getItem('preferences') || '{}')
  for (const id of prefKeys)
    if (id in prefs) {
      if (input(id).type === 'checkbox') input(id).checked = prefs[id]
      else input(id).value = prefs[id]
    }
  machineIndex = select('machine').selectedIndex = prefs.machine ?? 0
  btn('advanced').ariaPressed = String(localStorage.getItem('advanced') === 'true')
  align = input('align').value as Settings['align']
  await translate()
  title = msg('Nordic bloom')
  const path = await window.ayab.initial()
  try {
    const draft = await readProject('draft')
    if (draft) {
      restore(draft)
      previousPosition = JSON.stringify(position())
      dirty = false
    } else resetPattern()
  } catch {
    resetPattern()
    storageError()
  }
  ready = true
  fitToolbar()
  new ResizeObserver(() => {
    preview()
    render()
  }).observe($('viewport'))
  if (input('autoUpdate').checked) void updates()

  setupTour(!path && !hardware && !playing)
  if (path) void load(path)
  else if (interrupted) btn('recover').click()
}
void init()
