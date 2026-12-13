// Run the released ATmega328P HEX without replacing any firmware routines.
// Each monitor batch advances virtual time, then passes USART0 output to Electron.
const assert = require('node:assert/strict')
const { execFileSync, spawn } = require('node:child_process')
const { mkdtempSync, readFileSync, writeFileSync, rmSync } = require('node:fs')
const { tmpdir } = require('node:os')
const { join } = require('node:path')
const { Decoder } = require('../../dist/protocol')
const scenario = require('./scenario.cjs')

const wait = (seconds) => 'emulation RunFor "' + seconds + '"'
function move(n) {
  return Array(n)
    .fill(
      [
        'portd SetInput 3 true',
        'portd SetInput 2 true',
        wait(0.001),
        'portd SetInput 3 false',
        'portd SetInput 2 false',
        wait(0.001),
      ].join('\n'),
    )
    .join('\n')
}

async function test(dir) {
  execFileSync('avr-objcopy', ['-I', 'ihex', '-O', 'binary', process.argv[2], dir + '/ayab.bin'])
  const commands = dir + '/batch.resc'
  writeFileSync(
    commands,
    [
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
    while (!log.includes('(uno) ')) {
      const chunk = await output.next()
      if (chunk.done) throw Error('Renode stopped: ' + log.slice(-800))
      log += chunk.value
    }
    if (/\[ERROR\]|There was an error|No such command/.test(log)) throw Error(log.slice(-1200))
    return log
  }
  const deadline = setTimeout(() => sim.kill('SIGKILL'), 60000)
  try {
    await prompt()
    const decoder = new Decoder()
    const pending = []
    const { controller, verify } = scenario(
      (p) => pending.push(p),
      () => {},
    )
    let step = 0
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
    assert.equal(pending.length, 0)
    await exchange([0x82], wait(0.51))
    await exchange([])
    const trace = await exchange([0x82], move(40))
    // MCP23008 register 9, active-low outputs. A different mask changes both banks.
    assert.match(trace, /twi\.low: Received 2 bytes: \[0x9, 0xAA\]/i)
    assert.match(trace, /twi\.high: Received 2 bytes: \[0x9, 0xFA\]/i)
    await exchange([0xc3], wait(0.51))
    verify()
  } finally {
    clearTimeout(deadline)
    if (sim.exitCode === null && !sim.signalCode) {
      sim.stdin.end('quit\n')
      await new Promise((resolve) => sim.once('close', resolve))
    }
  }
}
const dir = mkdtempSync(join(tmpdir(), 'ayab-uno-'))
test(dir).finally(() => rmSync(dir, { recursive: true, force: true }))
