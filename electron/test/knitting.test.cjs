const { test } = require('node:test')
const assert = require('node:assert/strict')
const { indexPixels, plan, passAt, mask, garden, needle } = require('../dist/pattern')
const { crc, frame, Decoder, Controller } = require('../dist/protocol')
const options = { machine: 1, mode: 'slip', start: 1, copies: 1, offset: 0, mirror: false }
const jobFor = (pixels, opts = {}) => plan(indexPixels(pixels, 6), { ...options, ...opts })

test('391 matches Qt yarn numbers and all 68 centered needle masks', () => {
  const bloom = [
    '11111111',
    '11111111',
    '11111111',
    '11212111',
    '12212211',
    '22212221',
    '22131221',
    '21333121',
    '11131111',
  ]
  const job = jobFor(
    [...bloom, ...bloom.map((s) => s.replaceAll('3', '4'))].map((s) => Array.from(s, Number)),
  )
  const yarns = '11111111221122112211223311223311331111111122112211221122441122441144'
  const pairs = Buffer.from('ffffffd728936c11ee29c610458238ef10', 'hex')
  assert.equal(job.passes.map((p) => p.yarn + 1).join(''), yarns)
  job.passes.forEach((p, i) => {
    const expected = Array(25).fill(0)
    // Printed chart reads left to right. Serial bytes put the left needle in bit 0.
    expected[12] = parseInt(
      pairs[Math.floor(i / 2) % 17].toString(2).padStart(8, '0').split('').reverse().join(''),
      2,
    )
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
    job.passes.map((p) => p.yarn),
    [1, 1, 2, 2, 3, 3],
  )
  assert.deepEqual(job.rows[1], [3, 1, 1, 2, 3, 1, 1, 2])
  assert.equal(job.passes[5].ordinal, 6)
  assert.equal(job.passes[0].row, 2)
})
test('KH-270 width, placement and single-bed two-color selection', () => {
  const job = jobFor(
    [
      [1, 2],
      [2, 1],
    ],
    { machine: 2, offset: -55, mode: 'single' },
  )
  assert.equal(job.passes.length, 2)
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
  assert.equal(jobFor(pixels).passes.length, 144)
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
function machine(job) {
  const messages = [],
    decoder = new Decoder()
  const c = new Controller(job, (raw) => decoder.read(raw, (p) => messages.push(p)))
  c.info()
  c.receive([195, 6, 1, 0, 1])
  assert.deepEqual(messages[0], [3])
  assert.deepEqual(messages[1], [5, 1, crc([5, 1])])
  c.receive([197, 0])
  c.receive([132, 0, 0, 0, 0, 0, 0, 0, 0, 1])
  assert.deepEqual(messages[2].slice(0, 4), [1, job.first, job.first + job.width - 1, 2])
  c.receive([193, 0])
  return { c, messages }
}
test('controller retries across wrap and resends the final blank before disconnect', () => {
  const job = jobFor(Array(66).fill([1, 2]))
  const { c, messages } = machine(job)
  for (let i = 0; i <= job.passes.length; i++) {
    c.receive([130, i & 255, 0])
    const count = messages.length
    c.receive([130, i & 255, 0])
    assert.equal(c.status().line, i)
    const line = messages[count - 1 - Number(i === job.passes.length)]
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
        const selected = y < 0 || y >= job.width ? p.yarn === 0 : !p.blank && p.yarn === y
        assert.equal(Boolean(bits[x >> 3] & (1 << (x % 8))), selected)
      }
    }
  }
})
test('cropped slip excludes unused colors without renumbering the visible yarns', () => {
  const job = jobFor([[1, 2, 3, 4, 5, 6]], { range: [90, 93], mirror: true, repeat: true })
  assert.deepEqual(job.rows, [[4, 3, 2, 1]])
  assert.deepEqual(
    job.passes.map((p) => p.yarn),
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
  assert.deepEqual(sent.at(-1).slice(0, 4), [1, 1, 100, 1])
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
