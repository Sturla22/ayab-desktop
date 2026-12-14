import { msg } from './i18n'
import { readWork, storeWork } from './storage'
import type { Chart } from './trace'
import type { Selection } from './stitch-tools'

type Motif = Chart & { name: string }
export function extractMotif(chart: Chart, area: Selection, name: string): Motif {
  const colors: string[] = []
  const ids = new Map<number, number>()
  const rows = chart.rows.slice(area.y, area.y + area.h).map((row) =>
    row.slice(area.x, area.x + area.w).map((id) => {
      if (!ids.has(id)) ids.set(id, colors.push(chart.colors[id]) - 1)
      return ids.get(id)!
    }),
  )
  return { name, colors, rows }
}

export async function motifs(
  chart: Chart,
  area: Selection | undefined,
  place: (rows: number[][]) => void,
) {
  const dialog = document.querySelector<HTMLDialogElement>('#motifLibrary')!
  const list = document.querySelector<HTMLSelectElement>('#motifList')!
  const name = document.querySelector<HTMLInputElement>('#motifName')!
  const save = document.querySelector<HTMLButtonElement>('#motifSave')!
  let confirmingRemoval = false
  const remove = document.querySelector<HTMLButtonElement>('#motifRemove')!
  const use = document.querySelector<HTMLButtonElement>('#motifUse')!
  const preview = document.querySelector<HTMLCanvasElement>('#motifPreview')!
  const map = document.getElementById('motifMap')!
  const status = document.getElementById('motifStatus')!
  const items = (await readWork<Motif[]>('motifs')) ?? []
  const current = () => items[list.selectedIndex]
  function refresh() {
    list.replaceChildren(
      ...items.map(
        (m, i) => new Option(m.name + ' · ' + m.rows[0].length + ' × ' + m.rows.length, String(i)),
      ),
    )
    list.disabled = remove.disabled = use.disabled = !items.length
    preview.hidden = !items.length
    map.replaceChildren()
    confirmingRemoval = false
    remove.textContent = msg('Remove')
    status.textContent = items.length
      ? msg('Choose a yarn for each motif color.')
      : msg('Select opposite corners in the editor to save your first motif.')
    if (items.length) show()
  }
  function mapped() {
    const mapping = Array.from(map.querySelectorAll('select'), (s) => s.selectedIndex)
    return current().rows.map((row) => row.map((id) => mapping[id]))
  }
  function paint() {
    const rows = mapped()
    preview.width = rows[0].length
    preview.height = rows.length
    const c = preview.getContext('2d')!
    rows.forEach((row, y) =>
      row.forEach((id, x) => {
        c.fillStyle = chart.colors[id]
        c.fillRect(x, y, 1, 1)
      }),
    )
  }
  function show() {
    confirmingRemoval = false
    remove.textContent = msg('Remove')
    const m = current()
    map.replaceChildren()
    for (const [i, color] of m.colors.entries()) {
      const label = document.createElement('label')
      const sample = document.createElement('i')
      sample.style.background = color
      const select = document.createElement('select')
      chart.colors.forEach((c, j) => select.add(new Option(msg('Yarn {0} · {1}', j + 1, c))))
      const exact = chart.colors.indexOf(color)
      select.selectedIndex = exact >= 0 ? exact : i % chart.colors.length
      select.onchange = paint
      label.append(sample, color, select)
      map.append(label)
    }
    paint()
    use.disabled = m.rows.length > chart.rows.length || m.rows[0].length > chart.rows[0].length
    status.textContent = use.disabled
      ? msg('This motif is larger than the chart.')
      : msg('Check the yarn mapping before placing the motif.')
  }
  async function commit(next: Motif[]) {
    save.disabled = remove.disabled = true
    try {
      await storeWork({ motifs: next })
      items.splice(0, items.length, ...next)
      name.value = ''
      refresh()
    } catch {
      status.textContent = msg('Could not update the local library.')
      remove.disabled = !items.length
    } finally {
      save.disabled = !area
    }
  }
  name.value = ''
  name.disabled = save.disabled = !area
  name.placeholder = area ? msg('Name the selection') : msg('Select a motif first')
  save.onclick = () => {
    if (!area || !name.value.trim()) {
      name.focus()
      return
    }
    void commit([extractMotif(chart, area, name.value.trim()), ...items])
  }
  remove.onclick = () => {
    if (!confirmingRemoval) {
      confirmingRemoval = true
      remove.textContent = msg('Confirm removal')
    } else void commit(items.filter((m) => m !== current()))
  }
  list.onchange = show
  use.onclick = () => {
    place(mapped())
    dialog.close()
  }
  dialog.onclose = () => {
    save.onclick = remove.onclick = use.onclick = list.onchange = null
    map.replaceChildren()
    dialog.onclose = null
  }
  refresh()
  dialog.showModal()
}
