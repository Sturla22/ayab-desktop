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

const {
  gridChoices,
  snapGrid,
  cardPattern,
  cardRows,
  fabricSize,
  cellAt,
} = require('../dist/trace')
const { findRepeat, checkRepeat, extractRepeat } = require('../dist/trace-repeat')

test('simple grids avoid pixel harmonics and snap opposing margins to dark rules', () => {
  const grid = raster(100, 100, (x, y) => (x % 10 && y % 10 ? 0xffffff : 0))
  assert.deepEqual(gridSize(grid, rectangle(0, 0, 100, 100), 200), [10, 10])
  assert.ok(gridChoices(grid, rectangle(4, 4, 92, 92), 200).some(([w, h]) => w === 10 && h === 10))
  const page = raster(280, 180, (x, y) =>
    (x - 20) % 20 === 0 || (y - 20) % 20 === 0 ? 0 : 0xffffff,
  )
  const crop = rectangle(16, 16, 248, 148)
  const snapped = snapGrid(page, crop, 12, 7)
  assert.deepEqual(snapped, rectangle(20, 20, 240, 140))
  assert.deepEqual(
    snapGrid(
      raster(280, 180, () => 0xffffff),
      crop,
      12,
      7,
    ),
    crop,
  )
})
test('a one-pixel shift of a narrow gray grid preserves all 68 passes of 391', () => {
  const { masks } = require('./flower.cjs')
  // Simulate a small printed chart with non-integer cell spacing. Gray rules
  // are brighter than the ink and darker than the paper.
  const scan = raster(57, 306, (x, y) => {
    const u = ((x + 0.5 - 6) * 8) / 45
    const v = ((y + 0.5 - 6) * 68) / 294
    if (Math.abs(u - Math.round(u)) < 0.1 || Math.abs(v - Math.round(v)) < 0.12) return 0x828282
    if (u < 0 || v < 0 || u >= 8 || v >= 68) return 0xdcdcdc
    return (masks[67 - Math.floor(v)] >> Math.floor(u)) & 1 ? 0x323232 : 0xdcdcdc
  })
  for (const crop of [rectangle(5, 5, 45, 294), rectangle(6, 7, 44, 293)]) {
    assert.deepEqual(gridSize(scan, crop, 200), [8, 68])
    const aligned = snapGrid(scan, crop, 8, 68)
    assert.deepEqual(aligned, rectangle(6, 6, 45, 294))
    const { rows } = trace(scan, aligned, 8, 68, 'blocks', 2, 155)
    assert.deepEqual(
      rows.reverse().map((row) => row.reduce((bits, bit, x) => bits | (bit << x), 0)),
      masks,
    )
  }
})
test('color edges survive an equal-brightness two-ink print', () => {
  const img = raster(120, 120, (x, y) =>
    (((x / 12) | 0) + ((y / 12) | 0)) % 2 ? 0x407060 : 0xa04060,
  )
  const crop = rectangle(0, 0, 120, 120)
  assert.deepEqual(gridSize(img, crop, 200), [10, 10])
  const c = trace(img, crop, 10, 10, 'blocks', 2, 155, { colorInk: true })
  assert.deepEqual(c.colors, ['#a04060', '#407060'])
  assert.equal(c.rows.flat().filter(Boolean).length, 50)
})
test('curve correction and light compensation recover a shaded bowed chart', () => {
  const crop = rectangle(0, 20, 240, 120)
  const img = raster(240, 160, (x, y) => {
    const u = (x + 0.5) / 240
    const row = Math.floor((y + 0.5 - 20 - 4 * u * (1 - u) * 12) / 20)
    const v = row % 2 === 0 ? 35 : Math.round(105 + 145 * u)
    return v * 0x010101
  })
  const rows = trace(img, crop, 12, 6, 'blocks', 2, 145, { bend: 0.1, normalize: true }).rows
  for (let y = 0; y < 6; y++) assert.deepEqual(rows[y], Array(12).fill(1 - (y % 2)))
  const click = project(crop, 0.1)(0.351, 0.572)
  assert.deepEqual(cellAt(crop, 0.1, 12, 6, click), { x: 4, y: 3 })
  assert.equal(cellAt(crop, 0, 12, 6, { x: 20, y: 1 }), undefined)
})
test('teaching the key separates plus, slash and cross in the chosen yarn order', () => {
  const img = raster(120, 20, (x, y) => {
    const i = (x % 20) - 10,
      j = y - 10
    return [
      Math.abs(i) <= 1 || Math.abs(j) <= 1,
      Math.abs(i - j) <= 1,
      Math.abs(Math.abs(i) - Math.abs(j)) <= 1,
    ][Math.floor(x / 20) % 3]
      ? 0
      : 0xffffff
  })
  const c = trace(img, rectangle(0, 0, 120, 20), 6, 1, 'symbols', 3, 140, {
    templates: [2, 0, 1].map((x) => ({ x, y: 0 })),
  })
  const examples = []
  trace(img, rectangle(0, 0, 120, 20), 6, 1, 'symbols', 3, 140, { suggest: examples })
  assert.deepEqual(examples.map((p) => p.x).sort(), [0, 1, 2])
  assert.deepEqual(c.rows, [[1, 2, 0, 1, 2, 0]])
  assert.equal(c.colors.length, 3)
})
test('a taught key reports a midway mark without changing the chosen stitch', () => {
  const img = raster(60, 20, (x, y) =>
    x < 20 || (x >= 40 && (y < 10 || (y === 10 && x < 50))) ? 0 : 0xffffff,
  )
  const uncertain = []
  const result = trace(img, rectangle(0, 0, 60, 20), 3, 1, 'symbols', 2, 140, {
    templates: [
      { x: 0, y: 0 },
      { x: 1, y: 0 },
    ],
    onAmbiguous: (x, y, other) => uncertain.push([x, y, other]),
  })
  assert.deepEqual(result.rows, [[0, 1, 1]])
  assert.deepEqual(uncertain, [[2, 0, 0]])
})
test('card mode rejects pilot dots, counts rows and handles reversed contrast', () => {
  const img = raster(288, 720, (x, y) => {
    const punched = (((x / 12) | 0) + ((y / 12) | 0)) % 3 === 0
    return ((x % 12) - 6) ** 2 + ((y % 12) - 6) ** 2 <= (punched ? 16 : 1) ? 0x222222 : 0xf5f5f5
  })
  const crop = rectangle(0, 0, 288, 720)
  assert.equal(cardRows(img, crop, 24), 60)
  const negative = { ...img, data: img.data.map((channel) => 255 - channel) }
  assert.equal(cardRows(negative, crop, 24, 0, true), 60)
  for (const invert of [true, false]) {
    const { rows } = trace(invert ? negative : img, crop, 24, 60, 'card', 2, 155, { invert })
    rows.forEach((r, y) => r.forEach((v, x) => assert.equal(v, Number((x + y) % 3 === 0))))
  }
  const join = [1, 1],
    a = [1, 0],
    b = [0, 1],
    c = [0, 0]
  const trimmed = cardPattern([join, join, a, b, c, join, join], true, 2)
  assert.deepEqual(trimmed.rows, [c, a, b])
  assert.equal(trimmed.sourceRow(2), 3)
  assert.deepEqual(cardPattern([join, a, b, join], true, 1).rows, [join, a, b, join])
})
test('fabric pitch plus measured gauge gives a stitch grid, featureless cloth declines', () => {
  const crop = rectangle(0, 0, 240, 120)
  const knit = raster(240, 120, (x, y) => {
    const grooves = Math.abs((x % 12) - 6) <= 1 || Math.abs((y % 8) - 4) <= 1
    return grooves ? 0x303744 : 0x9ca6bf
  })
  assert.deepEqual(fabricSize(knit, crop, 200, 1.5), [20, 15])
  assert.deepEqual(
    fabricSize(
      raster(240, 120, () => 0x555555),
      crop,
      200,
      1.5,
    ),
    [0, 0],
  )
  assert.equal(trace(knit, crop, 20, 15, 'fabric', 2, 145).rows.length, 15)
})
test('find both repeat axes, suggest outliers, respect ties and extract from the knitting origin', () => {
  const rows = Array.from({ length: 13 }, (_, y) =>
    Array.from({ length: 20 }, (_, x) => ((y % 3) * 2 + (x % 5)) % 4),
  )
  rows[4][3] = 5
  assert.deepEqual(findRepeat(rows), [5, 3])
  assert.deepEqual(checkRepeat(rows, 5, 3), [{ x: 3, y: 4, yarn: 1 }])
  assert.equal(rows[4][3], 5)
  assert.deepEqual(checkRepeat(rows, 0, 3), [])
  assert.deepEqual(
    extractRepeat(rows, 5, 3),
    rows.slice(10).map((r) => r.slice(0, 5)),
  )
  assert.deepEqual(checkRepeat([[1, 0, 2, 0, 1, 0, 2, 0]], 2, 1), [])
  assert.deepEqual(
    findRepeat([
      [0, 0, 0, 0],
      [0, 0, 0, 0],
    ]),
    [4, 2],
  )
})

