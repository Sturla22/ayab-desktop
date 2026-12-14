const { test } = require('node:test')
const assert = require('node:assert/strict')
const { indexPixels, plan, passAt, mask, garden, needle } = require('../dist/pattern')
const { crc, frame, Decoder, Controller } = require('../dist/protocol')
const passes = (job) => Array.from({ length: job.passCount }, (_, i) => passAt(job, i))
const options = { machine: 1, mode: 'slip', start: 1, copies: 1, offset: 0, mirror: false }
const jobFor = (pixels, opts = {}) => plan(indexPixels(pixels, 6), { ...options, ...opts })

test('391 matches Qt yarn numbers and all 68 centered needle masks', () => {
  const { pixels, yarns, masks } = require('./flower.cjs')
  const job = jobFor(pixels)
  assert.equal(
    passes(job)
      .map((p) => p.yarn + 1)
      .join(''),
    yarns,
  )
  passes(job).forEach((p, i) => {
    const expected = Array(25).fill(0)
    // Printed chart reads left to right. Serial bytes put the left needle in bit 0.
    expected[12] = masks[i]
    assert.deepEqual(mask(job, i), expected)
  })
})
test('manual changes skip absent yarns, preserve numbers on mirror and start at a design row', () => {
  const job = jobFor(
    [
      [1, 2, 3, 4],
      [3, 2, 2, 4],
    ],
    { start: 2, mirror: true, copies: 2 },
  )
  assert.deepEqual(
    passes(job).map((p) => p.yarn),
    [1, 1, 2, 2, 3, 3],
  )
  assert.deepEqual(job.rows[1], [3, 1, 1, 2, 3, 1, 1, 2])
  assert.equal(passes(job)[5].ordinal, 6)
  assert.equal(passes(job)[0].row, 2)
})
test('KH-270 width, placement and single-bed two-color selection', () => {
  const job = jobFor(
    [
      [1, 2],
      [2, 1],
    ],
    { machine: 2, offset: -55, mode: 'single' },
  )
  assert.equal(job.passCount, 2)
  assert.equal(mask(job, 0).length, 14)
  assert.equal(mask(job, 1)[0], 2)
  assert.equal(needle(55, 112), 'L1')
  assert.equal(needle(56, 112), 'R1')
  assert.throws(() => jobFor([[1, 2]], { machine: 2, copies: 57 }))
  assert.throws(() => jobFor([[1, 2]], { offset: -100 }))
  assert.throws(() => jobFor([[1, 2]], { start: 2 }))
})
test('sample uses four yarns and reduction respects the color limit', () => {
  const pixels = garden()
  assert.equal(jobFor(pixels).passCount, 144)
  assert.equal(indexPixels(pixels, 2).colors.length, 2)
  assert.equal(indexPixels(pixels, 4).colors.length, 4)
})
test('API 6 golden CRC and SLIP packet framing across reads', () => {
  assert.equal(crc([1, 0, 10, 3]), 0x8a)
  assert.equal(crc([66, 0, 0, 1, 222, 173, 190, 239, ...Array(21).fill(0)]), 0xa7)
  const d = new Decoder(),
    packets = []
  const bytes = [...frame([192, 219, 42]), 192, 219, 1, 192, ...frame([5, 1])]
  for (const b of bytes) d.read(Buffer.from([b]), (p) => packets.push(p))
  assert.deepEqual(packets, [
    [192, 219, 42],
    [5, 1],
  ])
})
function machine(job, ack = [193, 0]) {
  const messages = [],
    decoder = new Decoder()
  const c = new Controller(job, (raw) => decoder.read(raw, (p) => messages.push(p)))
  c.info()
  c.receive([195, 6, 1, 0, 1])
  assert.deepEqual(messages[0], [3])
  assert.deepEqual(messages[1], [5, job.machine, crc([5, job.machine])])
  c.receive([197, 0])
  c.receive([132, 0, 0, 0, 0, 0, 0, 0, 0, 1])
  assert.deepEqual(messages[2].slice(0, 4), [1, job.first, job.first + job.width - 1, 0xa2])
  c.receive(ack)
  return { c, messages }
}
test('controller retries across wrap and resends the final blank before disconnect', () => {
  const job = jobFor(Array(66).fill([1, 2]))
  const { c, messages } = machine(job)
  for (let i = 0; i <= job.passCount; i++) {
    c.receive([130, i & 255, 0])
    const count = messages.length
    c.receive([130, i & 255, 0])
    assert.equal(c.status().line, i)
    const line = messages[count - 1 - Number(i === job.passCount)]
    assert.deepEqual(messages[count], line)
    assert.deepEqual(line.slice(4, -1), mask(job, i))
    assert.equal(line.at(-1), crc(line.slice(0, -1)))
  }
  assert.equal(c.phase, 'flush')
  assert.equal(messages.at(-2)[3], 1)
  assert.deepEqual(messages.at(-1), [3])
  c.receive([195, 6, 1, 0, 1])
  assert.equal(c.phase, 'last')
})
test('only a verified compact start enables short replies, including retries after wrap', () => {
  const { pixels, masks } = require('./flower.cjs')
  const job = jobFor(pixels, { repeat: true })
  for (const ack of [
    [193, 0],
    [193, 0, 128],
    [193, 0, 128, 0x75],
  ]) {
    const { c, messages } = machine(job, ack)
    c.receive([130, 0, 0])
    assert.equal(messages.at(-1)[0], 0x42)
    assert.equal(messages.at(-1).length, 30)
  }
  const { c, messages } = machine(job, [193, 0, 128, 0x74])
  for (let i = 0; i < 300; i++) {
    c.receive([130, i & 255, 0])
    const payload = [0x43, i & 255, passAt(job, i).yarn, 24, masks[i % masks.length]]
    assert.deepEqual(messages.at(-1), [...payload, crc(payload)])
    c.receive([130, i & 255, 0])
    assert.deepEqual(messages.at(-1), messages.at(-2))
  }
})
test('compact rows cover the last KH-270 byte, escaped data, dense fallback and final blank', () => {
  const j = jobFor(
    [
      [1, 1, 1, 1, 1, 1, 1, 1],
      [2, 2, 2, 2, 2, 2, 1, 1],
    ],
    { mode: 'single', machine: 2, align: 'right' },
  )
  const { c, messages } = machine(j, [193, 0, 128, 0x74])
  c.receive([130, 0, 0])
  c.receive([130, 1, 0])
  assert.deepEqual(messages.at(-1).slice(0, -1), [0x43, 1, 0, 26, 192])
  c.receive([130, 2, 0])
  assert.deepEqual(messages.at(-2).slice(0, -1), [0x43, 2, 0, 1])
  assert.deepEqual(messages.at(-1), [3])
  const dense = machine(jobFor([Array(200).fill(0)], { mode: 'single' }), [193, 0, 128, 0x74])
  dense.c.receive([130, 0, 0])
  assert.deepEqual(dense.messages.at(-1).slice(0, -1), [0x42, 0, 0, 0, ...Array(25).fill(255)])
})
test('color reduction preserves weighted colors and first-use ordering', () => {
  assert.deepEqual(
    indexPixels(
      [
        [0, 0x234567, 0x234567, 0x808080, 0xffffff],
        [0xffffff, 0xeac121, 0xabcdef, 0x123456, 0],
      ],
      3,
    ),
    {
      colors: ['#12263a', '#b5a151', '#e3eefa'],
      rows: [
        [0, 0, 0, 1, 2],
        [2, 1, 2, 0, 0],
      ],
    },
  )
})
test('reject unsupported APIs, wrong pass and controller errors', () => {
  const job = jobFor([[1, 2]])
  const { c } = machine(job)
  assert.throws(() => new Controller(job, () => {}).receive([195, 5, 1, 0, 1]))
  assert.throws(() => c.receive([130, 1, 0]))
  assert.throws(() => c.receive([132, 0x24]))
})

