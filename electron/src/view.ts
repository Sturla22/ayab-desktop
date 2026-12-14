import { calculators, downloadProject } from './calculator-ui'
import {
  type Project,
  type Section,
  type Position,
  validateProject,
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
import { garden, passAt, Mode, needle, plan, Job, Pattern, Settings } from './pattern'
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
function ask(subject: string, message: string, action = 'OK') {
  const d = dialog('notice')
  text('subject', subject)
  text('message', message)
  text('okay', action)
  $('cancel').hidden = action === 'OK'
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
function yarnName(y: number) {
  return (
    'yarn ' +
    (y + 1) +
    (names[y] ? ' · ' + names[y] : '') +
    (slots[y] ? ' · feeder ' + slots[y] : '')
  )
}
function orderText(sequence: number[]) {
  if (job.mode === 'single') return 'Load both yarns together.'
  return (
    'Yarn order · ' +
    sequence
      .slice(0, 12)
      .map((i) => i + 1)
      .join(' → ') +
    (sequence.length > 12 ? ' …' : '')
  )
}
function gauge() {
  const size = sizeEstimate(job, input('gaugeX').valueAsNumber, input('gaugeY').valueAsNumber)
  text('estimate', size ? 'One full chart · ' + size : 'Enter your gauge for a size estimate.')
}
for (const id of ['gaugeX', 'gaugeY']) $(id).oninput = gauge
$('review').onclick = () => {
  input('gaugeX').value = String(measured[0] ?? '')
  input('gaugeY').value = String(measured[1] ?? '')
  const sequence = changeOrder(job)
  text(
    'totals',
    job.end -
      settings.start +
      1 +
      ' design rows · ' +
      job.passCount +
      ' passes · ' +
      Math.max(0, sequence.length - 1) +
      ' yarn changes' +
      (job.repeat ? ' before repeating' : ''),
  )
  text('order', orderText(sequence))
  $('yarnSetup').replaceChildren()
  job.colors.forEach((color, i) => {
    const label = document.createElement('label')
    label.append(ball(color), String(i + 1))
    for (const [key, placeholder, v] of [
      ['name', 'Yarn name', names[i]],
      ['slot', 'Feeder', slots[i]],
    ]) {
      const el = document.createElement('input')
      el.id = key + i
      el.type = 'text'
      el.placeholder = placeholder
      el.ariaLabel = 'Yarn ' + (i + 1) + ' ' + placeholder
      el.maxLength = key === 'name' ? 24 : 5
      el.value = v || ''
      label.append(el)
    }
    $('yarnSetup').append(label)
  })
  const stats = reductions(pixels, source.colors, source.rows)
  text(
    'conversion',
    stats.original +
      ' source colors → ' +
      job.colors.length +
      ' yarns. ' +
      stats.changed.toLocaleString() +
      ' pixels changed by color reduction.',
  )
  input('showFloats').disabled = job.ribber || !spans.length
  const longest = spans.reduce((a, b) => (a.length > b.length ? a : b), spans[0])
  text(
    'floats',
    job.ribber
      ? 'Float analysis is for single-bed work.'
      : longest
        ? spans.length +
          ' long floats. Longest spans ' +
          longest.length +
          ' stitches on row ' +
          longest.row +
          ', yarn ' +
          (longest.yarn + 1) +
          '.'
        : 'No internal floats of six or more stitches.',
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
      'Check swatch gauge',
      'Enter positive values for both stitches and design rows, or leave both blank.',
    )
  const next = new Map<number, string>()
  for (const line of input('notes').value.split('\n')) {
    if (!line.trim()) continue
    const match = line.trim().match(/^(\d+)\s+(.+)$/)
    if (!match || +match[1] < 1 || +match[1] > job.height || next.has(+match[1]))
      return void ask(
        'Check row notes',
        'Use one line per design row, starting with a unique row number from 1 to ' +
          job.height +
          '.',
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
$('firstSwatch').onclick = () => {
  dialog('library').close()
  input('mode').value = 'single'
  input('repeat').checked = false
  align = 'center'
  pixels = Array.from({ length: 12 }, (_, y) =>
    Array.from({ length: 16 }, (_, x) => (((x >> 1) + (y >> 1)) % 2 ? 0xe96748 : 0x174053)),
  )
  title = 'First swatch'
  defaults()
}
document.addEventListener('paste', (e) => {
  if (document.querySelector('dialog[open]') || hardware || playing) return
  const file = Array.from(e.clipboardData?.files ?? []).find((f) => f.type.startsWith('image/'))
  if (file) {
    e.preventDefault()
    void load(file)
  }
})
function nextPassInstructions(i: number) {
  const p = passAt(job, i)!
  const details =
    job.mode === 'single'
      ? ''
      : [names[p.yarn], slots[p.yarn] ? 'feeder ' + slots[p.yarn] : ''].filter(Boolean).join(' · ')
  return [
    'Knit next · ' + location(job, i),
    details,
    notes.get(p.row),
    firstDirection ? 'Start selection at the ' + selectionSide(firstDirection, i) + '.' : '',
  ]
    .filter(Boolean)
    .join('\n')
}
function restartPreview() {
  const i = input('restartIndex').valueAsNumber - 1
  btn('setPass').disabled = !Number.isSafeInteger(i) || i < 0 || (!job.repeat && i >= job.passCount)
  if (btn('setPass').disabled) {
    text('restartPreview', 'Choose a valid pass in this job.')
    return -1
  }
  text(
    'restartPreview',
    (i ? 'Last completed · ' + location(job, i - 1) + '\n' : '') + nextPassInstructions(i),
  )
  return i
}
$('recover').onclick = () => {
  stopPlaying()
  input('restartIndex').value = String(index + 1)
  text(
    'interrupted',
    interrupted ||
      'Choose the pass to knit after the last completed pass. Check the needles before restarting.',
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
        ? 'Load both yarns'
        : yarnName(p.yarn)
      : '',
    p.ordinal === 1 ? notes.get(p.row) : '',
  ]
    .filter(Boolean)
    .join('. ')
  if (!message) return
  if (input('speak').checked && window.speechSynthesis) {
    const voice = speechSynthesis.getVoices().find((v) => v.localService && v.lang.startsWith('en'))
    if (voice) {
      const speech = new SpeechSynthesisUtterance(message)
      speech.voice = voice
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

function resetPattern() {
  if (hardware) return
  if (['single', 'circular'].includes(input('mode').value)) input('limit').value = '2'
  names = []
  slots = []
  source = yarnsFor(pixels, input('mode').value as Mode, value('limit', 2, 6))
  pattern = { ...source, colors: [...source.colors] }
  rebuild()
}
function rebuild(preserve = false) {
  dirty = true
  stopPlaying()
  const machine = Number(input('machine').value),
    bed = machine === 2 ? 112 : 200
  const copies = value('copies', 1, Math.floor(bed / pixels[0].length))
  const space = (range ? range[1] - range[0] + 1 : bed) - pixels[0].length * copies
  const base = align === 'left' ? 0 : align === 'right' ? space : Math.ceil(space / 2)
  const offset = value('offset', Math.min(0, space) - base, Math.max(0, space) - base)
  const mode = input('mode').value as Mode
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
  text('name', title)
  text('size', width + ' stitches × ' + height + ' rows')
  text(
    'passCount',
    (job.repeat ? '∞ · ' : '') +
      job.passCount.toLocaleString() +
      (job.passCount === 1 ? ' pass' : ' passes') +
      (endRow ? ' · through row ' + endRow : ''),
  )
  text('unselected', mode === 'single' ? 'Yarn 2' : 'Slip')
  text('left', 'L' + bed / 2)
  text('right', 'R' + bed / 2)
  text('needles', needle(job.left, bed) + ' – ' + needle(job.right, bed))
  $('range').style.cssText =
    'margin-left:' +
    (job.left * 100) / bed +
    '%;width:' +
    ((job.right - job.left + 1) * 100) / bed +
    '%'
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
  $('yarns').replaceChildren()
  job.colors.forEach((c, i) => {
    const label = document.createElement('label'),
      code = document.createElement('small'),
      color = document.createElement('input')
    const sample = ball(c)
    color.type = 'color'
    color.value = c
    code.textContent = c.toUpperCase()
    color.ariaLabel = 'Yarn ' + (i + 1)
    label.append(sample, 'Yarn ' + (i + 1), code, color)
    color.onchange = () => {
      if (hardware) return
      dirty = true
      job.colors[i] = color.value
      sample.style.setProperty('--yarn', color.value)
      code.textContent = color.value.toUpperCase()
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
  draw(canvas, job, fabric, scale, stitchRatio)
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
  if (index !== i) interrupted = ''
  index = job.repeat ? Math.max(0, i) : Math.min(Math.max(0, i), job.passCount - 1)
  finished = !job.repeat && i >= job.passCount
  render()
}
function render() {
  autosave()
  const pass = passAt(job, index)!,
    prev = passAt(job, index - 1),
    later = passAt(job, index + 1)
  const lap = index < job.passCount ? 0 : 1 + Math.floor((index - job.passCount) / job.cycleLength)
  text('sensors', hardware?.sensors ?? (job.repeat ? 'Repeat ' + (lap + 1) : ''))
  const phase = hardware?.phase
  const preparing = hardware && hardware.line < 1 ? hardware : undefined
  // The carriage selects on its way out and knits that selection on the return.
  const direction = (i: number) => selectionSide(firstDirection || -1, i) === 'right'
  btn('recover').disabled = !!hardware || !!playing
  text('recover', interrupted ? 'Recover' : 'Go to pass')
  const note = [notes.get(pass.row), shapeCue(pass.row)].filter(Boolean).join(' · ')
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
  text('row', 'Row ' + pass.row + ' of ' + job.height)
  text('pass', 'Pass ' + pass.ordinal + ' of ' + pass.count)
  const action =
    job.mode === 'single'
      ? index && !preparing
        ? 'Keep both yarns'
        : 'Load both yarns'
      : (preparing ? 'Prepare' : !prev ? 'Load' : prev.yarn === pass.yarn ? 'Keep' : 'Change to') +
        ' ' +
        yarnName(pass.yarn)
  const prompt =
    (pass.blank ? 'Ribber return' : 'Knit') +
    (direction(index) ? ' left to right' : ' right to left')
  const phases: Record<string, string> = {
    info: 'Waiting for controller…',
    init: 'Initializing machine…',
    calibrate: 'Move past the turn mark to initialize',
    start: 'Waiting for the machine…',
    select: 'Waiting for the first selection…',
    opening: 'Opening connection…',
  }
  $('action').title = action
  text(
    'action',
    finished
      ? endRow
        ? 'Section complete'
        : 'Pattern complete'
      : phase && phases[phase]
        ? phases[phase]
        : action,
  )
  const next =
    later && job.mode !== 'single'
      ? later.yarn === pass.yarn
        ? '   ·   Same yarn next pass'
        : '   ·   Next yarn ' + (later.yarn + 1)
      : ''
  text(
    'next',
    interrupted && !hardware
      ? 'Confirm the last completed pass before moving.'
      : finished
        ? endRow
          ? shapeCue(pass.row) || 'Set the next width and start on row ' + (endRow + 1)
          : 'All passes complete'
        : preparing
          ? preparing.line === 0
            ? preparing.direction === 1
              ? 'Selection pass · Move right'
              : 'Selection pass · Move left'
            : (port.startsWith('ws') ? 'Wi-Fi · ' : 'USB · ') + (preparing.version || port)
          : prompt + (later ? next : '   ·   Final pass'),
  )
  $('thread').replaceChildren(ball(job.colors[pass.yarn] ?? '#ffffff'))
  const button = btn('play')
  const finish = phase === 'last'
  button.replaceChildren(
    icon(hardware ? (finish ? Check : Square) : playing ? Pause : port ? Usb : Play),
    hardware
      ? finish
        ? 'Finish last pass'
        : 'Disconnect'
      : interrupted
        ? 'Review restart'
        : playing
          ? 'Pause'
          : port
            ? 'Start knitting'
            : finished
              ? 'Replay'
              : index
                ? 'Resume'
                : 'Start simulation',
  )
  if (finished && nextSection() >= 0) button.replaceChildren(icon(StepForward), 'Next section')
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
  const arrow = direction(index) ? 'Move right →' : '← Move left'
  station(
    preparing
      ? preparing.line === 0
        ? preparing.direction === 1
          ? 'Select right →'
          : '← Select left'
        : 'Wait'
      : pass.blank
        ? 'Return · ' + arrow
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
    row.append(id, 'Row ' + p.row)
    const counter = document.createElement('span')
    counter.textContent = (p.blank ? 'Blank ' : 'Pass ') + p.ordinal + '/' + p.count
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
async function load(file?: File | string, traceFile = false) {
  if (
    !file ||
    hardware ||
    playing ||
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
      if (file.size > 8000000) throw Error('Project is too large.')
      const projectData = JSON.parse(await file.text())
      if (hardware || playing) return
      restore(projectData)
      if (path) void window.ayab.remember(path)
      if (interrupted) btn('recover').click()
      return
    }
    const img = await createImageBitmap(file)
    const bed = input('machine').value === '2' ? 112 : 200
    const w = img.width,
      h = img.height
    const tracing =
      traceFile || w > bed || h > 2000 || /\.jpe?g$/i.test(file.name) || file.type === 'image/jpeg'
    const canvas = document.createElement('canvas')
    try {
      if (hardware || playing || dialog('trace').open || dialog('tour').open) return
      if (w < 2) throw Error('Choose an image at least two pixels wide.')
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
    if (!next || hardware || playing) return
    pixels = next
    if (tracing) {
      input('mirror').checked = false
      fabric = false
    }
    title = file.name.replace(/\.[^.]+$/, '')
    defaults(tracing)
    if (path) void window.ayab.remember(path)
  } catch (err) {
    void ask(
      'Could not open file',
      err instanceof Error ? err.message : 'Choose a PNG, JPEG, BMP or WebP image.',
    )
  }
}
function defaults(traced = false) {
  for (const k of ['start', 'copies']) input(k).value = '1'
  input('offset').value = '0'
  endRow = undefined
  sections = []
  notes.clear()
  original = pixels
  past.length = future.length = 0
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
  void load(input('file').files?.[0], forceTrace)
  input('file').value = ''
}
$('demo').onclick = () => {
  dialog('about').close()
  pixels = garden()
  title = 'Nordic bloom'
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
  void load(e.dataTransfer?.files[0])
}
$('save').onclick = () => {
  const canvas = document.createElement('canvas')
  canvas.width = job.width
  canvas.height = job.height
  const ctx = canvas.getContext('2d')!
  job.rows.forEach((r, i) =>
    r.forEach((y, x) => {
      ctx.fillStyle = job.colors[y]
      ctx.fillRect(x, job.height - i - 1, 1, 1)
    }),
  )
  const a = document.createElement('a')
  a.download = title + '.png'
  a.href = canvas.toDataURL()
  a.click()
}
let machineIndex = 0
$('machine').onchange = () => {
  const select = $<HTMLSelectElement>('machine')
  if (select.value === '2' && pixels[0].length > 112) {
    select.selectedIndex = machineIndex
    return void ask('Too many stitches', 'The KH-270 supports up to 112 needles.')
  }
  if (sections.some((s) => s.width > (select.value === '2' ? 112 : 200))) {
    select.selectedIndex = machineIndex
    return void ask(
      'Garment too wide',
      'Narrow the planned sections before switching to a smaller bed.',
    )
  }
  range = undefined
  machineIndex = select.selectedIndex
  rebuild()
}
$('limit').onchange = () => {
  slipLimit = value('limit', 2, 6)
  resetPattern()
}
$('mode').onchange = () => {
  input('limit').value = String(slipLimit)
  resetPattern()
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
  $('focus').title = table.hidden ? 'Show setup and passes' : 'Enlarge preview'
  $('focus').querySelector('span')!.textContent = table.hidden ? 'Restore' : 'Enlarge'
}
$('prev').onclick = () => jump(finished ? index : index - 1)
$('forward').onclick = () => jump(index + 1)
$('reset').onclick = () => jump(0)
document.onkeydown = (e) => {
  if (e.key === 'Escape' && !$('station').hidden && !document.querySelector('dialog[open]'))
    return setStation(false)
  if (
    hardware ||
    document.querySelector('dialog[open]') ||
    (e.target as HTMLElement).matches('input,select')
  )
    return
  if (e.metaKey || e.ctrlKey) {
    const key = e.key.toLowerCase()
    if (['o', 's', 'z', 'y'].includes(key) && !playing) {
      e.preventDefault()
      if (key === 'o' || key === 's')
        btn(key === 'o' ? 'open' : e.shiftKey ? 'saveProject' : 'save').click()
      else btn(key === 'y' || e.shiftKey ? 'redo' : 'undo').click()
    }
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
          'Guide unavailable',
          'Could not open the bundled guide. Check the AYAB installation.',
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
      ? 'Found ' +
          uno.length +
          ' possible Uno ' +
          (uno.length === 1 ? 'controller.' : 'controllers.') +
          ' Select one and check for AYAB firmware.'
      : list.some((o) => o.value && !o.value.startsWith('ws'))
        ? 'Choose your USB device to check for AYAB firmware.'
        : 'Plug in a USB controller or continue in Simulation.',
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
    text('usbHint', 'Cannot list USB ports. Check permissions and refresh.')
    btn('verifyUSB').disabled = true
  } finally {
    scanning = false
  }
}
$('device').onclick = () => {
  input('url').value = port.startsWith('ws') ? port : ''
  ports.replaceChildren(new Option('Simulation', ''))
  if (port && !input('url').value) ports.add(new Option(port, port, false, true))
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
$('choose').onclick = () => {
  const url = input('url').value.trim()
  if (url && (!/^wss?:\/\//.test(url) || !URL.canParse(url))) {
    void ask('Connection', 'Use a WebSocket address such as ws://machine.local/ws')
    return
  }
  port = url || ports.value
  text('deviceName', port || 'Simulation')
  if (finished) jump(0)
  render()
}
function failure(message: string) {
  if (dialog('diagnostics').open) {
    dialog('diagnostics').close()
    void ask('Test stopped', message)
    return
  }
  checkpoint()
  void ask(
    'Knitting stopped',
    message + (interrupted ? ' Use Recover to confirm your next pass.' : ''),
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
        ? 'Connected · API 6 · Firmware ' + progress.version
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
        'Ready for row ' + (endRow! + 1) + '?',
        shapeCue(endRow!) + '. Check the working needles before the new selection pass.',
        'Load section',
      )
    ) {
      try {
        loadSection(sections, i)
      } catch (e) {
        void ask('Check section', (e as Error).message)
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
        'Last pass complete?',
        'Confirm only after knitting the final pass. Cancel to keep the recovery position.',
        'Finish',
      ))
    if (
      !done &&
      !(await ask(
        'Pause and disconnect?',
        'Stop the carriage. The current pass will be saved for recovery.',
        'Disconnect',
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
    const start = finished ? 0 : index
    const selectionDirection = firstDirection * (start % 2 ? -1 : 1)
    const instructions = [
      port + ' · ' + $('needles').textContent,
      start
        ? 'Confirm last completed · ' + location(job, start - 1)
        : 'Begin with a selection pass.',
      nextPassInstructions(start),
      'Check carriage, settings and needles before moving.',
    ]
      .filter(Boolean)
      .join('\n')
    if (!(await ask(start ? 'Resume from this pass?' : 'Start knitting?', instructions, 'Connect')))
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
dialog('preferences').onclose = () => {
  translate()
  rebuild(true)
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
  dialog('placement').showModal()
}
$('manual').onchange = () => {
  select('from').disabled = select('to').disabled = !input('manual').checked
}
$('repeat').onchange = () => (input('endRow').disabled = input('repeat').checked)
$('place').onclick = () => {
  const l = select('from').selectedIndex,
    r = select('to').selectedIndex
  if (input('manual').checked && l >= r)
    return void ask('Needle bed', 'Choose at least two needles, from left to right.')
  if (!input('repeat').checked && !input('endRow').validity.valid)
    return void ask(
      'Check the final row',
      'Choose a whole row between the start row and the top of the chart.',
    )
  endRow = input('repeat').checked ? undefined : input('endRow').valueAsNumber || undefined
  range = input('manual').checked ? [l, r] : undefined
  align = input('align').value as Settings['align']
  input('offset').value = '0'
  dialog('placement').close()
  rebuild()
}
dialog('placement').onclose = () => {
  input('align').value = align!
  input('repeat').checked = !!job.repeat
}

let original = pixels
const past: number[][][] = [],
  future: number[][][] = []
function dimensions() {
  text('dimensions', pixels[0].length + ' stitches × ' + pixels.length + ' rows')
  btn('undo').disabled = !past.length
  btn('redo').disabled = !future.length
}
$('edit').onclick = () => {
  dimensions()
  dialog('editor').showModal()
}
function apply(next: number[][]) {
  pixels = next
  endRow = undefined
  sections = []
  notes.clear()
  resetPattern()
  dimensions()
}
function edit(next: number[][]) {
  past.push(pixels)
  if (past.length > 12) past.shift()
  future.length = 0
  apply(next)
}
$('undo').onclick = () => {
  future.push(pixels)
  apply(past.pop()!)
}
$('redo').onclick = () => {
  past.push(pixels)
  apply(future.pop()!)
}
$('pixelEdit').onclick = async () => {
  if (hardware || playing) return
  dialog('editor').close()
  const next = await editPixels(pattern, title, value('limit', 2, 6))
  if (next && !hardware && !playing) edit(next)
}
$('original').onclick = () => edit(original)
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
      return void ask('Image size', 'Use 2–' + job.bed + ' stitches and up to 2,000 rows.')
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
  if (!tiles.childElementCount) tiles.textContent = 'No matching patterns'
}
$('search').oninput = library
$('browse').onclick = async () => {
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
      void ask('Wi-Fi', 'No AYAB controllers found. You can enter a WebSocket address below.')
  } catch (e) {
    void ask('Discovery failed', String(e))
  } finally {
    btn('scan').disabled = false
  }
}
$('feedback').onclick = () => {
  input('share').checked = false
  text(
    'reportData',
    [
      select('machine').selectedOptions[0].text,
      select('mode').selectedOptions[0].text,
      $('needles').textContent,
      port ? (port.startsWith('ws') ? 'Wi-Fi' : 'USB') : 'Simulation',
      port && versionPort === port ? 'API 6 · FW ' + lastVersion : 'FW unknown',
      location(job, index),
    ].join(' · '),
  )
  text('context', 'Includes app version and operating system. No files or images are attached.')
  dialog('report').showModal()
}
$('submit').onclick = async () => {
  const title = input('summary').value.trim(),
    body = input('details').value.trim()
  if (!title || !body) return void ask('Feedback', 'Add a summary and details first.')
  btn('submit').disabled = true
  try {
    const result = await window.ayab.feedback(
      title,
      body + (input('share').checked ? '\n\n' + $('reportData').textContent : ''),
    )
    dialog('report').close()
    if (result.startsWith('Issue created')) input('summary').value = input('details').value = ''
    void ask('Feedback', result)
  } catch (e) {
    void ask('Could not submit', String(e))
  } finally {
    btn('submit').disabled = false
  }
}
async function updates() {
  btn('updates').disabled = true
  text('versions', 'Checking GitHub…')
  try {
    const result = await window.ayab.check()
    text(
      'versions',
      'Electron ' +
        result.version +
        (result.newer
          ? ' → ' + result.latest + ' available'
          : result.latest
            ? ' · Up to date'
            : ' · No release found') +
        ' · Uno R3 firmware ' +
        result.firmware,
    )
    btn('download').disabled = !result.latest
    $('utilities').classList.toggle('update', result.newer)
    $<HTMLOptionElement>('released').disabled = !result.available
    text('released', 'Brother · Uno R3 · GitHub ' + result.firmware)
  } catch (e) {
    text('versions', 'Update check failed. ' + String(e))
  } finally {
    btn('updates').disabled = false
  }
}
$('utilities').onclick = () => {
  text(
    'chosen',
    (port
      ? port +
        (versionPort === port
          ? ' · Last seen FW ' + lastVersion
          : ' · Run Test AYAB device for the installed version.')
      : '') || 'Select a controller to run tests or flash firmware.',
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
    text('chosen', 'Waiting for confirmation or firmware installation…')
    const result = await window.ayab.flash(port, input('board').value)
    if (result !== 'Cancelled') versionPort = ''
    text('chosen', result)
  } catch (e) {
    text('chosen', port)
    void ask('Flashing failed', String(e))
  } finally {
    btn('flash').disabled = false
  }
}
function diagnosticHint(log: string) {
  if (!/EOL_R(?:_K)?: (?:\d+|HIGH|LOW)/.test(log))
    return '1 · Read Hall sensors. Compare readings with the carriage away from and over each turn mark.'
  if (!/ENC_C: (?:HIGH|LOW)/.test(log))
    return '2 · Read encoders while moving slowly. A and B should toggle. Use Auto read to compare samples.'
  return '3 · Compare readings in the log. Bare Uno inputs can float. On the machine, check needle selection against the first swatch.'
}
let readSensors = false
$('diagnose').onclick = () => void diagnose(false)
async function diagnose(autoRead: boolean) {
  readSensors = autoRead
  dialog('tools').close()
  $<HTMLFieldSetElement>('commands').disabled = true
  text('guideTest', 'Waiting for the API 6 handshake…')
  text('state', 'Connecting to ' + port)
  text('log', '')
  dialog('diagnostics').showModal()
  try {
    await window.ayab.start(port, pattern, settings, true)
  } catch (e) {
    dialog('diagnostics').close()
    void ask('Cannot start test', String(e))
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

let strings: string[][] = []
const labels = new Map<Node, string>()
function translate() {
  const column = select('language').selectedIndex
  document.documentElement.lang = input('language').value.replace('_', '-')
  const dictionary = new Map(strings.map((row) => [row[0].toLowerCase(), row[column]]))
  const aliases: Record<string, string> = {
    'open image': 'open image file',
    'knitting machine': 'machine',
    'yarn colors': 'colors',
    'multicolor slip': 'singlebed: multicolor slip',
    'two-color fair isle': 'singlebed',
    'machine setup': 'knitting options',
    'yarn palette': 'colors',
    tools: 'tools',
  }
  for (const [node, label] of labels) {
    if (column === 0) {
      node.textContent = label
      continue
    }
    const key = label.toLowerCase()
    node.textContent = dictionary.get(aliases[key] ?? key) || label
  }
}
let beforePanel: Project | undefined
$('calcMenu').onclick = () => {
  dialog('projectMenu').close()
  btn('calculate').click()
}
$('undoPanel').onclick = async () => {
  if (
    !beforePanel ||
    !(await ask(
      'Restore earlier project?',
      'This replaces your current work with the project from before the last panel was created.',
      'Restore',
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
      if (
        !(await ask(
          'Create a new panel?',
          'This replaces the current draft, placement and section plan. Check yarn numbers before knitting. Restore the previous project from Project until you close AYAB or make another panel.',
          'Create panel',
        ))
      )
        return
      if (hardware || playing) return
      beforePanel = structuredClone(project())
      restore(next)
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
function stopDescription(status: Progress) {
  return (
    'At stop · ' +
    location(job, index) +
    '\n' +
    (status.line === 0 ? 'First selection only.' : 'Next selection · ' + location(job, index + 1)) +
    '\nCheck the last completed pass on the machine before reconnecting.'
  )
}
function storageError() {
  text('storageState', 'Autosave failed. Save a project file before closing.')
  $('projects').classList.add('saveWarning')
  $('projects').title = 'Autosave failed. Save a project file.'
  dirty = true
}
function autosave() {
  if (!ready) return
  const pos = position()
  const key = JSON.stringify(pos)
  if (!dirty && previousPosition === key) return
  const changes: Record<string, unknown> = { draftPosition: pos }
  if (dirty) changes.draft = project()
  if (hardware && hardware.line >= 0) {
    if (hardware.line === 0 || dirty) changes.machine = project()
    changes.machinePosition = pos
  }
  previousPosition = key
  dirty = false
  void storeWork(changes).catch(storageError)
}
function restore(p: Project) {
  const restored = validateProject(
    p,
    Array.from(select('machine').options, (o) => Number(o.value)),
  )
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
  measured = p.gauge
  input('gaugeX').value = String(p.gauge[0] ?? '')
  input('gaugeY').value = String(p.gauge[1] ?? '')
  pixels = original = p.pixels
  past.length = future.length = 0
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
  text('deviceName', 'Simulation')
  zoom = 1
  rebuild(true)
}
$('projects').onclick = async () => {
  try {
    const pending = await readWork<Position>('machinePosition')
    btn('lastMachine').disabled = !pending
    text('lastMachine', pending ? 'Recover last machine session' : 'No unfinished machine session')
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
    restore(pending)
    btn('recover').click()
  } catch {
    void ask('Recovery unavailable', 'The saved machine job could not be opened.')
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
  downloadProject(project())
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
      ? 'One yarn at a time. Knit out and back before changing yarn.'
      : job.mode === 'single'
        ? 'Use both yarns on each pass.'
        : 'This technique uses a ribber.',
  )
  text('advanced', advanced ? 'Simple setup' : 'Advanced')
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
    hardware ? 'Connected · ' + port : port ? 'Offline · ' + port : 'Simulation',
  )
  text('stationName', title)
  text(
    'stationCount',
    $('row').textContent +
      '  ·  ' +
      $('pass').textContent +
      (job.repeat
        ? '  ·  Repeat ' +
          (index < job.passCount ? 1 : 2 + Math.floor((index - job.passCount) / job.cycleLength))
        : ''),
  )
  const offline = !hardware && !!port
  text(
    'stationMove',
    finished ? action : interrupted ? 'Check the last pass' : offline ? 'Ready to connect' : move,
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
        next = 'In ' + k + (k === 1 ? ' pass' : ' passes') + ' · ' + yarnName(later.yarn)
        break
      }
    }
  }
  text(
    'stationChange',
    finished
      ? $('next').textContent!
      : next || (!job.repeat && index === job.passCount - 1 ? 'Final pass' : ''),
  )
  text('stationNote', finished ? shapeCue(p.row) : $('memo').textContent || '')
  btn('stationRecover').disabled = btn('recover').disabled
  text('stationRecover', interrupted ? 'Recover' : 'Choose pass')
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
  const change =
    Math.abs(delta) === 2
      ? (delta > 0 ? 'Increase' : 'Decrease') + ' one each side'
      : 'Set ' + next.width + ' needles'
  return (
    (finished ? 'Before reconnecting' : 'After the final pass') +
    ' · ' +
    change +
    ' · ' +
    next.width +
    ' stitches'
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
        ? 'Sizes use your swatch gauge. Choose a section to save and load it.'
        : 'Enter a gauge in Plan yarns to see sizes. Choose a section to save and load it.',
    )
    proposed.forEach(({ through, width }, i) => {
      const start = i ? proposed[i - 1].through + 1 : 1
      const b = document.createElement('button')
      const previous = proposed[i - 1]?.width ?? width
      const change = width - previous
      b.textContent =
        'Rows ' +
        start +
        '–' +
        through +
        ' · ' +
        width +
        ' stitches' +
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
  autosave()
  dialog('shaping').close()
}

async function init() {
  window.speechSynthesis?.getVoices()
  const data = await window.ayab.catalog()
  catalog = data.names
  strings = data.strings
  for (const lang of strings[0]) {
    const code = lang.replace('_', '-')
    select('language').add(
      new Option(new Intl.DisplayNames(code, { type: 'language' }).of(code), lang),
    )
  }
  for (const el of document.querySelectorAll('button,label,h2,option')) {
    if (el.closest('#language') || el.id === 'play') continue
    for (const node of el.childNodes)
      if (node.nodeType === 3 && node.textContent?.trim()) labels.set(node, node.textContent.trim())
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
  translate()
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
