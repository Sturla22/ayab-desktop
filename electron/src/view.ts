import {
  createIcons,
  createElement,
  FolderOpen,
  Download,
  ChevronDown,
  MessageSquare,
  CircleHelp,
  RotateCcw,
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
import { garden, indexPixels, needle, plan, Job, Pattern, Settings } from './pattern'
import { draw, strip } from './fabric'
import type { Progress } from './protocol'

createIcons({
  icons: {
    FolderOpen,
    Download,
    ChevronDown,
    MessageSquare,
    CircleHelp,
    RotateCcw,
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
function resetPattern() {
  if (hardware) return
  source = indexPixels(pixels, input('mode').value === 'slip' ? value('limit', 2, 6) : 2)
  pattern = { ...source, colors: [...source.colors] }
  rebuild()
}
function rebuild() {
  stopPlaying()
  const machine = Number(input('machine').value),
    bed = machine === 2 ? 112 : 200
  const copies = value('copies', 1, Math.floor(bed / pixels[0].length))
  const space = bed - pixels[0].length * copies
  const offset = value('offset', -Math.ceil(space / 2), Math.floor(space / 2))
  const slip = input('mode').value === 'slip'
  input('limit').disabled = !slip
  input('limit').value = slip ? input('limit').value : '2'
  settings = {
    machine,
    copies,
    start: value('start', 1, pixels.length),
    mirror: input('mirror').checked,
    offset,
    slip,
  }
  job = plan(pattern, settings)
  index = 0
  finished = false
  const { width, height, first } = job
  text('name', title)
  text('size', width + ' stitches × ' + height + ' rows')
  text(
    'passCount',
    job.passes.length.toLocaleString() + (job.passes.length === 1 ? ' pass' : ' passes'),
  )
  text('unselected', slip ? 'Slip' : 'Yarn 2')
  text('left', 'L' + bed / 2)
  text('right', 'R' + bed / 2)
  text('needles', needle(first, bed) + ' – ' + needle(first + width - 1, bed))
  $('range').style.cssText =
    'margin-left:' + (first * 100) / bed + '%;width:' + (width * 100) / bed + '%'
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
function preview() {
  const v = $('viewport')
  const pad = getComputedStyle(v)
  const w = v.clientWidth - 2 - parseFloat(pad.paddingLeft) * 2
  const h = v.clientHeight - 2 - parseFloat(pad.paddingTop) - parseFloat(pad.paddingBottom)
  if (w <= 0 || h <= 0) return
  const scale = Math.min(w / job.width, h / job.height / (fabric ? 0.76 : 1), 60) * zoom
  draw($('knit'), job, fabric, scale)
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
  index = Math.min(Math.max(0, i), job.passes.length - 1)
  finished = i >= job.passes.length
  render()
}
function render() {
  const pass = job.passes[index],
    prev = job.passes[index - 1],
    later = job.passes[index + 1]
  const phase = hardware?.phase
  const preparing = hardware && hardware.line < 1 ? hardware : undefined
  // The carriage selects on its way out and knits that selection on the return.
  const direction = (i: number) => (hardware ? hardware.direction === -1 : true) === (i % 2 === 0)
  const locked = !!hardware || !!playing
  $<HTMLFieldSetElement>('setup').disabled = locked
  for (const key of ['open', 'demo', 'device']) btn(key).disabled = locked
  $('transport').hidden = !!hardware
  btn('prev').disabled = index === 0 && !finished
  btn('forward').disabled = finished
  text('row', 'Row ' + pass.row + ' of ' + job.height)
  text('pass', 'Pass ' + pass.ordinal + ' of ' + pass.count)
  const action = !job.slip
    ? index
      ? 'Keep both yarns'
      : 'Load both yarns'
    : (preparing ? 'Prepare' : !prev ? 'Load' : prev.yarn === pass.yarn ? 'Keep' : 'Change to') +
      ' yarn ' +
      (pass.yarn + 1)
  const prompt = direction(index) ? 'Knit left to right' : 'Knit right to left'
  const notes: Record<string, string> = {
    info: 'Waiting for controller…',
    init: 'Initializing machine…',
    calibrate: 'Move past the turn mark to initialize',
    start: 'Waiting for the machine…',
    select: 'Waiting for the first selection…',
    opening: 'Opening USB port…',
  }
  text('action', finished ? 'Pattern complete' : phase && notes[phase] ? notes[phase] : action)
  const next =
    later && job.slip
      ? later.yarn === pass.yarn
        ? '   ·   Same yarn next pass'
        : '   ·   Next yarn ' + (later.yarn + 1)
      : ''
  text(
    'next',
    finished
      ? 'All passes complete'
      : preparing
        ? preparing.line === 0
          ? preparing.direction === 1
            ? 'Selection pass · Move right'
            : 'Selection pass · Move left'
          : 'USB · ' + (preparing.version || port)
        : prompt + (later ? next : '   ·   Final pass'),
  )
  $('thread').replaceChildren(ball(job.colors[pass.yarn]))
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
    'width:' + (finished ? 100 : (index / job.passes.length) * 100) + '%',
  )
  $('cursor').hidden = (!index && !playing && !hardware) || finished
  $('cursor').style.top = ((job.height - pass.row) / job.height) * 100 + '%'
  $('cursor').style.height = 100 / job.height + '%'
  const steps = $('steps')
  steps.replaceChildren()
  const start = Math.max(0, Math.min(job.passes.length - 5, index - 2))
  for (let i = start; i < Math.min(job.passes.length, start + 5); i++) {
    const p = job.passes[i],
      color = job.colors[p.yarn]
    const row = document.createElement('button')
    row.className = 'step' + (i === index ? ' current' : '')
    row.disabled = !!hardware
    row.onclick = () => jump(i)
    const id = document.createElement('b'),
      chart = document.createElement('canvas')
    id.textContent = job.slip ? String(p.yarn + 1) : '1+2'
    id.style.backgroundColor = color
    const c = parseInt(color.slice(1), 16)
    id.style.color =
      (c >> 16) * 0.299 + ((c >> 8) & 255) * 0.587 + (c & 255) * 0.114 > 149 ? '#16313b' : 'white'
    row.append(id, 'Row ' + p.row)
    const counter = document.createElement('span')
    counter.textContent = 'Pass ' + p.ordinal + '/' + p.count
    row.append(counter, icon(direction(i) ? ArrowRight : ArrowLeft), chart)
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
    playing = window.setInterval(() => {
      if (index === job.passes.length - 1) {
        finished = true
        stopPlaying()
      } else index++
      render()
    }, 1100)
  }
  render()
}
async function load(file?: File) {
  if (!file || hardware || playing) return
  try {
    const img = await createImageBitmap(file)
    const bed = input('machine').value === '2' ? 112 : 200
    const w = img.width,
      h = img.height
    if (w < 2 || w > bed || h > 2000) {
      img.close()
      throw Error(
        'Use an image 2–' +
          bed +
          ' pixels wide and up to 2,000 rows tall. One pixel is one stitch.',
      )
    }
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, w, h)
    ctx.drawImage(img, 0, 0)
    img.close()
    const data = ctx.getImageData(0, 0, w, h).data
    if (hardware || playing) return
    pixels = Array.from({ length: h }, (_, r) =>
      Array.from({ length: w }, (_, x) => {
        const k = ((h - 1 - r) * w + x) * 4
        return data[k] * 65536 + data[k + 1] * 256 + data[k + 2]
      }),
    )
    title = file.name.replace(/\.[^.]+$/, '')
    defaults()
  } catch (err) {
    void ask(
      'Could not open image',
      err instanceof Error ? err.message : 'Choose a PNG, JPEG, BMP or WebP image.',
    )
  }
}
function defaults() {
  for (const k of ['start', 'copies']) input(k).value = '1'
  input('offset').value = '0'
  input('mirror').checked = false
  input('mode').value = 'slip'
  slipLimit = Math.min(6, Math.max(2, new Set(pixels.flat()).size))
  input('limit').value = String(slipLimit)
  zoom = 1
  resetPattern()
}
$('open').onclick = () => input('file').click()
input('file').onchange = () => {
  void load(input('file').files?.[0])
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
  if (!hardware && !playing) $('drop').classList.add('dragging')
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
for (const k of ['start', 'mirror', 'copies', 'offset']) $(k).onchange = rebuild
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
}
$('chart').onclick = () => {
  fabric = false
  preview()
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
  $('focus').ariaPressed = String(table.hidden)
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
  if (e.key === 'ArrowLeft') btn('prev').click()
  if (e.key === 'ArrowRight') btn('forward').click()
  if (e.key === ' ' && !port && !(e.target as HTMLElement).matches('button:focus-visible')) {
    e.preventDefault()
    simulate()
  }
}
$('help').onclick = () => dialog('about').showModal()
for (const key of ['feedback', 'releases', 'firmware'])
  $(key).onclick = () => window.ayab.visit(key)
const ports = $<HTMLSelectElement>('port')
async function refresh() {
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
  port = ports.value
  text('deviceName', port || 'Simulation')
  jump(0)
  render()
}
function failure(message: string) {
  hardware = undefined
  jump(0)
  void ask('Knitting stopped', message)
}
window.ayab.failure(failure)
window.ayab.progress((progress) => {
  hardware = progress
  index = Math.max(0, progress.line - 1)
  render()
})
$('play').onclick = async () => {
  if (!port) return simulate()
  if (hardware) {
    const done = hardware.phase === 'last'
    if (
      !(await ask(
        done ? 'Last pass complete?' : 'Disconnect the machine?',
        done
          ? 'Confirm that you have knitted the final pass.'
          : 'Stop the carriage before disconnecting.',
        done ? 'Finish' : 'Disconnect',
      ))
    )
      return
    await window.ayab.stop()
    hardware = undefined
    jump(done ? job.passes.length : 0)
  } else {
    if (
      !(await ask(
        'Start a USB job?',
        port +
          ' · ' +
          $('needles').textContent +
          '. Check the machine, carriage and needles. This preview has not been tested on hardware.',
        'Connect',
      ))
    )
      return
    index = 0
    finished = false
    hardware = { phase: 'opening', line: -1, direction: 0, version: '' }
    render()
    try {
      await window.ayab.start(port, pattern, settings)
    } catch (err) {
      failure(String(err))
    }
  }
}
resetPattern()
new ResizeObserver(() => {
  preview()
  render()
}).observe($('viewport'))
