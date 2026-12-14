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
  const label = element('summary', 'My cones')
  const name = element('input')
  name.type = 'text'
  name.maxLength = 60
  name.placeholder = 'Name this cone'
  name.ariaLabel = 'Cone name'
  const list = element('select')
  list.ariaLabel = 'Saved cones'
  const save = element('button', 'Save cone'),
    remove = element('button', 'Remove')
  const status = element('small')
  const key = 'ayabCones'
  const read = () => new Map<string, string[]>(JSON.parse(localStorage.getItem(key) ?? '[]'))
  function show() {
    const items = read()
    list.replaceChildren(
      new Option('Load a cone…', ''),
      ...Array.from(items.keys(), (k) => new Option(k, k)),
    )
    remove.textContent = 'Remove'
    remove.disabled = true
    name.value = ''
  }
  details.ontoggle = () => {
    if (details.open) show()
  }
  list.onchange = () => {
    remove.textContent = 'Remove'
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
      status.textContent = 'Check the name, length and weights.'
      return
    }
    const items = read()
    if (drop) items.delete(id)
    else if (items.has(id) && list.value !== id) {
      status.textContent = 'Name already used. Load that cone to update it.'
      return
    } else
      items.set(
        id,
        fields.map((f) => f.value),
      )
    try {
      localStorage.setItem(key, JSON.stringify([...items]))
      show()
      status.textContent = drop ? 'Removed from this computer.' : 'Saved on this computer.'
    } catch {
      status.textContent = 'Unable to save the cone.'
    }
  }
  name.oninput = () => (remove.disabled = name.value !== list.value || !list.value)
  save.onclick = () => change(false)
  remove.onclick = () => {
    if (remove.textContent === 'Remove') remove.textContent = 'Confirm removal'
    else {
      change(true)
      remove.textContent = 'Remove'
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
export function downloadProject(p: Project) {
  download(p.title + '.ayab.json', JSON.stringify(p), 'application/json')
}
function download(name: string, contents: string, type: string) {
  const a = element('a')
  a.href = URL.createObjectURL(new Blob([contents], { type }))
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
    '<!doctype html><meta charset="utf-8"><title>AYAB worksheet</title><style>body{max-width:52rem;margin:2rem auto;font:17px/1.45 sans-serif}img{display:block;max-width:95%;max-height:18rem;margin:auto}table{width:100%;border-collapse:collapse}th,td{padding:6px;border-bottom:1px solid #999;text-align:left}tr{break-inside:avoid}tbody td:first-child:before{content:"□  "}p{overflow-wrap:anywhere}h1{font-size:22px}</style>' +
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
  unit.ariaLabel = 'Measurement unit'
  unit.add(new Option('Centimeters', 'cm'))
  unit.add(new Option('Inches', 'in'))
  const action = element('button'),
    save = element('button', 'Save worksheet'),
    close = element('button', 'Close')
  action.className = 'primary'
  action.id = 'calcApply'
  close.onclick = () => dialog.close()
  const guide = element('button', 'Guide')
  guide.onclick = openGuide
  guide.title = 'Help with this calculator (F1)'
  const top = element('div'),
    main = element('div'),
    bottom = element('div')
  top.className = 'calcTop'
  top.append(
    element('h2', 'Calculators'),
    element('span', project.title + ' · ' + job.bed + ' needles'),
    unit,
    guide,
    close,
  )
  bottom.className = 'calcBottom'
  const exportPanel = element('button', 'Save panel')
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
  const initial: Gauge = [project.gauge[0] ?? 28, project.gauge[1] ?? 36]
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
        'Check ' +
          el.parentElement!.firstChild!.textContent +
          '. Enter a value from ' +
          (el as HTMLInputElement).min +
          ' to ' +
          (el as HTMLInputElement).max +
          '.',
      )
    return Number(el.dataset.metric ?? el.value)
  }
  function basis() {
    return scale === 1 ? 10 : 10.16
  }
  function per() {
    return scale === 1 ? 'per 10 cm' : 'per 4 in'
  }
  function gauge(): Gauge {
    return [n('gx'), n('gy')]
  }
  const gaugeTitle = element('strong')
  fields.className = 'calcFields'
  fields.append(gaugeTitle)
  num('gx', 'Stitches', initial[0], 'gauge', 0.1, 1100, fields)
  num('gy', 'Design rows', initial[1], 'gauge', 0.1, 1100, fields)
  gaugeNote.textContent = emptyGauge
    ? 'Example gauge. Enter yours or measure a swatch.'
    : 'Using the project gauge.'
  fields.append(gaugeNote)
  fields.oninput = () =>
    (gaugeNote.textContent = 'Check against a blocked swatch in this technique.')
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
    use('Open panel', () => apply(create(), gauge()))
    summary.textContent = 'Save a separate project or open it in Simulation.'
  }
  function fit() {
    dist('target', 'Panel width', (activeWidth * 10) / initial[0])
    // Suggest only exact, complete repeats. A near match might be intentional.
    let period = tile
    for (let w = 2; w <= tile / 2; w++) {
      if (tile % w === 0 && pattern.rows.every((r) => r.every((v, i) => v === r[i % w]))) {
        period = w
        break
      }
    }
    num('tile', 'Repeat stitches', period, 'count', 2, tile)
    pick(
      'edge',
      'Border yarn',
      pattern.colors.map((c, i) => i + 1 + ' · ' + (project.names[i] || c)),
    )
    info('Repeat from the left edge of the base image. Each option uses the full bed as its limit.')
    return () => {
      const [x, y] = gauge(),
        target = n('target'),
        period = n('tile')
      const options = fitOptions((target * x) / 10, period, job.bed)
      if (!options[fitIndex]) fitIndex = 0
      const option = options[fitIndex]
      const { width, copies, padding } = option
      const actual = (width * 10) / x
      result(width + ' stitches · ' + needles(width, job.bed))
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
              (padding ? 'Add' : 'Trim') +
              ' ' +
              Math.floor(diff / 2) +
              ' left, ' +
              Math.ceil(diff / 2) +
              ' right.'
            : ''),
      )
      choices(
        options.map((o) => {
          const delta = (o.width * 10) / x - target
          return (
            o.label +
            ' · ' +
            o.width +
            ' stitches · ' +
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
        'Maximum width at this gauge is ' +
          length((job.bed * 10) / x) +
          '. The current working range measures ' +
          length((activeWidth * 10) / x) +
          '.',
      )
      make(rows, [], option.label)
    }
  }
  function measure() {
    num('sampleX', 'Stitches', Math.round(initial[0]))
    num('sampleY', 'Design rows', Math.round(initial[1]))
    dist('sampleW', 'Width', 10)
    dist('sampleH', 'Height', 10)
    info(
      'Measure between marks after washing and blocking. Count chart rows, even when a row takes several passes.',
    )
    return () => {
      const g = swatch(n('sampleX'), n('sampleY'), n('sampleW'), n('sampleH'))
      result(
        format((g[0] * basis()) / 10) +
          ' stitches × ' +
          format((g[1] * basis()) / 10) +
          ' rows ' +
          per(),
      )
      say(
        'At this gauge your ' +
          activeWidth +
          ' stitches and ' +
          job.height +
          ' design rows measure ' +
          length((activeWidth * 10) / g[0]) +
          ' × ' +
          length((job.height * 10) / g[1]) +
          '.',
      )
      table(
        ['Range', 'Needles', 'Width'],
        [
          ['Current', activeWidth, length((activeWidth * 10) / g[0])],
          ['Full bed', job.bed, length((job.bed * 10) / g[0])],
        ],
      )
      use('Apply gauge', () => apply(null, g))
    }
  }
  function conversion() {
    pick('direction', 'Convert from', [
      'Hand pattern counts',
      'Finished dimensions',
      'Machine counts',
    ])
    num('oldX', 'Old stitches', 24, 'gauge', 0.1, 1100)
    num('oldY', 'Old rows', 30, 'gauge', 0.1, 1100)
    num('st', 'Stitches', 96)
    num('row', 'Rows', 60)
    dist('cw', 'Width', 40)
    dist('ch', 'Height', 20)
    info(
      'Use the same gauge reference above for the old pattern. Counts refer to one flat piece including seams.',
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
      result(w + ' stitches × ' + h + ' design rows')
      table(
        ['', 'Width', 'Height'],
        [
          ['Target', length((10 * a) / from[0]), length((10 * b) / from[1])],
          ['Rounded', length((w * 10) / g[0]), length((h * 10) / g[1])],
        ],
      )
      panel('Converted', w, w, h)
    }
  }
  function panel(name: string, from: number, to: number, height: number) {
    const [x, y] = gauge(),
      width = Math.max(from, to)
    const sections = taper(from, to, height, job.bed)
    const rows = tileChart(pattern, centered(width, tile), height, project.settings.mirror)
    picture(rows, sections)
    say(
      name +
        ' · ' +
        length((from * 10) / x) +
        (from === to ? '' : ' to ' + length((to * 10) / x)) +
        ' wide × ' +
        length((height * 10) / y) +
        ' long. The image repeats from the bottom and is cropped to size.',
    )
    if (from === to) {
      say('Work ' + needles(width, job.bed) + ' for ' + height + ' design rows.')
      make(rows, [], name)
      return
    }
    const parts = sectionWork({ rows, colors: pattern.colors }, sections, project)
    say(
      parts.reduce((t, s) => t + s.passes, 0) +
        ' knitting passes · ' +
        (parts.length - 1) +
        ' manual stops. Finish the last pass at each width, shape both edges, then reconnect for a fresh selection.',
    )
    table(
      ['Rows', 'Needles', 'Passes', 'Then'],
      parts.map((p, i) => [
        p.start + '–' + p.through,
        needles(p.width, job.bed),
        p.passes,
        i === parts.length - 1 ? 'Finish' : (to > from ? '+1' : '−1') + ' each side',
      ]),
    )
    make(rows, sections, name)
  }
  function shape() {
    pick('shapeType', 'Method', ['Paired edge changes', 'Across one row', 'Short-row wedge'])
    num('from', 'Start stitches', 48, 'count', 2, job.bed)
    num('to', 'End stitches', 56, 'count', 2, job.bed)
    num('depth', 'Design rows', 40)
    num('span', 'Wedge stitches', 16, 'count', 1, job.bed - 1)
    num('short', 'Extra rows', 8, 'count', 2, 400)
    const tip = info(
      'One stitch at each edge per change. Exclude the cuff and any extra straight sections. The center stays fixed.',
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
        result(a + ' → ' + b + ' stitches in one row')
        say(
          'Manual transfer worksheet. Count the original stitches from the left edge before moving any stitches.',
        )
        say(b > a ? 'Add a stitch after each of these positions.' : 'Combine each of these pairs.')
        say(positions.map((x) => (b > a ? String(x) : x + '–' + (x + 1))).join(', '))
        return
      }
      if (method === 2) {
        const steps = wedge(n('from'), n('span'), n('short'))
        result('Short-row wedge · ' + steps.length + ' pairs')
        say(
          'Manual plain stockinette only. Count cumulative held stitches from one edge. Mirror for the opposite side. Follow the machine manual for turns and returning to full width.',
        )
        table(['Rows', 'Held', 'Working'], steps)
        return
      }
      result(n('from') + ' → ' + n('to') + ' stitches over ' + n('depth') + ' rows')
      panel('Taper', n('from'), n('to'), n('depth'))
    }
  }
  function garment() {
    pick('style', 'Construction', ['Drop-shoulder sweater', 'Seamed gathered hat', 'Scarf'])
    dist('chest', 'Chest around', 96)
    dist('head', 'Head around', 56)
    dist('ease', 'Ease, total', 8, -500)
    dist('hatEase', 'Ease, total', -3, -500)
    dist('seam', 'Seam per edge', 0.5, 0)
    dist('body', 'Body length', 58)
    dist('neck', 'Neck opening', 25)
    dist('cuff', 'Cuff around', 20)
    dist('upper', 'Upper arm incl. ease', 36)
    dist('sleeve', 'Sleeve length', 44)
    dist('hat', 'Hat height', 24)
    dist('scarfW', 'Finished width', 22)
    dist('scarfH', 'Finished length', 150)
    info(
      'Use finished lengths. Ease may be negative. Check that openings stretch enough before knitting.',
    )
    return () => {
      const style = n('style'),
        [x, y] = gauge()
      const groups = [
        ['chest', 'ease', 'body', 'neck', 'cuff', 'upper', 'sleeve'],
        ['head', 'hatEase', 'hat'],
        ['scarfW', 'scarfH'],
      ]
      groups.forEach((keys, i) =>
        keys.forEach((k) => (values.get(k)!.parentElement!.hidden = style !== i)),
      )
      values.get('seam')!.parentElement!.hidden = style === 2
      const stitches = (cm: number) => Math.round((cm * x) / 10)
      const rows = (cm: number) => Math.round((cm * y) / 10)
      if (style === 2) {
        const w = stitches(n('scarfW'))
        result('Scarf · one flat piece')
        panel('Scarf', w, w, rows(n('scarfH')))
      } else if (style === 1) {
        const w = stitches(n('head') + n('hatEase') + 2 * n('seam'))
        if (n('head') + n('hatEase') <= 0)
          throw Error('The finished circumference must be positive.')
        result('Hat · one flat piece')
        say(
          'Cast on ' +
            w +
            ' stitches. Seam the sides and gather the top. Finished circumference about ' +
            length((w * 10) / x - 2 * n('seam')) +
            '.',
        )
        panel('Hat', w, w, rows(n('hat')))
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
          throw Error('Check the neck, chest, armhole and cuff measurements.')
        result('Boat neck · four flat pieces')
        choices(['Body × 2', 'Sleeve × 2'], selectedPart, (i) => (selectedPart = i))
        say(
          'Make two of each. Join ' +
            shoulder +
            ' stitches at each shoulder, leaving ' +
            (body - 2 * shoulder) +
            ' for the neck. Leave the top ' +
            armRows +
            ' rows of each side open for the sleeves. Attach the sleeves and seam the sides and underarms.',
        )
        table(
          ['Piece', 'Stitches', 'Rows'],
          [
            ['Front & back', body, rows(n('body'))],
            ['Sleeves', cuff + ((arm - cuff) % 2) + ' → ' + arm, rows(n('sleeve'))],
          ],
        )
        if (Math.max(body, arm) > job.bed)
          throw Error('A piece exceeds the needle bed. Revise the widths or plan separate panels.')
        if ((arm - cuff) % 2)
          say(
            'Adjust the cuff by one stitch for paired shaping. Sleeve uses ' +
              (cuff + 1) +
              ' stitches at the cuff.',
          )
        if (selectedPart) panel('Sleeve', cuff + ((arm - cuff) % 2), arm, rows(n('sleeve')))
        else panel('Body', body, body, rows(n('body')))
      }
    }
  }
  function yarn() {
    pick('area', 'Estimate for', [
      'Current section',
      ...(project.sections.length ? ['All saved sections'] : []),
      'Custom rectangle',
    ])
    dist('pieceW', 'Piece width', 40)
    dist('pieceH', 'Piece length', 50)
    num('pieces', 'Pieces', 1, 'count', 1, 100)
    num('reserve', 'Extra %', 10, 'decimal', 0, 200)
    dist('sw', 'Sample width', 20)
    dist('sh', 'Sample height', 20)
    info(
      'Measure the whole sample. Enter grams used per yarn from a representative swatch, including floats. Use matching fabric and gauge.',
    )
    const perYarn = pick('yarnMode', 'Consumption', ['Whole sample', 'Each yarn separately'])
    const supplies = element('div')
    supplies.className = 'calcFull'
    inputs.append(supplies)
    const stock = pattern.colors.map((c, i) => {
      const group = element('div')
      group.className = 'calcFields'
      const name = element('strong')
      group.append(name)
      num('grams' + i, 'Grams used', i ? 0 : 16, 'decimal', 0, 100000, group)
      const meters = num('metres' + i, 'Meters / 100 g', 400, 'decimal', 0.1, 100000, group)
      const cone = num('stock' + i, 'Cone + yarn (g)', 0, 'decimal', 0, 100000, group)
      const core = num('core' + i, 'Empty cone (g)', 0, 'decimal', 0, 100000, group)
      coneList(group, [meters, cone, core], update)
      supplies.append(group)
      return { group, name, label: 'Yarn ' + (i + 1) + ' · ' + (project.names[i] || c) }
    })
    num('second', 'Second strand, m / 100 g', 0, 'decimal', 0, 100000).parentElement!.className =
      'calcFull'
    info(
      'For strands held together, use their combined sample weight. Enter zero for a single strand. Stock comparisons use total grams for a single strand.',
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
        name.textContent = each ? label : 'Sample and stock'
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
            each ? label : 'Cone',
            format(r.available) + ' g',
            format((r.available * n('metres' + i)) / 100) + ' m',
          ])
        total += r.required
        return [
          each ? label : 'All',
          format(r.required) + ' g',
          format(r.length) + ' m',
          second || !n('stock' + i)
            ? '—'
            : r.remaining < 0
              ? format(-r.remaining) + ' g short'
              : format(r.remaining) + ' g left',
        ]
      })
      result(format(total) + ' g including ' + n('reserve') + '% extra')
      say(
        'Estimate for ' +
          format(area / (scale * scale)) +
          ' ' +
          unit.value +
          '² of fabric, before waste yarn. Without extra allow ' +
          format(total / (1 + n('reserve') / 100)) +
          ' g.',
      )
      table(['Yarn', 'Need', 'Length', 'Stock'], data)
      if (each && data.some((_, i) => !n('grams' + i)))
        say('Yarns with zero sample weight are excluded. Weigh each yarn for a full estimate.')
      if (inventory.length) table(['Inventory', 'Net weight', 'Available'], inventory)
      if (second)
        say(
          'Combined yarn · ' +
            format(1 / (1 / n('metres0') + 1 / second)) +
            ' m / 100 g. Each strand needs the length shown. Check cones separately.',
        )
      if (!each && !second)
        say(
          'For colorwork, weigh each cone before and after the sample and choose Each yarn separately.',
        )
    }
  }
  function time() {
    pick('run', 'Count from', [
      'Start of current job',
      'Displayed pass included',
      ...(project.sections.length ? ['All saved sections'] : []),
    ])
    num('runLength', 'Passes to estimate', job.passCount, 'count', 1, 500000)
    num('speed', 'Seconds / pass', 4, 'decimal', 0.01, 3600)
    num('changeSec', 'Yarn change (s)', 12, 'decimal', 0, 3600)
    num('setupSec', 'Setup per run (s)', 60, 'decimal', 0, 86400)
    num('shapeSec', 'Shaping stop (s)', 45, 'decimal', 0, 86400)
    info(
      'Enter your own timings. Setup includes calibration, selection and the first yarn. Estimates assume a fresh start.',
    )
    return () => {
      const all = n('run') === 2,
        remaining = n('run') === 1
      values.get('runLength')!.parentElement!.hidden = !job.repeat || all
      const start = remaining ? index : 0
      if (remaining && finished) throw Error('This run is already complete.')
      if (all && project.sections.some((s) => s.width > tile * project.settings.copies))
        throw Error('Increase Repeats to cover every saved section.')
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
        ['Passes', passes, n('speed')],
        ['Changes', changes, n('changeSec')],
        ['Setups', parts.length, n('setupSec')],
        ['Stops', parts.length - 1, n('shapeSec')],
      ]
      const total = Math.ceil(times.reduce((sum, [, qty, sec]) => sum + qty * sec, 0) / 60)
      result('About ' + (total >= 60 ? Math.floor(total / 60) + ' h ' : '') + (total % 60) + ' min')
      table(
        ['Work', 'Count', 'Minutes'],
        times.map(([label, qty, sec]) => [label, qty, format((qty * sec) / 60)]),
      )
      if (!all)
        say(
          'Starting at design row ' +
            passAt(job, start)!.row +
            ', knitting pass ' +
            (start + 1) +
            '.',
        )
    }
  }
  function band() {
    dist('band', 'Band length', 40)
    num('slots', 'Edge positions', 120, 'count', 1, 5000)
    num('bandGauge', 'Band stitches', 24, 'gauge', 0.1, 1100)
    num('buttons', 'Buttons', 5, 'count', 1, 200)
    num('hole', 'Hole width', 3)
    num('margin', 'End margins', 5, 'count', 0)
    pick('orientation', 'Buttonholes along', ['Needles', 'Rows'])
    info(
      'Use the band gauge for pickups. Count from the left or from the bottom. Test openings with the actual buttons.',
    )
    return () => {
      const count = Math.round((n('band') * n('bandGauge')) / 10)
      const range = needles(count, job.bed)
      const selected = new Set(pickups(n('slots'), count))
      const missing = Array.from({ length: n('slots') }, (_, i) => i + 1).filter(
        (i) => !selected.has(i),
      )
      result('Pick up ' + count + ' stitches · ' + range)
      say(
        missing.length
          ? 'Skip these edge positions (from 1) · ' + missing.join(', ')
          : 'Use every edge position.',
      )
      const vertical = n('orientation')
      const size = vertical ? Math.round((n('band') * gauge()[1]) / 10) : count
      const gaps = holes(size, n('buttons'), n('hole'), n('margin'))
      table(
        ['Button', vertical ? 'Rows' : 'Stitches'],
        gaps.map(([a, b], i) => [i + 1, a + '–' + b]),
      )
    }
  }
  function neck() {
    pick('neckline', 'Neckline', ['Round', 'V'])
    num('panel', 'Panel stitches', 96, 'count', 4, job.bed)
    num('armIn', 'Arm inset each', 8, 'count', 0, job.bed)
    num('opening', 'Neck stitches', 36, 'count', 1, job.bed)
    num('armDepth', 'Armhole rows', 60)
    num('neckDepth', 'Neck rows', 24)
    info(
      'Plan the upper panel from the underarm. Armholes taper over the first third. Use cumulative counts from the original edges.',
    )
    return () => {
      const w = n('panel'),
        d = n('armDepth'),
        [x, y] = gauge()
      const steps = shapingEdges(w, d, n('opening'), n('armIn'), n('neckDepth'), !n('neckline'))
      result((w - 2 * n('armIn') - n('opening')) / 2 + ' stitches per shoulder')
      say(
        'Opening ' +
          length((10 * n('opening')) / x) +
          ' wide × ' +
          length((10 * n('neckDepth')) / y) +
          ' deep. Manual worksheet only. At the split, hold one half and record the row and pattern position before shaping each side separately.',
      )
      table(
        ['Row', 'Inset each side', 'Center gap', 'Active total'],
        steps.map((s) => [s.row, s.inset, s.gap, w - s.gap - 2 * s.inset]),
      )
    }
  }
  const compact = element('select')
  compact.ariaLabel = 'Calculator'
  compact.onchange = () => show(compact.selectedIndex)
  nav.append(compact)
  const pages = tools.map(([name, icon, build], i) => {
    const b = element('button')
    compact.add(new Option(name))
    b.append(createElement(icon), name)
    b.onclick = () => show(i)
    nav.append(b)
    const update = build()
    const nodes = [...inputs.children]
    inputs.replaceChildren()
    return { b, update, nodes }
  })
  function show(i: number) {
    compact.selectedIndex = current = i
    heading.textContent = tools[i][0]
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
    gaugeTitle.textContent = 'Machine gauge ' + per()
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
      element('p', project.title + ' · ' + job.bed + ' needles · ' + unit.value + ' · ' + per()),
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
