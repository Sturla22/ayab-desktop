import { msg } from './i18n'
import { node, action } from './assistant'
import { readWork, storeWork } from './storage'
import { downloadProject } from './calculator-ui'
import type { Project, Swatch } from './project'

export async function thumbnail(file: File) {
  const photo = await createImageBitmap(file)
  try {
    const scale = Math.min(1, 960 / Math.max(photo.width, photo.height))
    const canvas = node('canvas')
    canvas.width = Math.max(1, Math.round(photo.width * scale))
    canvas.height = Math.max(1, Math.round(photo.height * scale))
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(photo, 0, 0, canvas.width, canvas.height)
    return canvas.toDataURL('image/jpeg', 0.82)
  } finally {
    photo.close()
  }
}

export function notebook(
  p: Project,
  apply: (g: Project['gauge']) => void,
  setup: (project: Project) => void,
) {
  const dialog = document.getElementById('notebook') as HTMLDialogElement
  const name = node('input'),
    tension = node('input'),
    notes = node('textarea'),
    photo = node('input')
  name.type = tension.type = 'text'
  photo.type = 'file'
  photo.accept = 'image/jpeg,image/png,image/webp'
  const x = node('input'),
    y = node('input')
  for (const field of [x, y]) {
    field.type = 'number'
    field.min = '0.1'
    field.step = 'any'
    field.required = true
  }
  const picture = node('img')
  picture.alt = msg('Photo')
  const status = node('p')
  status.role = 'status'
  const list = node('select')
  list.ariaLabel = msg('Swatch notebook')
  const modeName = (s: Project) =>
    document.querySelector<HTMLOptionElement>('#mode option[value="' + s.settings.mode + '"]')!.text
  const machine = (s: Project) =>
    (document.getElementById('machine') as HTMLSelectElement).options[s.machineIndex].text
  const entries: Project[] = []
  const field = (key: string, input: HTMLElement) => {
    const label = node('label', msg(key))
    label.append(input)
    return label
  }
  const download = action(msg('Save project with photo'), () => void save(true))
  const add = action(msg('Save swatch'), () => void save(false), true)
  const use = action(msg('Apply gauge'), () => {
    if (!valid()) return
    apply([x.valueAsNumber, y.valueAsNumber])
    dialog.close()
  })
  const loadSetup = action(msg('Use machine, yarns and gauge'), () => {
    if (!valid()) return
    try {
      setup({ ...current(), tension: tension.value, gauge: [x.valueAsNumber, y.valueAsNumber] })
      dialog.close()
    } catch (e) {
      status.textContent = (e as Error).message
    }
  })
  const remove = action(msg('Remove'), async () => {
    if (list.selectedIndex <= 0) return
    if (!confirming) {
      confirming = true
      remove.textContent = msg('Confirm removal')
      return
    }
    const updated = entries.filter((_, i) => i !== list.selectedIndex - 1)
    try {
      await storeWork({ swatches: updated })
      entries.splice(0, entries.length, ...updated)
      refresh()
    } catch {
      status.textContent = msg('Could not update the local library.')
    }
  })
  const details = node('p')
  let confirming = false
  function current() {
    return entries[list.selectedIndex - 1] ?? p
  }
  function show() {
    confirming = false
    remove.textContent = msg('Remove')
    const project = current(),
      s = project.swatch
    name.value = s?.name ?? project.title
    tension.value = project.tension ?? s?.tension ?? ''
    loadSetup.disabled = project === p
    notes.value = s?.notes ?? ''
    photo.value = ''
    picture.hidden = !s?.photo
    if (picture.src) URL.revokeObjectURL(picture.src)
    picture.removeAttribute('src')
    if (s?.photo) {
      const bytes = Uint8Array.from(atob(s.photo.split(',')[1]), (ch) => ch.charCodeAt(0))
      picture.src = URL.createObjectURL(new Blob([bytes], { type: 'image/jpeg' }))
    }
    x.value = String(project.gauge[0] ?? '')
    y.value = String(project.gauge[1] ?? '')
    remove.disabled = project === p
    details.textContent = [
      machine(project),
      modeName(project),
      project.names.filter(Boolean).join(', '),
      project.title,
      project.tension ?? '',
    ]
      .filter(Boolean)
      .join(' · ')
    status.textContent = ''
  }
  function match(s: Project) {
    return s.machineIndex === p.machineIndex && s.settings.mode === p.settings.mode
  }
  function refresh(reset = true) {
    function score(s: Project) {
      if (!match(s)) return 0
      const yarns = p.names.map((v) => v.toLowerCase().trim()).filter(Boolean)
      return (
        1 +
        Number(
          yarns.length > 0 && yarns.every((y) => s.names.some((n) => n.toLowerCase().trim() === y)),
        )
      )
    }
    entries.sort((a, b) => score(b) - score(a))
    list.replaceChildren(
      new Option(msg('Project') + ' · ' + p.title),
      ...entries.map(
        (s, i) =>
          new Option(
            (score(s) === 2 ? '★★ ' : match(s) ? '★ ' : '') +
              s.swatch!.name +
              ' · ' +
              s.gauge.join(' × '),
            String(i),
          ),
      ),
    )
    if (reset) show()
  }
  function valid() {
    if (!x.reportValidity() || !y.reportValidity()) return false
    return true
  }
  async function save(exporting: boolean) {
    if (!valid() || !name.reportValidity()) return
    const base = current()
    const swatch: Swatch = {
      name: name.value.trim(),
      tension: tension.value,
      notes: notes.value,
      photo: base.swatch?.photo,
    }
    const saved: Project = {
      ...base,
      swatch,
      tension: tension.value,
      gauge: [x.valueAsNumber, y.valueAsNumber],
    }
    add.disabled = download.disabled = remove.disabled = true
    try {
      if (photo.files?.[0]) swatch.photo = await thumbnail(photo.files[0])
      if (exporting) downloadProject(saved)
      else {
        await storeWork({ swatches: [saved, ...entries] })
        entries.unshift(saved)
        refresh(false)
        list.selectedIndex = entries.indexOf(saved) + 1
        show()
        status.textContent = msg('Saved on this computer.')
      }
    } catch {
      status.textContent = msg('Could not update the local library.')
    } finally {
      add.disabled = download.disabled = false
      remove.disabled = current() === p
    }
  }
  name.required = true
  name.maxLength = 120
  tension.maxLength = 80
  notes.maxLength = 2000
  list.onchange = show
  const bar = node('div', '', 'coachTop')
  bar.append(
    node('h2', msg('Swatch notebook')),
    action(msg('Close'), () => dialog.close()),
  )
  const gauges = node('div', '', 'pair')
  gauges.append(field('Stitches', x), field('Design rows', y))
  const controls = node('div', '', 'coachActions')
  controls.append(add, use, loadSetup, download, remove)
  dialog.replaceChildren(
    bar,
    node('p', msg('★ Same machine and mode. Check yarn and tension before using this gauge.')),
    list,
    details,
    picture,
    field('Name', name),
    field('Tension', tension),
    node('h3', msg('Swatch gauge per 10 cm')),
    gauges,
    field('Notes', notes),
    field('Photo', photo),
    controls,
    status,
  )
  dialog.showModal()
  dialog.onclose = () => {
    if (picture.src) URL.revokeObjectURL(picture.src)
    if (dialog.open) return
    dialog.replaceChildren()
    dialog.onclose = null
  }
  refresh()
  add.disabled = true
  void readWork<Project[]>('swatches')
    .then((items) => {
      entries.push(...(items ?? []))
      refresh(false)
      add.disabled = false
    })
    .catch(() => (status.textContent = msg('Could not update the local library.')))
}
