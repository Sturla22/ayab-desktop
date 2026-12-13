const assert = require('node:assert/strict')
const { Decoder, crc } = require('../../dist/protocol')
const scenario = require('./scenario.cjs')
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
  const decoder = new Decoder()
  const outputs = []
  let advanced = false
  const { controller, verify } = scenario(
    (raw) => link.write(raw),
    () => motion.write(Buffer.from([0])),
  )
  function check() {
    if (controller.phase !== 'last' || !outputs.includes(0xfa)) return
    assert.ok(outputs.indexOf(0xfe) < outputs.indexOf(0xfa) && outputs.includes(0xfe))
    verify()
    process.exit(0)
  }
  motion.on('data', (bytes) => {
    outputs.push(...bytes)
    check()
  })
  link.on('data', (data) =>
    decoder.read(data, (packet) => {
      assert.equal(crc(packet.slice(0, -1)), packet.at(-1))
      controller.receive(packet)
      if (packet[0] === 0xc5) motion.write(Buffer.from([4]))
      if (packet[0] === 0x84 && controller.phase === 'knit' && !advanced) {
        advanced = true
        // Back up one encoder step inside the working range, then finish the pass.
        motion.write(Buffer.from([18, 0x81, 1, 21]))
      }
      check()
    }),
  )
  setTimeout(() => {
    throw Error(JSON.stringify({ status: controller.status(), outputs }))
  }, 15000)
  setInterval(() => {
    if (controller.phase === 'info') controller.info()
  }, 500)
}
test()
