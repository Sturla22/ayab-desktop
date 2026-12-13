const { passAt } = require('../../dist/pattern')
const { SerialPort, ReadlineParser } = require('serialport')
const { once } = require('node:events')
const { setTimeout: delay } = require('node:timers/promises')
const assert = require('node:assert/strict')
const { Controller } = require('../../dist/protocol')
const { designs, traverse, soak } = require('../designs.cjs')
const retry = require('../renode/scenario.cjs')

module.exports = async function fixture(path, session, long) {
  const jobs = long ? [...designs, soak()] : designs
  const board = new SerialPort({ path, baudRate: 115200, autoOpen: false })
  const lines = board.pipe(new ReadlineParser({ delimiter: '\r\n' }))
  async function command(op, steps, ms) {
    const response = once(lines, 'data', { signal: AbortSignal.timeout(3000) })
    board.write(Buffer.from([op.charCodeAt(0), steps, ms]))
    return (await response)[0]
  }
  async function move(n, ms = 1, align = false) {
    const reply = await command(align ? 'H' : n > 0 ? 'R' : 'L', Math.abs(n), ms)
    const [writes, pending, low, high] = reply.split(' ').map(Number)
    assert.ok(writes > 0 && pending === 0, 'Incomplete GPIO write pair: ' + reply)
    return [low, high]
  }
  async function run({ send, take, info, round }) {
    const design = round ? jobs[round - 1] : undefined
    const { controller, verify } = design
      ? { controller: new Controller(design.job, send) }
      : retry(send, () => {})
    async function receive(id) {
      const packet = await take()
      assert.equal(packet[0], id)
      controller.receive(packet)
    }
    controller.receive(info)
    await receive(0xc5)
    await move(4, 2, true)
    await receive(0x84)
    await receive(0xc1)
    await receive(0x82)
    if (!design) {
      await receive(0x82) // intentional retry
      await delay(10)
      await move(18)
      await move(-1)
      await move(1)
      await assert.rejects(take(60), /Serial timeout/)
      assert.deepEqual(await move(3), [0xaa, 0xfa])
      await move(18)
      await receive(0x82)
    } else {
      for (let i = 0; i < design.masks.length; i++) {
        assert.equal(controller.line, i)
        const { steps, clear, ms } = traverse(i)
        await delay(10) // allow the UART to deliver the full line
        const [low, high] = await move(steps, ms)
        assert.equal(low ^ 255, design.masks[i], 'Mask on pass ' + (i + 1))
        assert.equal(high, 255)
        assert.equal(passAt(design.job, i).yarn + 1, Number(design.yarns[i]))
        await move(clear, ms)
        await receive(0x82)
      }
    }
    await receive(0xc3)
    assert.equal(controller.phase, 'last')
    if (verify) verify()
    else console.log('Fixture verified', design.masks.length, design.job.mode, 'passes')
  }
  board.open()
  await once(board, 'open')
  try {
    await delay(1600)
    assert.equal(await command('?', 0, 0), 'AYAB fixture 1')
    for (let round = 0; round <= jobs.length; round++) await session(round, undefined, { run })
  } finally {
    if (board.isOpen) await new Promise((resolve) => board.close(resolve))
  }
}
