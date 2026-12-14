import { msg } from './i18n'
import { node, action } from './assistant'
import type { Chart } from './trace'

function field(text: string, control: HTMLElement) {
  const label = node('label', msg(text))
  label.append(control)
  return label
}
function count(n: number, max: number, min = 1) {
  const input = node('input')
  input.type = 'number'
  input.min = String(min)
  input.max = String(max)
  input.value = String(n)
  input.required = true
  return input
}
function choice(labels: string[]) {
  const select = node('select')
  labels.forEach((k) => select.add(new Option(msg(k))))
  return select
}
function tools(id: string, title: string) {
  const dialog = document.getElementById(id) as HTMLDialogElement
  const top = node('div', '', 'line')
  top.append(
    node('h2', msg(title)),
    action(msg('Close'), () => dialog.close()),
  )
  dialog.replaceChildren(top)
  dialog.showModal()
  return dialog
}
export function stampTool(chart: Chart, brush: number, use: (rows: number[][]) => void) {
  const dlg = tools('designStamp', 'Create motif')
  const kind = choice(['Diamond', 'Rectangle', 'Oval', 'Star', 'Border', 'Lettering', 'SVG'])
  const w = count(Math.min(13, chart.rows[0].length), chart.rows[0].length)
  const h = count(Math.min(13, chart.rows.length), chart.rows.length)
  const letters = node('input')
  letters.type = 'text'
  letters.ariaLabel = msg('Lettering')
  kind.ariaLabel = msg('Create motif')
  letters.value = 'A'
  letters.maxLength = 24
  const svg = node('input')
  svg.type = 'file'
  svg.ariaLabel = 'SVG'
  svg.accept = '.svg,image/svg+xml'
  const seed = count(4, 99)
  const ink = choice(chart.colors.map(() => 'Yarn'))
  for (const [i, o] of Array.from(ink.options).entries()) o.text = msg('Yarn {0}', i + 1)
  ink.selectedIndex = brush
  const paper = ink.cloneNode(true) as HTMLSelectElement
  paper.selectedIndex = brush === 0 ? Math.min(1, chart.colors.length - 1) : 0
  let image: HTMLImageElement | undefined
  const preview = node('canvas')
  const pair = node('div', '', 'pair'),
    palette = node('div', '', 'pair')
  pair.append(field('Width', w), field('Height', h))
  palette.append(field('Yarn', ink), field('Background', paper))
  const status = node('p')
  let stamp: number[][] = []
  const confirm = action(
    msg('Place motif'),
    () => {
      dlg.close()
      use(stamp)
    },
    true,
  )
  dlg.append(kind, pair, palette, letters, svg, field('Variation', seed), preview, status, confirm)
  function draw() {
    const k = kind.selectedIndex
    svg.hidden = k !== 6
    letters.hidden = k !== 5
    seed.parentElement!.hidden = k !== 4
    status.textContent = ''
    confirm.disabled = true
    if (
      !w.checkValidity() ||
      !h.checkValidity() ||
      (k === 4 && !seed.checkValidity()) ||
      (k === 6 && !image)
    )
      return
    const W = (preview.width = w.valueAsNumber),
      H = (preview.height = h.valueAsNumber)
    const ctx = preview.getContext('2d')!
    if (k === 5) {
      ctx.font = 'bold ' + H + 'px sans-serif'
      ctx.textBaseline = 'middle'
      ctx.textAlign = 'center'
      ctx.fillText(letters.value, W / 2, H * 0.54, W)
    } else if (k === 6) ctx.drawImage(image!, 0, 0, W, H)
    const data = ctx.getImageData(0, 0, W, H).data
    stamp = Array.from({ length: H }, (_, y) =>
      Array.from({ length: W }, (_, x) => {
        const dx = Math.abs(2 * x + 1 - W) / W,
          dy = Math.abs(2 * y + 1 - H) / H
        const distance = Math.hypot(dx, dy)
        const offset = (y * W + x) * 4
        const variation = seed.valueAsNumber
        const a = Math.min(x, W - x - 1),
          b = Math.min(y, H - y - 1)
        const marked =
          k === 0
            ? dx + dy <= 1
            : k === 1
              ? !a || !b
              : k === 2
                ? distance <= 1
                : k === 3
                  ? distance < 0.7 + 0.28 * Math.cos(8 * Math.atan2(dy, dx))
                  : k === 4
                    ? b === 0 ||
                      (a + b) % ((variation % 5) + 3) === 0 ||
                      (Math.abs(dx - dy) < 0.09 && b % 3 !== variation % 3)
                    : data[offset + 3] > 95 &&
                      (k === 5 || data[offset] + data[offset + 1] + data[offset + 2] < 620)
        const id = marked ? ink.selectedIndex : paper.selectedIndex
        ctx.fillStyle = chart.colors[id]
        ctx.fillRect(x, y, 1, 1)
        return id
      }),
    )
    confirm.disabled =
      ink.selectedIndex === paper.selectedIndex ||
      !stamp.some((row) => row.includes(ink.selectedIndex))
    if (confirm.disabled)
      status.textContent = msg('Check the yarn mapping before placing the motif.')
  }
  dlg.oninput = draw
  svg.onchange = async () => {
    const file = svg.files?.[0]
    image = undefined
    draw()
    if (!file) return
    const img = new Image()
    img.src = URL.createObjectURL(file)
    try {
      await img.decode()
      if (svg.files?.[0] === file) {
        image = img
        draw()
      }
    } catch {
      status.textContent = msg('Could not open file')
    } finally {
      URL.revokeObjectURL(img.src)
    }
  }
  dlg.onclose = () => {
    if (dlg.open) return
    dlg.oninput = null
    dlg.replaceChildren()
  }
  draw()
}

