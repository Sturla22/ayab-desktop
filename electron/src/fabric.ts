import { Job, passAt, mask } from './pattern'

// Knit two twisted strands per stitch. Cache a small set of variations per yarn.
function loop(color: string, variant: number) {
  const tile = document.createElement('canvas')
  tile.width = 64
  tile.height = 86
  const c = tile.getContext('2d')!
  let seed = variant + 27
  const random = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296
  for (const side of [-1, 1]) {
    c.save()
    c.translate(32, 0)
    c.scale(side, 1)
    c.translate(1 + random() * 2, 0)
    const strand = (offset: number, width: number, paint: string) => {
      c.beginPath()
      c.moveTo(2 + offset, 62)
      c.bezierCurveTo(10 + offset, 49, 18 + offset, 40, 19 + offset, 12)
      c.lineWidth = width
      c.lineCap = 'round'
      c.strokeStyle = paint
      c.stroke()
    }
    c.shadowBlur = 5
    c.shadowColor = '#000b'
    c.shadowOffsetY = 4
    strand(0, 28, color)
    c.shadowBlur = 0
    c.shadowOffsetY = 0
    c.shadowColor = 'transparent'
    strand(-10, 6, '#0002')
    strand(11, 6, '#0003')
    strand(-3, 14, '#fff1')
    for (let i = 0; i < 24; i++) {
      const t = random() * 24 - 12
      c.globalAlpha = 0.05 + random() * 0.15
      strand(t, random() * 1.55 + 0.25, random() > 0.46 ? 'white' : 'black')
    }
    for (let i = 0; i < 90; i++) {
      const x = random() * 26 - 13,
        y = random() * 46 + 17
      c.globalAlpha = random() * 0.17
      c.beginPath()
      c.moveTo(x + 19 - (y - 16) ** 2 * 0.0065, y)
      c.lineTo(x + 14 - (y - 16) ** 2 * 0.0065, y + 6 * random())
      c.lineWidth = random() * 1.6 + 0.25
      c.strokeStyle = random() < 0.52 ? 'white' : 'black'
      c.stroke()
    }
    c.restore()
  }
  return tile
}
// Keep only the most recent palette. Repainting or zooming can reuse its tiles.
let palette = ''
let tiles: HTMLCanvasElement[][] = []

export function draw(
  canvas: HTMLCanvasElement,
  job: Pick<Job, 'rows' | 'colors' | 'width' | 'height'>,
  fabric: boolean,
  scale: number,
  aspect = 1,
) {
  const { rows, width, height, colors } = job
  const ratio = fabric ? 0.76 : aspect
  const density = Math.min(
    scale * 2,
    42,
    8192 / height / ratio,
    8192 / width,
    Math.sqrt(20000000 / (width * height)),
  )
  const w = Math.ceil(width * density),
    h = Math.ceil(height * ratio * density)
  canvas.width = w
  canvas.height = h
  canvas.style.width = width * scale + 'px'
  canvas.style.height = height * scale * ratio + 'px'
  const c = canvas.getContext('2d')!,
    dx = w / width,
    dy = h / height
  for (let r = 0; r < height; r++) {
    const y = (height - 1 - r) * dy
    rows[r].forEach((id, x) => {
      c.fillStyle = colors[id]
      c.fillRect(Math.floor(x * dx), Math.floor(y), Math.ceil(dx) + 1, Math.ceil(dy) + 1)
    })
  }
  if (fabric && dy > 2) {
    const key = colors.join(',')
    if (palette !== key) {
      tiles = colors.map((color) => Array.from({ length: 6 }, (_, i) => loop(color, i)))
      palette = key
    }
    c.fillStyle = '#0a0b134f'
    c.fillRect(0, 0, w, h)
    for (let r = 0; r < height; r++) {
      rows[r].forEach((id, x) => {
        const hash = Math.imul(x + 1, 35647) ^ Math.imul(r + 71, 19391)
        c.drawImage(tiles[id][Math.abs(hash) % 6], x * dx, (height - r - 1.26) * dy, dx, dy * 1.56)
      })
    }
  } else if (!fabric && dx > 6) {
    c.strokeStyle = '#192a3c40'
    c.beginPath()
    for (let i = 0; i < width; i++) {
      c.moveTo(i * dx, 0)
      c.lineTo(i * dx, h)
    }
    for (let i = 0; i < height; i++) {
      c.moveTo(0, i * dy)
      c.lineTo(w, i * dy)
    }
    c.stroke()
  }
}
export function strip(canvas: HTMLCanvasElement, job: Job, index: number) {
  const { yarn, row } = passAt(job, index)!
  const bits = mask(job, index)
  const w = (canvas.width = canvas.clientWidth * 2),
    h = (canvas.height = canvas.clientHeight * 2)
  const dx = w / (job.right - job.left + 1),
    c = canvas.getContext('2d')!
  c.fillStyle = '#eef3f5'
  c.fillRect(0, 0, w, h)
  c.beginPath()
  for (let x = -h; x < w; x += 10) {
    c.moveTo(x, h)
    c.lineTo(x + h, 0)
  }
  c.strokeStyle = '#79919c'
  c.lineWidth = 2.5
  c.stroke()
  for (let x = job.left; x <= job.right; x++) {
    const i = x - job.left
    if (bits[x >> 3] & (1 << (x % 8)) || job.mode === 'single') {
      c.fillStyle =
        job.colors[job.mode === 'single' ? job.rows[row - 1][x - job.first] : yarn] ?? '#fff'
      c.fillRect(i * dx, 0, dx, h)
    }
    c.fillStyle = '#ffffffce'
    c.fillRect(i * dx, 0, 2, h)
  }
}
