// Run the released ATmega328P HEX without replacing any firmware routines.
// Each monitor batch advances virtual time, then passes USART0 output to Electron.
const assert = require('node:assert/strict')
const { execFileSync, spawn } = require('node:child_process')
const { mkdtempSync, readFileSync, writeFileSync, rmSync } = require('node:fs')
const { tmpdir } = require('node:os')
const { join } = require('node:path')
const { Controller, Decoder, frame, crc } = require('../../dist/protocol')
const { passAt, plan } = require('../../dist/pattern')
const { designs, traverse } = require('../designs.cjs')
const scenario = require('./scenario.cjs')
const { bedState } = require('../../dist/inspection')

const wait = (seconds) => 'emulation RunFor "' + seconds + '"'
function move(n, seconds = 0.001) {
  return Array(Math.abs(n))
    .fill(
      [
        'portd SetInput 3 ' + (n > 0),
        'portd SetInput 2 true',
        wait(seconds),
        'portd SetInput 3 ' + (n < 0),
        'portd SetInput 2 false',
        wait(seconds),
      ].join('\n'),
    )
    .join('\n')
}

function lastLow(trace, low) {
  for (const [, value] of trace.matchAll(/twi\.low: Received 2 bytes: \[0x9, 0x([0-9a-f]+)\]/gi))
    low = parseInt(value, 16)
  return low
}

