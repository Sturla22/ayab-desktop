// Run with Electron so private files use a built-in local JPEG/PNG decoder.
const { nativeImage, app } = require('electron')
const fs = require('node:fs')
const path = require('node:path')
const { rectangle, gridChoices, snapGrid, trace, fabricSize } = require('../dist/trace')
const { findRepeat } = require('../dist/trace-repeat')
const { detectCharts, chartCorners } = require('../dist/detect')
const { masks } = require('./flower.cjs')

function decode(file) {
  const source = nativeImage.createFromPath(file)
  const { width, height } = source.getSize()
  if (!width || !height) throw Error('Cannot decode ' + path.basename(file))
  const data = source.toBitmap()
  for (let i = 0; i < data.length; i += 4) {
    const blue = data[i]
    data[i] = data[i + 2]
    data[i + 2] = blue
  }
  return { width, height, data }
}

function score(image, item, corners) {
  const mode = item.mode || 'blocks'
  const [w, h] = item.size
  const guessed =
    mode === 'fabric'
      ? fabricSize(image, corners, 200, item.gauge || 38 / 28)
      : (gridChoices(image, corners, 200)[0] ?? [0, 0])
  const result = { grid: guessed.join('×'), correctSize: guessed[0] === w && guessed[1] === h }
  // Isolate sampling errors by measuring them at the reference dimensions.
  const crop = mode === 'blocks' ? snapGrid(image, corners, w, h) : corners
  const { rows } = trace(
    image,
    crop,
    w,
    h,
    mode,
    item.colors || 2,
    item.cutoff ?? 155,
    item.options,
  )
  if (item.repeat) result.correctRepeat = String(findRepeat(rows)) === String(item.repeat)
  const labels =
    item.reference === '391'
      ? [...masks].reverse().map((m) => Array.from({ length: 8 }, (_, x) => (m >> x) & 1))
      : item.rows
  if (labels) {
    if (labels.length !== h || labels.some((r) => r.length !== w))
      throw Error('Reference dimensions differ')
    let corrections = 0
    rows.forEach((row, y) =>
      row.forEach((id, x) => {
        if (id !== Number(labels[y][x])) corrections++
      }),
    )
    result.corrections = corrections
    result.cells = w * h
    result.accuracy = +(100 * (1 - corrections / (w * h))).toFixed(2)
  }
  return result
}

// Ground truth selects the best proposed region for scoring only, like a user
// choosing a number on the page. Never pass its dimensions to the detector.
function overlap(r, corners) {
  const xs = corners.map((p) => p.x),
    ys = corners.map((p) => p.y)
  const l = Math.min(...xs),
    t = Math.min(...ys),
    right = Math.max(...xs),
    bottom = Math.max(...ys)
  const both =
    Math.max(0, Math.min(r.x + r.w, right) - Math.max(l, r.x)) *
    Math.max(0, Math.min(r.y + r.h, bottom) - Math.max(t, r.y))
  return both / (r.w * r.h + (right - l) * (bottom - t) - both)
}

function run(manifest) {
  const cases = JSON.parse(fs.readFileSync(manifest, 'utf8'))
  if (!cases.length) throw Error('Expected at least one benchmark case')
  for (const item of cases) {
    const image = decode(path.resolve(path.dirname(manifest), item.file))
    const crop =
      item.crop.length === 4 && typeof item.crop[0] === 'number'
        ? rectangle(...item.crop)
        : item.crop.map(([x, y]) => ({ x, y }))
    const start = performance.now()
    const regions = detectCharts(image).sort((a, b) => overlap(b, crop) - overlap(a, crop))
    const r = regions[0]
    const iou = r ? overlap(r, crop) : 0
    const detected = iou >= 0.75 ? score(image, item, chartCorners(image, r)) : undefined
    const ms = Math.round(performance.now() - start)
    const result = {
      regions: regions.length,
      overlap: +iou.toFixed(3),
      detected,
      manual: score(image, item, crop),
    }
    console.log(
      JSON.stringify({
        id: item.id,
        split: item.split || 'validation',
        ...result,
        ms,
        peakRSSMiB: Math.round(process.resourceUsage().maxRSS / 1024),
      }),
    )
  }
}
try {
  run(process.argv.at(-1))
  app.exit(0)
} catch (e) {
  console.error(e)
  app.exit(1)
}
