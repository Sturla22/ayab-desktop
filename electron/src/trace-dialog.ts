import { msg } from './i18n'
import { chartCorners, detectCharts, Region } from './detect'
import { draw } from './fabric'
import { stitchEditor } from './stitch-editor'
import { checkRepeat, Correction, extractRepeat, findRepeat } from './trace-repeat'
import {
  similarCorrections,
  cardPattern,
  cardRows,
  cellAt,
  dimensions,
  fabricSize,
  followFabric,
  Weave,
  snapGrid,
  symbolPalette,
  Chart,
  gridChoices,
  Point,
  project,
  rectangle,
  trace,
  TraceMode,
  validCrop,
} from './trace'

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
  guide = false,
): Promise<number[][] | undefined> {
  const editor = stitchEditor(name)
  const { options } = editor
  const photo = element<HTMLCanvasElement>('tracePhoto')
  const output = element<HTMLCanvasElement>('traceOutput')
  const mode = element<HTMLSelectElement>('traceMode')
  const colors = element<HTMLSelectElement>('traceColors')
  const width = field('traceWidth'),
    height = field('traceHeight'),
    cutoff = field('traceCutoff')
  const grid = field('traceGrid'),
    apply = button('useTrace')
  const fit = button('traceFit'),
    message = element('traceMessage')

  const { width: w, height: h } = image
  const small = w <= bed && h <= 2000
  width.max = String(bed)
  mode.value = small ? 'blocks' : 'art'
  colors.value = small ? '2' : '3'
  cutoff.value = small ? '128' : '145'
  grid.checked = false
  let corners = rectangle(0, 0, w, h)
  let focus: Point[] | undefined
  let chart: Chart
  const across = field('repeatWidth'),
    high = field('repeatHeight')
  const paper = field('tracePaper'),
    curve = field('traceBend'),
    ink = field('traceInk')
  const gaugeX = field('fabricX'),
    gaugeY = field('fabricY')
  const first = field('traceFirst'),
    invert = field('traceInvert')
  const marker = element('traceMarker')
  gaugeX.value = field('gaugeX').value || '28'
  gaugeY.value = field('gaugeY').value || '38'
  paper.checked = ink.checked = invert.checked = false
  curve.value = '0'
  first.value = '1'
  let trim = false,
    learning = false,
    learned = false,
    repeats = false
  let examples: Point[] = []
  let baseline: number[][] = []
  let uncertain: Correction[] = []
  let issues: Correction[] = []
  let issue = 0
  let snapped: Point[] | undefined
  let tile: number[][] | undefined
  let sourceRow = (y: number) => y
  const bend = () => (mode.value === 'fabric' ? 0 : curve.valueAsNumber / 100)
  const gaugeRatio = () => gaugeY.valueAsNumber / gaugeX.valueAsNumber
  const gaugeValid = () => gaugeX.validity.valid && gaugeY.validity.valid
  const dialog = element('trace')
  const regionList = element<HTMLSelectElement>('regionList')
  let regions: Region[] | undefined
  let weave: Weave | undefined
  const choosing = () => dialog.classList.contains('choosing')
  const activeIssue = () => issues[issue]
  function tools() {
    const symbols = mode.value === 'symbols',
      card = mode.value === 'card',
      fabric = mode.value === 'fabric'
    element('traceAdjustBar').hidden = repeats || !!activeIssue()
    element('traceRepeatBar').hidden = !repeats || !!activeIssue()
    element('traceReview').hidden = !activeIssue()
    button('traceAdjust').ariaPressed = String(!repeats)
    button('traceRepeats').ariaPressed = String(repeats)
    button('traceAdjust').disabled = !!tile
    button('traceRepeats').disabled = learning || apply.disabled
    button('expandPaint').disabled = learning || apply.disabled || !!activeIssue() || !!tile
    button('chooseStage').disabled = learning || !!activeIssue() || !!tile
    button('correctStage').disabled = button('expandPaint').disabled
    button('knitStage').disabled = apply.disabled || !!activeIssue()
    button('similar').hidden = card || learning || !!tile || apply.disabled
    button('traceLearn').hidden = card
    button('traceSuggest').hidden = !learning
    button('traceUncertain').hidden = learning || !uncertain.length || apply.disabled
    button('traceUncertain').textContent = msg('Review') + ' ' + uncertain.length
    button('traceLearn').disabled = apply.disabled && !learning
    button('traceLearn').textContent = learning
      ? msg('Cancel key')
      : learned
        ? msg('Reset key')
        : msg('Learn key')
    button('traceClassify').hidden = !learning
    button('traceClassify').disabled = !learning || !chart.colors.every((_, i) => examples[i])
    element('traceInkLabel').hidden = symbols || card || fabric || colors.value !== '2'
    element('traceCutoffLabel').hidden =
      fabric || (!card && !symbols && (colors.value !== '2' || ink.checked))
    element('tracePaperLabel').hidden = fabric
    element('traceBendLabel').hidden = fabric || learning
    element('bendValue').textContent = curve.value + '%'
    button('followFabric').ariaPressed = String(!!weave)
    button('followFabric').disabled = apply.disabled
    element('traceGauge').hidden = !fabric || learning
    element('traceInvertLabel').hidden =
      element('traceFirstLabel').hidden =
      button('traceTrim').hidden =
        !card
    button('traceTrim').textContent = trim ? msg('Restore joins') : msg('Trim joins')
    button('snapGrid').hidden = card || fabric || learning
    button('snapGrid').textContent = snapped ? msg('Revert snap') : msg('Snap to grid')
    button('snapGrid').disabled = apply.disabled
    button('findGrid').textContent = card
      ? msg('Count rows')
      : fabric
        ? msg('Find stitches')
        : msg('Find grid')
    colors.disabled = card || !!tile
    for (const el of [
      mode,
      width,
      height,
      cutoff,
      button('findGrid'),
      button('traceReset'),
      across,
      high,
      button('detectRepeat'),
      button('checkRepeat'),
    ])
      el.disabled = !!tile
    button('extractRepeat').textContent = tile ? msg('Restore chart') : msg('Extract tile')
    apply.textContent = tile ? msg('Use tile') : msg('Use pattern')
    element('traceHint').textContent = learning
      ? msg(
          'Select a yarn, then click a matching cell in the original chart. Include a blank if it represents a yarn.',
        )
      : card
        ? msg(
            'Crop to the active columns, excluding side holes. Count the rows before trimming pairs of solid joining rows.',
          )
        : fabric
          ? msg(
              'Crop a flat section. Check the texture estimate against your gauge. Folds can hide stitches.',
            )
          : msg(
              'Drag a box around a motif. Move the corners to its outer edges. Retracing resets edits.',
            )
  }
  const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)
  function proportions() {
    weave = undefined
    const [cw, ch] = dimensions(corners)
    const ratio = (ch / cw) * (mode.value === 'fabric' && gaugeValid() ? gaugeRatio() : 1)
    height.value = String(clamp(Math.round(width.valueAsNumber * ratio), 1, 2000))
  }
  function full() {
    weave = undefined
    trim = false
    first.value = '1'
    curve.value = '0'
    corners = rectangle(0, 0, w, h)
    focus = undefined
    if (mode.value === 'card') {
      width.value = '24'
      height.value = '60'
    } else {
      width.value = String(small ? w : Math.min(w, 80))
      proportions()
    }
  }
  function layout() {
    const xs = (focus ?? rectangle(0, 0, w, h)).map((p) => p.x)
    const ys = (focus ?? rectangle(0, 0, w, h)).map((p) => p.y)
    const left = Math.min(...xs),
      right = Math.max(...xs),
      top = Math.min(...ys),
      bottom = Math.max(...ys)
    const padding = focus ? Math.min(48, photo.height * 0.1) : 16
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
    if (choosing()) {
      c.font = 'bold 17px DM'
      c.textAlign = 'center'
      regions?.forEach((r, i) => {
        const left = x + r.x * ratio,
          top = y + r.y * ratio
        c.lineWidth = 4
        c.strokeStyle = 'white'
        c.strokeRect(left, top, r.w * ratio, r.h * ratio)
        c.lineWidth = 2
        c.strokeStyle = '#006d63'
        c.strokeRect(left, top, r.w * ratio, r.h * ratio)
        c.fillStyle = '#006d63'
        c.fillRect(left, top, 28, 26)
        c.fillStyle = 'white'
        c.fillText(String(i + 1), left + 14, top + 19)
      })
      return
    }
    const polygon = new Path2D()
    const screen = (p: Point) => ({ x: p.x * ratio + x, y: p.y * ratio + y })
    const points = corners.map(screen)
    const map = project(points, bend(), weave)
    function path(shape: Path2D, v: number, reverse = false) {
      const n = bend() || weave ? 32 : 1
      for (let i = 0; i <= n; i++) {
        const p = map(reverse ? 1 - i / n : i / n, v)
        shape.lineTo(p.x, p.y)
      }
    }
    if (validCrop(corners)) {
      path(polygon, 0)
      path(polygon, 1, true)
    } else points.forEach((p) => polygon.lineTo(p.x, p.y))
    polygon.closePath()
    const shade = new Path2D(polygon)
    shade.rect(0, 0, photo.width, photo.height)
    c.fillStyle = '#13283375'
    c.fill(shade, 'evenodd')
    if (grid.checked && validCrop(corners) && width.validity.valid && height.validity.valid) {
      c.beginPath()
      const line = (a: Point, b: Point) => {
        c.moveTo(a.x, a.y)
        c.lineTo(b.x, b.y)
      }
      const cols = width.valueAsNumber,
        rows = height.valueAsNumber
      const vertical = weave ? Math.min(64, rows) : 1
      for (let i = 1; i < cols; i++)
        for (let j = 0; j < vertical; j++)
          line(map(i / cols, j / vertical), map(i / cols, (j + 1) / vertical))
      for (let i = 1; i < rows; i++) {
        const steps = bend() || weave ? 24 : 1
        for (let j = 0; j < steps; j++)
          line(map(j / steps, i / rows), map((j + 1) / steps, i / rows))
      }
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
      c.arc(p.x, p.y, 10, 0, 2 * Math.PI)
      c.fillStyle = 'white'
      c.fill()
      c.strokeStyle = '#006d63'
      c.lineWidth = 2.5
      c.stroke()
    }
    function highlight(x: number, y: number, color: string) {
      const cell = new Path2D()
      for (const p of rectangle(x, y, 1, 1)) {
        const pt = map(p.x / width.valueAsNumber, p.y / height.valueAsNumber)
        cell.lineTo(pt.x, pt.y)
      }
      cell.closePath()
      c.lineWidth = 4
      c.strokeStyle = '#182c39'
      c.stroke(cell)
      c.lineWidth = 2
      c.strokeStyle = color
      c.stroke(cell)
    }
    if (learning) examples.forEach((p, i) => highlight(p.x, p.y, chart.colors[i]))
    const selected = activeIssue()
    if (selected) {
      if (repeats) {
        const dx = across.valueAsNumber,
          dy = high.valueAsNumber
        let shown = 0
        for (let y = selected.y % dy; y < output.height && shown < 8; y += dy)
          for (let x = selected.x % dx; x < output.width && shown < 8; x += dx) {
            if (chart.rows[y][x] === selected.yarn) {
              highlight(x, sourceRow(y), '#63f4d1')
              shown++
            }
          }
      } else examples.forEach((p) => highlight(p.x, p.y, '#63f4d1'))
      highlight(selected.x, sourceRow(selected.y), '#ffac23')
    }
    fit.textContent = focus ? msg('Show page') : msg('Zoom to crop')
  }
  function resize() {
    if (!photo.parentElement!.clientWidth) return
    photo.width = photo.parentElement!.clientWidth
    photo.height = photo.parentElement!.clientHeight
    drawSource()
  }
  function showChart(brush = editor.brush) {
    editor.show(
      chart,
      {
        locked: learning || !!tile,
        examples: learning ? examples : undefined,
        symbols: mode.value === 'symbols' && colors.value === '4' && !learning && !learned,
        limit: ['blocks', 'fabric', 'art'].includes(mode.value) ? Number(colors.value) : 0,
      },
      brush,
    )
    resize()
  }
  function stopReview() {
    issues = []
    issue = 0
    marker.hidden = true
  }
  function update(note = '', keepSnap = false) {
    if (!keepSnap) snapped = undefined
    if (mode.value !== 'fabric') weave = undefined
    stopReview()
    learning = learned = false
    examples = []
    repeats = false
    tile = undefined
    sourceRow = (y) => y
    const symbols = mode.value === 'symbols'
    const custom = symbols && !['2', '4'].includes(colors.value)
    element('inkValue').textContent = cutoff.value
    drawSource()
    apply.disabled = true
    tools()
    editor.reset()
    if (!validCrop(corners)) {
      message.textContent = msg('Move the corners apart so the four sides do not cross.')
      return
    }
    if (!width.validity.valid || !height.validity.valid) {
      message.textContent = msg('Choose 2–{0} stitches and 1–2,000 rows.', bed)
      return
    }
    const cols = width.valueAsNumber
    if (mode.value === 'fabric' && !gaugeValid()) {
      message.textContent = msg('Enter a positive stitch and row gauge.')
      return
    }
    uncertain = []
    chart = readChart(undefined, uncertain)
    if (mode.value === 'card') {
      const card = cardPattern(chart.rows, trim, first.valueAsNumber || 1)
      first.max = String(card.rows.length)
      if (!first.validity.valid) {
        message.textContent = msg('Choose a first row within the card.')
        return
      }
      sourceRow = card.sourceRow
      chart.rows = card.rows
    }
    baseline = chart.rows.map((r) => r.slice())
    across.max = across.value = String(cols)
    high.max = high.value = String(chart.rows.length)
    if (custom) {
      startLearning()
      return
    }
    apply.disabled = false
    tools()
    showChart(Math.min(1, chart.colors.length - 1))
    message.textContent =
      note ||
      (symbols
        ? msg(
            'Check the symbols against the printed key. Select a yarn to change its color or paint cells.',
          )
        : msg(
            'Choose a yarn and paint to correct stitches. Adjusting the crop or settings resets edits.',
          ))
  }
  function readChart(templates?: Point[], flagged?: Correction[], suggest?: Point[]) {
    return trace(
      image,
      corners,
      width.valueAsNumber,
      height.valueAsNumber,
      mode.value as TraceMode,
      Number(colors.value),
      cutoff.valueAsNumber,
      {
        bend: bend(),
        weave,
        normalize: paper.checked && mode.value !== 'fabric',
        invert: invert.checked,
        colorInk: ink.checked && ['art', 'blocks'].includes(mode.value),
        templates,
        suggest,
        onAmbiguous: flagged
          ? (x, y, yarn) => {
              if (flagged.length < 500) flagged.push({ x, y, yarn })
            }
          : undefined,
      },
    )
  }

  function on(id: string, action: () => void) {
    button(id).addEventListener('click', action, options)
  }
  function startLearning() {
    learning = true
    learned = false
    examples = []
    if (chart.colors.length !== Number(colors.value))
      chart.colors = symbolPalette.slice(0, Number(colors.value))
    // Use the binary preview until the whole key is available.
    chart.rows = chart.rows.map((row) => row.map((id) => Number(id !== 0)))
    grid.checked = true
    apply.disabled = true
    editor.reset()
    tools()
    showChart(0)
    message.textContent = msg(
      'Click an example for yarn 1 on the original. The preview stays binary until you apply the key.',
    )
  }
  function teach(p: Point) {
    const cell = cellAt(corners, bend(), width.valueAsNumber, height.valueAsNumber, p, weave)
    if (!cell) return
    const brush = editor.brush
    if (examples.some((v, i) => i !== brush && v.x === cell.x && v.y === cell.y)) {
      message.textContent = msg('That cell already represents another yarn.')
      return
    }
    examples[brush] = cell
    const next = chart.colors.findIndex((_, i) => !examples[i])
    message.textContent =
      next < 0
        ? msg('Key ready. Apply it to classify every cell.')
        : msg('Click an example for yarn {0} on the original.', next + 1)
    tools()
    editor.palette(next >= 0 ? next : brush)
    drawSource()
  }
  on('traceLearn', () => {
    if (learning || learned) {
      if (mode.value === 'symbols' && !['2', '4'].includes(colors.value)) colors.value = '4'
      update()
    } else startLearning()
  })
  on('traceSuggest', () => {
    const points: Point[] = []
    const auto = readChart(undefined, undefined, points)
    if (chart.colors.some((_, i) => !points[i])) {
      message.textContent = msg(
        'Too few distinct samples. Choose examples by hand or reduce the yarn count.',
      )
      return
    }
    examples = points
    if (mode.value !== 'symbols') chart.colors = auto.colors
    tools()
    showChart(0)
    message.textContent = msg(
      'Check the outlined samples. Choose a yarn and click a different example, or apply the key.',
    )
  })
  on('similar', () => {
    stopReview()
    issues = similarCorrections(
      image,
      corners,
      baseline,
      chart.rows,
      mode.value === 'symbols',
      cutoff.valueAsNumber,
      bend(),
      weave,
    )
    if (!issues.length) {
      message.textContent = msg('Paint a correction first. No matching stitches found.')
      return
    }
    review()
  })
  on('traceUncertain', () => {
    issues = uncertain.filter((p) => chart.rows[p.y][p.x] !== p.yarn)
    uncertain = []
    issue = 0
    review()
  })
  on('traceClassify', () => {
    uncertain = []
    const mapped = readChart(examples, uncertain)
    if (examples.some(({ x, y }, i) => mapped.rows[y][x] !== i)) {
      message.textContent = msg(
        'Two examples look identical. Pick clearer cells or adjust the threshold and teach again.',
      )
      return
    }
    chart.rows = mapped.rows
    baseline = chart.rows.map((r) => r.slice())
    if (mode.value !== 'symbols') chart.colors = mapped.colors
    learning = false
    learned = true
    apply.disabled = false
    tools()
    showChart()
    message.textContent = msg('Key applied. Check unusual marks and paint any corrections.')
    if (uncertain.length) {
      issues = uncertain
      uncertain = []
      issue = 0
      review()
    }
  })
  on('snapGrid', () => {
    const restoring = !!snapped
    if (snapped) {
      corners = snapped
      snapped = undefined
    } else {
      snapped = corners
      corners = snapGrid(image, corners, width.valueAsNumber, height.valueAsNumber, bend())
    }
    grid.checked = true
    update(
      restoring
        ? msg('Original crop restored.')
        : msg('Check the grid overlay. Revert snap restores the previous crop.'),
      true,
    )
  })
  on('followFabric', () => {
    if (weave) {
      weave = undefined
      update(msg('Straight grid restored.'))
      return
    }
    weave = followFabric(image, corners, width.valueAsNumber, height.valueAsNumber)
    if (!weave) {
      message.textContent = msg(
        'No stable loop texture found. Try a smaller flat section and check the stitch count.',
      )
      return
    }
    grid.checked = true
    update(
      msg(
        'Grid follows the fabric texture. Check the curves against the photo. Press Follow stitches again to undo.',
      ),
    )
  })
  on('fitGauge', () => {
    if (validCrop(corners) && width.validity.valid && gaugeValid()) {
      proportions()
      update(msg('Rows fitted to the crop and gauge.'))
    }
  })
  on('traceTrim', () => {
    trim = !trim
    first.value = '1'
    update(
      trim
        ? msg('Removed pairs of fully punched rows where present. Check the new row count.')
        : msg('Joining rows restored.'),
    )
  })
  for (const el of [curve, paper, ink, invert, first, gaugeX, gaugeY])
    el.addEventListener('input', () => update(), options)
  function repeatTab(open: boolean) {
    stopReview()
    repeats = open
    tools()
    drawSource()
    message.textContent = open
      ? msg(
          'Find a repeat or set its size. Check stitches compares corresponding cells across copies.',
        )
      : msg('Choose a yarn to paint corrections.')
  }
  on('traceAdjust', () => repeatTab(false))
  on('traceRepeats', () => repeatTab(true))
  on('detectRepeat', () => {
    const [x, y] = findRepeat(chart.rows)
    across.value = String(x)
    high.value = String(y)
    message.textContent =
      x === output.width && y === output.height
        ? msg('No smaller repeat found. Enter a known repeat size to check it.')
        : msg(
            'Suggested {0} × {1} tile. Check for intentional differences before extracting.',
            x,
            y,
          )
  })
  function validRepeat() {
    if (!across.validity.valid || !high.validity.valid) {
      message.textContent = msg('Choose a repeat size inside the chart.')
      return false
    }
    if (across.valueAsNumber === output.width && high.valueAsNumber === output.height) {
      message.textContent = msg('Find a repeat or enter a smaller width or height.')
      return false
    }
    return true
  }
  function review() {
    const point = activeIssue()
    tools()
    drawSource()
    marker.hidden = !point
    if (!point) {
      message.textContent = msg('Review complete. Choose a yarn to paint any further corrections.')
      return
    }
    const { x, y, yarn } = point
    element('reviewCount').textContent = msg('{0} of {1}', issue + 1, issues.length)
    element('reviewPosition').textContent = msg(
      'Column {0} · Row {1} · Yarn {2} → {3}',
      x + 1,
      output.height - y,
      chart.rows[y][x] + 1,
      yarn + 1,
    )
    Object.assign(marker.style, {
      left: (100 * x) / output.width + '%',
      top: (100 * y) / output.height + '%',
      width: 100 / output.width + '%',
      height: 100 / output.height + '%',
    })
    marker.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    message.textContent = repeats
      ? msg(
          'Matching stitches are outlined in green. Accept yarn {0} or keep this stitch.',
          yarn + 1,
        )
      : msg(
          'Check the highlighted stitch against the original. Accept yarn {0} or keep the current yarn.',
          yarn + 1,
        )
  }
  on('checkRepeat', () => {
    if (!validRepeat()) return
    stopReview()
    issues = checkRepeat(chart.rows, across.valueAsNumber, high.valueAsNumber)
    if (!issues.length) {
      message.textContent = msg(
        'No clear outliers. At least three copies with a strong majority are needed.',
      )
      return
    }
    review()
  })
  on('traceAccept', () => {
    const { x, y, yarn } = activeIssue()
    editor.correct(x, y, yarn)
    issue++
    review()
  })
  on('traceKeep', () => {
    issue++
    review()
  })
  on('traceDone', () => repeatTab(repeats))
  on('extractRepeat', () => {
    if (tile) {
      chart.rows = tile
      tile = undefined
      message.textContent = msg('Full chart restored.')
    } else {
      if (!validRepeat()) return
      tile = chart.rows
      chart.rows = extractRepeat(tile, across.valueAsNumber, high.valueAsNumber)
      message.textContent = msg(
        'Previewing the lower-left tile. Restore chart to edit, or use this tile as your pattern.',
      )
    }
    tools()
    showChart()
  })
  function pointer(e: PointerEvent) {
    const { ratio, x, y } = layout()
    const box = photo.getBoundingClientRect()
    return {
      x: clamp((e.clientX - box.left - x) / ratio, 0, w),
      y: clamp((e.clientY - box.top - y) / ratio, 0, h),
    }
  }
  let anchor: Point | undefined,
    dragged = false,
    corner = -1
  let handle: Point
  photo.addEventListener(
    'pointerdown',
    (e) => {
      if (e.button !== 0) return
      if (choosing()) {
        const { x, y } = pointer(e)
        const index = regions!.findIndex(
          (r) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h,
        )
        if (index >= 0) chooseRegion(index)
        return
      }
      if (tile) return
      if (learning) {
        teach(pointer(e))
        return
      }
      dragged = false
      anchor = pointer(e)
      const ratio = layout().ratio
      corner = -1
      let nearest = 22
      corners.forEach((pt, i) => {
        const d = distance(pt, anchor!) * ratio
        if (d < nearest) {
          corner = i
          nearest = d
        }
      })
      handle = corners[corner]
      photo.setPointerCapture(e.pointerId)
    },
    options,
  )
  function drag(e: PointerEvent) {
    if (!anchor) return
    const p = pointer(e)
    // A single screen pixel can span several source pixels on a full book page.
    if (!dragged && distance(p, anchor) * layout().ratio < (corner < 0 ? 2 : 0.25)) return
    dragged = true
    weave = undefined
    // Keep the user's grab offset so a wide handle never pulls the corner off its line.
    if (corner >= 0)
      corners[corner] = {
        x: clamp(handle.x + p.x - anchor.x, 0, w),
        y: clamp(handle.y + p.y - anchor.y, 0, h),
      }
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
      if (!dragged) return
      if (['art', 'fabric'].includes(mode.value) && validCrop(corners) && width.validity.valid)
        proportions()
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
  editor.beforeEdit = () => {
    if (activeIssue()) repeatTab(repeats)
  }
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
  grid.addEventListener('change', drawSource, options)
  mode.addEventListener(
    'change',
    () => {
      first.value = '1'
      trim = false
      curve.value = '0'
      paper.checked = ink.checked = invert.checked = false
      if (mode.value === 'symbols') colors.value = '4'
      else if (mode.value === 'blocks') colors.value = '2'
      else if (mode.value === 'card') {
        colors.value = '2'
        width.value = '24'
        height.value = '60'
      } else if (mode.value === 'fabric' && validCrop(corners) && width.validity.valid)
        proportions()
      cutoff.value = mode.value === 'blocks' ? '155' : '145'
      grid.checked = mode.value !== 'art'
      update()
    },
    options,
  )
  width.addEventListener(
    'input',
    () => {
      if (['art', 'fabric'].includes(mode.value) && width.validity.valid && validCrop(corners))
        proportions()
      update()
    },
    options,
  )
  height.addEventListener(
    'input',
    () => {
      weave = undefined
    },
    options,
  )
  for (const el of [height, cutoff, colors]) el.addEventListener('input', () => update(), options)
  function findGrid() {
    if (!validCrop(corners)) return
    const fabric = mode.value === 'fabric',
      card = mode.value === 'card'
    if ((card && !width.validity.valid) || (fabric && !gaugeValid())) return
    const choices = fabric || card ? [] : gridChoices(image, corners, bed, bend())
    const [cols, rows] = fabric
      ? fabricSize(image, corners, bed, gaugeRatio())
      : card
        ? [
            width.valueAsNumber,
            cardRows(image, corners, width.valueAsNumber, bend(), invert.checked),
          ]
        : (choices[0] ?? [])
    if (!cols || !rows) {
      message.textContent = fabric
        ? msg('No regular knit texture found. Enter the width and use Fit rows.')
        : card
          ? msg('No clear hole spacing. Crop to the active columns and enter the row count.')
          : msg(
              'No clear grid. Tighten the crop to the outside edges or enter the stitch and row counts.',
            )
      return
    }
    if (mode.value === 'art') {
      mode.value = 'blocks'
      colors.value = '2'
      cutoff.value = '155'
    }
    first.value = '1'
    weave = undefined
    width.value = String(cols)
    height.value = String(rows)
    grid.checked = true
    update(
      msg(
        'Estimated {0} stitches by {1} rows. {2}',
        cols,
        rows,
        choices.length > 1
          ? msg(
              'Nearby crops also suggest {0}. Check the overlay.',
              choices
                .slice(1)
                .map((size) => size.join(' × '))
                .join(' ' + msg('or') + ' '),
            )
          : msg('Check the grid against the original.'),
      ),
    )
    return true
  }
  on('findGrid', findGrid)
  function stage(name: 'choose' | 'adjust' | 'correct' | 'knit') {
    editor.setPainting(name === 'correct')
    for (const id of ['choose', 'adjust', 'correct', 'knit'])
      button(id + 'Stage').ariaCurrent = id === name ? 'step' : null
    dialog.classList.toggle('choosing', name === 'choose')
    dialog.classList.toggle('finishing', name === 'knit')
    if (name === 'choose') {
      focus = undefined
      regions ??= detectCharts(image)
      regionList.replaceChildren(
        new Option(regions.length ? msg('Select a chart…') : msg('No charts found'), ''),
      )
      regions.forEach((r, i) =>
        regionList.add(
          new Option(msg('Chart') + ' ' + (i + 1) + ' · ' + r.w + ' × ' + r.h + ' px', String(i)),
        ),
      )
      regionList.disabled = !regions.length
      message.textContent = regions.length
        ? msg(
            'Select a numbered region or crop by hand. Choosing a new region replaces your edits.',
          )
        : msg('Choose Crop by hand to trace a photograph or a single design.')
      resize()
    }
    if (name === 'adjust') {
      message.textContent = msg(
        'Check the grid against the original. Adjust the corners or counts before correcting stitches.',
      )
      resize()
    }
    if (name === 'knit') {
      const sample = element<HTMLCanvasElement>('knitSample')
      const w = output.width,
        h = output.height
      const used = new Set<number>()
      chart.rows.forEach((row) => row.forEach((id) => used.add(id)))
      const palette = element('knitPalette')
      palette.replaceChildren()
      for (const id of [...used].sort((a, b) => a - b)) {
        const yarn = document.createElement('span')
        yarn.style.setProperty('--yarn', chart.colors[id])
        yarn.textContent = msg('Yarn {0} · {1}', id + 1, chart.colors[id])
        palette.append(yarn)
      }
      element('knitSummary').textContent = msg(
        '{0} stitches × {1} rows · {2} yarns',
        w,
        h,
        used.size,
      )
      draw(
        sample,
        { width: w, height: h, rows: [...chart.rows].reverse(), colors: chart.colors },
        true,
        Math.min(1100 / w, 850 / h),
      )
      message.textContent = msg(
        'Check the colors and orientation. This preview does not start a machine.',
      )
    }
  }
  function chooseRegion(index: number) {
    const r = regions![index]
    corners = chartCorners(image, r)
    curve.value = '0'
    paper.checked = ink.checked = false
    mode.value = 'blocks'
    cutoff.value = '155'
    colors.value = '2'
    width.value = String(Math.min(bed, 80, r.w))
    proportions()
    stage('adjust')
    update()
    if (findGrid()) {
      button('snapGrid').click()
      message.textContent = msg(
        'Estimated {0} × {1}. Check the grid against the photo. Revert snap restores the crop.',
        width.value,
        height.value,
      )
    }
    focus = [...corners]
    drawSource()
  }
  regionList.addEventListener(
    'change',
    () => {
      if (regionList.value) chooseRegion(Number(regionList.value))
    },
    options,
  )
  on('chooseStage', () => stage('choose'))
  on('manualCrop', () => stage('adjust'))
  on('adjustStage', () => stage('adjust'))
  on('correctStage', () => stage('correct'))
  on('backToEdit', () => stage(tile ? 'adjust' : 'correct'))
  on('knitStage', () => stage('knit'))
  on('expandPaint', () => stage(dialog.classList.contains('painting') ? 'adjust' : 'correct'))
  full()
  const observer = new ResizeObserver(resize)
  observer.observe(photo.parentElement!)
  update()
  stage(guide && !small ? 'choose' : 'adjust')
  return editor.result.finally(() => {
    observer.disconnect()
    element<HTMLCanvasElement>('knitSample').width = 1
    photo.width = 1
  })
}