test('Qt yarn order and blank returns from row two across an odd-height repeat', () => {
  for (const [mode, n, expected] of [
    ['classic', 2, '100110011001'],
    ['classic', 3, '0-1-2-0-1-2-'],
    ['middle', 3, '1-200-211-20'],
    ['pluto', 3, '02-110-221-0'],
    ['circular', 2, '0-1-0-1-0-1-'],
  ]) {
    const job = jobFor(Array(3).fill([1, 2, 3].slice(0, n)), { start: 2, mode, repeat: true })
    for (let i = 0; i < expected.length; i++) {
      const p = passAt(job, i)
      assert.equal(p.blank ? '-' : String(p.yarn), expected[i], mode + ' pass ' + i)
      const bits = mask(job, i)
      for (let x = 0; x < job.bed; x++) {
        const y = x - job.first
        const selected =
          expected[i] !== '-' && Number(expected[i]) === (y < 0 || y >= job.width ? 0 : y)
        assert.equal(Boolean(bits[x >> 3] & (1 << (x % 8))), selected)
      }
    }
  }
})
test('cropped slip excludes unused colors without renumbering the visible yarns', () => {
  const job = jobFor([[1, 2, 3, 4, 5, 6]], { range: [90, 93], mirror: true, repeat: true })
  assert.deepEqual(job.rows, [[4, 3, 2, 1]])
  assert.deepEqual(
    passes(job).map((p) => p.yarn),
    [1, 1, 2, 2, 3, 3, 4, 4],
  )
  assert.equal(passAt(job, 8).yarn, 1)
  assert.deepEqual(mask(job, 8), mask(job, 0))
  assert.equal(job.left, 90)
  assert.equal(job.right, 93)
})
test('continuous ribber uses the working bed, muted start flags and KH-270 carriage', () => {
  const j = jobFor([[1, 2]], {
    mode: 'classic',
    machine: 2,
    range: [1, 100],
    align: 'right',
    continuous: true,
    silent: true,
    repeat: true,
  })
  const sent = [],
    d = new Decoder(),
    c = new Controller(j, (b) => d.read(b, (p) => sent.push(p)))
  c.receive([195, 6, 1, 0, 0])
  c.receive([197, 0])
  c.receive([132, 0, 2, 2, 0, 2, 0, 3, 2, 1])
  assert.deepEqual(sent.at(-1).slice(0, 4), [1, 1, 100, 0xa1])
  assert.equal(j.first, 99)
  c.receive([193, 0])
  for (let i = 0; i < 300; i++) c.receive([130, i & 255, 0])
  assert.equal(c.line, 299)
  assert.equal(sent.at(-1)[3], 0)
})
test('diagnostic commands require successful test mode and report sensor text', () => {
  const sent = [],
    d = new Decoder(),
    c = new Controller(jobFor([[1, 2]]), (b) => d.read(b, (p) => sent.push(p)), true)
  assert.throws(() => c.command(0x2a))
  c.receive([195, 6, 1, 0, 0])
  c.receive([197, 0])
  assert.deepEqual(sent.at(-1), [4])
  c.receive([196, 0])
  c.command(0x2a)
  assert.deepEqual(sent.at(-1), [42])
  c.receive([238, ...Buffer.from('Hall')])
  c.receive([238, ...Buffer.from(' 512')])
  assert.equal(c.status().result, 'Hall 512')
  assert.throws(() => c.command(4))
  c.command(0x2f)
  assert.deepEqual(sent.at(-1), [47])
})

