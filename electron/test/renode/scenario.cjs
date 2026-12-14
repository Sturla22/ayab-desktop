const assert = require('node:assert/strict')
const { Controller, Decoder } = require('../../dist/protocol')
const { families } = require('./families.cjs')
const { plan } = require('../../dist/pattern')

// The same left-edge job and packet checks run on both MCU families.
// Drop the first response so only the firmware's own retry can continue the job.
module.exports = function scenario(send, onDrop, machine = 1) {
  const { bed, name } = families[machine]
  const job = plan(
    { rows: [[0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0]], colors: ['#000000', '#ffffff'] },
    { machine, copies: 1, offset: 5 - bed / 2, mirror: false, start: 1, mode: 'single' },
  )
  const decoder = new Decoder()
  let lost
  const requests = []
  const controller = new Controller(job, (raw) => {
    decoder.read(raw, (p) => {
      if (p[0] === 0x42 || p[0] === 0x43) {
        requests.push(p[1])
        const bits = Array(bed / 8).fill(0)
        if (p[1] === 0) {
          bits[0] = 0x55
          bits[1] = 0x05
          assert.equal(p[3], 0)
          if (!lost) {
            lost = raw
            onDrop()
            return
          }
          assert.deepEqual(raw, lost)
        } else assert.equal(p[3], 1)
        assert.deepEqual(p.slice(4, -1), p[0] === 0x42 ? bits : bits.slice(0, p[1] === 0 ? 2 : 0))
      }
      send(raw)
    })
  })
  function verify() {
    assert.deepEqual(requests, [0, 0, 1])
    assert.equal(controller.phase, 'last')
    console.log(
      name,
      'API 6 firmware',
      controller.version,
      'passed retry, alternating needle selection and final blank',
    )
  }
  return { controller, verify }
}
