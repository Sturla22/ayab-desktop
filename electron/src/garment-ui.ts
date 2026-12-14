import { yarnsFor, type Project } from './project'
import { node, action } from './assistant'
import { msg } from './i18n'
import { models } from './machines'
import { thumbnail } from './notebook'
import { downloadProject } from './calculator-ui'
import {
  maxPieces,
  maxProjectBytes,
  type Work,
  type Garment,
  type Piece,
  type Instruction,
  piece,
  validateWork,
  checkPiece,
  currentRow,
  copyPiece,
  instructionAt,
  resizePiece,
} from './garment'

function label(name: string, field: HTMLElement) {
  const el = node('label', msg(name))
  el.append(field)
  return el
}
function field(id: string, value: string, update: (v: string) => void) {
  const input = node('input')
  if (id) input.id = id
  input.type = 'text'
  input.value = value
  input.oninput = () => update(input.value)
  return input
}
function count(
  id: string,
  value: number | undefined,
  update: (n: number) => void,
  max = 2000,
  min = 1,
) {
  const input = field(id, String(value ?? ''), () => update(input.valueAsNumber))
  input.type = 'number'
  input.min = String(min)
  input.max = String(max)
  input.required = value !== undefined
  return input
}
function group(...children: HTMLElement[]) {
  const g = node('div', '', 'pieceFields')
  g.append(...children)
  return g
}
function choice<T extends string>(labels: Record<T, string>, value: T, update: (v: T) => void) {
  const select = node('select')
  for (const key of Object.keys(labels) as T[]) select.add(new Option(msg(labels[key]), key))
  select.value = value
  select.onchange = () => update(select.value as T)
  return select
}
function fold(name: string) {
  const el = node('details')
  el.append(node('summary', msg(name)))
  return el
}

