import { models } from './machines'
import { msg } from './i18n'
import { type Job, type Pass, needle, passAt } from './pattern'
import { location, type Span } from './guidance'
import { bedState, contrastWarnings, inspect, type Finding } from './inspection'
import type { Project } from './project'

export function node<K extends keyof HTMLElementTagNameMap>(tag: K, label = '', css = '') {
  const el = document.createElement(tag)
  el.textContent = label
  el.className = css
  return el
}
export function action(label: string, run: () => void, primary = false) {
  const b = node('button', label, primary ? 'primary' : '')
  b.type = 'button'
  b.onclick = run
  return b
}
function yarnChip(color: string, i: number) {
  const chip = node('span', String(i + 1), 'yarnChip')
  chip.style.borderColor = color
  return chip
}
export function bedPicture(job: Job, index: number, first: number, selecting: boolean) {
  const bed = bedState(job, index, first)!
  const wrap = node('div', '', 'needlePicture')
  const names = node('div', '', 'line')
  const strip = node('div', '', 'needleStrip')
  const { selected, side } = bed
  const toRight = selecting ? side === 'left' : side === 'right'
  const direction = selecting
    ? toRight
      ? msg('Select right →')
      : msg('← Select left')
    : toRight
      ? msg('Move right →')
      : msg('← Move left')
  names.append(
    node('b', needle(job.left, job.bed)),
    node('strong', side ? direction : msg('Set working needles')),
    node('b', needle(job.right, job.bed)),
  )
  const raised: string[] = []
  selected.forEach((on, i) => {
    const pin = node('span', '', on ? 'raised' : '')
    const label = needle(i + job.left, job.bed)
    if (on) raised.push(label)
    pin.title = label
    strip.append(pin)
  })
  const shuttle = node('i', '', 'shuttle')
  shuttle.style.left = toRight ? '0%' : '90%'
  if (side) strip.append(shuttle)
  const detail = node('details')
  detail.append(
    node('summary', msg('Selected needles') + ' · ' + raised.length + ' / ' + selected.length),
    node('p', raised.join(' · ') || msg('Blank')),
  )
  wrap.append(names, strip, detail)
  return wrap
}

function machineBed(job: Job, modelIndex: number) {
  const box = node('div', '', 'machineBed')
  const model = models[modelIndex]
  const labels = node('div', '', 'line')
  labels.append(
    node('b', needle(0, job.bed)),
    node('strong', msg('{0} · {1} needles', model.name + ' · AYAB', job.bed)),
    node('b', needle(job.bed - 1, job.bed)),
  )
  const rail = node('div', '', 'bedRail')
  rail.style.setProperty('--bed-width', String(job.bed))
  const range = node('div')
  range.style.left = (100 * job.left) / job.bed + '%'
  range.style.width = (100 * (job.right - job.left + 1)) / job.bed + '%'
  rail.append(range)
  box.append(labels, rail)
  return box
}

function machineReminder(job: Job, modelIndex: number) {
  const model = models[modelIndex]
  if (model.family === 2)
    return node('p', msg('Use L56 to R56 in AYAB. Keep the pattern within these limits.'))
  if (model.family === 0)
    return node(
      'p',
      msg('Check the right turn mark and the digital right sensor before restarting.'),
    )
  if (!job.ribber && model.kc === 'KC II')
    return node('p', msg('KC II lets the pattern select the end needles.'))
  return node('p', msg('Check end needle selection on your carriage.'))
}

function carriageGuide(job: Job, modelIndex: number) {
  const model = models[modelIndex]
  const line = node('div', '', 'coachSample machineSetup')
  const drawing = node('div', '', 'carriage')
  const selector = job.ribber ? 'KC' : model.kc
  drawing.dataset.family = String(model.family)
  drawing.append(node('strong', model.name), node('b', selector))
  if (job.ribber) drawing.append(node('span', 'KH'), node('span', 'KR'))
  else
    for (const key of ['PART', 'MC', 'PART']) {
      const lit = job.mode === 'single' ? key === 'MC' : key === 'PART'
      drawing.append(node('span', key, lit ? 'engaged' : ''))
    }
  const copy = node('div')
  copy.append(
    node('strong', selector + ' · ' + (model.family === 2 ? '9 mm' : '4.5 mm')),
    node(
      'p',
      job.ribber
        ? msg('Check both carriage settings in the ribber manual.')
        : job.mode === 'slip'
          ? msg('Slip both ways. Use one yarn for the outward and return passes.')
          : msg('After selection, use MC with both yarns. Yarn 1 goes in B, yarn 2 in A.'),
    ),
    machineReminder(job, modelIndex),
  )
  line.append(drawing, copy)
  return line
}

