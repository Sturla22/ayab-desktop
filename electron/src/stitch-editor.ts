import { stampTool } from './studio'
import { msg } from './i18n'
import { motifs } from './motifs'
import { paintTargets, placement, selection, Selection } from './stitch-tools'
import type { Chart, Point } from './trace'
import type { Pattern } from './pattern'

type Change = Point & { before: number; after: number }
type Stroke = Change[]
type Edit = Stroke | { yarn: number; before: string; after: string }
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
  const past: Edit[] = [],
    future: Edit[] = []
  let chart: Chart,
    display: Display = {},
    brush = 0,
    zoom = 1
  let last: Point | undefined
  let stroke: Stroke | undefined
  const check = (id: string) => el(id) as HTMLInputElement
  const linked = check('linkTiles'),
    mirrorX = check('reflectX'),
    mirrorY = check('reflectY')
  const outline = el('areaOutline')
  const hint = el('traceMessage')
  let stamp: number[][] | undefined
  let operation: 'stamp' | 'select' | 'copy' | 'move' | undefined
  let anchor: Point | undefined, area: Selection | undefined
  function select(region?: Selection) {
    stamp = undefined
    area = region
    operation = anchor = undefined
    button('selectArea').ariaPressed = 'false'
    linked.checked = false
    linked.disabled = !area
    for (const id of ['copyArea', 'moveArea', 'tileArea', 'clearArea']) button(id).disabled = !area
    outline.hidden = !area
    if (area)
      Object.assign(outline.style, {
        left: (100 * area.x) / output.width + '%',
        top: (100 * area.y) / output.height + '%',
        width: (100 * area.w) / output.width + '%',
        height: (100 * area.h) / output.height + '%',
      })
  }
  function clearTools() {
    select()
    mirrorX.checked = mirrorY.checked = false
  }
  clearTools()
  dialog.dataset.topic = direct ? 'editing' : 'trace'
  el('traceStages').hidden = direct
  button('clearArea').addEventListener(
    'click',
    () => {
      select()
      hint.textContent = msg('Selection cleared.')
    },
    options,
  )
  button('selectArea').addEventListener(
    'click',
    () => {
      const active = operation === 'select'
      select()
      if (!active) operation = 'select'
      button('selectArea').ariaPressed = String(!active)
      hint.textContent = active
        ? msg('Select a yarn to paint.')
        : msg('Click two opposite corners, or drag across the motif. Select again to cancel.')
    },
    options,
  )
  for (const op of ['copy', 'move'] as const)
    button(op + 'Area').addEventListener(
      'click',
      () => {
        operation = op
        hint.textContent =
          msg('Choose the top left destination.') +
          ' ' +
          (op === 'move' ? msg('The old area will use yarn 1.') + ' ' : '') +
          msg('Clear selection cancels.')
      },
      options,
    )
  button('makeStamp').addEventListener(
    'click',
    () =>
      stampTool(chart, brush, (rows) => {
        select()
        stamp = rows
        operation = 'stamp'
        button('clearArea').disabled = false
        hint.textContent = msg(
          'Choose the top left stitch to place the motif. Clear selection cancels.',
        )
      }),
    options,
  )
  button('motifs').addEventListener(
    'click',
    () => {
      void motifs(chart, area, (rows) => {
        select()
        stamp = rows
        operation = 'stamp'
        button('clearArea').disabled = false
        hint.textContent = msg(
          'Choose the top left stitch to place the motif. Clear selection cancels.',
        )
      }).catch(() => {
        hint.textContent = msg('Could not open the motif library.')
      })
    },
    options,
  )
  function place(op: 'stamp' | 'copy' | 'move' | 'tile', p: Point) {
    const region = stamp ? { ...p, w: stamp[0].length, h: stamp.length } : area
    if (!region) return
    if (op !== 'tile' && (p.x + region.w > output.width || p.y + region.h > output.height)) {
      hint.textContent = msg('The motif would not fit. Pick a destination further left or higher.')
      return
    }
    const changes = placement(chart.rows, region, p, op, stamp)
    if (changes.length) {
      editor.beforeEdit()
      for (const edit of changes) paint(edit.x, edit.y, edit.after)
      record(changes)
    }
    select(op === 'tile' ? region : { ...region, ...p })
    hint.textContent = changes.length
      ? msg('Motif applied. Undo restores the previous stitches.')
      : msg('These stitches already match.')
  }
  button('tileArea').addEventListener(
    'click',
    () => {
      if (area) place('tile', area)
    },
    options,
  )
  function pick(p: Point) {
    if (operation === 'select') {
      if (!anchor) {
        anchor = p
        hint.textContent = msg('Now choose the opposite corner.')
      } else {
        select(selection(anchor, p))
        hint.textContent = msg(
          '{0} × {1} selected. Copy or move it, tile the whole design, or repeat strokes at this spacing.',
          area!.w,
          area!.h,
        )
      }
    } else if (operation) place(operation, p)
  }
  dialog.classList.remove('choosing', 'finishing')
  dialog.classList.toggle('painting', direct)
  el('traceName').textContent = name
  el('traceTitle').textContent = direct ? msg('Edit pixels') : msg('Trace a pattern')
  apply.textContent = direct ? msg('Apply edits') : msg('Use pattern')
  apply.disabled = false
  el('traceMarker').hidden = true
  grid.checked = direct
  const expand = button('expandPaint')
  expand.hidden = direct
  expand.ariaPressed = 'false'
  expand.textContent = msg('Enlarge painting')
  function setPainting(large: boolean) {
    if (dialog.classList.contains('painting') === large) return
    dialog.classList.toggle('painting', large)
    if (!large) clearTools()
    expand.ariaPressed = String(large)
    expand.textContent = large ? msg('Show original') : msg('Enlarge painting')
    if (large)
      hint.textContent = msg(
        'Click or drag to paint. Use arrow keys to move, 1–6 to select a yarn and Space to paint.',
      )
  }
  const cursor = el('pixelCursor'),
    position = el('pixelPosition')
  let selected: Point | undefined
  function pointAt(p?: Point) {
    selected = p
    cursor.hidden = !p
    position.textContent = p
      ? msg(
          'Column {0} · Row {1} · Yarn {2}',
          p.x + 1,
          output.height - p.y,
          chart.rows[p.y][p.x] + 1,
        )
      : ''
    if (!p) return
    Object.assign(cursor.style, {
      left: (100 * p.x) / output.width + '%',
      top: (100 * p.y) / output.height + '%',
      width: 100 / output.width + '%',
      height: 100 / output.height + '%',
    })
  }
  function moveTo(p: Point) {
    pointAt(p)
    cursor.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }
  button('pixelFit').addEventListener('click', () => magnify(1), options)
  button('pixelFill').addEventListener(
    'click',
    () => {
      const x = (view.clientWidth - 24) / output.width,
        y = (view.clientHeight - 24) / output.height
      magnify(Math.max(x, y) / Math.min(x, y))
    },
    options,
  )
  output.addEventListener(
    'keydown',
    (e) => {
      if (display.locked || e.ctrlKey || e.altKey || e.metaKey) return
      const { x, y } = selected ?? { x: 0, y: output.height - 1 }
      if (e.key === 'ArrowUp') moveTo({ x, y: Math.max(0, y - 1) })
      else if (e.key === 'ArrowDown') moveTo({ x, y: Math.min(output.height - 1, y + 1) })
      else if (e.key === 'ArrowLeft') moveTo({ x: Math.max(0, x - 1), y })
      else if (e.key === 'ArrowRight') moveTo({ x: Math.min(output.width - 1, x + 1), y })
      else if (e.key === ' ' || e.key === 'Enter') {
        if (operation) pick({ x, y })
        else {
          editor.beforeEdit()
          last = undefined
          stroke = []
          draw({ x, y })
          last = stroke = undefined
        }
        moveTo({ x, y })
      } else if (/^[1-6]$/.test(e.key) && Number(e.key) <= chart.colors.length)
        palette(Number(e.key) - 1)
      else return
      e.preventDefault()
    },
    options,
  )
  output.addEventListener(
    'focus',
    () => {
      if (!display.locked && !selected) moveTo({ x: 0, y: output.height - 1 })
    },
    options,
  )
  output.addEventListener(
    'pointerleave',
    () => {
      if (document.activeElement !== output) pointAt()
    },
    options,
  )
  output.addEventListener('blur', () => pointAt(), options)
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
  function magnify(scale: number) {
    const x = (view.scrollLeft + view.clientWidth / 2) / Math.max(1, view.scrollWidth)
    const y = (view.scrollTop + view.clientHeight / 2) / Math.max(1, view.scrollHeight)
    zoom = Math.max(1, Math.min(64, scale))
    resize()
    view.scrollLeft = x * view.scrollWidth - view.clientWidth / 2
    view.scrollTop = y * view.scrollHeight - view.clientHeight / 2
  }
  button('traceZoom').addEventListener('click', () => magnify(zoom * 2), options)
  button('traceOut').addEventListener('click', () => magnify(zoom / 2), options)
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
      b.append(
        dot,
        display.symbols ? [msg('Blank'), msg('Dot'), msg('Cross'), msg('Fill')][i] : String(i + 1),
      )
      if (display.examples?.[i]) b.dataset.learned = 'yes'
      b.title =
        (display.examples ? msg('Teach example for yarn') + ' ' : msg('Paint with yarn') + ' ') +
        b.textContent
      b.onclick = () => {
        brush = i
        for (const swatch of yarns.querySelectorAll('button[aria-pressed]'))
          swatch.ariaPressed = String(swatch === b)
        picker.value = chart.colors[i]
      }
      yarns.append(b)
    })
    const picker = document.createElement('input')
    picker.type = 'color'
    picker.title = msg('Change all stitches in the selected yarn')
    picker.ariaLabel = picker.title
    picker.value = chart.colors[brush]
    picker.onchange = () => {
      const before = chart.colors[brush]
      if (before === picker.value) return
      if (!display.locked) record({ yarn: brush, before, after: picker.value })
      chart.colors[brush] = picker.value
      palette()
      preview()
    }
    yarns.append(picker)
    if (!display.locked && chart.colors.length < (display.limit ?? 0)) {
      const add = document.createElement('button')
      add.textContent = msg('+ Yarn')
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
    clearTools()
    past.length = future.length = 0
    last = stroke = undefined
    pointAt()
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
    pointAt()
    chart = next
    display = settings
    output.tabIndex = display.locked ? -1 : 0
    output.width = chart.rows[0].length
    output.height = chart.rows.length
    output.hidden = false
    el('traceSize').textContent = output.width + ' × ' + output.height
    preview()
    palette(selected)
    buttons()
    resize()
  }
  function record(changes: Edit) {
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
    select()
    editor.beforeEdit()
    last = stroke = undefined
    if (Array.isArray(edits)) {
      for (const { x, y, before, after } of edits) paint(x, y, reverse ? before : after)
    } else {
      chart.colors[edits.yarn] = reverse ? edits.before : edits.after
      palette(edits.yarn)
      preview()
    }
    ;(reverse ? future : past).push(edits)
    if (selected) pointAt(selected)
    buttons()
  }
  undo.addEventListener('click', () => history(true), options)
  redo.addEventListener('click', () => history(false), options)
  dialog.addEventListener(
    'keydown',
    (e) => {
      // Choose and Knit hide the editor. Changing its history there would
      // leave the visible preview out of sync with the exported stitches.
      if (
        !output.getClientRects().length ||
        !(e.ctrlKey || e.metaKey) ||
        (e.target as HTMLElement).matches('input,select')
      )
        return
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
      for (const target of paintTargets(
        { x, y },
        output.width,
        output.height,
        mirrorX.checked,
        mirrorY.checked,
        linked.checked ? area : undefined,
      )) {
        const before = chart.rows[target.y][target.x]
        if (before === brush) continue
        if (!stroke.length) record(stroke)
        stroke.push({ ...target, before, after: brush })
        paint(target.x, target.y, brush)
      }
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
      pointAt(p)
      if (e.button === 2 || e.altKey) {
        palette(chart.rows[p.y][p.x])
        return
      }
      if (e.button !== 0) return
      if (operation) {
        const start = operation === 'select' && !anchor
        pick(p)
        if (start) output.setPointerCapture(e.pointerId)
        return
      }
      editor.beforeEdit()
      output.setPointerCapture(e.pointerId)
      last = undefined
      stroke = []
      draw(p)
      pointAt(p)
    },
    options,
  )
  output.addEventListener(
    'pointermove',
    (e) => {
      const p = cell(e)
      if (output.hasPointerCapture(e.pointerId)) draw(p)
      if (!display.locked) pointAt(p)
    },
    options,
  )
  output.addEventListener(
    'pointerup',
    (e) => {
      const p = cell(e)
      if (output.hasPointerCapture(e.pointerId)) {
        if (anchor && p && (p.x !== anchor.x || p.y !== anchor.y)) pick(p)
        else draw(p)
      }
      if (!display.locked) pointAt(p)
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
    setPainting,
    options,
    show,
    reset,
    palette,
    correct,
    moveTo,
    get brush() {
      return brush
    },
    beforeEdit: () => {},
  }
  return editor
}

export async function editPixels(
  pattern: Pattern,
  name: string,
  limit: number,
  suggestion?: Point & { yarn: number },
) {
  const editor = stitchEditor(name, true)
  el('traceMessage').textContent = msg(
    'Right-click to pick a yarn. Use arrows to move, 1–6 to choose yarn and Space to paint. Applying edits clears row notes.',
  )
  const chart = { rows: pattern.rows.map((row) => [...row]).reverse(), colors: [...pattern.colors] }
  editor.show(chart, { limit })
  if (suggestion) {
    editor.correct(suggestion.x, suggestion.y, suggestion.yarn)
    editor.moveTo(suggestion)
    el('traceMessage').textContent =
      msg('Preview correction') +
      ' · ' +
      msg('Applying affects every copy. Undo or cancel to keep the original.')
  }
  const result = await editor.result
  if (!result) return
  const rgb = pattern.colors.map((c) => parseInt(c.slice(1), 16))
  if (result.some((row, y) => row.some((c, x) => c !== rgb[pattern.rows[y][x]]))) return result
}
