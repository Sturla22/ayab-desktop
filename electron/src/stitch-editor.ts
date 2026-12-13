import type { Chart, Point } from './trace'
import type { Pattern } from './pattern'

type Change = Point & { before: number; after: number }
type Stroke = Change[]
type Display = { locked?: boolean; examples?: Point[]; symbols?: boolean; limit?: number }

const el = (id: string) => document.getElementById(id)!
const button = (id: string) => el(id) as HTMLButtonElement

// Tracing and direct editing share a one-pixel-per-stitch canvas. Guides are
// separate HTML overlays so they cannot leak into the exported pattern.
export function stitchEditor(name: string, direct = false) {
  const dialog = el('trace') as HTMLDialogElement
  const output = el('traceOutput') as HTMLCanvasElement
  const view = el('traceView')
  const context = output.getContext('2d')!
  const apply = button('useTrace'),
    undo = button('traceUndo'),
    redo = button('traceRedo')
  const grid = el('pixelGrid') as HTMLInputElement
  const events = new AbortController()
  const options = { signal: events.signal }
  const past: Stroke[] = [],
    future: Stroke[] = []
  let chart: Chart,
    display: Display = {},
    brush = 0,
    zoom = 1
  let last: Point | undefined
  let stroke: Stroke | undefined
  dialog.classList.toggle('painting', direct)
  el('traceName').textContent = name
  el('traceTitle').textContent = direct ? 'Edit pixels' : 'Trace a pattern'
  apply.textContent = direct ? 'Apply edits' : 'Use pattern'
  apply.disabled = false
  el('traceMarker').hidden = true
  grid.checked = direct
  const observer = new ResizeObserver(resize)
  dialog.showModal()
  observer.observe(view)

  function resize() {
    if (output.hidden) return
    const size =
      Math.min((view.clientWidth - 24) / output.width, (view.clientHeight - 24) / output.height) *
      zoom
    output.style.width = output.width * size + 'px'
    output.style.height = output.height * size + 'px'
    const lines = el('pixelLines')
    lines.hidden = !grid.checked || size < 5
    lines.style.backgroundSize = 100 / output.width + '% ' + 100 / output.height + '%'
    button('traceZoom').disabled = zoom >= 64
    button('traceOut').disabled = zoom <= 1
  }
  function magnify(factor: number) {
    const x = (view.scrollLeft + view.clientWidth / 2) / Math.max(1, view.scrollWidth)
    const y = (view.scrollTop + view.clientHeight / 2) / Math.max(1, view.scrollHeight)
    zoom *= factor
    resize()
    view.scrollLeft = x * view.scrollWidth - view.clientWidth / 2
    view.scrollTop = y * view.scrollHeight - view.clientHeight / 2
  }
  button('traceZoom').addEventListener('click', () => magnify(2), options)
  button('traceOut').addEventListener('click', () => magnify(0.5), options)
  grid.addEventListener('change', resize, options)
  function paint(x: number, y: number, id: number) {
    chart.rows[y][x] = id
    context.fillStyle = chart.colors[id]
    context.fillRect(x, y, 1, 1)
  }
  function preview() {
    chart.rows.forEach((row, y) => row.forEach((id, x) => paint(x, y, id)))
  }
  function palette(selected = brush) {
    brush = selected
    const yarns = el('traceYarns')
    yarns.replaceChildren()
    chart.colors.forEach((color, i) => {
      const b = document.createElement('button'),
        dot = document.createElement('i')
      dot.style.background = color
      b.ariaPressed = String(brush === i)
      b.append(dot, display.symbols ? ['Blank', 'Dot', 'Cross', 'Fill'][i] : String(i + 1))
      if (display.examples?.[i]) b.dataset.learned = 'yes'
      b.title = (display.examples ? 'Teach symbol for yarn ' : 'Paint with yarn ') + b.textContent
      b.onclick = () => palette(i)
      yarns.append(b)
    })
    const picker = document.createElement('input')
    picker.type = 'color'
    picker.title = 'Change all stitches in the selected yarn'
    picker.ariaLabel = picker.title
    picker.value = chart.colors[brush]
    picker.onchange = () => {
      chart.colors[brush] = picker.value
      palette()
      preview()
    }
    yarns.append(picker)
    if (!display.locked && chart.colors.length < (display.limit ?? 0)) {
      const add = document.createElement('button')
      add.textContent = '+ Yarn'
      add.onclick = () => {
        const color = ['#ffffff', '#000000', '#ba4741', '#33866e', '#e6a928', '#5560ad'].find(
          (c) => !chart.colors.includes(c),
        )!
        chart.colors.push(color)
        palette(chart.colors.length - 1)
      }
      yarns.append(add)
    }
  }
  function buttons() {
    undo.disabled = !!display.locked || !past.length
    redo.disabled = !!display.locked || !future.length
  }
  function reset() {
    past.length = future.length = 0
    last = stroke = undefined
    output.hidden = true
    el('pixelLines').hidden = true
    el('traceYarns').replaceChildren()
    el('traceSize').textContent = ''
    buttons()
  }
  function show(
    next: Chart,
    settings: Display = {},
    selected = Math.min(1, next.colors.length - 1),
  ) {
    chart = next
    display = settings
    output.width = chart.rows[0].length
    output.height = chart.rows.length
    output.hidden = false
    el('traceSize').textContent = output.width + ' × ' + output.height
    preview()
    palette(selected)
    buttons()
    resize()
  }
  function record(changes: Stroke) {
    past.push(changes)
    future.length = 0
    buttons()
  }
  function correct(x: number, y: number, after: number) {
    record([{ x, y, before: chart.rows[y][x], after }])
    paint(x, y, after)
  }
  function history(reverse: boolean) {
    const edits = (reverse ? past : future).pop()
    if (!edits) return
    editor.beforeEdit()
    last = stroke = undefined
    for (const { x, y, before, after } of edits) paint(x, y, reverse ? before : after)
    ;(reverse ? future : past).push(edits)
    buttons()
  }
  undo.addEventListener('click', () => history(true), options)
  redo.addEventListener('click', () => history(false), options)
  dialog.addEventListener(
    'keydown',
    (e) => {
      if (!(e.ctrlKey || e.metaKey) || (e.target as HTMLElement).matches('input,select')) return
      const key = e.key.toLowerCase()
      if (key === 'z' || key === 'y') {
        e.preventDefault()
        ;(key === 'y' || e.shiftKey ? redo : undo).click()
      }
    },
    options,
  )
  function cell(e: PointerEvent) {
    const box = output.getBoundingClientRect()
    const x = Math.floor(((e.clientX - box.left) * output.width) / box.width)
    const y = Math.floor(((e.clientY - box.top) * output.height) / box.height)
    if (chart.rows[y]?.[x] !== undefined) return { x, y }
  }
  function draw(p: Point | undefined) {
    if (!p || !stroke) {
      last = undefined
      return
    }
    const from = last ?? p
    const dx = p.x - from.x,
      dy = p.y - from.y
    const steps = Math.max(1, Math.abs(dx), Math.abs(dy))
    for (let k = 1; k <= steps; k++) {
      const x = from.x + Math.round((k * dx) / steps),
        y = from.y + Math.round((k * dy) / steps)
      const before = chart.rows[y][x]
      if (before === brush) continue
      if (!stroke.length) record(stroke)
      stroke.push({ x, y, before, after: brush })
      paint(x, y, brush)
    }
    last = p
  }
  output.addEventListener('contextmenu', (e) => e.preventDefault(), options)
  output.addEventListener(
    'pointerdown',
    (e) => {
      if (display.locked || !e.isPrimary) return
      const p = cell(e)
      if (!p) return
      if (e.button === 2 || e.altKey) {
        palette(chart.rows[p.y][p.x])
        return
      }
      if (e.button !== 0) return
      editor.beforeEdit()
      output.setPointerCapture(e.pointerId)
      last = undefined
      stroke = []
      draw(p)
    },
    options,
  )
  output.addEventListener(
    'pointermove',
    (e) => {
      if (output.hasPointerCapture(e.pointerId)) draw(cell(e))
    },
    options,
  )
  output.addEventListener(
    'pointerup',
    (e) => {
      if (output.hasPointerCapture(e.pointerId)) draw(cell(e))
    },
    options,
  )
  output.addEventListener(
    'lostpointercapture',
    () => {
      last = stroke = undefined
    },
    options,
  )

  const result = new Promise<number[][] | undefined>((resolve) => {
    function finish(rows?: number[][]) {
      observer.disconnect()
      events.abort()
      reset()
      output.width = 1
      dialog.close()
      resolve(rows)
    }
    for (const cancel of dialog.querySelectorAll('[data-trace-cancel]'))
      cancel.addEventListener('click', () => finish(), options)
    dialog.addEventListener(
      'cancel',
      (e) => {
        e.preventDefault()
        finish()
      },
      options,
    )
    apply.addEventListener(
      'click',
      () => {
        const rgb = chart.colors.map((c) => parseInt(c.slice(1), 16))
        finish(chart.rows.map((row) => row.map((id) => rgb[id])).reverse())
      },
      options,
    )
  })
  const editor = {
    result,
    options,
    show,
    reset,
    palette,
    correct,
    get brush() {
      return brush
    },
    beforeEdit: () => {},
  }
  return editor
}

export async function editPixels(pattern: Pattern, name: string, limit: number) {
  const editor = stitchEditor(name, true)
  el('traceMessage').textContent =
    'Paint the base pattern before mirroring and repeats. Right-click to pick a yarn. Applying saves the yarn colors and clears row notes.'
  const chart = { rows: pattern.rows.map((row) => [...row]).reverse(), colors: [...pattern.colors] }
  editor.show(chart, { limit })
  const result = await editor.result
  if (!result) return
  const rgb = pattern.colors.map((c) => parseInt(c.slice(1), 16))
  if (result.some((row, y) => row.some((c, x) => c !== rgb[pattern.rows[y][x]]))) return result
}