export function recoveryPicture(job: Job, index: number, first: number, modelIndex: number) {
  const box = node('div')
  const preview = node('div', '', 'recoveryRows')
  const row = passAt(job, index)!.row
  for (let i = Math.min(job.end, row + 2); i >= Math.max(1, row - 2); i--) {
    const line = node('div')
    if (i === row) line.className = 'current'
    const image = node('canvas')
    image.width = job.width
    image.height = 1
    const c = image.getContext('2d')!
    job.rows[i - 1].forEach((id, x) => {
      c.fillStyle = job.colors[id]
      c.fillRect(x, 0, 1, 1)
    })
    line.append(node('b', String(i)), image)
    preview.append(line)
  }
  box.append(
    machineBed(job, modelIndex),
    preview,
    bedPicture(job, index, first, true),
    machineReminder(job, modelIndex),
  )
  return box
}

type Options = {
  job: Job
  project: Project
  reminder: (pass: Pass, upcoming?: boolean) => string
  spans: Span[]
  mode: string
  step: number
  open: (id: string, step?: number) => void
  correct: (point: Finding) => void
}
export function assistant({
  job,
  project: p,
  reminder,
  spans,
  mode,
  step,
  open,
  correct,
}: Options) {
  const dlg = document.getElementById('assistant') as HTMLDialogElement
  const nav = node('nav'),
    body = node('section'),
    foot = node('div', '', 'coachFoot')
  const top = node('div', '', 'coachTop')
  const close = () => dlg.close()
  const route = (id: string) => {
    close()
    open(id, step)
  }
  top.append(
    node('h2', msg('Knit with me')),
    node('small', 'Brother ' + models[p.machineIndex].name + ' · ' + mode),
    action(msg('Close'), close),
  )
  const steps = [
    'Start with a pattern',
    'Check your pattern',
    'Machine setup',
    'Practice without a machine',
    'Troubleshooting',
  ]
  const tabs = steps.map((name, i) => action(i + 1 + '  ' + msg(name), () => show(i)))
  nav.append(...tabs)
  const grid = node('div', '', 'coachGrid')
  grid.append(nav, body)
  dlg.replaceChildren(top, grid, foot)
  dlg.onclose = () => {
    if (dlg.open) return
    dlg.replaceChildren()
    dlg.onclose = null
  }
  const start = p.position.finished ? 0 : p.position.index
  let cursor = start,
    selecting = true,
    first = p.position.direction || -1,
    loaded = -1
  let report: ReturnType<typeof inspect> | undefined
  function buttons(...items: HTMLElement[]) {
    const bar = node('div', '', 'coachActions')
    bar.append(...items)
    body.append(bar)
  }
  function summary() {
    const box = node('div', '', 'coachSample')
    const art = node('canvas')
    art.width = job.width
    art.height = job.height
    const c = art.getContext('2d')!
    job.rows.forEach((r, i) =>
      r.forEach((v, x) => {
        c.fillStyle = job.colors[v]
        c.fillRect(x, job.height - 1 - i, 1, 1)
      }),
    )
    const labels = node('div')
    labels.append(
      node('h3', p.title),
      node('p', msg('{0} stitches × {1} rows', job.width, job.height)),
    )
    job.colors.forEach((color, i) => labels.append(yarnChip(color, i)))
    box.append(art, labels)
    body.append(box)
  }
  function checks() {
    const r = (report ??= inspect(job, spans))
    const groups: [string, Finding[]][] = [
      ['Long floats', r.floats],
      ['Isolated stitches', r.isolated],
      ['Mirror differences', r.mirror],
      ['Repeats', r.repeat],
    ]
    const controls = node('div', '', 'coachActions')
    const detail = node('div', '', 'coachCheck')
    body.append(
      node('h3', msg('Check your pattern')),
      node(
        'p',
        (r.width === job.width && r.height === job.height
          ? ''
          : msg('Repeat') + ' · ' + r.width + ' × ' + r.height + '   ·   ') +
          msg('Review changes before editing. A difference may be intentional.'),
      ),
      controls,
      detail,
    )
    function focus(k: number, pos = 0) {
      const issues = groups[k][1]
      const item = issues[pos]
      Array.from(controls.children).forEach((b, i) => (b.ariaPressed = String(i === k)))
      detail.replaceChildren()
      if (!item) return
      if (item.length)
        detail.append(node('small', msg('Loose strands across six or more stitches.')))
      const { x, row, yarn, length } = item
      const region = node('div', '', 'coachCrop')
      const left = Math.max(0, Math.min(x - 8, job.width - 17)),
        bottom = Math.max(1, Math.min(row - 3, job.height - 6))
      region.style.gridTemplateColumns = 'repeat(' + Math.min(17, job.width) + ', 1fr)'
      for (let y = Math.min(bottom + 6, job.height); y >= bottom; y--)
        for (let j = left; j < Math.min(left + 17, job.width); j++) {
          const cell = node('span', x === j && y === row ? '✚' : '')
          cell.style.background = job.colors[job.rows[y - 1][j]]
          if (x === j && y === row) cell.className = 'target'
          region.append(cell)
        }
      const bar = node('div', '', 'coachActions')
      const prev = action(msg('Back'), () => focus(k, pos - 1)),
        next = action(msg('Next'), () => focus(k, pos + 1))
      prev.disabled = pos === 0
      next.disabled = pos === issues.length - 1
      bar.append(
        prev,
        node('b', msg('{0} of {1}', pos + 1, issues.length)),
        next,
        action(msg('Preview correction'), () => {
          close()
          correct(item)
        }),
      )
      detail.append(
        region,
        node(
          'p',
          needle(job.first + x, job.bed) +
            ' · ' +
            msg(
              'Column {0} · Row {1} · Yarn {2} → {3}',
              x + 1,
              row,
              job.rows[row - 1][x] + 1,
              yarn + 1,
            ) +
            (length ? ' · ' + length + ' ' + msg('stitches') : ''),
        ),
        bar,
      )
    }
    groups.forEach(([name, list], k) => {
      const b = action(msg(name) + ' · ' + list.length + (list.length === 500 ? '+' : ''), () =>
        focus(k),
      )
      b.disabled = !list.length
      controls.append(b)
    })
    const found = groups.findIndex(([, list]) => list.length)
    if (found >= 0) focus(found)
    else summary()
    if (job.ribber) body.append(node('p', msg('Float analysis is for single-bed work.')))
    const low = contrastWarnings(job.colors)
    if (low.length) body.append(node('p', msg('Similar brightness') + ' · ' + low.join(', ')))
    buttons(
      action(msg('Plan yarns'), () => route('review')),
      action(msg('Edit pixels'), () => route('pixelEdit')),
    )
  }
  function setup() {
    const { pass } = bedState(job, start, first)!
    const range = needle(job.left, job.bed) + ' – ' + needle(job.right, job.bed)
    body.append(
      node('h3', msg('Set working needles') + ' · ' + range),
      machineBed(job, p.machineIndex),
      bedPicture(job, start, p.position.direction, true),
    )
    body.append(
      carriageGuide(job, p.machineIndex),
      node('p', msg('Check the controls on your model. Start with a swatch.')),
      node('strong', msg('Begin with a selection pass.') + ' ' + location(job, start)),
    )
    const yarns = job.mode === 'single' ? [0, 1] : [pass.yarn]
    for (const y of yarns) {
      const name = node('p')
      name.append(
        yarnChip(job.colors[y], y),
        [p.names[y], p.slots[y] && msg('feeder {0}', p.slots[y])].filter(Boolean).join(' · '),
      )
      body.append(name)
    }
    buttons(
      action(msg('Needle bed'), () => route('rangeSetup')),
      action(msg('Plan yarns'), () => route('review')),
    )
  }
  function practice() {
    const state = bedState(job, cursor, first)
    body.append(node('h3', msg('Simulation') + ' · ' + msg('Practice without a machine')))
    if (!state) {
      body.append(node('p', msg('All passes complete')), action(msg('Replay'), reset, true))
      return
    }
    const { pass, side } = state
    const right = selecting ? side === 'left' : side === 'right'
    const direction = selecting
      ? right
        ? msg('Select right →')
        : msg('← Select left')
      : right
        ? msg('Move right →')
        : msg('← Move left')
    const info = node(
      'p',
      selecting
        ? msg('Begin with a selection pass.')
        : msg('Knit next · {0}', location(job, cursor)),
    )
    const bed = bedPicture(job, cursor, first, selecting)
    const warning = node('p', '', 'coachWarning')
    warning.role = 'status'
    body.append(info, bed)
    const recent = node('div', '', 'recoveryRows')
    for (let n = cursor - 1; n >= Math.max(start, cursor - 4); n--) {
      const done = bedState(job, n, first)!
      const strip = node('div')
      const sw = node('canvas')
      sw.width = done.selected.length
      sw.height = 1
      const ctx = sw.getContext('2d')!
      done.selected.forEach((on, x) => {
        if (!on && job.mode !== 'single') return
        ctx.fillStyle = job.colors[on ? done.pass.yarn : 1] || '#ffffff'
        ctx.fillRect(x, 0, 1, 1)
      })
      strip.append(node('b', String(n + 1)), sw)
      recent.append(strip)
    }
    if (cursor > start) body.append(recent)
    if (selecting) {
      const sides = [action(msg('Left'), () => setSide(1)), action(msg('Right'), () => setSide(-1))]
      sides[side === 'left' ? 0 : 1].ariaPressed = 'true'
      buttons(node('strong', msg('Start side')), ...sides)
    } else {
      body.append(
        node(
          'strong',
          job.mode === 'single'
            ? msg('Load both yarns')
            : pass.blank
              ? msg('Ribber return')
              : msg(loaded === pass.yarn ? 'Keep yarn {0}' : 'Load yarn {0}', pass.yarn + 1),
        ),
      )
      if (job.mode !== 'single') {
        const yarns = job.colors.map((c, y) => {
          const b = action(p.names[y] || msg('Yarn {0}', y + 1), () => {
            loaded = y
            refresh()
          })
          b.prepend(yarnChip(c, y))
          b.ariaPressed = String(loaded === y)
          return b
        })
        buttons(...yarns)
      }
      const note = reminder(pass, true)
      if (note) body.append(node('p', note))
    }
    const move = (goingRight: boolean) => {
      if (goingRight !== right) {
        warning.textContent = msg('Wrong direction. Check the arrow.')
        return
      }
      if (!selecting && job.mode !== 'single' && pass.yarn !== loaded) {
        warning.textContent = msg('Change to yarn {0}', pass.yarn + 1)
        return
      }
      const strip = bed.querySelector('.shuttle')!
      const run = strip.animate(
        [
          { transform: 'translateX(0)' },
          { transform: 'translateX(' + (right ? '' : '-') + '900%)' },
        ],
        { duration: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 250 },
      )
      const at = cursor
      const phase = selecting
      run.onfinish = () => {
        if (!dlg.open || !bed.isConnected || cursor !== at || phase !== selecting) return
        if (!selecting) cursor++
        selecting = false
        refresh()
      }
    }
    buttons(
      action('← ' + msg('Left'), () => move(false), !right),
      action(msg('Right') + ' →', () => move(true), right),
      action(msg('Restart'), reset),
    )
    body.append(warning)
    warning.textContent = direction
    function setSide(n: number) {
      first = n * (cursor % 2 ? -1 : 1)
      refresh()
    }
    function reset() {
      cursor = start
      loaded = -1
      selecting = true
      refresh()
    }
    function refresh() {
      body.replaceChildren()
      practice()
    }
  }
  function help() {
    body.append(
      node('h3', msg('Troubleshooting')),
      node('p', msg('Stop the carriage before disconnecting.')),
    )
    for (const [problem, tip, id, button] of [
      [
        'Wrong yarn or row',
        'Check the fabric and carriage. If you undid stitches, choose the first pass to knit again.',
        'recover',
        'Recover',
      ],
      [
        'Needles do not match',
        'Check carriage, settings and needles before moving.',
        'rangeSetup',
        'Needle bed',
      ],
      [
        'No reply from the controller. Check the port and API version.',
        'Close other apps using the port first.',
        'device',
        'Connection',
      ],
      ['Long floats', 'Check your pattern', '', 'Check your pattern'],
    ]) {
      const detail = node('details')
      detail.append(
        node('summary', msg(problem)),
        node('p', msg(tip)),
        action(msg(button), () => (id ? route(id) : show(1))),
      )
      body.append(detail)
    }
  }
  function show(i: number) {
    step = i
    tabs.forEach((b, k) => (b.ariaPressed = String(i === k)))
    body.replaceChildren()
    foot.replaceChildren()
    dlg.dataset.topic = ['images', 'editing', 'modes', 'knitting', 'recovery'][i]
    if (!i) {
      summary()
      body.append(
        node(
          'p',
          msg(
            'Open a stitch-sized image or try a swatch from Library. For a photo, use Trace to choose a chart, adjust the grid, correct stitches and preview the knit.',
          ),
        ),
      )
      buttons(
        action(msg('Trace a photo or chart'), () => route('traceFile')),
        action(msg('Open image'), () => route('open')),
        action(msg('Join photos'), () => route('combine')),
        action(msg('Save project file'), () => open('saveProject')),
      )
      body.append(
        node(
          'p',
          msg(
            'Practice in Simulation first. Physical knitting still needs verification. Stop the carriage before disconnecting.',
          ),
        ),
      )
    } else if (i === 1) checks()
    else if (i === 2) setup()
    else if (i === 3) practice()
    else help()
    body.scrollTop = 0
    foot.append(
      action(msg('User guide (F1)'), () => open('guide')),
      node('span', msg('Step {0} of {1}', i + 1, tabs.length)),
      action(i < 4 ? msg(steps[i + 1]) : msg('Done'), () => (i < 4 ? show(i + 1) : close()), true),
    )
  }
  show(step)
  dlg.showModal()
}
