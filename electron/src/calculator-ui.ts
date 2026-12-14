import { maxProjectBytes, type Work } from './garment'
import { msg } from './i18n'
import {
  createElement,
  Ruler,
  Scaling,
  Repeat,
  Shirt,
  Scissors,
  Spool,
  Clock,
  CircleDot,
  Spline,
} from 'lucide'
import { draw } from './fabric'
import { passAt, type Job, type Pattern } from './pattern'
import { type Project, type Section } from './project'
import {
  mitten,
  centered,
  convert,
  fabricArea,
  fitOptions,
  holes,
  needles,
  panelProject,
  pickups,
  sectionWork,
  shapingEdges,
  swatch,
  taper,
  transfers,
  wedge,
  tileChart,
  workload,
  yarnBudget,
  type Gauge,
} from './calculations'

// Inventory is shared between projects on this computer. Loading stock only
// copies the measurements into the worksheet. Knitting never debits a cone.
function coneList(container: HTMLElement, fields: HTMLInputElement[], refresh: () => void) {
  const details = element('details')
  details.className = 'calcFull'
  const label = element('summary', msg('My cones'))
  const name = element('input')
  name.type = 'text'
  name.maxLength = 60
  name.placeholder = msg('Name this cone')
  name.ariaLabel = msg('Cone name')
  const list = element('select')
  list.ariaLabel = msg('Saved cones')
  let confirmingRemoval = false
  const save = element('button', msg('Save cone')),
    remove = element('button', msg('Remove'))
  const status = element('small')
  const key = 'ayabCones'
  const read = () => new Map<string, string[]>(JSON.parse(localStorage.getItem(key) ?? '[]'))
  function show() {
    const items = read()
    list.replaceChildren(
      new Option(msg('Load a cone…'), ''),
      ...Array.from(items.keys(), (k) => new Option(k, k)),
    )
    confirmingRemoval = false
    remove.textContent = msg('Remove')
    remove.disabled = true
    name.value = ''
  }
  details.ontoggle = () => {
    if (details.open) show()
  }
  list.onchange = () => {
    confirmingRemoval = false
    remove.textContent = msg('Remove')
    const data = read().get(list.value)
    if (data) fields.forEach((v, i) => (v.value = data[i]))
    remove.disabled = !data
    name.value = list.value
    status.textContent = ''
    refresh()
  }
  function change(drop: boolean) {
    const id = name.value.trim()
    if (
      !id ||
      fields.some((el) => !el.validity.valid) ||
      Number(fields[1].value) < Number(fields[2].value)
    ) {
      status.textContent = msg('Check the name, length and weights.')
      return
    }
    const items = read()
    if (drop) items.delete(id)
    else if (items.has(id) && list.value !== id) {
      status.textContent = msg('Name already used. Load that cone to update it.')
      return
    } else
      items.set(
        id,
        fields.map((f) => f.value),
      )
    try {
      localStorage.setItem(key, JSON.stringify([...items]))
      show()
      status.textContent = drop
        ? msg('Removed from this computer.')
        : msg('Saved on this computer.')
    } catch {
      status.textContent = msg('Unable to save the cone.')
    }
  }
  name.oninput = () => (remove.disabled = name.value !== list.value || !list.value)
  save.onclick = () => change(false)
  remove.onclick = () => {
    if (!confirmingRemoval) {
      confirmingRemoval = true
      remove.textContent = msg('Confirm removal')
    } else {
      change(true)
      confirmingRemoval = false
      remove.textContent = msg('Remove')
    }
  }
  details.append(label, list, name, save, remove, status)
  container.append(details)
}

function element<K extends keyof HTMLElementTagNameMap>(tag: K, text = '') {
  const e = document.createElement(tag)
  e.textContent = text
  return e
}
export function downloadProject(p: Work) {
  download(p.title + '.ayab.json', JSON.stringify(p), 'application/json')
}
function download(name: string, contents: string, type: string) {
  const a = element('a')
  const blob = new Blob([contents], { type })
  if (type === 'application/json' && blob.size > maxProjectBytes)
    throw Error(msg('Project is too large.'))
  a.href = URL.createObjectURL(blob)
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 30000)
}
function saveSheet(title: string, description: HTMLElement, body: HTMLElement) {
  // Construct a separate, offline document so the preview stays on screen.
  const doc = document.implementation.createHTMLDocument()
  const copy = doc.importNode(body, true)
  copy.querySelectorAll('canvas').forEach((c, i) => {
    const image = doc.createElement('img')
    image.src = body.querySelectorAll('canvas')[i].toDataURL()
    c.replaceWith(image)
  })
  copy.querySelectorAll('button').forEach((b) => b.remove())
  const heading = element('h1', title)
  const page =
    '<!doctype html><meta charset="utf-8"><title>' +
    msg('AYAB worksheet') +
    '</title><style>body{max-width:52rem;margin:2rem auto;font:17px/1.45 sans-serif}img{display:block;max-width:95%;max-height:18rem;margin:auto}table{width:100%;border-collapse:collapse}th,td{padding:6px;border-bottom:1px solid #999;text-align:left}tr{break-inside:avoid}tbody td:first-child:before{content:"□  "}p{overflow-wrap:anywhere}h1{font-size:22px}</style>' +
    heading.outerHTML +
    description.outerHTML +
    copy.outerHTML
  download('AYAB worksheet.html', page, 'text/html')
}