async function test(dir, design) {
  execFileSync('avr-objcopy', ['-I', 'ihex', '-O', 'binary', process.argv[2], dir + '/ayab.bin'])
  const commands = dir + '/batch.resc'
  writeFileSync(
    commands,
    [
      'logLevel 2',
      'mach create "uno"',
      'machine LoadPlatformDescription @platforms/boards/arduino/arduino_uno.repl',
      'machine LoadPlatformDescriptionFromString "low: Mocks.DummyI2CSlave @ twi 0x20"',
      'machine LoadPlatformDescriptionFromString "high: Mocks.DummyI2CSlave @ twi 0x21"',
      'sysbus LoadBinary @' + dir + '/ayab.bin 0',
      'adc SetVoltage 0 2.5',
      'adc SetVoltage 1 4.5',
      wait(0.1),
      'logLevel -1 sysbus.twi.low',
      'logLevel -1 sysbus.twi.high',
    ].join('\n') + '\n',
  )
  const sim = spawn(
    process.env.RENODE_AVR || 'renode',
    ['--disable-xwt', '--console', '--plain', '-e', 'include @' + commands],
    { env: { ...process.env, XDG_CONFIG_HOME: dir } },
  )
  sim.stderr.pipe(process.stderr)
  const output = sim.stdout[Symbol.asyncIterator]()
  async function prompt() {
    let log = ''
    // Renode's logging thread can insert a timestamped line inside the prompt.
    let consoleText = ''
    while (!consoleText.includes('(uno) ')) {
      const chunk = await output.next()
      if (chunk.done) throw Error('Renode stopped: ' + log.slice(-800))
      log += chunk.value
      if (log.includes(') ')) consoleText = log.replace(/\[\d\d:\d\d:\d\d\.\d+\] \[\w+\].*?\n/g, '')
    }
    if (/\[ERROR\]|There was an error|No such command/.test(log)) throw Error(log.slice(-1200))
    return log
  }
  const deadline = setTimeout(() => sim.kill('SIGKILL'), 180000)
  try {
    await prompt()
    const decoder = new Decoder()
    const pending = []
    const send = (p) => pending.push(p)
    const { controller, verify } = design
      ? { controller: new Controller(design.job, send) }
      : scenario(send, () => {})
    async function exchange(expected, action = '') {
      const uart = dir + '/usart' + step++ + '.bin'
      const tx = pending.splice(0).flatMap((p) => [...p].map((byte) => 'usart0 WriteChar ' + byte))
      writeFileSync(
        commands,
        [
          'usart0 CreateFileBackend @' + uart + ' true',
          ...tx,
          action,
          wait(0.02),
          'usart0 CloseFileBackend @' + uart,
        ].join('\n') + '\n',
      )
      sim.stdin.write('include @' + commands + '\n')
      const log = await prompt()
      const received = []
      decoder.read(readFileSync(uart), (p) => {
        if (
          p[0] === 0xc1 &&
          (process.argv.includes('--compact') || process.argv.includes('--periodic'))
        )
          assert.deepEqual(
            p,
            process.argv.includes('--periodic')
              ? [0xc1, 0, 0xa0, crc([0xc1, 0, 0xa0])]
              : [0xc1, 0, 0x80, 0x74],
          )
        received.push(p)
        controller.receive(p)
      })
      assert.deepEqual(
        received.map((p) => p[0]),
        expected,
      )
      return log
    }
    controller.info()
    await exchange([0xc3])
    await exchange([0xc5])
    await exchange([0x84], move(1) + '\nadc SetVoltage 1 2.5\n' + move(3))
    await exchange([0xc1, 0x82])
    if (design?.periodic) {
      const first = pending[0]
      assert.deepEqual(first, frame([0x44, 0, 0, 0, 0x41, 0x10, 4, 0x24]))
      pending[0] = Buffer.from(first)
      pending[0][5] ^= 1
      await exchange([0x82])
      assert.deepEqual(pending[0], first)
      // Sample needles 96..103, four full periods from the start of the bed.
      const trace = await exchange([], move(114))
      assert.equal(lastLow(trace, 255) ^ 255, 0x41)
      await exchange([0x82], move(109))
      await exchange([0xc3], wait(0.51))
      assert.equal(controller.phase, 'last')
      console.log('200-needle periodic row verified with CRC retry and final blank')
      return
    }
    if (design) {
      if (process.argv.includes('--compact') && design.job.mode === 'slip') {
        const first = pending[0]
        assert.equal(first[1], 0x43)
        // A corrupted span must trigger a fresh request for the same pass.
        pending[0] = Buffer.from(first)
        pending[0][5] ^= 1
        await exchange([0x82])
        assert.deepEqual(pending[0], first)
      }
      // Eight central needles occupy bits 0..7 of a single expander.
      // Sample at the last working needle before the carriage clears the bed.
      let low = 255
      for (let i = 0; i < design.masks.length; i++) {
        assert.equal(controller.line, i)
        const { steps, clear, ms } = traverse(i)
        const trace = await exchange([], move(steps, ms / 1000))
        low = lastLow(trace, low)
        assert.equal(low ^ 255, design.masks[i], design.job.mode + ' pass ' + (i + 1))
        const practice = bedState(design.job, i, 1)
        assert.equal(
          practice.selected.reduce((bits, on, n) => bits | (Number(on) << n), 0),
          low ^ 255,
        )
        assert.equal(practice.side, i % 2 ? 'right' : 'left')
        assert.equal(passAt(design.job, i).yarn + 1, Number(design.yarns[i]))
        const tail = await exchange([0x82], move(clear, ms / 1000))
        low = lastLow(tail, low)
      }
      await exchange([0xc3], wait(0.51))
      assert.equal(controller.phase, 'last')
      console.log(design.job.mode, design.masks.length, 'passes and expander masks verified')
      return
    }
    assert.equal(pending.length, 0)
    await exchange([0x82], wait(0.51))
    await exchange([])
    let trace = ''
    if (process.argv.includes('--candidate')) {
      trace = await exchange([], move(18))
      await exchange([], move(-1))
      await exchange([], move(1))
      trace += await exchange([0x82], move(21))
    } else trace = await exchange([0x82], move(40))
    // MCP23008 register 9, active-low outputs. A different mask changes both banks.
    assert.match(trace, /twi\.low: Received 2 bytes: \[0x9, 0xAA\]/i)
    assert.match(trace, /twi\.high: Received 2 bytes: \[0x9, 0xFA\]/i)
    await exchange([0xc3], wait(0.51))
    verify()
    if (process.argv.includes('--candidate')) {
      // Quit before the final physical pass, then initialize on the same UART.
      pending.push(frame([0x2f]))
      const cancelled = await exchange([])
      assert.match(cancelled, /twi\.low: Received 2 bytes: \[0x9, 0xFF\]/i)
      assert.match(cancelled, /twi\.high: Received 2 bytes: \[0x9, 0xFF\]/i)
      pending.push(frame([5, 1, crc([5, 1])]))
      await exchange([0xc5])
    }
  } finally {
    if (sim.exitCode === null && !sim.signalCode) {
      const exited = new Promise((resolve) => sim.once('exit', resolve))
      sim.stdout.resume()
      sim.stdin.on('error', (err) => {
        if (err.code !== 'EPIPE') throw err
      })
      sim.stdin.end('quit\n')
      await exited
    }
    clearTimeout(deadline)
  }
}
// Renode rotates existing backends. Keep filenames unique across simulator restarts.
let step = 0
const dir = mkdtempSync(join(tmpdir(), 'ayab-uno-'))
async function suite() {
  if (process.argv.includes('--periodic')) {
    const job = plan(
      { colors: ['a', 'b'], rows: [Array.from({ length: 200 }, (_, i) => Number(i % 6 !== 0))] },
      { machine: 1, mode: 'single', copies: 1, offset: 0, mirror: false, start: 1 },
    )
    await test(dir, { job, periodic: true })
  }
  await test(dir)
  for (const design of designs) await test(dir, design)
}
suite()
  .then(() => console.log('R3 suite passed'))
  .finally(() => rmSync(dir, { recursive: true, force: true }))