test('finds two separate printed charts and declines a blank page', () => {
  const { detectCharts } = require('../dist/detect')
  const page = raster(300, 200, (x, y) => {
    if (y < 30 || y >= 150 || !((x >= 20 && x < 100) || (x >= 160 && x < 260))) return 0xffffff
    return x % 10 === 0 || y % 10 === 0 ? 0 : 0xc8c8c8
  })
  const regions = detectCharts(page)
  assert.deepEqual(regions, [
    { x: 20, y: 30, w: 80, h: 120 },
    { x: 160, y: 30, w: 100, h: 120 },
  ])
  for (const { x, y, w, h } of regions)
    assert.deepEqual(gridSize(page, rectangle(x, y, w, h), 200), [w / 10, h / 10])
  assert.deepEqual(detectCharts(raster(300, 200, () => 0xffffff)), [])
})

test('use a continuous frame and its paper margin only when all four sides agree', () => {
  const { chartCorners } = require('../dist/detect')
  const page = raster(200, 200, (x, y) => {
    const d = Math.min(x, y, 199 - x, 199 - y)
    return d < 5 || d >= 10 ? 0 : 0xffffff
  })
  const r = { x: 0, y: 0, w: 200, h: 200 }
  const crop = chartCorners(page, r)
  for (const [i, pt] of rectangle(10, 10, 180, 180).entries())
    assert.ok(Math.hypot(pt.x - crop[i].x, pt.y - crop[i].y) < 0.01)
  assert.deepEqual(
    chartCorners(
      raster(200, 200, () => 0xffffff),
      r,
    ),
    rectangle(0, 0, 200, 200),
  )
})
test('selection moves read the original, reject clipping, and tile with the selected origin', () => {
  const { selection, placement, paintTargets } = require('../dist/stitch-tools')
  const rows = [[0, 1, 2, 3, 4]]
  const area = selection({ x: 2, y: 0 }, { x: 1, y: 0 })
  const changed = (operation, x) => {
    const next = [...rows[0]]
    for (const cell of placement(rows, area, { x, y: 0 }, operation)) {
      assert.equal(next[cell.x], cell.before)
      next[cell.x] = cell.after
    }
    return next
  }
  assert.deepEqual(changed('move', 2), [0, 0, 1, 2, 4])
  assert.deepEqual(changed('copy', 2), [0, 1, 1, 2, 4])
  assert.deepEqual(changed('move', 4), rows[0])
  assert.deepEqual(changed('tile', 1), [2, 1, 2, 1, 2])
  assert.deepEqual(paintTargets({ x: 2, y: 0 }, 5, 3, true, true), [
    { x: 2, y: 0 },
    { x: 2, y: 2 },
  ])
  assert.deepEqual(paintTargets({ x: 3, y: 0 }, 5, 1, false, false, area), [
    { x: 1, y: 0 },
    { x: 3, y: 0 },
  ])
})
test('key suggestions provide distinct symbol and ink examples and flag ambiguous cells', () => {
  const crop = rectangle(0, 0, 80, 20)
  const image = raster(80, 20, (x, y) =>
    x < 20 ? 0xffffff : x < 40 ? 0 : x < 60 ? 0xffffff : 0x808080,
  )
  for (const mode of ['blocks', 'symbols']) {
    const suggest = []
    trace(image, crop, 4, 1, mode, 2, 128, { suggest })
    assert.deepEqual(suggest, [
      { x: 0, y: 0 },
      { x: 1, y: 0 },
    ])
    const flagged = []
    const result = trace(image, crop, 4, 1, mode, 2, 128, {
      templates: suggest,
      onAmbiguous: (...args) => flagged.push(args),
    })
    assert.deepEqual(result.rows, [[0, 1, 0, 0]])
    if (mode === 'blocks') assert.deepEqual(flagged, [[3, 0, 1]])
  }
  const issues = []
  trace(image, crop, 4, 1, 'blocks', 2, 128, { onAmbiguous: (...args) => issues.push(args) })
  assert.deepEqual(issues, [[3, 0, 1]])
})
test('follow a bowed stitch texture and reject a featureless crop', () => {
  const { followFabric, cellAt } = require('../dist/trace')
  const crop = rectangle(0, 0, 392, 192)
  const image = raster(392, 192, (x, y) => {
    const v = (y + 0.5) / 12 - 0.8 * Math.sin((Math.PI * (x + 0.5)) / 392)
    const yarn = (Math.floor(v) + Math.floor(x / 14)) % 2 ? 180 : 70
    return Math.round(yarn + 35 * Math.cos(2 * Math.PI * v)) * 0x010101
  })
  const weave = followFabric(image, crop, 28, 16)
  assert.ok(weave)
  function errors(warp) {
    const { rows, colors } = trace(image, crop, 28, 16, 'fabric', 2, 128, { weave: warp })
    return rows
      .flatMap((row, y) =>
        row.map((id, x) => Number(colors[id] > '#808080' !== Boolean((x + y) % 2))),
      )
      .reduce((a, b) => a + b, 0)
  }
  assert.ok(errors() > 100)
  assert.ok(errors(weave) < 10)
  const point = project(crop, 0, weave)(14.5 / 28, 7.5 / 16)
  assert.deepEqual(cellAt(crop, 0, 28, 16, point, weave), { x: 14, y: 7 })
  assert.equal(
    followFabric(
      raster(392, 192, () => 0x777777),
      crop,
      28,
      16,
    ),
    undefined,
  )
})

