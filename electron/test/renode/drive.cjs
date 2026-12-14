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
  const [link, motion] = await Promise.all(process.argv.slice(2, 4).map(open))
  const machine = Number(process.argv[4])
  const reverse = process.argv[5] === 'reverse'
  const decoder = new Decoder()
  const outputs = []
  let advanced = false
  const { controller, verify } = scenario(
    (raw) => link.write(raw),
    () => motion.write(Buffer.from([0])),
    machine,
  )
  function check() {
    if (controller.phase !== 'last' || outputs.length % 2) return
    // Active-low I2C writes. The bulky machine's first 11 needles wrap
    // around pin 14 and continue on pins 3..5 of the low bank.
    // Changing direction can clear a previously driven pin. In that
    // case check the union of selections and the line request sequence.
    // On a straight pass also require the complete simultaneous mask.
    const seen = [0, 0],
      current = [0, 0]
    const expected = machine === 2 ? [0xa8, 0x2a] : [0x55, 0x05]
    let complete = false
    for (let i = 0; i < outputs.length; i += 2) {
      const bank = outputs[i] - 32
      current[bank] = outputs[i + 1] ^ 255
      seen[bank] |= current[bank]
      if (expected.every((v, b) => current[b] === v)) complete = true
    }
    // UART and expander writes arrive on separate sockets.
    if (!expected.every((mask, bank) => (seen[bank] & mask) === mask)) return
    if (!reverse && !complete) return
    assert.deepEqual(seen, expected)
    console.log(process.argv[5])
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
        const approach = machine === 2 ? 10 : 18
        motion.write(Buffer.from(reverse ? [approach, 0x81, 1, 21] : [approach + 21]))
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