export function calculators(
  project: Project,
  pattern: Pattern,
  job: Job,
  index: number,
  finished: boolean,
  openGuide: () => void,
  apply: (p: Project | null, g: Gauge) => void,
) {
  const dialog = document.querySelector<HTMLDialogElement>('#calculators')!
  const nav = element('nav'),
    inputs = element('div'),
    output = element('div'),
    controls = element('div')
  const heading = element('h2'),
    summary = element('div'),
    unit = element('select')
  unit.ariaLabel = msg('Measurement unit')
  unit.add(new Option(msg('Centimeters'), 'cm'))
  unit.add(new Option(msg('Inches'), 'in'))
  const action = element('button'),
    save = element('button', msg('Save worksheet')),
    close = element('button', msg('Close'))
  action.className = 'primary'
  action.id = 'calcApply'
  close.onclick = () => dialog.close()
  const guide = element('button', msg('Guide'))
  guide.onclick = openGuide
  guide.title = msg('Help with this calculator (F1)')
  const top = element('div'),
    main = element('div'),
    bottom = element('div')
  top.className = 'calcTop'
  top.append(
    element('h2', msg('Calculators')),
    element('span', msg('{0} · {1} needles', project.title, job.bed)),
    unit,
    guide,
    close,
  )
  bottom.className = 'calcBottom'
  const exportPanel = element('button', msg('Save panel'))
  exportPanel.id = 'savePanel'
  bottom.append(summary, save, exportPanel, action)
  main.className = 'calcBody'
  output.id = 'calcResult'
  output.setAttribute('aria-live', 'polite')
  controls.className = 'calcControls'
  const fields = element('div')
  controls.append(heading, fields, inputs)
  main.append(nav, controls, output)
  dialog.replaceChildren(top, main, bottom)
  dialog.onclose = () => {
    dialog.replaceChildren()
    dialog.onclose = null
  }
  const tools = [
    ['Fit pattern', Scaling, fit],
    ['Swatch gauge', Ruler, measure],
    ['Convert pattern', Repeat, conversion],
    ['Shape a piece', Scissors, shape],
    ['Garments', Shirt, garment],
    ['Yarn & cones', Spool, yarn],
    ['Knitting time', Clock, time],
    ['Bands & buttons', CircleDot, band],
    ['Neck & arms', Spline, neck],
  ] as const
  let current = 0,
    scale = 1,
    fitIndex = 0,
    selectedPart = 0
  const format = (n: number) => Number(n.toFixed(2)).toString()
  const length = (cm: number) => format(cm / scale) + ' ' + unit.value
  const values = new Map<string, HTMLInputElement | HTMLSelectElement>()
  const emptyGauge = !project.gauge[0] || !project.gauge[1]
  const gaugeNote = element('p')
  const initial: Gauge = emptyGauge
    ? job.machine === 2
      ? [14, 18]
      : [28, 36]
    : [project.gauge[0]!, project.gauge[1]!]
  const activeWidth = job.right - job.left + 1
  const tile = pattern.rows[0].length
  const jobSection = [{ width: activeWidth, through: job.end - project.settings.start + 1 }]
  function num(
    id: string,
    label: string,
    initial: number,
    kind: 'count' | 'length' | 'gauge' | 'decimal' = 'count',
    min = 1,
    max = 2000,
    container = inputs,
  ) {
    const l = element('label', label)
    const v = element('input')
    v.type = 'number'
    v.id = 'calc-' + id
    v.dataset.kind = kind
    v.min = String(min)
    v.max = String(max)
    v.required = true
    v.step = kind === 'count' ? '1' : 'any'
    if (kind === 'length' || kind === 'gauge') v.dataset.metric = String(initial)
    v.value = String(+initial.toFixed(4))
    values.set(id, v)
    l.append(v)
    container.append(l)
    return v
  }
  function dist(id: string, label: string, initial: number, min = 0.001) {
    return num(id, label, initial, 'length', min, 10000)
  }
  function pick(id: string, label: string, choices: string[]) {
    const l = element('label', label),
      select = element('select')
    select.id = 'calc-' + id
    choices.forEach((c, i) => select.add(new Option(c, String(i))))
    values.set(id, select)
    l.className = 'calcFull'
    l.append(select)
    inputs.append(l)
    return select
  }
  function info(s: string) {
    const p = element('p', s)
    inputs.append(p)
    return p
  }
  function n(id: string) {
    const el = values.get(id)!
    if (!el.validity.valid)
      throw Error(
        msg(
          'Check {0}. Enter a value from {1} to {2}.',
          el.parentElement!.firstChild!.textContent,
          (el as HTMLInputElement).min,
          (el as HTMLInputElement).max,
        ),
      )
    return Number(el.dataset.metric ?? el.value)
  }
  function basis() {
    return scale === 1 ? 10 : 10.16
  }
  function per() {
    return scale === 1 ? msg('per 10 cm') : msg('per 4 in')
  }
  function gauge(): Gauge {
    return [n('gx'), n('gy')]
  }
  const gaugeTitle = element('strong')
  fields.className = 'calcFields'
  fields.append(gaugeTitle)
  num('gx', msg('Stitches'), initial[0], 'gauge', 0.1, 1100, fields)
  num('gy', msg('Design rows'), initial[1], 'gauge', 0.1, 1100, fields)
  gaugeNote.textContent = emptyGauge
    ? msg('Example gauge. Enter yours or measure a swatch.')
    : msg('Using the project gauge.')
  fields.append(gaugeNote)
  if (job.machine === 2)
    fields.append(
      element(
        'small',
        'KH-270 · AYAB L56 – R56 · ' +
          msg('Measure a swatch in this mode. Count image rows, not carriage passes.'),
      ),
    )
  fields.oninput = () =>
    (gaugeNote.textContent = msg('Check against a blocked swatch in this technique.'))
  inputs.className = 'calcFields'
  function result(s: string) {
    output.append(element('h2', s))
  }
  function say(s: string) {
    output.append(element('p', s))
  }
  function table(headers: string[], rows: (string | number)[][]) {
    const t = element('table')
    const h = t.createTHead().insertRow()
    headers.forEach((v) => h.append(element('th', v)))
    const b = t.createTBody()
    rows.forEach((row) => {
      const tr = b.insertRow()
      row.forEach((v) => (tr.insertCell().textContent = String(v)))
    })
    output.append(t)
  }
  function choices(labels: string[], selected: number, choose: (i: number) => void) {
    const list = element('div')
    list.className = 'calcChoices'
    labels.forEach((s, i) => {
      const b = element('button', s)
      b.ariaPressed = String(i === selected)
      b.onclick = () => {
        choose(i)
        update()
        output.querySelector<HTMLButtonElement>('[aria-pressed="true"]')?.focus()
      }
      list.append(b)
    })
    output.append(list)
  }
  function picture(rows: number[][], sections: Section[] = []) {
    const canvas = element('canvas'),
      height = rows.length,
      width = rows[0].length
    const [x, y] = gauge()
    const ratio = x / y
    const zoom = Math.min(32, 700 / width, 255 / (height * ratio))
    if (zoom > 0 && ratio < 30 && ratio > 0.03) {
      draw(canvas, { rows, colors: pattern.colors, width, height }, true, zoom, ratio)
      if (sections.length) {
        const ctx = canvas.getContext('2d')!
        let start = 0
        for (const part of sections) {
          const dx = canvas.width / width,
            dy = canvas.height / height
          const a = Math.floor((width - part.width) / 2) * dx
          const top = (height - part.through) * dy,
            h = (part.through - start) * dy
          ctx.clearRect(0, top, a, h)
          ctx.clearRect(a + dx * part.width, top, canvas.width, h)
          start = part.through
        }
      }
      const frame = element('div')
      frame.className = 'calcSample'
      frame.append(canvas)
      output.append(frame)
    }
  }
  function use(label: string, fn: () => void) {
    action.hidden = false
    action.textContent = label
    action.onclick = () => {
      try {
        fn()
      } catch (e) {
        summary.textContent = (e as Error).message
      }
    }
  }
  function make(rows: number[][], sections: Section[], name: string) {
    const create = () => panelProject(project, rows, gauge(), sections, name)
    exportPanel.hidden = false
    exportPanel.onclick = () => {
      try {
        downloadProject(create())
      } catch (e) {
        summary.textContent = (e as Error).message
      }
    }
    use(msg('Open panel'), () => apply(create(), gauge()))
    summary.textContent = msg('Save a separate project or open it in Simulation.')
  }
  function fit() {
    dist('target', msg('Panel width'), (activeWidth * 10) / initial[0])
    // Suggest only exact, complete repeats. A near match might be intentional.
    let period = tile
    for (let w = 2; w <= tile / 2; w++) {
      if (tile % w === 0 && pattern.rows.every((r) => r.every((v, i) => v === r[i % w]))) {
        period = w
        break
      }
    }
    num('tile', msg('Repeat stitches'), period, 'count', 2, tile)
    pick(
      'edge',
      msg('Border yarn'),
      pattern.colors.map((c, i) => i + 1 + ' · ' + (project.names[i] || c)),
    )
    info(
      msg(
        'Repeat from the left edge of the base image. Each option uses the full bed as its limit.',
      ),
    )
    return () => {
      const [x, y] = gauge(),
        target = n('target'),
        period = n('tile')
      const options = fitOptions((target * x) / 10, period, job.bed)
      if (!options[fitIndex]) fitIndex = 0
      const option = options[fitIndex]
      const { width, copies, padding } = option
      const actual = (width * 10) / x
      result(msg('{0} stitches · {1}', width, needles(width, job.bed)))
      const image =
        period === tile
          ? pattern
          : { ...pattern, rows: pattern.rows.map((r) => r.slice(0, period)) }
      const rows = tileChart(image, option, job.height, project.settings.mirror, n('edge'))
      picture(rows)
      const diff = padding || copies * period - width
      say(
        option.label +
          ' · ' +
          length(actual) +
          ' × ' +
          length((job.height * 10) / y) +
          (diff
            ? ' · ' +
              (padding ? msg('Add') : msg('Trim')) +
              ' ' +
              Math.floor(diff / 2) +
              ' ' +
              msg('left,') +
              ' ' +
              Math.ceil(diff / 2) +
              ' ' +
              msg('right.')
            : ''),
      )
      choices(
        options.map((o) => {
          const delta = (o.width * 10) / x - target
          return (
            o.label +
            ' · ' +
            o.width +
            ' ' +
            msg('stitches ·') +
            ' ' +
            length((o.width * 10) / x) +
            ' (' +
            (delta > 0 ? '+' : '') +
            length(delta) +
            ')'
          )
        }),
        fitIndex,
        (i) => (fitIndex = i),
      )
      say(
        msg(
          'Maximum width at this gauge is {0}. The current working range measures {1}.',
          length((job.bed * 10) / x),
          length((activeWidth * 10) / x),
        ),
      )
      make(rows, [], option.label)
    }
  }
  function measure() {
    num('sampleX', msg('Stitches'), Math.round(initial[0]))
    num('sampleY', msg('Design rows'), Math.round(initial[1]))
    dist('sampleW', msg('Width'), 10)
    dist('sampleH', msg('Height'), 10)
    info(
      msg(
        'Measure between marks after washing and blocking. Count chart rows, even when a row takes several passes.',
      ),
    )
    return () => {
      const g = swatch(n('sampleX'), n('sampleY'), n('sampleW'), n('sampleH'))
      result(
        msg(
          '{0} stitches × {1} rows {2}',
          format((g[0] * basis()) / 10),
          format((g[1] * basis()) / 10),
          per(),
        ),
      )
      say(
        msg(
          'At this gauge your {0} stitches and {1} design rows measure {2} × {3}.',
          activeWidth,
          job.height,
          length((activeWidth * 10) / g[0]),
          length((job.height * 10) / g[1]),
        ),
      )
      table(
        [msg('Range'), msg('Needles'), msg('Width')],
        [
          [msg('Current'), activeWidth, length((activeWidth * 10) / g[0])],
          [msg('Full bed'), job.bed, length((job.bed * 10) / g[0])],
        ],
      )
      use(msg('Apply gauge'), () => apply(null, g))
    }
  }
  function conversion() {
    pick('direction', msg('Convert from'), [
      msg('Hand pattern counts'),
      msg('Finished dimensions'),
      msg('Machine counts'),
    ])
    num('oldX', msg('Old stitches'), 24, 'gauge', 0.1, 1100)
    num('oldY', msg('Old rows'), 30, 'gauge', 0.1, 1100)
    num('st', msg('Stitches'), 96)
    num('row', msg('Rows'), 60)
    dist('cw', msg('Width'), 40)
    dist('ch', msg('Height'), 20)
    info(
      msg(
        'Use the same gauge reference above for the old pattern. Counts refer to one flat piece including seams.',
      ),
    )
    return () => {
      const mode = n('direction'),
        g = gauge()
      for (const key of ['oldX', 'oldY']) values.get(key)!.parentElement!.hidden = mode !== 0
      for (const key of ['st', 'row']) values.get(key)!.parentElement!.hidden = mode === 1
      for (const key of ['cw', 'ch']) values.get(key)!.parentElement!.hidden = mode !== 1
      const from: Gauge = mode === 0 ? [n('oldX'), n('oldY')] : mode === 1 ? [10, 10] : g
      const a = n(mode === 1 ? 'cw' : 'st'),
        b = n(mode === 1 ? 'ch' : 'row')
      const [w, h] = convert(a, b, from, g)
      result(msg('{0} stitches × {1} design rows', w, h))
      table(
        ['', msg('Width'), msg('Height')],
        [
          [msg('Target'), length((10 * a) / from[0]), length((10 * b) / from[1])],
          [msg('Rounded'), length((w * 10) / g[0]), length((h * 10) / g[1])],
        ],
      )
      panel(msg('Converted'), w, w, h)
    }
  }
  function panel(name: string, from: number, to: number, height: number) {
    const [x, y] = gauge(),
      width = Math.max(from, to)
    const sections = taper(from, to, height, job.bed)
    const rows = tileChart(pattern, centered(width, tile), height, project.settings.mirror)
    picture(rows, sections)
    say(
      msg(
        '{0} · {1}{2} wide × {3} long. The image repeats from the bottom and is cropped to size.',
        name,
        length((from * 10) / x),
        from === to ? '' : ' ' + msg('to {0}', length((to * 10) / x)),
        length((height * 10) / y),
      ),
    )
    if (from === to) {
      say(msg('Work {0} for {1} design rows.', needles(width, job.bed), height))
      make(rows, [], name)
      return
    }
    const parts = sectionWork({ rows, colors: pattern.colors }, sections, project)
    say(
      msg(
        '{0} knitting passes · {1} manual stops. Finish the last pass at each width, shape both edges, then reconnect for a fresh selection.',
        parts.reduce((t, s) => t + s.passes, 0),
        parts.length - 1,
      ),
    )
    table(
      [msg('Rows'), msg('Needles'), msg('Passes'), msg('Then')],
      parts.map((p, i) => [
        p.start + '–' + p.through,
        needles(p.width, job.bed),
        p.passes,
        i === parts.length - 1 ? msg('Finish') : msg('{0} each side', to > from ? '+1' : '−1'),
      ]),
    )
    make(rows, sections, name)
  }
  function shape() {
    pick('shapeType', msg('Method'), [
      msg('Paired edge changes'),
      msg('Across one row'),
      msg('Short-row wedge'),
    ])
    num('from', msg('Start stitches'), 48, 'count', 2, job.bed)
    num('to', msg('End stitches'), 56, 'count', 2, job.bed)
    num('depth', msg('Design rows'), 40)
    num('span', msg('Wedge stitches'), 16, 'count', 1, job.bed - 1)
    num('short', msg('Extra rows'), 8, 'count', 2, 400)
    const tip = info(
      msg(
        'One stitch at each edge per change. Exclude the cuff and any extra straight sections. The center stays fixed.',
      ),
    )
    return () => {
      const method = n('shapeType')
      values.get('to')!.parentElement!.hidden = method === 2
      values.get('depth')!.parentElement!.hidden = tip.hidden = method !== 0
      for (const id of ['span', 'short']) values.get(id)!.parentElement!.hidden = method !== 2
      if (method === 1) {
        const a = n('from'),
          b = n('to'),
          positions = transfers(a, b)
        result(msg('{0} → {1} stitches in one row', a, b))
        say(
          msg(
            'Manual transfer worksheet. Count the original stitches from the left edge before moving any stitches.',
          ),
        )
        say(
          b > a
            ? msg('Add a stitch after each of these positions.')
            : msg('Combine each of these pairs.'),
        )
        say(positions.map((x) => (b > a ? String(x) : x + '–' + (x + 1))).join(', '))
        return
      }
      if (method === 2) {
        const steps = wedge(n('from'), n('span'), n('short'))
        result(msg('Short-row wedge · {0} pairs', steps.length))
        say(
          msg(
            'Manual plain stockinette only. Count cumulative held stitches from one edge. Mirror for the opposite side. Follow the machine manual for turns and returning to full width.',
          ),
        )
        table([msg('Rows'), msg('Held'), msg('Working')], steps)
        return
      }
      result(msg('{0} → {1} stitches over {2} rows', n('from'), n('to'), n('depth')))
      panel(msg('Taper'), n('from'), n('to'), n('depth'))
    }
  }
  function garment() {
    pick('style', msg('Construction'), [
      msg('Drop-shoulder sweater'),
      msg('Seamed gathered hat'),
      msg('Scarf'),
      msg('Seamed mittens'),
    ])
    dist('hand', msg('Hand around'), 20)
    dist('mittenLength', msg('Length including cuff'), 26)
    dist('thumbStart', msg('Cuff edge to thumb'), 10)
    dist('thumb', msg('Thumb around'), 7)
    dist('thumbLength', msg('Thumb length'), 7)
    dist('tip', msg('Tip length'), 4)
    dist('chest', msg('Chest around'), 96)
    dist('head', msg('Head around'), 56)
    dist('ease', msg('Ease, total'), 8, -500)
    dist('hatEase', msg('Ease, total'), -3, -500)
    dist('seam', msg('Seam per edge'), 0.5, 0)
    dist('body', msg('Body length'), 58)
    dist('neck', msg('Neck opening'), 25)
    dist('cuff', msg('Cuff around'), 20)
    dist('upper', msg('Upper arm incl. ease'), 36)
    dist('sleeve', msg('Sleeve length'), 44)
    dist('hat', msg('Hat height'), 24)
    dist('scarfW', msg('Finished width'), 22)
    dist('scarfH', msg('Finished length'), 150)
    info(
      msg(
        'Use finished lengths. Ease may be negative. Check that openings stretch enough before knitting.',
      ),
    )
    return () => {
      const style = n('style'),
        [x, y] = gauge()
      const groups = [
        ['chest', 'ease', 'body', 'neck', 'cuff', 'upper', 'sleeve'],
        ['head', 'hatEase', 'hat'],
        ['scarfW', 'scarfH'],
        ['hand', 'mittenLength', 'thumbStart', 'thumb', 'thumbLength', 'tip'],
      ]
      groups.forEach((keys, i) =>
        keys.forEach((k) => (values.get(k)!.parentElement!.hidden = style !== i)),
      )
      values.get('seam')!.parentElement!.hidden = style === 2
      const stitches = (cm: number) => Math.round((cm * x) / 10)
      const rows = (cm: number) => Math.round((cm * y) / 10)
      if (style === 3) {
        const w = stitches(n('hand') + 2 * n('seam')),
          height = rows(n('mittenLength')),
          from = rows(n('thumbStart')),
          depth = rows(n('thumb') / 2)
        const parts = mitten(w, height, from, depth, rows(n('tip')), job.bed)
        const thumb = stitches(n('thumb') + 2 * n('seam')),
          thumbRows = rows(n('thumbLength'))
        if (thumb < 2 || thumb >= w || thumbRows < 1 || thumbRows > 2000)
          throw Error(msg('Check the thumb opening and tip length.'))
        result(msg('Seamed mittens'))
        choices([msg('Hand × 2'), msg('Thumb × 2')], selectedPart, (i) => (selectedPart = i))
        say(
          msg(
            'Seam each hand, leaving rows {0}–{1} open for the thumb. Seam and attach the thumb tube. Gather both tips.',
            from + 1,
            from + depth,
          ),
        )
        if (selectedPart) panel(msg('Thumb × 2'), thumb, thumb, thumbRows)
        else {
          const design = tileChart(pattern, centered(w, tile), height, project.settings.mirror)
          picture(design, parts)
          const work = sectionWork({ rows: design, colors: pattern.colors }, parts, project)
          table(
            [msg('Rows'), msg('Needles'), msg('Passes'), msg('Then')],
            work.map((part, i) => [
              part.start + '–' + part.through,
              needles(part.width, job.bed),
              part.passes,
              i === parts.length - 1 ? msg('Finish') : msg('{0} each side', '−1'),
            ]),
          )
          make(design, parts, msg('Hand × 2'))
        }
      } else if (style === 2) {
        const w = stitches(n('scarfW'))
        result(msg('Scarf · one flat piece'))
        panel(msg('Scarf'), w, w, rows(n('scarfH')))
      } else if (style === 1) {
        const w = stitches(n('head') + n('hatEase') + 2 * n('seam'))
        if (n('head') + n('hatEase') <= 0)
          throw Error(msg('The finished circumference must be positive.'))
        result(msg('Hat · one flat piece'))
        say(
          msg(
            'Cast on {0} stitches. Seam the sides and gather the top. Finished circumference about {1}.',
            w,
            length((w * 10) / x - 2 * n('seam')),
          ),
        )
        panel(msg('Hat'), w, w, rows(n('hat')))
      } else {
        const seams = 2 * n('seam')
        const body = stitches((n('chest') + n('ease')) / 2 + seams)
        const cuff = stitches(n('cuff') + seams),
          arm = stitches(n('upper') + seams)
        const shoulder = Math.round((body - stitches(n('neck'))) / 2)
        const armRows = rows(n('upper') / 2)
        if (
          n('chest') + n('ease') <= 0 ||
          shoulder < 1 ||
          body <= 2 * shoulder ||
          armRows < 1 ||
          armRows >= rows(n('body')) ||
          arm < cuff
        )
          throw Error(msg('Check the neck, chest, armhole and cuff measurements.'))
        result(msg('Boat neck · four flat pieces'))
        choices([msg('Body × 2'), msg('Sleeve × 2')], selectedPart, (i) => (selectedPart = i))
        say(
          msg(
            'Make two of each. Join {0} stitches at each shoulder, leaving {1} for the neck. Leave the top {2} rows of each side open for the sleeves. Attach the sleeves and seam the sides and underarms.',
            shoulder,
            body - 2 * shoulder,
            armRows,
          ),
        )
        table(
          [msg('Piece'), msg('Stitches'), msg('Rows')],
          [
            [msg('Front & back'), body, rows(n('body'))],
            [msg('Sleeves'), cuff + ((arm - cuff) % 2) + ' → ' + arm, rows(n('sleeve'))],
          ],
        )
        if (Math.max(body, arm) > job.bed)
          throw Error(
            msg('A piece exceeds the needle bed. Revise the widths or plan separate panels.'),
          )
        if ((arm - cuff) % 2)
          say(
            msg(
              'Adjust the cuff by one stitch for paired shaping. Sleeve uses {0} stitches at the cuff.',
              cuff + 1,
            ),
          )
        if (selectedPart) panel(msg('Sleeve'), cuff + ((arm - cuff) % 2), arm, rows(n('sleeve')))
        else panel(msg('Body'), body, body, rows(n('body')))
      }
    }
  }
  function yarn() {
    pick('area', msg('Estimate for'), [
      msg('Current section'),
      ...(project.sections.length ? [msg('All saved sections')] : []),
      msg('Custom rectangle'),
    ])
    dist('pieceW', msg('Piece width'), 40)
    dist('pieceH', msg('Piece length'), 50)
    num('pieces', msg('Pieces'), 1, 'count', 1, 100)
    num('reserve', msg('Extra %'), 10, 'decimal', 0, 200)
    dist('sw', msg('Sample width'), 20)
    dist('sh', msg('Sample height'), 20)
    info(
      msg(
        'Measure the whole sample. Enter grams used per yarn from a representative swatch, including floats. Use matching fabric and gauge.',
      ),
    )
    const perYarn = pick('yarnMode', msg('Consumption'), [
      msg('Whole sample'),
      msg('Each yarn separately'),
    ])
    const supplies = element('div')
    supplies.className = 'calcFull'
    inputs.append(supplies)
    const stock = pattern.colors.map((c, i) => {
      const group = element('div')
      group.className = 'calcFields'
      const name = element('strong')
      group.append(name)
      num('grams' + i, msg('Grams used'), i ? 0 : 16, 'decimal', 0, 100000, group)
      const meters = num('metres' + i, msg('Meters / 100 g'), 400, 'decimal', 0.1, 100000, group)
      const cone = num('stock' + i, msg('Cone + yarn (g)'), 0, 'decimal', 0, 100000, group)
      const core = num('core' + i, msg('Empty cone (g)'), 0, 'decimal', 0, 100000, group)
      coneList(group, [meters, cone, core], update)
      supplies.append(group)
      return { group, name, label: msg('Yarn {0} · {1}', i + 1, project.names[i] || c) }
    })
    num(
      'second',
      msg('Second strand, m / 100 g'),
      0,
      'decimal',
      0,
      100000,
    ).parentElement!.className = 'calcFull'
    info(
      msg(
        'For strands held together, use their combined sample weight. Enter zero for a single strand. Stock comparisons use total grams for a single strand.',
      ),
    )
    return () => {
      const custom = values.get('area')!.value === (project.sections.length ? '2' : '1')
      for (const id of ['pieceW', 'pieceH']) values.get(id)!.parentElement!.hidden = !custom
      const area =
        (custom
          ? n('pieceW') * n('pieceH')
          : fabricArea(n('area') ? project.sections : jobSection, gauge())) * n('pieces')
      const each = perYarn.value === '1'
      values.get('second')!.parentElement!.hidden = each
      const second = each ? 0 : n('second')
      stock.forEach(({ group, name, label }, i) => {
        group.hidden = !each && i > 0
        name.textContent = each ? label : msg('Sample and stock')
      })
      let total = 0
      const inventory: (number | string)[][] = []
      const data = stock.slice(0, each ? stock.length : 1).map(({ label }, i) => {
        const r = yarnBudget(
          area,
          n('sw') * n('sh'),
          n('grams' + i),
          n('reserve'),
          n('stock' + i),
          n('core' + i),
          n('metres' + i),
          second,
        )
        if (n('stock' + i))
          inventory.push([
            each ? label : msg('Cone'),
            format(r.available) + ' g',
            format((r.available * n('metres' + i)) / 100) + ' m',
          ])
        total += r.required
        return [
          each ? label : msg('All'),
          format(r.required) + ' g',
          format(r.length) + ' m',
          second || !n('stock' + i)
            ? '—'
            : r.remaining < 0
              ? msg('{0} g short', format(-r.remaining))
              : msg('{0} g left', format(r.remaining)),
        ]
      })
      result(msg('{0} g including {1}% extra', format(total), n('reserve')))
      say(
        msg(
          'Estimate for {0} {1}² of fabric, before waste yarn. Without extra allow {2} g.',
          format(area / (scale * scale)),
          unit.value,
          format(total / (1 + n('reserve') / 100)),
        ),
      )
      table([msg('Yarn'), msg('Need'), msg('Length'), msg('Stock')], data)
      if (each && data.some((_, i) => !n('grams' + i)))
        say(msg('Yarns with zero sample weight are excluded. Weigh each yarn for a full estimate.'))
      if (inventory.length)
        table([msg('Inventory'), msg('Net weight'), msg('Available')], inventory)
      if (second)
        say(
          msg(
            'Combined yarn · {0} m / 100 g. Each strand needs the length shown. Check cones separately.',
            format(1 / (1 / n('metres0') + 1 / second)),
          ),
        )
      if (!each && !second)
        say(
          msg(
            'For colorwork, weigh each cone before and after the sample and choose Each yarn separately.',
          ),
        )
    }
  }
  function time() {
    pick('run', msg('Count from'), [
      msg('Start of current job'),
      msg('Displayed pass included'),
      ...(project.sections.length ? [msg('All saved sections')] : []),
    ])
    num('runLength', msg('Passes to estimate'), job.passCount, 'count', 1, 500000)
    num('speed', msg('Seconds / pass'), 4, 'decimal', 0.01, 3600)
    num('changeSec', msg('Yarn change (s)'), 12, 'decimal', 0, 3600)
    num('setupSec', msg('Setup per run (s)'), 60, 'decimal', 0, 86400)
    num('shapeSec', msg('Shaping stop (s)'), 45, 'decimal', 0, 86400)
    info(
      msg(
        'Enter your own timings. Setup includes calibration, selection and the first yarn. Estimates assume a fresh start.',
      ),
    )
    return () => {
      const all = n('run') === 2,
        remaining = n('run') === 1
      values.get('runLength')!.parentElement!.hidden = !job.repeat || all
      const start = remaining ? index : 0
      if (remaining && finished) throw Error(msg('This run is already complete.'))
      if (all && project.sections.some((s) => s.width > tile * project.settings.copies))
        throw Error(msg('Increase Repeats to cover every saved section.'))
      const parts = all
        ? sectionWork(
            {
              rows: tileChart(
                pattern,
                centered(tile * project.settings.copies, tile),
                job.height,
                project.settings.mirror,
              ),
              colors: pattern.colors,
            },
            project.sections,
            project,
          )
        : [workload(job, start, job.repeat ? n('runLength') : job.passCount - start)]
      const passes = parts.reduce((sum, p) => sum + p.passes, 0),
        changes = parts.reduce((sum, p) => sum + p.changes, 0)
      const times: [string, number, number][] = [
        [msg('Passes'), passes, n('speed')],
        [msg('Changes'), changes, n('changeSec')],
        [msg('Setups'), parts.length, n('setupSec')],
        [msg('Stops'), parts.length - 1, n('shapeSec')],
      ]
      const total = Math.ceil(times.reduce((sum, [, qty, sec]) => sum + qty * sec, 0) / 60)
      result(
        msg(
          'About {0}{1} min',
          total >= 60 ? msg('{0} h', Math.floor(total / 60)) + ' ' : '',
          total % 60,
        ),
      )
      table(
        [msg('Work'), msg('Count'), msg('Minutes')],
        times.map(([label, qty, sec]) => [label, qty, format((qty * sec) / 60)]),
      )
      if (!all)
        say(
          msg('Starting at design row {0}, knitting pass {1}.', passAt(job, start)!.row, start + 1),
        )
    }
  }
  function band() {
    dist('band', msg('Band length'), 40)
    num('slots', msg('Edge positions'), 120, 'count', 1, 5000)
    num('bandGauge', msg('Band stitches'), 24, 'gauge', 0.1, 1100)
    num('buttons', msg('Buttons'), 5, 'count', 1, 200)
    num('hole', msg('Hole width'), 3)
    num('margin', msg('End margins'), 5, 'count', 0)
    pick('orientation', msg('Buttonholes along'), [msg('Needles'), msg('Rows')])
    info(
      msg(
        'Use the band gauge for pickups. Count from the left or from the bottom. Test openings with the actual buttons.',
      ),
    )
    return () => {
      const count = Math.round((n('band') * n('bandGauge')) / 10)
      const range = needles(count, job.bed)
      const selected = new Set(pickups(n('slots'), count))
      const missing = Array.from({ length: n('slots') }, (_, i) => i + 1).filter(
        (i) => !selected.has(i),
      )
      result(msg('Pick up {0} stitches · {1}', count, range))
      say(
        missing.length
          ? msg('Skip these edge positions (from 1) · {0}', missing.join(', '))
          : msg('Use every edge position.'),
      )
      const vertical = n('orientation')
      const size = vertical ? Math.round((n('band') * gauge()[1]) / 10) : count
      const gaps = holes(size, n('buttons'), n('hole'), n('margin'))
      table(
        [msg('Button'), vertical ? msg('Rows') : msg('Stitches')],
        gaps.map(([a, b], i) => [i + 1, a + '–' + b]),
      )
    }
  }
  function neck() {
    pick('neckline', msg('Neckline'), [msg('Round'), 'V'])
    num('panel', msg('Panel stitches'), 96, 'count', 4, job.bed)
    num('armIn', msg('Arm inset each'), 8, 'count', 0, job.bed)
    num('opening', msg('Neck stitches'), 36, 'count', 1, job.bed)
    num('armDepth', msg('Armhole rows'), 60)
    num('neckDepth', msg('Neck rows'), 24)
    info(
      msg(
        'Plan the upper panel from the underarm. Armholes taper over the first third. Use cumulative counts from the original edges.',
      ),
    )
    return () => {
      const w = n('panel'),
        d = n('armDepth'),
        [x, y] = gauge()
      const steps = shapingEdges(w, d, n('opening'), n('armIn'), n('neckDepth'), !n('neckline'))
      result(msg('{0} stitches per shoulder', (w - 2 * n('armIn') - n('opening')) / 2))
      say(
        msg(
          'Opening {0} wide × {1} deep. Manual worksheet only. At the split, hold one half and record the row and pattern position before shaping each side separately.',
          length((10 * n('opening')) / x),
          length((10 * n('neckDepth')) / y),
        ),
      )
      table(
        [msg('Row'), msg('Inset each side'), msg('Center gap'), msg('Active total')],
        steps.map((s) => [s.row, s.inset, s.gap, w - s.gap - 2 * s.inset]),
      )
    }
  }
  const compact = element('select')
  compact.ariaLabel = msg('Calculator')
  compact.onchange = () => show(compact.selectedIndex)
  nav.append(compact)
  const pages = tools.map(([name, icon, build], i) => {
    const b = element('button')
    compact.add(new Option(msg(name)))
    b.append(createElement(icon), msg(name))
    b.onclick = () => show(i)
    nav.append(b)
    const update = build()
    const nodes = [...inputs.children]
    inputs.replaceChildren()
    return { b, update, nodes }
  })
  function show(i: number) {
    compact.selectedIndex = current = i
    heading.textContent = msg(tools[i][0])
    dialog.dataset.topic = tools[i][0].toLowerCase().replace(/[^a-z]+/g, '-')
    fields.hidden = ['Swatch gauge', 'Knitting time'].includes(tools[i][0])
    pages.forEach((p, j) => (p.b.ariaPressed = String(i === j)))
    inputs.replaceChildren(...pages[i].nodes)
    output.scrollTop = controls.scrollTop = 0
    update()
  }
  function update() {
    summary.textContent = ''
    output.replaceChildren()
    gaugeTitle.textContent = msg('Machine gauge {0}', per())
    action.hidden = exportPanel.hidden = true
    action.onclick = exportPanel.onclick = null
    save.disabled = false
    try {
      pages[current].update()
    } catch (e) {
      save.disabled = true
      action.hidden = true
      const error = element('p', (e as Error).message)
      error.className = 'calcError'
      output.prepend(error)
    }
  }
  save.onclick = () => {
    const body = element('div')
    body.append(
      element(
        'p',
        project.title + ' · ' + job.bed + ' ' + msg('needles ·') + ' ' + unit.value + ' · ' + per(),
      ),
    )
    const labels = [...controls.querySelectorAll('label')].filter((l) => l.getClientRects().length)
    body.append(
      element(
        'p',
        labels
          .map((l) => {
            const field = l.querySelector<HTMLInputElement | HTMLSelectElement>('input,select')!
            return (
              l.firstChild!.textContent +
              ' ' +
              (field instanceof HTMLSelectElement
                ? field.selectedOptions[0].textContent
                : field.value)
            )
          })
          .join(' · '),
      ),
    )
    saveSheet('AYAB · ' + heading.textContent, body, output)
  }
  function multiplier(el: HTMLElement) {
    return el.dataset.kind === 'length' ? 1 / scale : basis() / 10
  }
  unit.onchange = () => {
    scale = unit.value === 'in' ? 2.54 : 1
    for (const el of values.values()) {
      if (el.dataset.metric && el.value)
        el.value = String(+(Number(el.dataset.metric) * multiplier(el)).toFixed(4))
    }
    update()
  }
  controls.oninput = (event) => {
    const el = event.target as HTMLInputElement
    if (!el.id) return
    if (el.dataset.metric !== undefined)
      el.dataset.metric = String(Number(el.value) / multiplier(el))
    if (el.id !== 'calc-edge') fitIndex = 0
    update()
  }
  show(0)
  dialog.showModal()
}