test('recover corners of a faint, tilted full-page grid', () => {
  const { detectCharts, chartCorners } = require('../dist/detect')
  const image = raster(420, 250, (x, y) => {
    const u = (x - 34 + 0.07 * (y - 13)) / 1.0049
    const v = y - 13 - 0.07 * u
    if (u < 0 || u >= 360 || v < 0 || v >= 200) return 0xf7f7f7
    return u % 18 < 2 || v % 20 < 2 || u >= 358 || v >= 198 ? 0xbababa : 0xffffff
  })
  const [r] = detectCharts(image)
  assert.ok(r?.corners)
  const crop = chartCorners(image, r)
  assert.deepEqual(gridSize(image, crop, 200), [20, 10])
})

test('learn from this crop only, skip hand edits and reject conflicting examples', () => {
  const { similarCorrections, rectangle } = require('../dist/trace')
  const image = { width: 40, height: 10, data: new Uint8ClampedArray(1600) }
  const args = [image, rectangle(0, 0, 40, 10), [[0, 0, 0, 0]]]
  for (const symbols of [true, false]) {
    const matches = similarCorrections(...args, [[1, 0, 0, 0]], symbols, 128)
    assert.equal(matches.length, 3)
    assert.deepEqual(matches[0], { x: 1, y: 0, yarn: 1 })
    assert.deepEqual(similarCorrections(...args, [[1, 0, 2, 0]], symbols, 128), [])
  }
})

test('learned crosses keep their yarn when the print shifts by a tenth of a cell', () => {
  const image = raster(80, 20, (x, y) => {
    const cell = Math.floor(x / 20)
    if (cell === 0) return 0xffffff
    if (cell === 1) return 0
    const dx = (x % 20) - 10 - (cell === 3 ? 2 : 0)
    return Math.abs(Math.abs(dx) - Math.abs(y - 10)) <= 1 ? 0 : 0xffffff
  })
  const result = trace(image, rectangle(0, 0, 80, 20), 4, 1, 'symbols', 3, 145, {
    templates: [0, 1, 2].map((x) => ({ x, y: 0 })),
  })
  assert.deepEqual(result.rows, [[0, 1, 2, 2]])
})