test('36-row three-color ribber selects all six background needles once per design row', () => {
  for (const mode of ['classic', 'pluto', 'middle']) {
    const j = jobFor(Array(36).fill(Array(12).fill([1, 2, 3]).flat()), { mode, range: [79, 120] })
    const flanks = [79, 80, 81, 118, 119, 120]
    const totals = Array.from({ length: 36 }, () => flanks.map(() => 0))
    passes(j).forEach((pass, i) => {
      const bytes = mask(j, i)
      if (pass.blank) assert.ok(bytes.every((b) => b === 0))
      flanks.forEach((x, k) => (totals[pass.row - 1][k] += (bytes[x >> 3] >> (x % 8)) & 1))
    })
    for (const row of totals) assert.deepEqual(row, [1, 1, 1, 1, 1, 1], mode)
  }
})

const {
  location,
  selectionSide,
  changeOrder,
  yarnCue,
  sizeEstimate,
  floats,
  reductions,
} = require('../dist/guidance')
test('recovery uses a fresh wire counter, preserves a partial color pair and ends on a blank', () => {
  const j = jobFor([[1, 2, 3]], { resume: 3, selectionDirection: 1 })
  const { c, messages } = machine(j)
  for (const n of [0, 0, 1, 2, 3]) c.receive([130, n, 0])
  const lines = messages.filter((p) => p[0] === 66)
  assert.deepEqual(
    lines.map((p) => [p[1], p[2], p[3], p[16]]),
    [
      [0, 1, 0, 16],
      [0, 1, 0, 16],
      [1, 2, 0, 32],
      [2, 2, 0, 32],
      [3, 0, 1, 0],
    ],
  )
  assert.equal(c.phase, 'flush')
  assert.throws(() => machine({ ...j, selectionDirection: -1 }), /Wrong side/)
  assert.throws(() => jobFor([[1, 2, 3]], { resume: 6 }))
})
test('recovery preserves ribber rotation in later repeats and changes selection side', () => {
  // Qt's three-color sequence starts 3 2 blank 1, 1 3 blank 2.
  const j = jobFor([[1, 2, 3]], { mode: 'pluto', repeat: true, resume: 5 })
  assert.equal(location(j, 5), 'Repeat 2 · Row 1 · Pass 2/4 · Yarn 3')
  assert.equal(selectionSide(1, 5), 'right')
  assert.equal(selectionSide(-1, 5), 'left')
  const { c, messages } = machine(j)
  for (let i = 0; i < 2048; i++) {
    c.receive([130, i & 255, 0])
    const p = messages.at(-1)
    assert.equal(p[1], i & 255)
    assert.equal(p[3], 0)
    assert.deepEqual(p.slice(4, -1), mask(j, i + 5))
  }
})
test('manual yarn cues follow actual changes, including returning to a previous color', () => {
  const j = jobFor([
    [1, 2, 3],
    [1, 1, 3],
  ])
  assert.deepEqual(changeOrder(j), [0, 1, 2, 0, 2])
  assert.deepEqual(
    passes(j).flatMap((_, i) => (yarnCue(j, i) ? [i] : [])),
    [0, 2, 4, 6, 8],
  )
  assert.equal(yarnCue(j, 3, true), true)
  const two = jobFor(
    [
      [1, 2],
      [2, 1],
    ],
    { mode: 'single' },
  )
  assert.deepEqual(changeOrder(two), [])
  assert.equal(yarnCue(two, 1), false)
})
test('float spans use working stitches, with a gauge based on design rows', () => {
  const j = jobFor([[1, 2, 2, 2, 2, 2, 2, 1]], { copies: 2 })
  assert.deepEqual(floats(j, 6), [
    { row: 1, start: 1, length: 6, yarn: 0 },
    { row: 1, start: 9, length: 6, yarn: 0 },
  ])
  assert.equal(sizeEstimate(j, 20, 10), '8.0 × 1.0 cm')
  assert.equal(sizeEstimate(j, 0, 10), '')
  assert.deepEqual(reductions([[1, 2, 3]], ['#000001', '#000002'], [[0, 1, 1]]), {
    original: 3,
    changed: 1,
  })
})
test('GitHub updater rejects a digest mismatch and a truncated HEX, even with matching hash', async (t) => {
  const { downloadUno } = require('../dist/releases')
  const { createHash } = require('node:crypto')
  let body = ':00000001FF'
  t.mock.method(global, 'fetch', async () => new Response(body))
  const asset = { digest: 'sha256:incorrect' }
  await assert.rejects(downloadUno(asset), /verification/)
  const digest = () => 'sha256:' + createHash('sha256').update(body).digest('hex')
  asset.digest = digest()
  assert.equal((await downloadUno(asset)).toString(), body)
  body = ':00000001'
  asset.digest = digest()
  await assert.rejects(downloadUno(asset), /verification/)
})

