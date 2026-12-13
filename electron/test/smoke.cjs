const { _electron } = require('playwright-core')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
async function main() {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'ayab-electron-'))
  const app = await _electron.launch({
    executablePath: process.env.APP_BINARY || require('electron'),
    args: [...(process.env.APP_BINARY ? [] : ['.']), '--force-device-scale-factor=1'],
    env: { ...process.env, HOME: profile, XDG_CONFIG_HOME: profile },
    timeout: 15000,
  })
  try {
    const win = await app.firstWindow()
    const errors = []
    win.on('pageerror', (e) => {
      console.error(e)
      errors.push(e)
    })
    win.on('console', (m) => {
      if (m.type() === 'error') console.error(m.text())
    })
    win.setDefaultTimeout(4000)
    await win.waitForSelector('.step')
    await win.setViewportSize({ width: 1390, height: 920 })
    await win.evaluate(() => document.fonts.ready)
    const shot = async (name) => {
      await win.evaluate(
        () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))),
      )
      if (process.env.SHOT_DIR)
        await win.screenshot({ scale: 'css', path: path.join(process.env.SHOT_DIR, name + '.png') })
    }
    await shot('electron')
    await win.click('#forward')
    await win.click('#forward')
    await shot('electron-pass')
    await win.click('#forward')
    await win.click('#forward')
    assert.equal(await win.innerText('#action'), 'Change to yarn 2')
    await shot('electron-change')
    await win.click('#chart')
    await win.click('#mirror')
    await win.fill('#copies', '2')
    await win.press('#copies', 'Enter')
    await win.press('#copies', 'Tab')
    assert.match(await win.innerText('#size'), /120 stitches/)
    await win.click('#device')
    await win.waitForSelector('#port option', { state: 'attached' })
    await win.click('#choose')
    await win.click('#play')
    await win.waitForSelector('#setup:disabled')
    await win.click('#play')
    await win.click('#reset')
    await win.setViewportSize({ width: 960, height: 704 })
    await shot('electron-compact')
    assert.equal(await win.evaluate(() => document.body.scrollWidth > innerWidth), false)
    const png = await win.evaluate(() => {
      const c = document.createElement('canvas')
      c.width = 3
      c.height = 1
      const ctx = c.getContext('2d')
      for (const [i, color] of ['#48382e', '#398ae2', '#cb2030'].entries()) {
        ctx.fillStyle = color
        ctx.fillRect(i, 0, 1, 1)
      }
      return c.toDataURL().split(',')[1]
    })
    await win.setInputFiles('#file', {
      name: 'Tricolor.png',
      mimeType: 'image/png',
      buffer: Buffer.from(png, 'base64'),
    })
    await win.waitForFunction(() => document.getElementById('passCount').textContent === '6 passes')
    assert.equal(await win.innerText('#name'), 'Tricolor')
    await win.selectOption('#mode', 'single')
    assert.match(await win.innerText('#passCount'), /^1 pass/)
    await win.selectOption('#mode', 'slip')
    assert.equal(await win.innerText('#passCount'), '6 passes')
    await win.click('#forward')
    await win.click('#forward')
    assert.equal(await win.innerText('#action'), 'Change to yarn 2')
    for (let i = 0; i < 4; i++) await win.click('#forward')
    assert.equal(await win.innerText('#action'), 'Pattern complete')
    await win.click('#edit')
    await win.click('[data-edit=stretch]')
    assert.match(await win.innerText('#dimensions'), /6 stitches/)
    await win.click('#undo')
    assert.match(await win.innerText('#dimensions'), /3 stitches/)
    await win.click('#redo')
    await win.click('#editor .primary')
    await win.selectOption('#mode', 'pluto')
    assert.equal(await win.innerText('#passCount'), '4 passes')
    await win.click('#rangeSetup')
    await win.check('#manual')
    await win.selectOption('#from', '75')
    await win.selectOption('#to', '125')
    await win.check('#repeat')
    await win.click('#place')
    assert.match(await win.innerText('#needles'), /L25.*R26/)
    for (let i = 0; i < 5; i++) await win.click('#forward')
    assert.match(await win.innerText('#sensors'), /Repeat 2/)
    await win.click('#browse')
    await win.fill('#search', 'mushroom')
    await win.click('#tiles button')
    await win.waitForFunction(() =>
      document.querySelector('#name').textContent.includes('mushroom'),
    )
    if (process.env.APP_BINARY || fs.existsSync('tools/ayab-tools')) {
      for (const suffix of ['pat', 'stp', 'cut']) {
        await win.setInputFiles(
          '#file',
          path.resolve('../src/main/python/main/ayab/tests/data/synthetic.' + suffix),
        )
        await win.waitForFunction(() => document.querySelector('#name').textContent === 'synthetic')
        assert.match(await win.innerText('#size'), /3 stitches × 2 rows/)
        await win.click('#help')
        await win.click('#demo')
      }
    }
    await win.click('#prefs')
    await win.check('#silent')
    await win.click('#prefsDone')
    await win.click('#feedback')
    await win.click('#submit')
    await win.waitForSelector('#notice[open]')
    await win.click('#okay')
    await win.click('#report [data-close]')
    await win.click('#utilities')
    if (process.env.CHECK_RELEASES) {
      await win.waitForSelector('#updates:enabled', { timeout: 18000 })
      console.log(await win.innerText('#versions'))
      assert.equal(await win.isDisabled('#download'), false)
      assert.equal(await win.isDisabled('#released'), false)
    }
    assert.equal(await win.isDisabled('#flash'), true)
    await win.click('#tools [data-close]')
    await wireless(win)
    assert.equal(errors.length, 0)
    console.log('Electron UI smoke test passed')
  } finally {
    await app.close()
    fs.rmSync(profile, { recursive: true, force: true })
  }
}
main().catch((err) => {
  console.error(err)
  process.exitCode = 1
})

async function wireless(win) {
  const { WebSocketServer } = require('ws')
  const { Decoder, frame } = require('../dist/protocol')
  const server = new WebSocketServer({ host: '127.0.0.1', port: 0 })
  await new Promise((resolve) => server.once('listening', resolve))
  let quit = false
  server.on('connection', (socket) => {
    const decoder = new Decoder()
    socket.on('message', (data) =>
      decoder.read(data, (p) => {
        const reply = {
          3: [195, 6, 1, 0, 0],
          5: [197, 0],
          4: [196, 0],
          42: [238, ...Buffer.from('Hall 512')],
        }[p[0]]
        if (reply) socket.send(frame(reply))
        if (p[0] === 47) quit = true
      }),
    )
  })
  try {
    await win.click('#device')
    await win.fill('#url', 'ws://127.0.0.1:' + server.address().port + '/ws')
    await win.click('#choose')
    await win.click('#utilities')
    await win.click('#diagnose')
    await win.click('[data-code="42"]')
    await win.waitForFunction(() => document.querySelector('#log').textContent.includes('Hall 512'))
    await win.click('#diagnostics .primary')
    for (let i = 0; i < 30 && !quit; i++) await new Promise((r) => setTimeout(r, 50))
    assert.ok(quit)
  } finally {
    server.close()
  }
}
