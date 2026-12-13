import {
  Library,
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
import { garden, passAt, Mode, indexPixels, needle, plan, Job, Pattern, Settings } from './pattern'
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
    for (const key of ['showFloats', 'speak']) input(key).checked = input(key).defaultChecked
  }
}
$('guideDone').onclick = () => {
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
  jump(restartPreview())
  dialog('restart').close()
}
function checkpoint() {
  if (hardware && hardware.line >= 0) {
    interrupted =
      'At stop · ' +
      location(job, index) +
      '\n' +
      (hardware.line === 0
        ? 'First selection only.'
        : 'Next selection · ' + location(job, index + 1)) +
      '\nCheck the last completed pass on the machine before reconnecting.'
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
  source = indexPixels(pixels, value('limit', 2, 6))
  if (input('mode').value !== 'slip') {
    const counts = source.colors.map(() => 0)
    for (const row of source.rows) for (const id of row) counts[id]++
    const light = (i: number) => {
      const c = parseInt(source.colors[i].slice(1), 16)
      return (c >> 16) * 299 + ((c >> 8) & 255) * 587 + (c & 255) * 114
    }
    const order = counts
      .map((_, i) => i)
      .sort(
        (a, b) =>
          (input('mode').value === 'single' ? 0 : counts[b] - counts[a]) || light(a) - light(b),
      )
    source = {
      colors: order.map((i) => source.colors[i]),
      rows: source.rows.map((row) => row.map((i) => order.indexOf(i))),
    }
    while (source.colors.length < Number(input('limit').value)) source.colors.push('#ffffff')
  }
  pattern = { ...source, colors: [...source.colors] }
  rebuild()
}
function rebuild(preserve = false) {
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
  const stitchRatio = fabric ? 0.76 : aspect
  arrangePreview(job.width / (job.height * stitchRatio))
  const v = $('viewport')
  const pad = getComputedStyle(v)
  const w = v.clientWidth - 2 - parseFloat(pad.paddingLeft) * 2
  const h = v.clientHeight - 2 - parseFloat(pad.paddingTop) - parseFloat(pad.paddingBottom)
  if (w <= 0 || h <= 0) return
  const scale = Math.min(w / job.width, h / job.height / stitchRatio) * zoom
  const canvas = $<HTMLCanvasElement>('knit')
  canvas.classList.toggle('chart', !fabric)
  draw(canvas, job, fabric, scale, aspect)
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
  index = job.repeat ? Math.max(0, i) : Math.min(Math.max(0, i), job.passCount - 1)
  finished = !job.repeat && i >= job.passCount
  render()
}
function render() {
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
  const note = notes.get(pass.row)
  $('memo').hidden = !note || finished
  text('memo', note || '')
  $('memo').title = note || ''
  const locked = !!hardware || !!playing
  $<HTMLFieldSetElement>('setup').disabled = locked
  for (const key of [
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
    finished
      ? endRow
        ? 'Set the next width and start on row ' + (endRow + 1)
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
  if (!file || hardware || playing || dialog('trace').open || dialog('tour').open) return
  try {
    const path = typeof file === 'string' ? file : window.ayab.path(file)
    if (typeof file === 'string' || /\.(tiff?|pat|stp|cut)$/i.test(file.name)) {
      const data = await window.ayab.image(path)
      file = new File([data.bytes], data.name)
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
      'Could not open image',
      err instanceof Error ? err.message : 'Choose a PNG, JPEG, BMP or WebP image.',
    )
  }
}
function defaults(traced = false) {
  for (const k of ['start', 'copies']) input(k).value = '1'
  input('offset').value = '0'
  endRow = undefined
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
      if (key === 'o' || key === 's') btn(key === 'o' ? 'open' : 'save').click()
      else btn(key === 'y' || e.shiftKey ? 'redo' : 'undo').click()
    }
    return
  }
  if (e.key === 'ArrowLeft') btn('prev').click()
  if (e.key === 'ArrowRight') btn('forward').click()
  if (e.key === ' ' && !port && !(e.target as HTMLElement).matches('button:focus-visible')) {
    e.preventDefault()
    simulate()
  }
}
$('help').onclick = () => dialog('about').showModal()
$('manualLink').onclick = () => window.ayab.visit('manual')
for (const key of ['releases', 'firmware']) $(key).onclick = () => window.ayab.visit(key)
const ports = $<HTMLSelectElement>('port')
async function refresh() {
  input('url').value = port.startsWith('ws') ? port : ''
  ports.replaceChildren(new Option('Simulation', ''))
  try {
    for (const path of await window.ayab.ports())
      ports.add(new Option(path, path, false, path === port))
  } catch {
    void ask('Cannot list USB ports', 'Check USB permissions, then refresh the list.')
  }
}
$('device').onclick = () => {
  dialog('connection').showModal()
  void refresh()
}
$('refresh').onclick = refresh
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
  const advance = progress.line !== hardware.line && progress.line > 0
  hardware = progress
  if (progress.direction) firstDirection = progress.direction * (sessionStart % 2 ? -1 : 1)
  index = sessionStart + Math.max(0, progress.line - 1)
  if (advance) alertPass(progress.line === 1)
  render()
})
$('play').onclick = async () => {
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
ports.onchange = () => (input('url').value = '')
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
$('diagnose').onclick = async () => {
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
  align = input('align').value as Settings['align']
  translate()
  resetPattern()
  new ResizeObserver(() => {
    preview()
    render()
  }).observe($('viewport'))
  if (input('autoUpdate').checked) void updates()
  const path = await window.ayab.initial()
  setupTour(!path && !hardware && !playing)
  if (path) void load(path)
}
void init()