test('a shaped section stops after the full color sequence and a blank, before changing width', () => {
  const rows = [
    [1, 2, 3],
    [3, 2, 1],
    [1, 3, 2],
  ]
  const first = jobFor(rows, { start: 2, end: 2 })
  assert.equal(first.passCount, 6)
  const { c, messages } = machine(first)
  for (let n = 0; n <= 6; n++) c.receive([130, n, 0])
  assert.equal(c.phase, 'flush')
  assert.equal(messages.at(-2)[3], 1)
  const second = jobFor(rows, { start: 3, range: [99, 100] })
  assert.deepEqual(
    passes(second).map((p) => p.row),
    [3, 3, 3, 3],
  )
  assert.equal(second.width, 2)
  assert.throws(() => jobFor(rows, { start: 2, end: 1 }))
  assert.throws(() => jobFor(rows, { end: 2, repeat: true }))
})

test('full-bed periods require a verified extension and survive retries and partial repeats', () => {
  const make = (width, prefix) =>
    plan(
      {
        colors: ['a', 'b'],
        rows: [
          Array.from(
            { length: width },
            (_, x) => 1 - ((prefix[(x >> 3) % prefix.length] >> (x & 7)) & 1),
          ),
        ],
      },
      { ...options, mode: 'single', machine: width === 112 ? 2 : 1 },
    )
  const ack = [193, 0, 0xa0, 0x57]
  const job = make(200, [0x41, 0x10, 4])
  for (const old of [
    [193, 0],
    [193, 0, 128, 0x74],
    [193, 0, 0xa0, 0x56],
  ]) {
    const { c, messages } = machine(job, old)
    c.receive([130, 0, 0])
    assert.deepEqual(messages.at(-1).slice(0, -1), [0x42, 0, 0, 0, ...mask(job, 0)])
  }
  for (const width of [112, 200])
    for (const prefix of [[0x55], [0, 4, 0], [0xc0, 0xdb, 13], [0x41, 0x10, 4]]) {
      const j = make(width, prefix)
      const { c, messages } = machine(j, ack)
      const payload = [0x44, 0, 0, 0, ...prefix]
      for (let retry = 0; retry < 2; retry++) {
        c.receive([130, 0, 0])
        assert.deepEqual(messages.at(-1), [...payload, crc(payload)])
      }
      c.receive([130, 1, 0])
      assert.deepEqual(messages.at(-2).slice(0, -1), [0x43, 1, 0, 1])
    }
  const irregular = make(
    200,
    Array.from({ length: 25 }, (_, i) => i + 1),
  )
  const { c, messages } = machine(irregular, ack)
  c.receive([130, 0, 0])
  assert.deepEqual(messages.at(-1).slice(0, -1), [0x42, 0, 0, 0, ...mask(irregular, 0)])
})