// Two adjacent crops, scaled to a common cross-axis. Preview and tracing
// share the final bitmap, including the overlap and ordering chosen here.
export function joinPhotos(use: (file: File) => void) {
  const dlg = tools('joinPhotos', 'Join photos')
  const files = [node('input'), node('input')]
  const axis = choice(['Top to bottom', 'Left to right'])
  axis.ariaLabel = msg('Join photos')
  const overlap = count(0, 80, 0)
  const preview = node('canvas'),
    status = node('p')
  const confirm = action(
    msg('Trace'),
    () => {
      confirm.disabled = true
      preview.toBlob((blob) => {
        if (blob && dlg.open && preview.isConnected) {
          dlg.close()
          use(new File([blob], 'AYAB.png', { type: 'image/png' }))
        } else confirm.disabled = false
      })
    },
    true,
  )
  const parts: HTMLCanvasElement[] = []
  files.forEach((f, i) => {
    f.type = 'file'
    f.accept = 'image/jpeg,image/png,image/webp'
    f.onchange = async () => {
      const file = f.files?.[0]
      confirm.disabled = true
      delete parts[i]
      if (!file) return
      try {
        const source = await createImageBitmap(file)
        try {
          if (file !== f.files?.[0]) return
          const scale = Math.min(1, 3072 / Math.max(source.width, source.height))
          const c = node('canvas')
          c.width = Math.max(1, Math.round(source.width * scale))
          c.height = Math.max(1, Math.round(source.height * scale))
          c.getContext('2d')!.drawImage(source, 0, 0, c.width, c.height)
          parts[i] = c
          draw()
        } finally {
          source.close()
        }
      } catch {
        status.textContent = msg('Could not open file')
      }
    }
    dlg.append(field(msg('Photo') + ' ' + (i + 1), f))
  })
  function draw() {
    confirm.disabled = true
    if (!parts[0] || !parts[1] || !overlap.checkValidity()) return
    const vertical = !axis.selectedIndex
    const cross = vertical ? 'width' : 'height',
      along = vertical ? 'height' : 'width'
    const size = Math.min(parts[0][cross], parts[1][cross])
    const [a, b] = parts.map((c) => (c[along] * size) / c[cross])
    const start = a - (Math.min(a, b) * overlap.valueAsNumber) / 100
    const scale = Math.min(1, 3072 / Math.max(size, start + b))
    preview[cross] = Math.max(1, Math.round(size * scale))
    preview[along] = Math.max(1, Math.round((start + b) * scale))
    const ctx = preview.getContext('2d')!
    ctx.scale(scale, scale)
    if (vertical) {
      ctx.drawImage(parts[0], 0, 0, size, a)
      ctx.drawImage(parts[1], 0, start, size, b)
    } else {
      ctx.drawImage(parts[0], 0, 0, a, size)
      ctx.drawImage(parts[1], start, 0, b, size)
    }
    status.textContent = preview.width + ' × ' + preview.height + ' px'
    confirm.disabled = false
  }
  axis.onchange = overlap.oninput = draw
  dlg.append(axis, field('Overlap (%)', overlap), preview, status, confirm)
  dlg.onclose = () => {
    if (dlg.open) return
    dlg.replaceChildren()
    parts.length = 0
  }
  draw()
}
