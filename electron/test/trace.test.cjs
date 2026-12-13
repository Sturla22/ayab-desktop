const assert = require('node:assert/strict')
const { test } = require('node:test')
const { trace, rectangle, validCrop, project, gridSize } = require('../dist/trace')

function raster(width, height, pixel) {
  const data = new Uint8ClampedArray(width * height * 4)
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const rgb = pixel(x, y)
      data.set([rgb >> 16, (rgb >> 8) & 255, rgb & 255, 255], 4 * (x + y * width))
    }
  return { data, width, height }
}

test('native JPEG-like values threshold to one stitch per pixel, including corners', () => {
  const image = raster(160, 72, (x, y) => ((x + y) % 2 ? 0xededed : 0x141414))
  const grid = trace(image, rectangle(0, 0, 160, 72), 160, 72, 'blocks', 2, 128)
  assert.deepEqual(grid.colors, ['#ffffff', '#000000'])
  assert.equal(grid.rows.length, 72)
  grid.rows.forEach((row, y) =>
    assert.deepEqual(
      row,
      Array.from({ length: 160 }, (_, x) => 1 - ((x + y) % 2)),
    ),
  )
})
test('projective crop maps corners and center and rejects crossed handles', () => {
  const points = [
    { x: 20, y: 0 },
    { x: 80, y: 0 },
    { x: 100, y: 100 },
    { x: 0, y: 100 },
  ]
  assert.ok(validCrop(points))
  assert.ok(!validCrop([points[0], points[2], points[1], points[3]]))
  assert.ok(!validCrop(rectangle(1, 1, 0, 7)))
  const projectPoint = project(points)
  for (const [i, { x, y }] of rectangle(0, 0, 1, 1).entries()) {
    const p = projectPoint(x, y)
    assert.ok(Math.hypot(p.x - points[i].x, p.y - points[i].y) < 1e-6)
  }
  assert.equal(projectPoint(0.5, 0.5).y, 37.5)
})
test('recover aligned chart spacing from a crop and decline a blank page', () => {
  const crop = rectangle(18, 9, 320, 208)
  const image = raster(360, 230, (x, y) =>
    (x - 18) % 16 === 0 || (y - 9) % 16 === 0 ? 0 : 0xffffff,
  )
  assert.deepEqual(gridSize(image, crop, 112), [20, 13])
  assert.deepEqual(
    gridSize(
      raster(64, 64, () => 0xffffff),
      rectangle(0, 0, 64, 64),
      200,
    ),
    [0, 0],
  )
  const grid = trace(image, crop, 20, 13, 'blocks', 2, 128)
  assert.ok(grid.rows.every((row) => row.every((pixel) => pixel === 0)))
})
test('blank, dot, cross and fill remain separate despite printed grid lines', () => {
  const image = raster(80, 20, (x, y) => {
    const i = (x % 20) - 10,
      j = y - 10
    if (x % 20 < 2 || y < 2 || x >= 60) return 0
    if (x >= 40 ? Math.abs(Math.abs(i) - Math.abs(j)) <= 1 : x >= 20 && i * i + j * j <= 8) return 0
    return 0xffffff
  })
  const crop = rectangle(0, 0, 80, 20)
  assert.deepEqual(trace(image, crop, 4, 1, 'symbols', 4, 140).rows, [[0, 1, 2, 3]])
  assert.deepEqual(trace(image, crop, 4, 1, 'symbols', 2, 140).rows, [[0, 1, 1, 1]])
})
test('color sampling uses the selected region and keeps distinct flat yarns', () => {
  const image = raster(120, 80, (x, y) =>
    y < 20 ? 0 : [0x1054a2, 0xffffff, 0xe37858][Math.floor(x / 40)],
  )
  const result = trace(image, rectangle(0, 20, 120, 60), 3, 2, 'art', 3, 128)
  assert.deepEqual(result.colors, ['#1054a2', '#ffffff', '#e37858'])
  assert.deepEqual(result.rows, [
    [0, 1, 2],
    [0, 1, 2],
  ])
})

test('four yarns keep charcoal and red separate while merging shaded paper', () => {
  const inks = [0x483e34, 0x5e2d23, 0xb0a898, 0xc8bdae, 0xa17c69]
  const page = raster(50, 10, (x) => inks[Math.floor(x / 10)])
  const chart = trace(page, rectangle(0, 0, 50, 10), 5, 1, 'blocks', 4, 155)
  assert.deepEqual(chart.rows, [[0, 1, 2, 2, 3]])
})
