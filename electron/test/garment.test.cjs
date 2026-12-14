const { test } = require('node:test')
const assert = require('node:assert/strict')
const {
  validateWork,
  activeProject,
  checkPiece,
  copyPiece,
  instructionAt,
  resizePiece,
  currentRow,
  useSetup,
} = require('../dist/garment')
const { sectionSettings, yarnsFor } = require('../dist/project')
const { plan, passAt, mask } = require('../dist/pattern')
const { jacket, panel, step } = require('./marius.cjs')

test('Marius jacket checks shaping, neckline discrepancy and independently mirrored sides', () => {
  const g = jacket()
  validateWork(g)
  const [back, front, right, sleeve] = g.pieces
  assert.equal(activeProject(g), back.project)
  assert.deepEqual(checkPiece(sleeve), { start: 84, count: 140, issues: [] })
  assert.equal(checkPiece(front).count, 59)
  assert.match(checkPiece(front).issues[0], /55.*59.*4/)
  assert.equal(right.instructions[1].side, 'left')
  assert.equal(front.instructions[1].side, 'right')
  assert.match(instructionAt(sleeve, 132), /Increase/)
  assert.equal(instructionAt(sleeve, 133, true), 'Row 134 · Begin colorwork')
  assert.equal(instructionAt(sleeve, 134), 'Begin colorwork')
  assert.equal(instructionAt(sleeve, 170), '')
  front.project.position.index = 216
  assert.equal(currentRow(front.project), 217)
  assert.equal(currentRow(right.project), 1)
  const saved = JSON.parse(JSON.stringify(g))
  validateWork(saved)
  assert.deepEqual(saved, g)
})
test('all jacket panels and all 29 sleeve ranges reach their final blank with the right widths', () => {
  const g = jacket()
  let rows = 0
  for (const { project: p } of g.pieces) {
    const source = yarnsFor(p.pixels, p.settings.mode, p.limit)
    const settings = p.sections.length
      ? p.sections.map((_, i) => sectionSettings(p.settings, p.sections, i, 140))
      : [p.settings]
    let next = 1
    for (const s of settings) {
      const job = plan(source, s)
      for (let i = 0; i < job.passCount; i++) {
        const row = passAt(job, i).row
        assert.equal(row, next++)
        if (p.sections.length) assert.equal(job.width, 84 + 2 * Math.floor(row / 6))
        const bits = mask(job, i)
        for (let k = 0; k < job.width; k++) {
          const x = job.left + k
          const col = x - Math.ceil((200 - p.pixels[0].length) / 2)
          const original = p.settings.mirror ? p.pixels[0].length - 1 - col : col
          assert.equal(!!(bits[x >> 3] & (1 << (x % 8))), p.pixels[row - 1][original] === 0x143754)
        }
        rows++
      }
      assert.ok(mask(job, job.passCount).every((b) => b === 0))
    }
    assert.equal(next, p.pixels.length + 1)
  }
  assert.equal(rows, 1357)
})
test('a linked mirror reflects the actual placement on odd widths and either bed', () => {
  for (const machine of [0, 1, 2])
    for (const align of ['left', 'center', 'right']) {
      const base = panel('Cuff', 11, 12)
      Object.assign(base.project.settings, {
        machine,
        align,
        range: [15, 94],
        offset: align === 'left' ? 1 : -1,
      })
      base.project.machineIndex = [2, 0, 6][machine]
      const other = copyPiece(base, 'Mate', 0, true)
      const selection = ({ project: p }) => {
        const job = plan(validateWork(p), p.settings)
        return mask(job, 1).flatMap((b) => Array.from({ length: 8 }, (_, i) => (b >> i) & 1))
      }
      assert.deepEqual(selection(base).reverse(), selection(other))
    }
})
test('row conflicts, invalid links, missing pieces, impossible shapes and corrupt photos are caught', () => {
  const p = panel('Hat', 32, 8)
  p.instructions = [step(4, '', 'hold', 'left', 20, 3, 4)]
  assert.equal(checkPiece(p).issues.length, 2)
  for (const corrupt of [
    (g) => (g.active = 7),
    (g) => (g.pieces[0].link = 1),
    (g) => (g.pieces[1].instructions[0].every = 0),
    (g) => (g.pieces[2].project.position.index = 2000),
    (g) => g.pieces[1].journal.push({ text: '', date: '', photo: 'broken' }),
  ]) {
    const g = jacket()
    corrupt(g)
    assert.throws(() => validateWork(g))
  }
})
test('scaled copy keeps notes and labels, protects original and checks bed limits', () => {
  const p = panel('Swatch', 20, 20)
  p.project.notes = [[5, 'Begin']]
  p.instructions = [step(10, '', 'increase', 'both', 2)]
  const copy = resizePiece(p, 40, 30, [28, 40])
  assert.equal(copy.project.pixels[0].length, 40)
  assert.equal(copy.project.pixels.length, 30)
  assert.deepEqual(copy.project.notes, [[8, 'Begin']])
  assert.equal(copy.instructions[0].count, 4)
  assert.equal(copy.instructions[0].row, 15)
  assert.equal(p.instructions[0].row, 10)
  assert.deepEqual(copy.project.names, p.project.names)
  assert.throws(() => resizePiece(p, 201, 30, [28, 40]))
})
test('a saved setup carries yarns and gauge, with checks for wrong techniques and bed sizes', () => {
  const p = panel('Panel', 140, 20).project
  const profile = panel('Test', 12, 12).project
  profile.names = ['Sea', 'Cloud']
  profile.tension = '7'
  const next = useSetup(p, profile)
  assert.deepEqual(next.names, profile.names)
  assert.equal(next.tension, '7')
  assert.equal(next.pixels, p.pixels)
  profile.settings.machine = 2
  profile.machineIndex = 6
  assert.throws(() => useSetup(p, profile))
  profile.settings.mode = 'slip'
  assert.throws(() => useSetup(p, profile))
})
test('real hat, headband, leg and sock dimensions round-trip, full-width blanket is too wide', () => {
  const sizes = [
    [172, 80],
    [172, 24],
    [150, 24],
    [150, 80],
    [144, 66],
    [64, 12],
    [64, 146],
    [64, 20],
    [64, 30],
    [32, 18],
    [64, 60],
    [32, 18],
  ]
  const pieces = sizes.map(([w, h], i) => panel(String(i), w, h))
  const work = { version: 2, title: 'Samples', pieces, active: 0 }
  validateWork(JSON.parse(JSON.stringify(work)))
  for (const p of pieces) assert.deepEqual(checkPiece(p).issues, [])
  assert.throws(() => validateWork(panel('Blanket', 340, 700).project))
})
test('copying an in-progress shaped piece starts at the first section, sizing keeps row one', () => {
  const p = jacket().pieces[3]
  p.project.settings = sectionSettings(p.project.settings, p.project.sections, 22, 140)
  assert.equal(currentRow(p.project), 132)
  assert.equal(currentRow(copyPiece(p, 'Another').project), 1)
  const last = structuredClone(p)
  last.project.settings = sectionSettings(last.project.settings, last.project.sections, 28, 140)
  delete last.project.settings.end
  assert.equal(currentRow(copyPiece(last, 'Mate').project), 1)
  const enlarged = resizePiece(p, 140, 258, [28, 60])
  assert.equal(enlarged.instructions[0].row, 1)
  assert.equal(enlarged.instructions[1].every, 9)
  assert.equal(enlarged.instructions[2].row, 201)
  assert.deepEqual(checkPiece(enlarged).issues, [])
  assert.throws(() => resizePiece(p, 140, 20, [28, 40]))
  assert.equal(currentRow(p.project), 132)
})
test('a transfer on the wrong row is flagged even if the final width is correct', () => {
  const p = jacket().pieces[3]
  const resized = resizePiece(p, 140, 193, [28, 45])
  assert.deepEqual(checkPiece(resized).issues, [])
  assert.match(instructionAt(resized, Math.round((168 * 193) / 172)), /Increase/)
  p.instructions[1].row++
  assert.equal(checkPiece(p).count, 140)
  assert.match(checkPiece(p).issues[0], /Row 6.*86.*84/)
  p.instructions[1].every = 0
  assert.match(checkPiece(p).issues[0], /Every N rows/)
})

test('the section plan supplies missing cast-on and final widths', () => {
  const p = jacket().pieces[3]
  delete p.castOn
  assert.deepEqual(checkPiece(p), { start: 84, count: 140, issues: [] })
  p.instructions = p.instructions.filter((s) => s.kind === 'note')
  assert.deepEqual(checkPiece(p), { start: 84, count: 140, issues: [] })
  p.castOn = 100
  assert.match(checkPiece(p).issues[0], /Row 1.*84.*100/)
})