export function garmentDialog(
  work: Work,
  apply: (g: Garment, samePiece: boolean) => void,
  ask: (title: string, body: string, action: string) => Promise<boolean>,
) {
  const dialog = document.querySelector<HTMLDialogElement>('#garment')!
  // Edits stay local until Apply. Esc cannot change the live chart or its cursor.
  const g: Garment =
    work.version === 2
      ? structuredClone(work)
      : { version: 2, title: work.title, active: 0, pieces: [piece(structuredClone(work))] }
  const original = g.pieces[g.active]
  const top = node('div', '', 'coachTop')
  const grid = node('div', '', 'coachGrid')
  const nav = node('nav'),
    body = node('section')
  const footer = node('div', '', 'coachFoot')
  const status = node('div')
  status.role = 'status'
  const report = (e: unknown) => (status.textContent = (e as Error).message)
  const title = field('garmentTitle', g.title, (v) => (g.title = v))
  title.ariaLabel = msg('Garment project')
  title.required = true
  const form = node('form')
  let busy = false
  const urls: string[] = []
  function cleanup() {
    for (const url of urls) URL.revokeObjectURL(url)
    urls.length = 0
  }
  function valid() {
    for (const input of form.querySelectorAll('input')) {
      if (!input.checkValidity()) {
        const panel = input.closest('details')
        if (panel) panel.open = true
        input.reportValidity()
        return false
      }
    }
    if (busy) return false
    const pending = body.querySelector<HTMLButtonElement>('#addEntry:enabled')
    if (pending) {
      pending.closest('details')!.open = true
      pending.focus()
      status.textContent = msg('Photo journal') + ' · ' + msg('Add entry')
      return false
    }
    return true
  }
  const commit = action(
    msg('Apply'),
    () => {
      if (!valid()) return
      try {
        apply(g, g.pieces[g.active] === original)
        dialog.close()
      } catch (e) {
        report(e)
      }
    },
    true,
  )
  commit.id = 'usePiece'
  form.onsubmit = (e) => e.preventDefault()
  top.append(
    node('h2', msg('Garment project')),
    title,
    action(msg('Cancel'), () => dialog.close()),
  )
  grid.append(nav, body)
  footer.append(status, commit)
  form.append(top, grid, footer)
  dialog.replaceChildren(form)
  dialog.showModal()
  dialog.onclose = () => {
    cleanup()
    dialog.replaceChildren()
    dialog.onclose = null
  }
  // Only copies and imports get new cursor positions while this dialog is open.
  const positions = new WeakMap<Project, number>()
  function rowOf(project: Project) {
    if (!positions.has(project)) positions.set(project, currentRow(project))
    return positions.get(project)!
  }
  function showList() {
    const progress = node(
      'strong',
      msg('Pieces') + ' · ' + g.pieces.filter((p) => p.done).length + ' / ' + g.pieces.length,
    )
    nav.replaceChildren(progress)
    g.pieces.forEach((p, i) => {
      const button = action('', () => {
        if (valid()) open(i)
      })
      button.ariaPressed = String(i === g.active)
      const project = p.project
      const state = p.done
        ? '✓ ' + msg('Done')
        : msg('Row {0} of {1}', rowOf(project), project.pixels.length)
      button.append(
        node('strong', project.title),
        node('small', state + (p.mirrored ? ' · ' + msg('Mirror left/right') : '')),
      )
      nav.append(button)
    })
    const importFile = node('input')
    importFile.type = 'file'
    importFile.accept = '.ayab.json'
    importFile.hidden = true
    importFile.id = 'addPieceFile'
    importFile.onchange = async () => {
      const file = importFile.files?.[0]
      if (!file || !valid()) return
      busy = true
      try {
        if (file.size > maxProjectBytes) throw Error(msg('Project is too large.'))
        const part = JSON.parse(await file.text())
        if (part?.version !== 1) throw Error(msg('Choose a single-piece project.'))
        validateWork(part)
        if (dialog.open && importFile.isConnected) add(piece(part))
      } catch (e) {
        report(e)
      } finally {
        busy = false
      }
    }
    nav.append(
      importFile,
      action('+ ' + msg('Add project file'), () => {
        if (valid()) importFile.click()
      }),
    )
  }
  function add(p: Piece) {
    if (g.pieces.length >= maxPieces) throw Error(msg('Project is too large.'))
    g.pieces.push(p)
    open(g.pieces.length - 1)
  }
  function open(i: number) {
    cleanup()
    status.textContent = ''
    g.active = i
    const p = g.pieces[i]
    const project = p.project
    const row = rowOf(project)
    showList()
    const name = field('pieceName', project.title, (v) => {
      project.title = v
      nav.querySelector('button[aria-pressed=true] strong')!.textContent = v
    })
    name.required = true
    const done = node('input')
    done.type = 'checkbox'
    done.id = 'pieceDone'
    done.checked = p.done
    done.onchange = () => {
      p.done = done.checked
      showList()
    }
    const finished = label('Done', done)
    finished.className = 'pieceDone'
    const tension = field(
      'pieceTension',
      project.tension ?? project.swatch?.tension ?? '',
      (v) => (project.tension = v),
    )
    const heading = group(label('Piece', name), label('Tension', tension), finished)
    const info = node('div', '', 'pieceInfo')
    const width = project.pixels[0].length * project.settings.copies
    const mode = document.querySelector<HTMLOptionElement>(
      '#mode option[value="' + project.settings.mode + '"]',
    )!.text
    info.append(
      node('strong', msg('{0} stitches × {1} rows', width, project.pixels.length)),
      node(
        'span',
        [models[project.machineIndex].name, mode, project.names.filter(Boolean).join(', ')]
          .filter(Boolean)
          .join(' · '),
      ),
    )
    const chart = node('canvas')
    drawChart(chart, project)
    info.append(chart)
    const upcoming = node('p', '', 'pieceCue')
    const issues = node('p', '', 'coachWarning')
    const instructions = fold('Row instructions')
    instructions.id = 'instructions'
    const summary = node('strong')
    const list = node('div')
    const resize = sizing(p, add, valid, report)
    const redraw = (resizeChanged = true) => {
      if (instructions.querySelector('input[type=number]:invalid')) return
      const result = checkPiece(p)
      if (resizeChanged && resize.size.open) resize.preview()
      issues.textContent = result.issues.join('\n')
      issues.hidden = !issues.textContent
      summary.textContent = msg('Stitches') + ' · ' + result.start + ' → ' + result.count
      upcoming.textContent = instructionAt(p, row)
        ? msg('Row {0}', row) + ' · ' + instructionAt(p, row)
        : instructionAt(p, row, true)
      upcoming.hidden = !upcoming.textContent
    }
    function renderSteps() {
      list.replaceChildren()
      for (const s of p.instructions) {
        const line = node('div', '', 'pieceStep')
        const kind = choice<Instruction['kind']>(
          { note: 'Notes', increase: 'Increase', decrease: 'Decrease', hold: 'Hold' },
          s.kind,
          (v) => {
            s.kind = v
            if (v === 'note') s.count = 1
            renderSteps()
          },
        )
        const first = group(
          label(
            'Row',
            count('', s.row, (v) => (s.row = v)),
          ),
          label('Action', kind),
        )
        if (s.kind !== 'note') {
          first.append(
            label(
              'Stitches',
              count('', s.count, (v) => (s.count = v), 200),
            ),
            label(
              'Edge',
              choice<Instruction['side']>(
                { both: 'Each side', left: 'Left', right: 'Right' },
                s.side,
                (v) => (s.side = v),
              ),
            ),
          )
        }
        const text = field('', s.text, (v) => (s.text = v))
        if (s.kind === 'note') {
          text.required = true
          text.pattern = '.*\\S.*'
        }
        const line2 = group(
          label(
            'Every N rows',
            count('', s.every, (v) => (s.every = v)),
          ),
          label(
            'Times',
            count('', s.times, (v) => (s.times = v)),
          ),
          label('Notes', text),
        )
        const remove = action(msg('Remove'), () => {
          p.instructions.splice(p.instructions.indexOf(s), 1)
          renderSteps()
        })
        line.append(first, line2, remove)
        list.append(line)
      }
      redraw()
    }
    const start = count('castOn', p.castOn, (v) => (p.castOn = v || undefined), 200)
    start.required = false
    start.placeholder = String(project.sections[0]?.width ?? width)
    const goal = count('goal', p.goal, (v) => (p.goal = v || undefined), 200)
    goal.required = false
    const addRow = action('+ ' + msg('Row'), () => {
      p.instructions.push({
        row,
        kind: 'note',
        every: 1,
        times: 1,
        text: '',
        count: 1,
        side: 'both',
      })
      renderSteps()
      list.lastElementChild!.querySelector('input')!.focus()
    })
    addRow.id = 'addInstruction'
    instructions.append(
      node('p', msg('Manual reminders before a row. Needle selection stays unchanged.')),
      group(label('Cast on', start), label('Final stitches', goal)),
      list,
      group(addRow, summary),
    )
    instructions.addEventListener('input', (event) => {
      if (event.target instanceof HTMLInputElement)
        redraw(event.target.type === 'number' || event.target.required)
    })
    instructions.addEventListener('change', (event) => {
      if (event.target instanceof HTMLSelectElement) redraw()
    })
    renderSteps()
    const linked = node('div', '', 'coachActions')
    if (p.link !== undefined) {
      const src = g.pieces[p.link]
      const sync = action(msg('Update from {0}', src.project.title), async () => {
        if (
          !valid() ||
          !(await ask(
            msg('Update from {0}', src.project.title),
            msg('Replace the chart, setup and instructions and reset this piece to the start?'),
            msg('Apply'),
          ))
        )
          return
        g.pieces[i] = { ...copyPiece(src, project.title, p.link, p.mirrored), journal: p.journal }
        open(i)
      })
      sync.disabled = p.done || !!project.position.interrupted
      linked.append(
        sync,
        action(msg('Unlink'), () => {
          if (!valid()) return
          delete p.link
          delete p.mirrored
          open(i)
        }),
      )
    }
    const copies = fold('Add a piece')
    const duplicate = (linked: boolean, mirror = false) => {
      if (!valid()) return
      try {
        add(
          copyPiece(
            p,
            project.title + ' · ' + (mirror ? msg('Mirror left/right') : msg('Copy')),
            linked ? i : undefined,
            mirror,
          ),
        )
      } catch (e) {
        report(e)
      }
    }
    copies.append(
      group(
        action(msg('Copy'), () => duplicate(false)),
        action(msg('Linked copy'), () => duplicate(true)),
        action(msg('Linked mirror'), () => duplicate(true, true)),
      ),
    )
    const more = fold('Details')
    const exportPiece = action(msg('Save piece only'), () => {
      if (!valid()) return
      try {
        validateWork(project)
        downloadProject(project)
      } catch (e) {
        report(e)
      }
    })
    const remove = action(msg('Remove'), async () => {
      if (busy || !(await ask(msg('Remove'), project.title, msg('Confirm removal')))) return
      g.pieces.splice(i, 1)
      for (const other of g.pieces) if (other.link !== undefined && other.link > i) other.link--
      open(Math.min(i, g.pieces.length - 1))
    })
    remove.disabled = g.pieces.length === 1 || g.pieces.some((a) => a.link === i)
    more.append(group(exportPiece, remove))
    body.replaceChildren(
      heading,
      info,
      linked,
      issues,
      upcoming,
      instructions,
      copies,
      resize.size,
      journal(
        p,
        urls,
        (v) => (busy = v),
        report,
        () => (status.textContent = ''),
      ),
      more,
    )
    body.scrollTop = 0
    nav
      .querySelector('[aria-pressed=true]')
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }
  open(g.active)
}

