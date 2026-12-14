// Generate a portable, centered KH930 swatch and a pass-by-pass inspection sheet.
// Expected yarns and selections come from the independent printed 391 reference.
const fs = require('node:fs')
const path = require('node:path')
const assert = require('node:assert/strict')
const { masks, yarns, pixels } = require('./flower.cjs')
const { plan, mask, passAt } = require('../dist/pattern')
const { validateProject } = require('../dist/project')

const colors = ['#f4deb0', '#196558', '#e88623', '#d04069']
const project = {
  version: 1,
  title: 'KH930 · 391 verification',
  pixels: pixels.map((row) => row.map((id) => parseInt(colors[id - 1].slice(1), 16))),
  colors,
  machineIndex: 0,
  limit: 4,
  settings: {
    machine: 1,
    mode: 'slip',
    copies: 3,
    align: 'center',
    offset: 0,
    mirror: false,
    start: 1,
    repeat: false,
    silent: false,
    continuous: false,
  },
  names: ['Cream', 'Green', 'Orange', 'Pink'],
  slots: [],
  notes: [
    [1, 'Check both edges'],
    [10, 'Second flower · pink replaces orange'],
  ],
  gauge: [null, null],
  sections: [],
  position: { index: 0, direction: 0, finished: false, interrupted: '' },
}

function sheet() {
  const pattern = validateProject(project, [1])
  const job = plan(pattern, project.settings)
  assert.equal(job.left, 88)
  assert.equal(job.right, 111)
  assert.equal(job.passCount, masks.length)
  const lines = [
    'Physical pass,Design row,Pass within row,Yarn number,Yarn name,Selection from L12 to R12 (X selected),Observed',
  ]
  masks.forEach((expected, i) => {
    const bits = mask(job, i)
    const pass = passAt(job, i)
    assert.equal(pass.yarn + 1, Number(yarns[i]))
    for (let j = 0; j < 25; j++) assert.equal(bits[j], j >= 11 && j <= 13 ? expected : 0)
    const row = Array.from({ length: 8 }, (_, x) => (expected & (1 << x) ? 'X' : '.'))
      .join('')
      .repeat(3)
    lines.push(
      [i + 1, pass.row, pass.ordinal, pass.yarn + 1, project.names[pass.yarn], row, ''].join(','),
    )
  })
  return lines.join('\n') + '\n'
}
module.exports = { project, sheet }
if (require.main === module) {
  const folder = process.argv[2]
  assert.ok(folder, 'Supply a destination folder')
  const csv = sheet()
  fs.mkdirSync(folder, { recursive: true })
  fs.writeFileSync(
    path.join(folder, 'KH930-391.ayab.json'),
    JSON.stringify(project, null, 2) + '\n',
  )
  fs.writeFileSync(path.join(folder, 'KH930-391.csv'), csv)
}