test('maximum six-yarn plan keeps row and ordinal at section and repeat boundaries', () => {
  const j = jobFor(Array(2000).fill([0, 1, 2, 3, 4, 5]), { start: 1999, repeat: true })
  assert.equal(j.passCount, 24)
  assert.equal(j.cycleLength, 24000)
  assert.deepEqual(passAt(j, 23), { row: 2000, yarn: 5, ordinal: 12, count: 12, blank: false })
  assert.deepEqual(passAt(j, 24024), { row: 1, yarn: 0, ordinal: 1, count: 12, blank: false })
})

test('portable project restores a multicolor pass across repeats and rejects broken settings', () => {
  const { validateProject, yarnsFor } = require('../dist/project')
  const pixels = garden()
  const settings = {
    ...options,
    copies: 2,
    mirror: true,
    align: 'center',
    repeat: true,
    silent: false,
    continuous: false,
  }
  const pattern = yarnsFor(pixels, 'slip', 4)
  const job = plan(pattern, settings)
  const index = job.passCount + 12
  const p = {
    version: 1,
    title: 'Swatch',
    pixels,
    settings,
    colors: pattern.colors,
    limit: 4,
    names: ['Moss'],
    slots: ['3'],
    notes: [[2, 'Shape']],
    machineIndex: 0,
    gauge: [28, 20],
    sections: [],
    position: { index, direction: 1, finished: false, interrupted: 'Check carriage' },
  }
  const restored = validateProject(JSON.parse(JSON.stringify(p)), [1, 2])
  const next = plan(restored, settings)
  assert.deepEqual(mask(next, index), mask(job, index))
  assert.deepEqual(passAt(next, index), passAt(job, index))
  for (const bad of [
    { version: 2 },
    { pixels: [[1, 2], [3]] },
    { machineIndex: 1 },
    { colors: ['red'] },
    { gauge: [0, 0] },
    { position: { ...p.position, index: -1 } },
    { settings: { ...settings, repeat: false } },
    { sections: [{ through: 100, width: 40 }] },
  ])
    assert.throws(() => validateProject({ ...p, ...bad }, [1, 2]))
})

