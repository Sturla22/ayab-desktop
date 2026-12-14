// Independent fixtures, in L4..R4 order (bit 0 = L4). The bulky bed
// uses 12 outputs wired to bits 3..14 and a different offset on return.
const { plan } = require('../../dist/pattern')
const families = [
  { id: 0, name: 'KH-910', bed: 200 },
  { id: 1, name: 'KH-930', bed: 200 },
  { id: 2, name: 'KH-270', bed: 112 },
]
function centered(machine) {
  const two = [0, 1, 0, 1, 0, 1, 0, 1],
    three = [0, 1, 2, 0, 1, 2, 0, 1]
  function swatch(mode, masks, yarns, rows = [three], resume = 0) {
    const job = plan(
      { rows, colors: ['#273648', '#eeeedd', '#cc8855'].slice(0, Math.max(...rows[0]) + 1) },
      {
        machine,
        mode,
        offset: 0,
        start: 1,
        copies: 1,
        mirror: false,
        resume,
        selectionDirection: resume ? -1 : 1,
      },
    )
    return { job, masks, yarns }
  }
  return [
    // Resume row two from the right. The first and second rows must differ.
    swatch('single', [0xaa, 0x55], '11', [two, two.slice().reverse(), two], 1),
    swatch('slip', [0x55, 0x55, 0xaa, 0xaa], '1122', [two]),
    swatch('classic', [73, 0, 146, 0, 36, 0], '112233'),
    swatch('middle', [73, 0, 36, 146], '1332'),
    swatch('pluto', [36, 146, 0, 73], '3221'),
    swatch('circular', [85, 0, 170, 0], '1122', [two]),
  ]
}
function outputs(machine, right) {
  if (machine !== 2) return [0, 1, 2, 3, 4, 5, 6, 7]
  return right ? [11, 12, 13, 14, 3, 4, 5, 6] : [5, 6, 7, 8, 9, 10, 11, 12]
}
module.exports = { families, centered, outputs }
