// Numeric regression case from a machine-knit jacket. This is a rehearsal,
// not a garment pattern. The two-color marks are synthetic, not the motif.
// The sleeve counter starts after the rib. No network or external files.
const { piece, copyPiece } = require('../dist/garment')
const { sectionSettings } = require('../dist/project')
function panel(title, width, height, at = 1, rib = false) {
  const pixels = Array.from({ length: height }, (_, y) =>
    Array.from({ length: width }, (_, x) =>
      y + 1 >= at && ((x + 2 * y) % 7 === 0 || (x - y) % 8 === 0) ? 0xfbf7f0 : 0x143754,
    ),
  )
  const p = piece({
    version: 1,
    title,
    machineIndex: 4,
    pixels,
    colors: ['#143754', '#fbf7f0'],
    names: ['Blue', 'White'],
    slots: [],
    notes: [],
    limit: 2,
    settings: {
      mode: 'single',
      machine: 0,
      copies: 1,
      offset: 0,
      mirror: false,
      repeat: false,
      continuous: false,
      silent: false,
      align: 'center',
      start: 1,
    },
    position: { index: 0, finished: false, direction: 0, interrupted: '' },
    gauge: rib ? [28, 34] : [28, 40],
    tension: rib ? '4' : '8',
    sections: [],
  })
  return p
}
function step(row, text, kind = 'note', side = 'both', count = 1, times = 1, every = 1) {
  return { row, text, kind, side, count, times, every }
}
function jacket() {
  const back = panel('Back', 168, 233, 175)
  back.instructions = [
    step(1, '17 rib rows first. Transfer and reset the counter.'),
    step(175, 'Begin colorwork'),
    step(233, 'After this row, set aside both shoulders'),
  ]
  const front = panel('Left front', 84, 233, 175)
  front.castOn = 84
  front.goal = 55
  front.instructions = [
    step(175, 'Begin colorwork'),
    step(217, 'Neckline', 'hold', 'right', 10),
    step(218, '', 'hold', 'right', 1, 15),
  ]
  const sleeve = panel('Left sleeve', 140, 172, 134)
  sleeve.castOn = 84
  sleeve.goal = 140
  sleeve.instructions = [
    step(1, '24 rib rows first. Transfer and reset the counter.'),
    step(6, '', 'increase', 'both', 1, 28, 6),
    step(134, 'Begin colorwork'),
    step(172, 'Cast off after this row'),
  ]
  sleeve.project.sections = Array.from({ length: 29 }, (_, i) => ({
    through: i === 28 ? 172 : 6 * (i + 1) - 1,
    width: 84 + 2 * i,
  }))
  sleeve.project.settings = sectionSettings(
    sleeve.project.settings,
    sleeve.project.sections,
    0,
    140,
  )
  const band = panel('Button band', 11, 284, 1, true)
  const neck = panel('Neckband', 126, 30, 1, true)
  return {
    version: 2,
    title: 'Marius jacket · rehearsal',
    active: 0,
    pieces: [
      back,
      front,
      copyPiece(front, 'Right front', 1, true),
      sleeve,
      copyPiece(sleeve, 'Right sleeve', 3),
      band,
      neck,
    ],
  }
}
module.exports = { jacket, panel, step }