test('manual shaping uses complete rows and refuses unsupported widths', () => {
  const { sectionSettings, sectionsFor } = require('../dist/project')
  const pattern = indexPixels(garden(), 4)
  const sections = sectionsFor('8 60\n16 55', 32, 200)
  const section = plan(pattern, sectionSettings({ ...options, repeat: true }, sections, 1, 60))
  assert.equal(section.repeat, false)
  assert.equal(section.width, 55)
  assert.equal(section.left, 73)
  assert.equal(passAt(section, 0).row, 9)
  assert.equal(passAt(section, section.passCount - 1).row, 16)
  assert.equal(passAt(section, section.passCount), undefined)
  assert.throws(() => sectionsFor('8 20\n8 30', 32, 200))
  assert.throws(() => sectionsFor('9 113', 32, 112))
  assert.throws(() => sectionSettings(options, sections, 0, 30))
})

test('KH930 verification project reproduces 391 three times across L12 to R12', () => {
  const { sheet } = require('./kh930-swatch.cjs')
  assert.equal(sheet().trim().split('\n').length, 69)
})

const calc = require('../dist/calculations')
const sample = require('./kh930-swatch.cjs').project
const { validateProject } = require('../dist/project')
const flower = validateProject(sample, [1])

test('42 cm at 28 stitches offers symmetric cropping, plain edges and both adjacent multiples', () => {
  const options = calc.fitOptions(117.6, 8, 200)
  assert.deepEqual(
    options.map((o) => o.width),
    [118, 118, 112, 120],
  )
  assert.equal(calc.needles(118, 200), 'L59 – R59')
  const tile = { colors: [], rows: [[0, 1, 2, 3, 4, 5, 6, 7]] }
  const [crop, border] = options.map((o) => calc.tileChart(tile, o, 1, false, 9)[0])
  assert.deepEqual([crop[0], crop.at(-1)], [1, 6])
  assert.deepEqual(border.slice(0, 4), [9, 9, 9, 0])
  assert.deepEqual(border.slice(-4), [7, 9, 9, 9])
  assert.equal(calc.tileChart(tile, options[0], 1, true)[0][0], 6)
  assert.deepEqual(
    calc.fitOptions(112, 8, 112).map((v) => v.width),
    [112],
  )
  assert.throws(() => calc.fitOptions(118, 8, 112))
  assert.equal(calc.fitOptions(200, 60, 200)[0].copies, 4)
})
test('swatch and hand conversion use independent axes and no intermediate rounding', () => {
  const g = calc.swatch(56, 72, 20, 20)
  assert.deepEqual(g, [28, 36])
  assert.deepEqual(calc.convert(96, 60, [24, 30], g), [112, 72])
  assert.deepEqual(calc.convert(96, 60, [24, 30], [28, 16]), [112, 32])
  assert.throws(() => calc.swatch(10, 10, 0, 10))
})
test('border yarn reordering preserves names, slots, colors and worksheet rows after reload', () => {
  const rows = calc.tileChart(flower, calc.fitOptions(118, 8, 200)[1], 18, false, 3)
  const p = calc.panelProject(
    { ...sample, slots: ['a', 'b', 'c', 'd'] },
    rows,
    [28, 36],
    [],
    'Border',
  )
  const chart = validateProject(JSON.parse(JSON.stringify(p)), [1])
  assert.equal(p.names[0], 'Pink')
  assert.equal(p.slots[0], 'd')
  assert.deepEqual(
    chart.rows.map((r) => r.map((y) => p.colors[y])),
    rows.map((r) => r.map((y) => sample.colors[y])),
  )
  assert.equal(p.settings.copies, 1)
  assert.equal(p.position.index, 0)
})
test('taper checklist agrees with each real section, including width changes that remove colors', () => {
  const { sectionSettings } = require('../dist/project')
  assert.deepEqual(
    calc.taper(48, 56, 40, 200).map((s) => s.through),
    [8, 16, 24, 32, 40],
  )
  assert.throws(() => calc.taper(48, 57, 40, 200))
  assert.throws(() => calc.taper(48, 56, 4, 200))
  const sections = calc.taper(8, 2, 18, 200)
  const work = calc.sectionWork(flower, sections, sample)
  for (const [i, s] of sections.entries()) {
    const job = plan(flower, sectionSettings({ ...sample.settings, copies: 1 }, sections, i, 8))
    assert.equal(work[i].passes, job.passCount)
    assert.equal(work[i].changes, calc.workload(job, 0, job.passCount).changes)
  }
  assert.deepEqual(calc.workload(plan(flower, sample.settings), 0, 68), { passes: 68, changes: 27 })
})
test('section area, yarn reserve, stock, held strands and weighted sample', () => {
  const area = calc.fabricArea(
    [
      { through: 40, width: 100 },
      { through: 100, width: 80 },
    ],
    [20, 20],
  )
  assert.equal(area, 2200)
  const budget = calc.yarnBudget(2000, 400, 16, 10, 150, 50, 400, 400)
  assert.deepEqual(budget, {
    estimated: 80,
    required: 88,
    length: 176,
    available: 100,
    remaining: 12,
  })
  assert.throws(() => calc.yarnBudget(100, 10, 5, 10, 20, 30, 400))
})
test('finishing worksheets keep openings apart and leave the correct shoulders', () => {
  assert.deepEqual(calc.pickups(10, 8), [1, 2, 3, 4, 6, 7, 8, 9])
  assert.throws(() => calc.pickups(4, 5))
  assert.deepEqual(calc.holes(24, 3, 2, 2), [
    [3, 4],
    [12, 13],
    [21, 22],
  ])
  assert.throws(() => calc.holes(8, 3, 2, 1))
  const edge = calc.shapingEdges(96, 60, 36, 8, 24, true)
  assert.deepEqual(edge.at(-1), { row: 60, gap: 36, inset: 8 })
  assert.throws(() => calc.shapingEdges(96, 60, 36, 32, 24, true))
})

