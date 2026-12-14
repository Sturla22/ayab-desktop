// Run the released ATmega328P HEX without replacing any firmware routines.
// Each monitor batch advances virtual time, then passes USART0 output to Electron.
const assert = require('node:assert/strict')
const { execFileSync, spawn } = require('node:child_process')
const { mkdtempSync, readFileSync, writeFileSync, rmSync } = require('node:fs')
const { tmpdir } = require('node:os')
const { join } = require('node:path')
const { Controller, Decoder, frame, crc } = require('../../dist/protocol')
const { passAt, plan, indexPixels } = require('../../dist/pattern')
const { families, centered, outputs } = require('./families.cjs')
const flower = require('../flower.cjs')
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

function readBanks(trace, banks) {
  for (const [, name, hex] of trace.matchAll(
    /twi\.(low|high): Received 2 bytes: \[0x9, 0x([0-9a-f]+)\]/gi,
  ))
    banks[name] = parseInt(hex, 16) ^ 255
  return banks.low | (banks.high << 8)
}

function selectedByte(machine, right, bits) {
  return outputs(machine, right).reduce((byte, pin, k) => byte | (((bits >> pin) & 1) << k), 0)
}

async function test(dir, machine, design) {
  const bulky = machine === 2
  const reverse = design?.job.selectionDirection === -1
  const family = families[machine].name
  console.log(family, design?.job.mode ?? 'retry', reverse ? 'right start' : 'left start')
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
      'adc SetVoltage 1 ' + (reverse ? '2.5' : '4.5'),
      'portd SetInput 7 true',
      'portc SetInput 0 true',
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
      : scenario(send, () => {}, machine)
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
    // The KH-910 has a digital, active-low right knit sensor on A0.
    const rightOn = machine === 0 ? 'portc SetInput 0 false' : 'adc SetVoltage 0 4.5'
    const rightOff = machine === 0 ? 'portc SetInput 0 true' : 'adc SetVoltage 0 2.5'
    await exchange(
      [0x84],
      reverse
        ? ['portd SetInput 4 true', rightOn, move(-1), rightOff, move(-3)].join('\n')
        : move(1) + '\nadc SetVoltage 1 2.5\n' + move(3),
    )
    assert.equal(controller.direction, reverse ? -1 : 1)
    await exchange([0xc1, 0x82])
    if (design?.periodic) {
      const first = pending[0]
      assert.deepEqual(first, frame([0x44, 0, 0, 0, 0x41, 0x10, 4, 0x24]))
      pending[0] = Buffer.from(first)
      pending[0][5] ^= 1
      await exchange([0x82])
      assert.deepEqual(pending[0], first)
      // L4..R4 covers positions 96..103 or 52..59 on the bulky bed.
      const trace = await exchange([], move(bulky ? 62 : 114))
      const banks = readBanks(trace, { low: 0, high: 0 })
      assert.equal(selectedByte(machine, true, banks), bulky ? 0x04 : 0x41)
      await exchange([0x82], move(bulky ? 60 : 109))
      await exchange([0xc3], wait(0.51))
      assert.equal(controller.phase, 'last')
      console.log(design.job.bed, 'needle periodic row verified with CRC retry and final blank')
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
      // Calibrated positions are 31 from the left, 224 (136 bulky) from the right.
      const banks = { low: 0, high: 0 }
      for (let i = 0; i < design.masks.length; i++) {
        assert.equal(controller.line, i)
        const index = design.job.resume + i
        const right = index % 2 === 0
        const sign = right ? 1 : -1
        const steps = i === 0 ? (bulky ? 62 : right ? 114 : 112) : bulky ? 26 : 46
        const ms = i % 4 < 2 ? 1 : 2
        const trace = await exchange([], move(sign * steps, ms / 1000))
        const actual = readBanks(trace, banks)
        const physical = selectedByte(machine, right, actual)
        const expected = design.masks[i]
        assert.equal(
          physical,
          expected,
          family + ' ' + design.job.mode + ' pass ' + (index + 1) + ' banks ' + actual.toString(16),
        )
        const practice = bedState(design.job, index, 1)
        assert.equal(
          practice.selected.reduce((bits, on, n) => bits | (Number(on) << n), 0),
          expected,
        )
        assert.equal(practice.side, right ? 'left' : 'right')
        assert.equal(passAt(design.job, index).yarn + 1, Number(design.yarns[i]))
        const tail = await exchange([0x82], move(sign * (bulky ? 7 : 13), ms / 1000))
        readBanks(tail, banks)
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
    if (bulky) {
      // L56..L46 occupy pins 7..14,3..5. Check selection before clearance.
      assert.match(trace, /twi\.low: Received 2 bytes: \[0x9, 0x57\]/i)
      assert.match(trace, /twi\.high: Received 2 bytes: \[0x9, 0xD5\]/i)
    } else {
      assert.match(trace, /twi\.low: Received 2 bytes: \[0x9, 0xAA\]/i)
      assert.match(trace, /twi\.high: Received 2 bytes: \[0x9, 0xFA\]/i)
    }
    await exchange([0xc3], wait(0.51))
    verify()
    if (process.argv.includes('--candidate')) {
      // Quit before the final physical pass, then initialize on the same UART.
      pending.push(frame([0x2f]))
      const cancelled = await exchange([])
      assert.match(cancelled, /twi\.low: Received 2 bytes: \[0x9, 0xFF\]/i)
      assert.match(cancelled, /twi\.high: Received 2 bytes: \[0x9, 0xFF\]/i)
      pending.push(frame([5, machine, crc([5, machine])]))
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
  for (const { id, bed } of families) {
    if (process.argv.includes('--periodic')) {
      const job = plan(
        { colors: ['a', 'b'], rows: [Array.from({ length: bed }, (_, i) => Number(i % 6 !== 0))] },
        { machine: id, mode: 'single', copies: 1, offset: 0, mirror: false, start: 1 },
      )
      await test(dir, id, { job, periodic: true })
    }
    await test(dir, id)
    for (const design of centered(id)) await test(dir, id, design)
    const job = plan(indexPixels(flower.pixels, 4), {
      machine: id,
      mode: 'slip',
      copies: 1,
      offset: 0,
      mirror: false,
      start: 1,
    })
    await test(dir, id, { ...flower, job })
  }
}
suite()
  .then(() => console.log('R3 suite passed'))
  .finally(() => rmSync(dir, { recursive: true, force: true }))
