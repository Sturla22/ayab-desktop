const assert = require('node:assert/strict')
const { Controller, Decoder, crc } = require('../../dist/protocol')
const { plan } = require('../../dist/pattern')
const { Socket } = require('node:net')

async function open(port) {
  for (let i = 0; i < 100; i++) {
    const s = new Socket()
    try {
      await new Promise((resolve, reject) =>
        s.once('error', reject).connect(+port, '127.0.0.1', resolve),
      )
      s.removeAllListeners('error')
      return s
    } catch (e) {
      if (e.code !== 'ECONNREFUSED') throw e
      await new Promise((resolve) => setTimeout(resolve, 100))
    }
  }
  throw Error('Renode did not open UART socket ' + port)
}
async function test() {
  const [link, motion] = await Promise.all(process.argv.slice(2).map(open))
  const job = plan(
    { rows: [[0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0]], colors: ['#000000', '#ffffff'] },
    { machine: 1, copies: 1, offset: -95, mirror: false, start: 1, mode: 'single' },
  )
  const decoder = new Decoder()
  const requests = [],
    outputs = []
  let lost,
    advanced = false
  const controller = new Controller(job, (packet) => {
    if (packet[1] === 0x42 && packet[2] === 0) {
      if (!lost) {
        lost = packet
        motion.write(Buffer.from([0]))
        return
      }
      assert.deepEqual(packet, lost)
      assert.equal(packet[5], 0x55)
    }
    if (packet[1] === 0x42 && packet[2] === 1) {
      assert.equal(packet[4], 1)
      assert.deepEqual([...packet.subarray(5, 30)], Array(25).fill(0))
    }
    link.write(packet)
  })
  function check() {
    if (controller.phase !== 'last' || !outputs.includes(0xfa)) return
    assert.deepEqual(requests, [0, 0, 1])
    assert.ok(outputs.indexOf(0xfe) < outputs.indexOf(0xfa) && outputs.includes(0xfe))
    console.log(
      'API 6 firmware',
      controller.version,
      'passed retry, alternating needle selection and final blank',
    )
    process.exit(0)
  }
  motion.on('data', (bytes) => {
    outputs.push(...bytes)
    check()
  })
  link.on('data', (data) =>
    decoder.read(data, (packet) => {
      assert.equal(crc(packet.slice(0, -1)), packet.at(-1))
      if (packet[0] === 0x82) requests.push(packet[1])
      controller.receive(packet)
      if (packet[0] === 0xc5) motion.write(Buffer.from([4]))
      if (packet[0] === 0x84 && controller.phase === 'knit' && !advanced) {
        advanced = true
        motion.write(Buffer.from([36]))
      }
      check()
    }),
  )
  setTimeout(() => {
    throw Error(JSON.stringify({ status: controller.status(), requests, outputs }))
  }, 15000)
  setInterval(() => {
    if (controller.phase === 'info') controller.info()
  }, 500)
}
test()