test('manual shaping positions never overlap and wedges track cumulative held stitches', () => {
  assert.deepEqual(calc.transfers(10, 12), [3, 7])
  assert.deepEqual(calc.transfers(10, 5), [1, 3, 5, 7, 9])
  assert.throws(() => calc.transfers(10, 4))
  assert.deepEqual(calc.wedge(48, 16, 8).at(-1), ['7–8', 16, 32])
  assert.throws(() => calc.wedge(48, 16, 7))
  assert.throws(() => calc.wedge(48, 48, 8))
})

test('localized prompts reorder arguments without interpreting yarn names or user text', () => {
  const { msg, setMessages } = require('../dist/i18n')
  try {
    setMessages({ 'Load {0} using {1}': '{1} → {0}', Load: 'Þræða' })
    assert.equal(msg('Load {0} using {1}', 'Load {1} $&', 'A'), 'A → Load {1} $&')
    assert.equal(msg('New {0}', 'Load'), 'New Load')
    assert.equal(msg('constructor'), 'constructor')
  } finally {
    setMessages({})
  }
  assert.equal(msg('Load'), 'Load')
})

const { inspect, bedState, rowIndex, contrastWarnings, baseColumn } = require('../dist/inspection')
test('review a broken motif and an isolated stitch without editing the design', () => {
  const rows = Array.from({ length: 7 }, () => [
    1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1,
  ])
  rows[3][3] = 1
  const job = jobFor(rows)
  const snapshot = JSON.stringify(job.rows)
  const result = inspect(job, [])
  assert.equal(result.isolated.length, 1)
  assert.equal(result.mirror.length, 1)
  assert.equal(result.width, 6)
  assert.ok(result.repeat.some((f) => f.row === 4 && f.x === 3))
  assert.equal(JSON.stringify(job.rows), snapshot)
  assert.deepEqual(contrastWarnings(['#ffffff', '#101010', '#fcfcfc']), ['1 ↔ 3'])
  const cropped = jobFor([[1, 2, 3, 4]], { mirror: true, copies: 2, range: [96, 99] })
  for (let x = 0; x < 4; x++)
    assert.equal(
      cropped.rows[0][x],
      baseColumn(cropped, { rows: [[0, 1, 2, 3]], colors: [] }, true, x),
    )
})
test('practice and recovery use the same selections as the printed 391 and ribber fixtures', () => {
  for (const { job, masks } of require('./designs.cjs').designs) {
    masks.forEach((expected, i) => {
      const state = bedState(job, i, 1)
      assert.equal(
        state.selected.reduce((n, b, k) => n + (Number(b) << k), 0),
        expected,
      )
      assert.equal(state.side, i % 2 ? 'right' : 'left')
      assert.equal(rowIndex(job, state.pass.row, i), i - state.pass.ordinal + 1)
    })
    assert.equal(bedState(job, masks.length, 1), undefined)
  }
  const job = jobFor(
    [
      [1, 2],
      [1, 1],
      [2, 2],
    ],
    { start: 2, repeat: true },
  )
  assert.equal(rowIndex(job, 1, 0), job.passCount)
  assert.equal(rowIndex(job, 3, job.passCount), job.passCount + 6)
  assert.equal(rowIndex(job, 4, 0), undefined)
})
test('swatch projects round trip without changing masks and reject invalid photo data', () => {
  const { validateProject } = require('../dist/project')
  const p = structuredClone(require('./kh930-swatch.cjs').project)
  p.swatch = {
    name: 'test',
    tension: '5.5',
    notes: 'blocked',
    photo: 'data:image/jpeg;base64,/9j/2Q==',
  }
  assert.deepEqual(validateProject(JSON.parse(JSON.stringify(p)), [1]).colors, p.colors)
  p.swatch.photo = 'invalid'
  assert.throws(() => validateProject(p, [1]))
})
test('mitten tip has paired decreases, enough room for the thumb and a valid final row', () => {
  const { mitten } = require('../dist/calculations')
  const s = mitten(59, 94, 36, 13, 14, 200)
  assert.equal(s.at(-1).through, 94)
  assert.equal(s[0].width, 59)
  assert.ok(s.slice(1).every((a, i) => a.width === s[i].width - 2 && a.through > s[i].through))
  assert.throws(() => mitten(59, 50, 36, 13, 14, 200))
  assert.throws(() => mitten(115, 94, 36, 13, 14, 112))
})

