// Opt-in bare Uno R3 tests. Never select the first available serial device.
const assert = require('node:assert/strict')
const { SerialPort } = require('serialport')
const { once } = require('node:events')
const { setTimeout: delay } = require('node:timers/promises')
const { execFileSync } = require('node:child_process')
const fs = require('node:fs')
const path = require('node:path')
const { tmpdir } = require('node:os')
const { crc, frame, Decoder, Controller } = require('../dist/protocol')
const { unoRelease, downloadUno } = require('../dist/releases')
const { plan } = require('../dist/pattern')

const [serial, mode, source] = process.argv.slice(2)
async function target(id = serial) {
  assert.ok(
    id && ['probe', 'test', 'flash', 'fixture'].includes(mode),
    'Specify the Uno USB serial and probe, test, flash or fixture',
  )
  const ports = (await SerialPort.list()).filter(
    (p) =>
      p.serialNumber === id &&
      ['2341', '2a03'].includes(p.vendorId?.toLowerCase()) &&
      p.productId === '0043',
  )
  assert.equal(ports.length, 1, 'Expected one matching USB Uno R3')
  return ports[0].path
}
async function install(dir) {
  let file = source
  let version
  if (source === 'release') {
    const { tag, asset } = await unoRelease()
    assert.ok(asset && /^v\d+\.\d+\.\d+$/.test(tag))
    version = tag.slice(1)
    console.log('GitHub release', tag, asset.digest)
    file = path.join(dir, 'release.hex')
    fs.writeFileSync(file, await downloadUno(asset))
  }
  assert.ok(file?.endsWith('.hex') && fs.existsSync(file), 'Supply release or a local .hex')
  const port = await target()
  const tool = process.platform === 'win32' ? 'ayab-tools.exe' : 'ayab-tools'
  execFileSync(
    path.resolve(__dirname, '../tools', tool),
    ['flash', 'uno', port, path.resolve(file)],
    { stdio: 'inherit', timeout: 60000 },
  )
  return version
}

async function session(round, version, rig) {
  const port = new SerialPort({ path: await target(), baudRate: 115200, autoOpen: false })
  const decoder = new Decoder()
  const packets = []
  let received = 0
  let lastPacket = 0
  port.on('data', (data) => {
    received += data.length
    decoder.read(data, (p) => {
      lastPacket = performance.now()
      packets.push(p)
    })
  })
  let fault
  port.on('error', (e) => (fault = e))
  async function take(ms = 1500) {
    const end = Date.now() + ms
    while (!packets.length) {
      if (fault) throw fault
      if (Date.now() >= end) throw Error('Serial timeout')
      await delay(3)
    }
    return packets.shift()
  }
  const send = (bytes) => port.write(bytes)
  const request = async (data) => {
    send(frame(data))
    return take()
  }
  const checked = (data) => [...data, crc(data)]
  const job = plan(
    { colors: ['#000000', '#ffffff'], rows: [[0, 1]] },
    { machine: 1, mode: 'single', copies: 1, offset: 0, start: 1, mirror: false },
  )
  const driver = new Controller(job, send, true)
  port.open()
  await once(port, 'open')
  try {
    // Allow the USB auto-reset bootloader to hand over to the sketch.
    await delay(1600)
    const info = await request([3])
    assert.equal(info[0], 0xc3)
    console.log(
      'Session',
      round,
      'API',
      info[1],
      'firmware',
      info.slice(2, 5).join('.'),
      Buffer.from(info.slice(5)).toString().split('\0')[0],
    )
    if (mode === 'probe') return
    if (rig) return await rig.run({ send, take, info, round })
    assert.equal(info[1], 6)
    assert.equal(info.length, 22)
    async function verifyInfo() {
      const reply = await request([3])
      // v1.0.1 left the terminator after the 16-byte suffix uninitialized.
      if (info[2] === 1 && info[3] === 0 && info[4] === 1 && !info[5])
        assert.deepEqual(reply.slice(0, 21), info.slice(0, 21))
      else {
        assert.equal(reply[21], 0)
        assert.deepEqual(reply, info)
      }
    }
    if (version) assert.equal(info.slice(2, 5).join('.'), version)
    assert.deepEqual(await request([5, 1, crc([5, 1]) ^ 1]), [0xc5, 4])
    assert.deepEqual(await request([5]), [0xc5, 1])
    assert.deepEqual(await request(checked([1, 0, 10, 0])), [0xc1, 0xef])
    send(frame([0x7e]))
    await assert.rejects(take(80), /Serial timeout/)
    await verifyInfo()
    driver.receive(info)
    for (let i = 0; i < 64 && driver.phase !== 'test'; i++) driver.receive(await take())
    assert.equal(driver.phase, 'test')
    assert.match(driver.result, /AYAB Hardware Test/)
    for (const [id, pattern] of [
      [0x2a, /EOL_L: \d+\s+EOL_R: \d+\s*\n/],
      [0x2b, /ENC_A: (HIGH|LOW)\s+ENC_B: (HIGH|LOW)\s+ENC_C: (HIGH|LOW)\s*\n/],
    ]) {
      driver.result = ''
      driver.command(id)
      for (let i = 0; i < 16 && !pattern.test(driver.result); i++) driver.receive(await take())
      assert.match(driver.result, pattern)
    }
    if (round === 1 && process.env.BENCH_USB) {
      const times = []
      received = 0
      for (let i = 0; i < 101; i++) {
        const start = performance.now()
        driver.command(0x2b)
        let packet
        do {
          packet = await take()
          assert.equal(packet[0], 0xee)
        } while (packet.length !== 2 || packet[1] !== 10)
        times.push(lastPacket - start)
      }
      times.sort((a, b) => a - b)
      console.log('Encoder diagnostics', {
        medianMs: times[50],
        p95Ms: times[95],
        bytes: received / times.length,
      })
    }
    driver.command(0x2f)
    assert.deepEqual(await request(checked([5, 1])), [0xc5, 0])
    assert.deepEqual(await request(checked([5, 1])), [0xc5, 0xef])
    send(frame([0x2f]))
    const count = round === 1 ? 1000 : 10
    for (let i = 0; i < count; i++) await verifyInfo()
    console.log('Passed diagnostics, CRC, timeout recovery, state and', count, 'round trips')
  } finally {
    if (port.isOpen) await new Promise((resolve) => port.close(resolve))
  }
}
async function main() {
  await target()
  if (mode === 'fixture') {
    assert.notEqual(serial, source, 'Use two distinct boards')
    return require('./fixture/run.cjs')(
      await target(source),
      session,
      process.argv.includes('--soak'),
    )
  }
  let version = mode === 'test' ? source : undefined
  if (mode === 'flash') {
    const dir = fs.mkdtempSync(path.join(tmpdir(), 'ayab-usb-'))
    try {
      version = await install(dir)
    } finally {
      fs.rmSync(dir, { recursive: true, force: true })
    }
  }
  for (let i = 1; i <= (mode === 'probe' ? 1 : 3); i++) await session(i, version)
}
main().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
