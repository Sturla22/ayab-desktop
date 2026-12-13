const { plan, indexPixels } = require('../dist/pattern')
const flower = require('./flower.cjs')
const options = { machine: 1, copies: 1, offset: 0, mirror: false, start: 1 }
const slip = plan(indexPixels(flower.pixels, 4), { ...options, mode: 'slip' })
const ribber = plan(indexPixels([[1, 2, 3, 1, 2, 3, 1, 2]], 3), { ...options, mode: 'classic' })
const soak = () => ({
  job: plan(indexPixels(Array(2000).fill([1, 2, 1, 2, 1, 2, 1, 2]), 2), {
    ...options,
    mode: 'single',
  }),
  masks: Array(2000).fill(0x55),
  yarns: '1'.repeat(2000),
})
const designs = [
  { ...flower, job: slip },
  { job: ribber, masks: [73, 0, 146, 0, 36, 0], yarns: '112233' },
]
// KH930 positions for the centered 8-needle pattern. From alignment (31)
// the right selector reaches R4 at 145. Return left to L4 at 112.
// Continue 13 steps beyond each edge before changing direction.
function traverse(i) {
  const right = i % 2 === 0
  return { steps: i === 0 ? 114 : right ? 46 : -46, clear: right ? 13 : -13, ms: i % 4 < 2 ? 1 : 2 }
}
module.exports = { designs, soak, traverse }