test('all seven machine choices use the correct full bed and restart masks in all six modes', () => {
  const { models, bedWidth } = require('../dist/machines')
  const { centered } = require('./renode/families.cjs')
  assert.deepEqual(
    models.map((m) => m.family),
    [1, 1, 0, 1, 0, 1, 2],
  )
  for (const { name, family } of models) {
    const bed = name === 'KH-270' ? 112 : 200
    assert.equal(bedWidth(family), bed)
    for (const { job: swatch, masks, yarns } of centered(family)) {
      const job = plan(swatch, {
        ...options,
        mode: swatch.mode,
        machine: family,
        copies: bed / 8,
        resume: swatch.resume,
      })
      assert.deepEqual([job.left, job.right], [0, bed - 1])
      assert.equal(job.passCount - job.resume, masks.length)
      masks.forEach((byte, k) => {
        const i = job.resume + k
        const { pass, selected, side } = bedState(job, i, 1)
        assert.equal(pass.yarn + 1, Number(yarns[k]))
        assert.deepEqual(mask(job, i), Array(bed / 8).fill(byte), name + ' ' + job.mode)
        assert.equal(side, i % 2 ? 'right' : 'left')
        assert.equal(rowIndex(job, pass.row, i), i - pass.ordinal + 1)
        assert.ok(selected.every((on, n) => on === Boolean(byte & (1 << (n % 8)))))
      })
    }
  }
})
test('KH-270 library samples tile exactly to the AYAB limits', () => {
  const { bulkySample } = require('../dist/machines')
  for (const edge of [true, false]) {
    const job = jobFor(bulkySample(edge), {
      machine: 2,
      copies: edge ? 1 : 4,
      mode: edge ? 'single' : 'slip',
    })
    assert.deepEqual([job.width, job.height, job.n], [112, edge ? 8 : 16, edge ? 2 : 3])
    assert.deepEqual([needle(job.left, 112), needle(job.right, 112)], ['L56', 'R56'])
  }
})
