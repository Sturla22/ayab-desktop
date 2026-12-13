import { Chart, gridSize, Point, project, rectangle, trace, TraceMode, validCrop } from './trace'

const element = <T extends HTMLElement = HTMLElement>(id: string) =>
  document.getElementById(id) as T
const field = (id: string) => element<HTMLInputElement>(id)
const button = (id: string) => element<HTMLButtonElement>(id)
const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n))

export function traceDialog(
  source: HTMLCanvasElement,
  image: ImageData,
  name: string,
  bed: number,
): Promise<number[][] | undefined> {
  const dialog = element<HTMLDialogElement>('trace')
  const photo = element<HTMLCanvasElement>('tracePhoto')
  const output = element<HTMLCanvasElement>('traceOutput')
  const view = element('traceView')
  const mode = element<HTMLSelectElement>('traceMode')
  const colors = element<HTMLSelectElement>('traceColors')
  const width = field('traceWidth'),
    height = field('traceHeight'),
    cutoff = field('traceCutoff')
  const grid = field('traceGrid'),
    apply = button('useTrace'),
    undo = button('traceUndo')
  const fit = button('traceFit'),
    message = element('traceMessage')
  const events = new AbortController()
  const options = { signal: events.signal }

  const { width: w, height: h } = image
  const small = w <= bed && h <= 2000
  element('traceName').textContent = name
  width.max = String(bed)
  mode.value = small ? 'blocks' : 'art'
  colors.value = small ? '2' : '3'
  cutoff.value = small ? '128' : '145'
  grid.checked = false
  let corners = rectangle(0, 0, w, h)
  let focus: Point[] | undefined
  let chart: Chart,
    brush = 1,
    zoom = 1
  const edits: { x: number; y: number; before: number }[][] = []
  const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)
  function proportions() {
    const [a, b, c, d] = corners
    const ratio = (distance(a, d) + distance(b, c)) / (distance(a, b) + distance(d, c))
    height.value = String(clamp(Math.round(width.valueAsNumber * ratio), 1, 2000))
  }
  function full() {
    corners = rectangle(0, 0, w, h)
    focus = undefined
    width.value = String(small ? w : Math.min(w, 80))
    proportions()
  }
  function layout() {
    const xs = (focus ?? rectangle(0, 0, w, h)).map((p) => p.x)
    const ys = (focus ?? rectangle(0, 0, w, h)).map((p) => p.y)
    const left = Math.min(...xs),
      right = Math.max(...xs),
      top = Math.min(...ys),
      bottom = Math.max(...ys)
    const padding = focus ? 58 : 16
    const ratio = Math.min(
      (photo.width - 2 * padding) / (right - left),
      (photo.height - 2 * padding) / (bottom - top),
    )
    return {
      ratio,
      x: (photo.width - (right + left) * ratio) / 2,
      y: (photo.height - (bottom + top) * ratio) / 2,
    }
  }
  function drawSource() {
    const { ratio, x, y } = layout()
    const c = photo.getContext('2d')!
    c.clearRect(0, 0, photo.width, photo.height)
    c.imageSmoothingEnabled = ratio < 1
    c.drawImage(source, x, y, w * ratio, h * ratio)
    const polygon = new Path2D()
    const screen = (p: Point) => ({ x: p.x * ratio + x, y: p.y * ratio + y })
    const points = corners.map(screen)
    points.forEach((p) => polygon.lineTo(p.x, p.y))
    polygon.closePath()
    const shade = new Path2D(polygon)
    shade.rect(0, 0, photo.width, photo.height)
    c.fillStyle = '#13283375'
    c.fill(shade, 'evenodd')
    if (grid.checked && validCrop(corners) && width.validity.valid && height.validity.valid) {
      const map = project(points)
      c.beginPath()
      const line = (a: Point, b: Point) => {
        c.moveTo(a.x, a.y)
        c.lineTo(b.x, b.y)
      }
      const cols = width.valueAsNumber,
        rows = height.valueAsNumber
      for (let i = 1; i < cols; i++) line(map(i / cols, 0), map(i / cols, 1))
      for (let i = 1; i < rows; i++) line(map(0, i / rows), map(1, i / rows))
      c.strokeStyle = '#00837975'
      c.lineWidth = 0.85
      c.stroke()
    }
    c.lineWidth = 3
    c.strokeStyle = '#003a3de0'
    c.stroke(polygon)
    c.strokeStyle = '#64f4d1'
    c.lineWidth = 1.6
    c.stroke(polygon)
    for (const p of points) {
      c.beginPath()
      c.arc(p.x, p.y, 6, 0, 2 * Math.PI)
      c.fillStyle = 'white'
      c.fill()
      c.strokeStyle = '#006d63'
      c.lineWidth = 2.5
      c.stroke()
    }
    fit.textContent = focus ? 'Show page' : 'Zoom to crop'
  }
  function resize() {
    photo.width = photo.parentElement!.clientWidth
    photo.height = photo.parentElement!.clientHeight
    drawSource()
    const size =
      Math.min((view.clientWidth - 24) / output.width, (view.clientHeight - 24) / output.height) *
      zoom
    output.style.width = output.width * size + 'px'
    output.style.height = output.height * size + 'px'
    button('traceZoom').disabled = zoom >= 32
    button('traceOut').disabled = zoom <= 1
  }
  function paint(x: number, y: number, id: number) {
    chart.rows[y][x] = id
    const c = output.getContext('2d')!
    c.fillStyle = chart.colors[id]
    c.fillRect(x, y, 1, 1)
  }
  function preview() {
    const c = output.getContext('2d')!
    chart.rows.forEach((row, y) =>
      row.forEach((id, x) => {
        c.fillStyle = chart.colors[id]
        c.fillRect(x, y, 1, 1)
      }),
    )
  }
  function palette() {
    const yarns = element('traceYarns')
    yarns.replaceChildren()
    const symbols = mode.value === 'symbols' && colors.value === '4'
    chart.colors.forEach((color, i) => {
      const b = document.createElement('button'),
        dot = document.createElement('i')
      dot.style.background = color
      b.ariaPressed = String(brush === i)
      b.append(dot, symbols ? ['Blank', 'Dot', 'Cross', 'Fill'][i] : String(i + 1))
      b.title = 'Paint with ' + b.textContent
      b.onclick = () => {
        brush = i
        palette()
      }
      yarns.append(b)
    })
    const picker = document.createElement('input')
    picker.type = 'color'
    picker.title = 'Change the selected yarn color'
    picker.ariaLabel = picker.title
    picker.value = chart.colors[brush]
    picker.onchange = () => {
      chart.colors[brush] = picker.value
      palette()
      preview()
    }
    yarns.append(picker)
  }
  function update(note = '') {
    const symbols = mode.value === 'symbols'
    for (const o of colors.options) o.disabled = symbols && !['2', '4'].includes(o.value)
    element('traceCutoffLabel').hidden = !symbols && colors.value !== '2'
    element('inkValue').textContent = cutoff.value
    drawSource()
    apply.disabled = true
    undo.disabled = true
    edits.length = 0
    output.hidden = true
    element('traceYarns').replaceChildren()
    element('traceSize').textContent = ''
    if (!validCrop(corners)) {
      message.textContent = 'Move the corners apart so the four sides do not cross.'
      return
    }
    if (!width.validity.valid || !height.validity.valid) {
      message.textContent = 'Choose 2–' + bed + ' stitches and 1–2,000 rows.'
      return
    }
    const cols = width.valueAsNumber,
      rows = height.valueAsNumber
    chart = trace(
      image,
      corners,
      cols,
      rows,
      mode.value as TraceMode,
      Number(colors.value),
      cutoff.valueAsNumber,
    )
    output.width = cols
    output.height = rows
    output.hidden = false
    brush = Math.min(1, chart.colors.length - 1)
    element('traceSize').textContent = cols + ' × ' + rows
    message.textContent =
      note ||
      (symbols
        ? 'Check the symbols against the printed key. Select a yarn to change its color or paint cells.'
        : 'Choose a yarn and paint to correct stitches. Adjusting the crop or settings resets edits.')
    preview()
    palette()
    resize()
    apply.disabled = false
  }

  function pointer(e: PointerEvent) {
    const { ratio, x, y } = layout()
    const box = photo.getBoundingClientRect()
    return {
      x: clamp((e.clientX - box.left - x) / ratio, 0, w),
      y: clamp((e.clientY - box.top - y) / ratio, 0, h),
    }
  }
  let anchor: Point | undefined,
    corner = -1
  photo.addEventListener(
    'pointerdown',
    (e) => {
      if (e.button !== 0) return
      anchor = pointer(e)
      corner = corners.findIndex((p) => distance(p, anchor!) * layout().ratio < 14)
      photo.setPointerCapture(e.pointerId)
    },
    options,
  )
  function drag(e: PointerEvent) {
    if (!anchor) return
    const p = pointer(e)
    if (corner < 0 && distance(p, anchor) * layout().ratio < 2) return
    if (corner >= 0) corners[corner] = p
    else
      corners = rectangle(
        Math.min(p.x, anchor.x),
        Math.min(p.y, anchor.y),
        Math.abs(p.x - anchor.x),
        Math.abs(p.y - anchor.y),
      )
    drawSource()
  }
  photo.addEventListener('pointermove', drag, options)
  photo.addEventListener(
    'pointerup',
    (e) => {
      drag(e)
      if (!anchor) return
      anchor = undefined
      if (mode.value === 'art' && validCrop(corners) && width.validity.valid) proportions()
      update()
    },
    options,
  )
  photo.addEventListener(
    'pointercancel',
    () => {
      anchor = undefined
      update()
    },
    options,
  )
  function dab(e: PointerEvent) {
    const box = output.getBoundingClientRect()
    const x = Math.floor(((e.clientX - box.left) * output.width) / box.width),
      y = Math.floor(((e.clientY - box.top) * output.height) / box.height)
    const before = chart.rows[y]?.[x]
    if (before === undefined || before === brush) return
    edits.at(-1)!.push({ x, y, before })
    paint(x, y, brush)
    undo.disabled = false
  }
  output.addEventListener(
    'pointerdown',
    (e) => {
      if (e.button !== 0) return
      output.setPointerCapture(e.pointerId)
      if (edits.at(-1)?.length !== 0) edits.push([])
      dab(e)
    },
    options,
  )
  output.addEventListener(
    'pointermove',
    (e) => {
      if (output.hasPointerCapture(e.pointerId)) dab(e)
    },
    options,
  )
  undo.addEventListener(
    'click',
    () => {
      while (edits.length && !edits.at(-1)!.length) edits.pop()
      for (const { x, y, before } of edits.pop() ?? []) paint(x, y, before)
      undo.disabled = !edits.length
    },
    options,
  )
  fit.addEventListener(
    'click',
    () => {
      focus = focus || !validCrop(corners) ? undefined : [...corners]
      drawSource()
    },
    options,
  )
  button('traceReset').addEventListener(
    'click',
    () => {
      full()
      update()
    },
    options,
  )
  button('traceZoom').addEventListener(
    'click',
    () => {
      zoom *= 2
      resize()
    },
    options,
  )
  button('traceOut').addEventListener(
    'click',
    () => {
      zoom /= 2
      resize()
    },
    options,
  )
  grid.addEventListener('change', drawSource, options)
  mode.addEventListener(
    'change',
    () => {
      if (mode.value === 'symbols') colors.value = '4'
      else if (mode.value === 'blocks') colors.value = '2'
      cutoff.value = mode.value === 'blocks' ? '155' : '145'
      grid.checked = mode.value !== 'art'
      update()
    },
    options,
  )
  width.addEventListener(
    'input',
    () => {
      if (mode.value === 'art' && width.validity.valid && validCrop(corners)) proportions()
      update()
    },
    options,
  )
  for (const el of [height, cutoff, colors]) el.addEventListener('input', () => update(), options)
  button('findGrid').addEventListener(
    'click',
    () => {
      if (!validCrop(corners)) return
      const [cols, rows] = gridSize(image, corners, bed)
      if (!cols || !rows) {
        message.textContent =
          'No clear grid. Tighten the crop to the outside edges or enter the stitch and row counts.'
        return
      }
      if (mode.value === 'art') {
        mode.value = 'blocks'
        colors.value = '2'
        cutoff.value = '155'
      }
      width.value = String(cols)
      height.value = String(rows)
      grid.checked = true
      update(
        'Estimated ' +
          cols +
          ' stitches by ' +
          rows +
          ' rows. Check that the grid follows the printed edges.',
      )
    },
    options,
  )
  full()
  dialog.showModal()
  const observer = new ResizeObserver(resize)
  observer.observe(view)
  update()
  return new Promise((resolve) => {
    // Finish synchronously. A queued close event may arrive after another image opens.
    function finish(result?: number[][]) {
      observer.disconnect()
      events.abort()
      element('traceYarns').replaceChildren()
      photo.width = output.width = 1
      dialog.close()
      resolve(result)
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
        const rgb = chart.colors.map((color) => parseInt(color.slice(1), 16))
        finish(chart.rows.map((row) => row.map((i) => rgb[i])).reverse())
      },
      options,
    )
  })
}