// Show the design, including mirrored repeats and the centered section widths.
function drawChart(canvas: HTMLCanvasElement, p: Project) {
  const { settings: s, sections } = p
  const { rows } = yarnsFor(p.pixels, s.mode, p.limit)
  canvas.width = rows[0].length * s.copies
  canvas.height = rows.length
  const ctx = canvas.getContext('2d')!
  let section = 0
  rows.forEach((r, y) => {
    if (sections[section]?.through === y) section++
    const width = Math.min(canvas.width, sections[section]?.width ?? canvas.width)
    const left = Math.ceil((canvas.width - width) / 2)
    for (let x = left; x < left + width; x++) {
      const col = (s.mirror ? canvas.width - 1 - x : x) % r.length
      ctx.fillStyle = p.colors[r[col]]
      ctx.fillRect(x, rows.length - 1 - y, 1, 1)
    }
  })
}

function sizing(
  p: Piece,
  add: (p: Piece) => void,
  valid: () => boolean,
  report: (e: unknown) => void,
) {
  const size = fold('Resize a copy')
  size.id = 'resizePiece'
  const { pixels, settings, gauge } = p.project
  const sample = node('canvas')
  const caption = node('strong')
  const create = action(msg('Add a piece'), () => {
    if (!valid()) return
    try {
      add(resizePiece(p, ...dimensions(), [gx.valueAsNumber, gy.valueAsNumber]))
    } catch (e) {
      report(e)
    }
  })
  const measure = (id: string, value: number | null) => {
    const input = count(id, value ?? undefined, preview, 5000, 0.01)
    input.step = 'any'
    input.required = false
    return input
  }
  const gx = measure('pieceGaugeX', gauge[0]),
    gy = measure('pieceGaugeY', gauge[1])
  const w = measure(
    'pieceWidth',
    gauge[0] ? Number(((pixels[0].length * settings.copies * 10) / gauge[0]).toFixed(2)) : null,
  )
  const h = measure(
    'pieceHeight',
    gauge[1] ? Number(((pixels.length * 10) / gauge[1]).toFixed(2)) : null,
  )
  function dimensions(): [number, number] {
    return [
      Math.round((w.valueAsNumber * gx.valueAsNumber) / 10),
      Math.round((h.valueAsNumber * gy.valueAsNumber) / 10),
    ]
  }
  function preview() {
    create.disabled = true
    sample.hidden = true
    if ([gx, gy, w, h].some((e) => !e.valueAsNumber || !e.validity.valid)) {
      caption.textContent = msg('Enter a positive stitch and row gauge.')
      return
    }
    const [width, height] = dimensions()
    try {
      const copy = resizePiece(p, width, height, [gx.valueAsNumber, gy.valueAsNumber])
      const result = checkPiece(copy)
      drawChart(sample, copy.project)
      sample.hidden = false
      caption.textContent = [msg('{0} stitches × {1} rows', width, height), ...result.issues].join(
        ' · ',
      )
      create.disabled = false
    } catch (e) {
      caption.textContent = (e as Error).message
    }
  }
  size.append(
    node('p', msg('Scale the chart and instructions. Check the copy before knitting.')),
    node('strong', msg('Swatch gauge per 10 cm')),
    group(label('Stitches', gx), label('Design rows', gy)),
    group(label('Piece width', w), label('Piece length', h)),
    node('small', 'cm'),
    sample,
    caption,
    create,
  )
  size.ontoggle = () => {
    if (size.open) preview()
  }
  return { size, preview }
}
function journal(
  p: Piece,
  urls: string[],
  busy: (b: boolean) => void,
  report: (e: unknown) => void,
  clearStatus: () => void,
) {
  const journal = fold('Photo journal')
  journal.id = 'pieceJournal'
  const notes = node('textarea'),
    file = node('input')
  file.type = 'file'
  file.accept = 'image/jpeg,image/png,image/webp'
  const list = node('div')
  function update() {
    for (const url of urls) URL.revokeObjectURL(url)
    urls.length = 0
    list.replaceChildren()
    for (const entry of p.journal) {
      const item = node('article')
      item.append(node('strong', entry.date), node('p', entry.text))
      if (entry.photo) {
        const img = node('img')
        const bytes = Uint8Array.from(atob(entry.photo.split(',')[1]), (ch) => ch.charCodeAt(0))
        img.src = URL.createObjectURL(new Blob([bytes], { type: 'image/jpeg' }))
        urls.push(img.src)
        img.alt = msg('Photo')
        item.append(img)
      }
      item.append(
        action(msg('Remove'), () => {
          p.journal.splice(p.journal.indexOf(entry), 1)
          update()
        }),
      )
      list.append(item)
    }
  }
  const enter = action(msg('Add entry'), async () => {
    const photo = file.files?.[0]
    if (!photo && !notes.value.trim()) return
    busy(true)
    notes.disabled = file.disabled = enter.disabled = discard.disabled = true
    try {
      const entry = {
        date: new Date().toISOString().slice(0, 10),
        text: notes.value.trim(),
        photo: photo ? await thumbnail(photo) : undefined,
      }
      p.journal.unshift(entry)
      clear()
      update()
    } catch (e) {
      report(e)
    } finally {
      busy(false)
      notes.disabled = file.disabled = false
      pending()
    }
  })
  enter.id = 'addEntry'
  const discard = action(msg('Cancel'), clear)
  function pending() {
    enter.disabled = discard.disabled = !notes.value.trim() && !file.files?.length
  }
  function clear() {
    notes.value = file.value = ''
    clearStatus()
    pending()
  }
  notes.oninput = file.onchange = pending
  pending()
  journal.append(label('Notes', notes), label('Photo', file), group(enter, discard), list)
  journal.ontoggle = () => {
    if (journal.open) update()
  }
  return journal
}
