const { _electron } = require('playwright-core')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
async function main() {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'ayab-electron-'))
  const app = await _electron.launch({
    executablePath: process.env.APP_BINARY || require('electron'),
    args: [
      ...(process.env.APP_BINARY ? [] : ['.']),
      ...(process.platform === 'linux' && process.env.AYAB_HEADLESS !== '0'
        ? ['--ozone-platform=headless']
        : []),
      '--disable-gpu',
      '--force-device-scale-factor=1',
    ],
    env: { ...process.env, HOME: profile, XDG_CONFIG_HOME: profile, APPDATA: profile },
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
    win.setDefaultTimeout(8000)
    await win.waitForSelector('.step')
    await win.setViewportSize({ width: 1390, height: 920 })
    await win.evaluate(() => document.fonts.ready)
    const shot = async (name) => {
      await win.evaluate(
        () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))),
      )
      if (process.env.SHOT_DIR)
        await win.screenshot({
          timeout: 18000,
          scale: 'css',
          path: path.join(process.env.SHOT_DIR, name + '.png'),
        })
    }
    await win.waitForSelector('#tour[open]')
    await shot('welcome')
    await win.click('#tourNext')
    assert.ok(await win.isVisible('#tourSpot'))
    await win.click('#tourSkip')
    if (process.env.GARMENT_CHECKS) {
      await garmentChecks(win, shot, app, profile)
      assert.equal(errors.length, 0)
      return
    }
    if (process.env.MACHINE_CHECKS) {
      await machineChecks(win, shot)
      assert.equal(errors.length, 0)
      return
    }
    if (process.env.TRACE_IMAGES) {
      await traceImages(win, process.env.TRACE_IMAGES)
      assert.equal(errors.length, 0)
      return
    }
    if (process.env.BENCH_PREVIEW) {
      console.log(
        await win.evaluate(() => {
          const timings = {}
          for (const id of ['chart', 'fabric']) {
            const button = document.getElementById(id)
            button.click()
            const samples = Array.from({ length: 15 }, () => {
              const start = performance.now()
              button.click()
              return performance.now() - start
            })
            timings[id + 'Ms'] = samples.sort((a, b) => a - b)[7]
          }
          return timings
        }),
      )
      return
    }
    await win.reload()
    await win.waitForSelector('.step')
    assert.ok(await win.isHidden('#tour'))
    await shot('electron')
    await assistantChecks(win, shot, app, profile)
    await guideChecks(app, win)
    await guidedTour(win, shot)
    await win.click('#review')
    await win.fill('#name0', 'Moss')
    await win.fill('#slot0', '3')
    await win.fill('#gaugeX', '30')
    await win.fill('#gaugeY', '20')
    await win.fill('#notes', '1 Start with knit carriage')
    assert.match(await win.innerText('#estimate'), /20.0 × 16.0 cm/)
    assert.match(await win.innerText('#totals'), /32 design rows · 144 passes/)
    await win.check('#showFloats')
    await shot('knitting-plan')
    await win.click('#guideDone')
    assert.match(await win.innerText('#action'), /Moss.*feeder 3/)
    assert.match(await win.innerText('#memo'), /knit carriage/)
    await shot('float-chart')
    await win.click('#fabric')
    await win.click('#forward')
    await win.click('#forward')
    await shot('electron-pass')
    await win.click('#stationToggle')
    await win.waitForSelector('#station')
    assert.match(await win.innerText('#stationCount'), /Row 2.*Pass 1/)
    assert.match(await win.innerText('#stationMove'), /right/)
    await shot('knitting-screen')
    await win.click('#leaveStation')
    await win.click('#projects')
    await win.click('#shape')
    await win.fill('#sectionText', '8 60\n16 56')
    assert.match(await win.innerText('#sectionList'), /18.7 × 4.0 cm/)
    await shot('shaping')
    await win.click('#saveSections')
    const before = await exported(win)
    const exportedPath = path.join(profile, 'Nordic.ayab.json')
    await app.evaluate(({ session }, file) => {
      session.defaultSession.once('will-download', (_, item) => item.setSavePath(file))
    }, exportedPath)
    await win.click('#projects')
    await win.click('#saveProject')
    for (let i = 0; i < 80 && !fs.existsSync(exportedPath); i++)
      await new Promise((resolve) => setTimeout(resolve, 50))
    const file = fs.readFileSync(exportedPath, 'utf8')
    const saved = JSON.parse(file)
    assert.equal(saved.position.index, 2)
    assert.equal(saved.sections[1].width, 56)
    await win.reload()
    await win.waitForSelector('.step')
    assert.equal(await exported(win), before)
    assert.match(await win.innerText('#action'), /Moss/)
    await win.click('#projects')
    await win.click('#shape')
    await win.click('#sectionList button:nth-child(2)')
    assert.match(await win.innerText('#size'), /56 stitches/)
    assert.match(await win.innerText('#row'), /Row 9/)
    await win.setInputFiles('#file', {
      name: 'Broken.ayab.json',
      mimeType: 'application/json',
      buffer: Buffer.from('{}'),
    })
    await win.click('#okay')
    assert.match(await win.innerText('#row'), /Row 9/)
    await win.setInputFiles('#projectFile', {
      name: 'KH930-391.ayab.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(require('./kh930-swatch.cjs').project)),
    })
    await win.waitForFunction(() =>
      document.querySelector('#size').textContent.includes('24 stitches'),
    )
    assert.equal(await win.inputValue('#copies'), '3')
    assert.match(await win.innerText('#action'), /Cream/)
    await shot('kh930-391')
    await calculatorChecks(win, shot, app, profile)
    await win.setInputFiles('#file', {
      name: 'Test.ayab.json',
      mimeType: 'application/json',
      buffer: Buffer.from(file),
    })
    await win.waitForFunction(() => document.querySelector('#row').textContent.includes('Row 2 '))
    assert.equal(await exported(win), before)
    assert.equal(await win.inputValue('#gaugeX'), '30')
    assert.equal(await win.innerText('#deviceName'), 'Simulation')
    await win.click('#forward')
    await win.click('#forward')
    assert.equal(await win.innerText('#action'), 'Change to yarn 2')
    await shot('electron-change')
    await win.click('#chart')
    await win.click('#advanced')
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
    assert.ok(await win.isDisabled('#takeTour'))
    await win.click('#play')
    await win.click('#reset')
    await win.setViewportSize({ width: 960, height: 704 })
    await shot('electron-compact')
    await win.check('#largeText')
    assert.equal(
      await win.evaluate(() => JSON.parse(localStorage.getItem('preferences')).largeText),
      true,
    )
    await win.click('#focus')
    assert.ok(await win.isHidden('aside'))
    assert.ok(await win.isHidden('.passes'))
    await win.click('#focus')
    assert.ok(await win.isVisible('aside'))
    assert.ok(await win.isVisible('.passes'))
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
    await win.evaluate(async (base64) => {
      const file = new File(
        [Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))],
        'Clipboard.png',
        { type: 'image/png' },
      )
      const data = new DataTransfer()
      data.items.add(file)
      document.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data }))
    }, png)
    await win.waitForFunction(() => document.getElementById('name').textContent === 'Clipboard')
    assert.ok(
      await win.locator('#knit').evaluate((el) => el.clientWidth > 180),
      'tiny charts fill the preview',
    )
    await win.setViewportSize({ width: 1390, height: 920 })
    await win.click('#edit')
    await win.fill('#across', '1')
    await win.fill('#up', '5')
    await win.click('[data-edit=stretch]')
    await win.fill('#across', '2')
    await win.fill('#up', '1')
    await win.click('#editor .primary')
    await win.waitForSelector('main.beside')
    await win.waitForFunction(() => document.getElementById('knit').clientHeight > 500)
    await win.setViewportSize({ width: 960, height: 704 })
    await win.waitForSelector('main:not(.beside)')
    await win.uncheck('#largeText')
    await win.setInputFiles('#file', {
      name: 'Tricolor.png',
      mimeType: 'image/png',
      buffer: Buffer.from(png, 'base64'),
    })
    await win.waitForFunction(() => document.getElementById('passCount').textContent === '6 passes')
    await win.waitForFunction(() => document.getElementById('name').textContent === 'Tricolor')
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
    await traceImage(win)
    await win.click('#prefs')
    await win.check('#silent')
    await win.click('#prefsDone')
    await win.click('#feedback')
    await win.click('#submit')
    await win.waitForSelector('#notice[open]')
    await win.click('#okay')
    // Capture the local copy without replacing the user's system clipboard.
    await app.evaluate(({ clipboard }) => {
      global.savedWrite = clipboard.writeText
      clipboard.writeText = (text) => (global.copied = text)
    })
    try {
      await win.fill('#details', 'Please check row 2.')
      await win.click('#copyReport')
      await win.waitForSelector('#copyStatus:not(:empty)')
      const copy = () => app.evaluate(() => global.copied)
      assert.match(await copy(), /^Please check row 2.\n\nAYAB Electron /)
      assert.doesNotMatch(await copy(), /Brother|FW/)
      await win.fill('#summary', 'Row check')
      await win.check('#share')
      await win.click('#copyReport')
      await win.waitForSelector('#copyStatus:not(:empty)')
      assert.match(await copy(), /^Row check\n\nPlease check row 2.\n\nBrother KH-/)
      assert.equal(await win.inputValue('#details'), 'Please check row 2.')
    } finally {
      await app.evaluate(({ clipboard }) => {
        clipboard.writeText = global.savedWrite
        delete global.savedWrite
        delete global.copied
      })
    }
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
    await win.click('#browse')
    await win.click('#firstSwatch')
    assert.match(await win.innerText('#size'), /16 stitches × 12 rows/)
    await win.click('#rangeSetup')
    await win.fill('#endRow', '2')
    await win.click('#place')
    assert.match(await win.innerText('#passCount'), /2 passes · through row 2/)
    await win.click('#review')
    assert.match(await win.innerText('#totals'), /^2 design rows · 2 passes/)
    await win.click('#guide [data-close]')
    await win.click('#forward')
    await win.click('#forward')
    assert.equal(await win.innerText('#action'), 'Section complete')
    await win.click('#rangeSetup')
    await win.fill('#endRow', '')
    await win.click('#place')
    await win.selectOption('#mode', 'slip')
    if (process.env.AYAB_USB_SERIAL) {
      const { SerialPort } = require('serialport')
      const devices = (await SerialPort.list()).filter(
        (p) =>
          p.serialNumber === process.env.AYAB_USB_SERIAL &&
          ['2341', '2a03'].includes(p.vendorId?.toLowerCase()) &&
          p.productId === '0043',
      )
      assert.equal(devices.length, 1)
      await win.click('#device')
      await win.waitForFunction(
        (path) =>
          Array.from(document.querySelectorAll('#port option')).some((o) => o.value === path),
        devices[0].path,
      )
      await win.selectOption('#port', devices[0].path)
      assert.match(await win.innerText('#usbHint'), /Uno/)
      await win.click('#verifyUSB')
      await win.waitForFunction(() => document.querySelector('#log').textContent.includes('EOL_R:'))
      await win.waitForFunction(() =>
        /ENC_C: (HIGH|LOW)/.test(document.querySelector('#log').textContent),
      )
      assert.match(await win.innerText('#state'), /Connected · API 6/)
      console.log('USB hardware test', await win.innerText('#state'))
      await win.locator('#diagnostics').evaluate((el) => (el.scrollTop = 0))
      await shot('uno-test')
      await win.click('#diagnostics .primary')
    }
    await wireless(win, shot)
    await machineChecks(win, shot)
    await garmentChecks(win, shot, app, profile)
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

async function wireless(win, shot) {
  const { WebSocketServer } = require('ws')
  const { Decoder, frame } = require('../dist/protocol')
  const server = new WebSocketServer({ host: '127.0.0.1', port: 0 })
  await new Promise((resolve) => server.once('listening', resolve))
  let quit = false,
    jobs = 0,
    silent = false
  const lines = []
  server.on('connection', (socket) => {
    const decoder = new Decoder()
    socket.on('message', (data) =>
      decoder.read(data, (p) => {
        if (silent) return
        const reply = {
          3: [195, 6, 1, 0, 0],
          5: [197, 0],
          4: [196, 0],
        }[p[0]]
        if (reply) socket.send(frame(reply))
        if (p[0] === 42)
          socket.send(
            Buffer.concat(['Hall ', '51', '2'].map((text) => frame([238, ...Buffer.from(text)]))),
          )
        if (p[0] === 47) quit = true
        if (p[0] === 5)
          setTimeout(() => {
            if (socket.readyState === 1) socket.send(frame([132, 0, 0, 0, 0, 0, 0, 0, 31, 1]))
          }, 100)
        if (p[0] === 1) {
          jobs++
          socket.send(frame([193, 0]))
          socket.send(frame([130, 0, 0]))
        }
        if (p[0] === 66) {
          lines.push(p)
          if (jobs === 1 && p[1] < 3) socket.send(frame([130, p[1] + 1, 0]))
          else if (jobs === 1) socket.close()
        }
      }),
    )
  })
  try {
    await win.click('#device')
    await win.fill('#url', 'ws://127.0.0.1:' + server.address().port + '/ws')
    await win.click('#choose')
    await win.click('#utilities')
    await win.click('#diagnose')
    await win.evaluate(() => {
      window.logs = []
      window.ayab.progress((p) => {
        if (p.result?.startsWith('Hall ')) window.logs.push(p.result)
      })
    })
    await win.click('[data-code="42"]')
    await win.waitForFunction(() => document.querySelector('#log').textContent.includes('Hall 512'))
    assert.deepEqual([...new Set(await win.evaluate(() => window.logs))], ['Hall 512'])
    await win.click('#diagnostics .primary')
    for (let i = 0; i < 30 && !quit; i++) await new Promise((r) => setTimeout(r, 50))
    assert.ok(quit)
    await win.click('#play')
    await win.click('#okay')
    await win.waitForSelector('#notice[open]')
    assert.match(await win.innerText('#subject'), /Knitting stopped/)
    await win.click('#okay')
    await win.reload()
    await win.waitForSelector('#restart[open]')
    assert.equal(await win.innerText('#deviceName'), 'Simulation')
    assert.match(await win.innerText('#interrupted'), /Next selection/)
    await win.click('#earlier')
    assert.equal(await win.inputValue('#restartIndex'), '2')
    await win.click('#later')
    await win.click('#rowStart')
    assert.equal(await win.inputValue('#restartIndex'), '1')
    await win.keyboard.press('Escape')
    await win.click('#forward')
    assert.equal(await win.innerText('#play'), 'Review restart')
    await win.click('#play')
    await win.waitForSelector('#restart[open]')
    assert.equal(await win.inputValue('#restartIndex'), '4')
    await win.keyboard.press('Escape')
    await win.click('#browse')
    await win.click('#firstSwatch')
    await win.click('#projects')
    await win.click('#lastMachine')
    await win.waitForSelector('#restart[open]')
    assert.equal(await win.inputValue('#restartIndex'), '3')
    assert.match(await win.innerText('#restartPreview'), /Pass 3.*Yarn 2/)
    await shot('recovery')
    await win.click('#setPass')
    await win.click('#device')
    await win.fill('#url', 'ws://127.0.0.1:' + server.address().port + '/ws')
    await win.click('#choose')
    await win.click('#play')
    await win.click('#okay')
    await win.waitForFunction(() =>
      document.querySelector('#next').textContent.includes('Selection pass'),
    )
    assert.equal(lines[4][1], 0)
    assert.deepEqual(lines[4].slice(2, -1), lines[2].slice(2, -1))
    await win.click('#play')
    await win.click('#okay')
    await win.click('#feedback')
    assert.equal(await win.isChecked('#share'), false)
    assert.match(await win.innerText('#reportData'), /FW 1.0.0.*Pass 3/)
    assert.doesNotMatch(await win.innerText('#reportData'), /127.0.0.1|First swatch/)
    await win.click('#report [data-close]')
    silent = true
    await win.click('#play')
    await win.click('#setPass')
    await win.click('#play')
    await win.click('#okay')
    await win.waitForFunction(
      () => document.querySelector('#message').textContent.includes('No reply'),
      null,
      { timeout: 17000 },
    )
    await win.click('#okay')
    assert.equal(await win.isEnabled('#device'), true)
    assert.match(await win.innerText('#pass'), /Pass 3/)
  } finally {
    for (const client of server.clients) client.terminate()
    server.close()
  }
}

async function traceImage(win) {
  const photo = await win.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 240
    canvas.height = 120
    const ctx = canvas.getContext('2d')
    ctx.fillStyle = 'white'
    ctx.fillRect(0, 0, 240, 120)
    ctx.fillStyle = 'black'
    for (let y = 0; y < 6; y++)
      for (let x = 0; x < 12; x++) if ((x + y) % 2) ctx.fillRect(x * 20, y * 20, 20, 20)
    return canvas.toDataURL().split(',')[1]
  })
  const open = async () => {
    await win.setInputFiles('#file', {
      name: 'Big grid.png',
      mimeType: 'image/png',
      buffer: Buffer.from(photo, 'base64'),
    })
    await win.waitForSelector('#trace[open]')
  }
  const previous = await win.innerText('#name')
  // Enter through Trace, select a printed grid and inspect one weak cell.
  const pagePng = await win.evaluate(() => {
    const c = document.createElement('canvas')
    c.width = 300
    c.height = 200
    const ctx = c.getContext('2d')
    ctx.fillStyle = 'white'
    ctx.fillRect(0, 0, c.width, c.height)
    ctx.fillStyle = 'black'
    ctx.fillRect(20, 30, 100, 120)
    for (let y = 0; y < 12; y++)
      for (let x = 0; x < 10; x++) {
        ctx.fillStyle = x === 2 && y === 3 ? '#999' : '#ccc'
        ctx.fillRect(21 + x * 10, 31 + y * 10, 9, 9)
      }
    return c.toDataURL().split(',')[1]
  })
  const chooser = win.waitForEvent('filechooser')
  await win.click('#traceFile')
  await (
    await chooser
  ).setFiles({ name: 'Page.png', mimeType: 'image/png', buffer: Buffer.from(pagePng, 'base64') })
  await win.selectOption('#regionList', '0')
  assert.equal(await win.innerText('#traceSize'), '10 × 12')
  await win.click('#traceUncertain')
  assert.equal(await win.innerText('#reviewCount'), '1 of 1')
  await win.click('#traceAccept')
  await win.click('#traceUndo')
  await win.keyboard.press('Escape')
  const reopen = win.waitForEvent('filechooser')
  await win.click('#open')
  await (
    await reopen
  ).setFiles({ name: 'Big grid.png', mimeType: 'image/png', buffer: Buffer.from(photo, 'base64') })
  await win.waitForSelector('#trace[open]')
  await win.click('#trace [data-trace-cancel]')
  await win.waitForSelector('#trace', { state: 'hidden' })
  assert.equal(await win.innerText('#name'), previous)
  // Follow the guided route from a photographed chart to a first practice pass.
  const guided = win.waitForEvent('filechooser')
  await win.click('#coach')
  await win.locator('#assistant button:text-is("Trace a photo or chart")').click()
  await (
    await guided
  ).setFiles({ name: 'Big grid.png', mimeType: 'image/png', buffer: Buffer.from(photo, 'base64') })
  await win.waitForSelector('#trace[open]')
  await win.click('#chooseStage')
  assert.ok(await win.isVisible('#regionList'))
  await win.click('#manualCrop')
  await win.click('#findGrid')
  assert.equal(await win.innerText('#traceSize'), '12 × 6', await win.innerText('#trace'))
  await win.click('#traceLearn')
  await win.click('#traceSuggest')
  assert.equal(await win.locator('#traceYarns [data-learned]').count(), 2)
  await win.click('#traceClassify')
  assert.equal(await win.innerText('#traceLearn'), 'Reset key')
  await win.click('#traceLearn')
  await win.click('#correctStage')
  const canvas = win.locator('#traceOutput')
  const stitch = async (x, y) => {
    const box = await canvas.boundingBox()
    await win.mouse.click(
      box.x + (box.width * (x + 0.5)) / 12,
      box.y + (box.height * (y + 0.5)) / 6,
    )
  }
  const black = () =>
    canvas.evaluate(
      (c) =>
        c
          .getContext('2d')
          .getImageData(0, 0, 12, 6)
          .data.filter((v, i) => i % 4 === 0 && v === 0).length,
    )
  assert.equal(await black(), 36)
  await win.check('#reflectX')
  await win.check('#reflectY')
  await stitch(0, 0)
  assert.equal(await black(), 38)
  await win.click('#traceUndo')
  assert.equal(await black(), 36)
  await win.click('#selectArea')
  await stitch(0, 0)
  await stitch(2, 0)
  await win.click('#motifs')
  await win.fill('#motifName', 'Checker')
  await win.click('#motifSave')
  await win.waitForSelector('#motifUse:enabled')
  await win.click('#motifLibrary [data-close]')
  await win.click('#copyArea')
  await stitch(3, 0)
  assert.equal(await black(), 35)
  await win.click('#traceUndo')
  assert.equal(await black(), 36)
  await win.click('#motifs')
  await win.click('#motifUse')
  await stitch(3, 0)
  assert.equal(await black(), 35)
  await win.click('#traceUndo')
  assert.equal(await black(), 36)
  // Showing a stitch position must not move the stage button as focus leaves the canvas.
  await canvas.focus()
  await win.keyboard.press('ArrowUp')
  await win.click('#knitStage')
  assert.ok(await win.isVisible('#knitSample'))
  await win.keyboard.press('Control+y')
  assert.equal(await black(), 36, 'hidden edits cannot change the chart behind the preview')
  assert.match(await win.innerText('#knitSummary'), /12 stitches × 6 rows/)
  await win.click('#backToEdit')
  const ink = win.locator('#traceYarns input')
  const savedInk = await ink.inputValue()
  await ink.evaluate((el) => {
    el.value = '#8833bb'
    el.dispatchEvent(new Event('change'))
  })
  await win.click('#traceUndo')
  assert.equal(await ink.inputValue(), savedInk)
  assert.equal(await black(), 36)
  await win.click('#adjustStage')
  await win.click('#expandPaint')
  assert.ok(await win.isHidden('#tracePhoto'))
  assert.ok(await win.isVisible('#traceOutput'))
  await win.click('#expandPaint')
  await win.waitForSelector('#tracePhoto', { state: 'visible' })
  await win.click('#snapGrid')
  assert.equal(await win.innerText('#snapGrid'), 'Revert snap')
  await win.click('#snapGrid')
  await win.check('#tracePaper')
  await win.fill('#traceBend', '1')
  await win.selectOption('#traceMode', 'card')
  assert.equal(await win.innerText('#traceSize'), '24 × 60')
  await win.check('#traceInvert')
  await win.fill('#traceFirst', '2')
  await win.click('#traceTrim')
  await win.selectOption('#traceMode', 'fabric')
  await win.fill('#fabricX', '20')
  await win.fill('#fabricY', '30')
  await win.click('#fitGauge')
  assert.equal(await win.innerText('#traceSize'), '24 × 18')
  await win.selectOption('#traceMode', 'symbols')
  await win.fill('#traceWidth', '12')
  await win.fill('#traceHeight', '6')
  await win.selectOption('#traceColors', '2')
  await win.click('#traceLearn')
  const photoBox = await win.locator('#tracePhoto').boundingBox()
  const scale = Math.min((photoBox.width - 32) / 240, (photoBox.height - 32) / 120)
  for (const x of [10, 30]) {
    await win.mouse.click(
      photoBox.x + photoBox.width / 2 + (x - 120) * scale,
      photoBox.y + photoBox.height / 2 - 50 * scale,
    )
  }
  await win.click('#traceClassify')
  assert.equal(await win.isDisabled('#useTrace'), false)
  assert.equal(await win.innerText('#traceLearn'), 'Reset key')
  await win.selectOption('#traceMode', 'blocks')
  await win.click('#traceRepeats')
  await win.click('#detectRepeat')
  assert.equal(await win.inputValue('#repeatWidth'), '2')
  assert.equal(await win.inputValue('#repeatHeight'), '2')
  await win.click('#extractRepeat')
  assert.equal(await win.innerText('#traceSize'), '2 × 2')
  assert.ok(await win.isDisabled('#traceCutoff'))
  await win.click('#extractRepeat')
  assert.equal(await win.innerText('#traceSize'), '12 × 6')
  await win.click('#traceOutput', { position: { x: 10, y: 10 } })
  await win.click('#tracePhoto')
  assert.ok(await win.isEnabled('#traceUndo'))
  await win.click('#checkRepeat')
  assert.equal(await win.innerText('#reviewCount'), '1 of 1')
  await win.click('#traceKeep')
  await win.click('#checkRepeat')
  await win.click('#traceAccept')
  await win.click('#traceUndo')
  await win.click('#traceUndo')
  await win.click('#traceAdjust')
  await win.fill('#traceWidth', '201')
  assert.ok(await win.isDisabled('#useTrace'))
  await win.fill('#traceWidth', '12')
  const color = () =>
    win
      .locator('#traceOutput')
      .evaluate((el) => el.getContext('2d').getImageData(0, 0, 1, 1).data[0])
  assert.equal(await color(), 255)
  await win.click('#traceOutput', { position: { x: 10, y: 10 } })
  assert.equal(await color(), 0)
  await win.click('#traceUndo')
  assert.equal(await color(), 255)
  await win.click('#traceOutput', { position: { x: 10, y: 10 } })
  const expected = await win.locator('#traceOutput').evaluate((canvas) => canvas.toDataURL())
  await win.click('#useTrace')
  await win.waitForSelector('#assistant[data-topic=editing][open]')
  const advance = () => win.click('#assistant .coachFoot .primary')
  await advance()
  await advance()
  await win.click('#assistant section button.primary')
  await win.waitForSelector('#assistant section .yarnChip')
  const cue = await win.innerText('#assistant section')
  const practiceYarn = Number(cue.match(/Load yarn (\d+)/)?.[1])
  assert.equal(practiceYarn, 2, cue) // Heart of Pluto starts with the last yarn.
  await win
    .locator('#assistant .yarnChip')
    .nth(practiceYarn - 1)
    .click()
  await win.click('#assistant section button.primary')
  await win.waitForSelector('#assistant .recoveryRows canvas')
  await win.keyboard.press('Escape')
  await win.waitForFunction(() => document.getElementById('name').textContent === 'Big grid')
  assert.match(await win.innerText('#size'), /12 stitches × 6 rows/)
  assert.equal(await exported(win), expected)
  async function editPixels() {
    await win.click('#edit')
    await win.click('#pixelEdit')
    await win.waitForSelector('#trace.painting[open]')
    assert.equal(await win.innerText('#traceSize'), '12 × 6')
    assert.ok(await win.isVisible('#pixelLines'))
  }
  await editPixels()
  assert.equal(await canvas.evaluate((c) => c.toDataURL()), expected)
  await win.click('#pixelFill')
  await win.click('#pixelFit')
  await win.click('#traceZoom')
  await win.click('#traceOut')
  await win.mouse.move(1, 1)
  await canvas.focus()
  await win.keyboard.press('ArrowUp')
  await win.keyboard.press('ArrowRight')
  assert.match(await win.innerText('#pixelPosition'), /Column 2 .* Row 2/)
  const yarn = await win.innerText('#pixelPosition')
  await win.keyboard.press(yarn.endsWith('1') ? '2' : '1')
  await win.keyboard.press('Space')
  assert.notEqual(await win.innerText('#pixelPosition'), yarn)
  await win.keyboard.press('Control+z')
  assert.equal(await canvas.evaluate((c) => c.toDataURL()), expected)
  const box = await canvas.boundingBox()
  const x = (i) => box.x + ((i + 0.5) * box.width) / 12,
    y = box.y + box.height / 12
  await win.mouse.click(x(2), y, { button: 'right' })
  assert.equal(
    await win
      .locator('#traceYarns [aria-pressed=true] i')
      .evaluate((el) => el.style.backgroundColor),
    'rgb(255, 255, 255)',
  )
  await win.mouse.move(x(0), y)
  await win.mouse.down()
  await win.mouse.move(x(11), y)
  await win.mouse.up()
  const painted = await canvas.evaluate((c) => c.toDataURL())
  assert.notEqual(painted, expected)
  assert.ok(
    await canvas.evaluate((c) =>
      c
        .getContext('2d')
        .getImageData(0, 0, 12, 1)
        .data.every((v) => v === 255),
    ),
  )
  await win.keyboard.press('Control+z')
  assert.equal(await canvas.evaluate((c) => c.toDataURL()), expected)
  await win.click('#traceRedo')
  assert.equal(await canvas.evaluate((c) => c.toDataURL()), painted)
  await win.click('#trace [data-trace-cancel]')
  assert.equal(await exported(win), expected)
  await editPixels()
  await win.mouse.click(x(2), y, { button: 'right' })
  await win.mouse.click(x(0), y)
  const single = await canvas.evaluate((c) => c.toDataURL())
  assert.notEqual(single, expected)
  await win.click('#useTrace')
  assert.equal(await exported(win), single)
  await win.click('#edit')
  await win.click('#undo')
  assert.equal(await exported(win), expected)
  await win.click('#redo')
  assert.equal(await exported(win), single)
  await win.click('#editor .primary')
  await open()
  assert.ok(await win.isVisible('#traceMode'))
  await win.click('#findGrid')
  await win.click('#traceOutput', { position: { x: 10, y: 10 } })
  assert.ok(await win.isEnabled('#traceUndo'))
  const page = await win.locator('#tracePhoto').boundingBox()
  const fit = Math.min((page.width - 32) / 240, (page.height - 32) / 120)
  const left = Math.ceil(page.x + page.width / 2 - 120 * fit)
  const top = Math.ceil(page.y + page.height / 2 - 60 * fit)
  await win.mouse.move(left, top)
  await win.mouse.down()
  await win.mouse.move(left + 1, top)
  await win.mouse.up()
  assert.ok(await win.isDisabled('#traceUndo'), 'a one-pixel handle drag adjusts the crop')
  await win.keyboard.press('Escape')
}

async function guidedTour(win, shot) {
  const state = () =>
    win.locator('#name, #size, #row, #pass, #action, #deviceName').allTextContents()
  const before = await state()
  await win.click('#help')
  await win.click('#takeTour')
  await win.keyboard.press('ArrowRight')
  assert.ok(await win.isEnabled('#tourBack'))
  await win.keyboard.press('ArrowLeft')
  assert.ok(await win.isDisabled('#tourBack'))
  await win.keyboard.press('Escape')
  await win.waitForSelector('#tour', { state: 'hidden' })
  await win.check('#largeText')
  await win.click('#focus')
  await win.click('#help')
  await win.click('#takeTour')
  const targets = [
    '.typeSize',
    '#traceFile',
    '#edit',
    '#mode',
    '#bed',
    '#review',
    '#chart',
    '#device',
    '#forward',
  ]
  for (const [i, target] of targets.entries()) {
    assert.equal(await win.innerText('#tourCount'), `Step ${i + 1} of ${targets.length}`)
    if (target === '#mode') await shot('guided-tour')
    if (target === '#bed') await win.setViewportSize({ width: 940, height: 665 })
    await win.waitForFunction((selector) => {
      const rect = (s) => document.querySelector(s).getBoundingClientRect()
      const a = rect(selector),
        b = rect('#tourSpot'),
        c = rect('#tour section')
      return (
        a.width &&
        a.top >= 0 &&
        a.bottom <= innerHeight &&
        a.left >= b.left &&
        a.right <= b.right &&
        a.top >= b.top &&
        a.bottom <= b.bottom &&
        (b.bottom < c.top || b.top > c.bottom || b.right < c.left || b.left > c.right) &&
        c.left >= 0 &&
        c.top >= 0 &&
        c.right <= innerWidth &&
        c.bottom <= innerHeight
      )
    }, target)
    if (target === '#chart') await shot('tour-compact')
    await win.click('#tourNext')
  }
  await win.waitForSelector('aside', { state: 'hidden' })
  assert.ok(await win.isHidden('#tour'))
  assert.deepEqual(await state(), before)
  await win.click('#focus')
  await win.uncheck('#largeText')
  await win.setViewportSize({ width: 1390, height: 920 })
}

function exported(win) {
  return win.evaluate(() => {
    let url
    const click = HTMLAnchorElement.prototype.click
    HTMLAnchorElement.prototype.click = function () {
      url = this.href
    }
    try {
      document.getElementById('save').click()
    } finally {
      HTMLAnchorElement.prototype.click = click
    }
    return url
  })
}

// Optional local collection. Keep the input files and rendered images out of the repository.
async function traceImages(win, dir) {
  const names = fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isFile() && /\.jpe?g$/i.test(entry.name))
    .map((entry) => entry.name)
    .sort()
  assert.ok(names.length, 'No JPEGs found in TRACE_IMAGES')
  for (const name of names) {
    await win.setInputFiles('#file', path.resolve(dir, name))
    await win.waitForSelector('#trace[open]')
    const expected = await win.locator('#traceOutput').evaluate((canvas) => canvas.toDataURL())
    await win.click('#useTrace')
    await win.waitForFunction(
      (title) => document.getElementById('name').textContent === title,
      path.parse(name).name,
    )
    assert.ok(
      expected.startsWith('data:image/png;base64,') && (await exported(win)) === expected,
      'Export differs from trace preview for ' + name,
    )
  }
  console.log(names.length, 'JPEGs traced and exported with matching previews')
}

async function calculatorChecks(win, shot, app, profile) {
  const tool = async (name) =>
    win.locator('#calculators nav button').filter({ hasText: name }).click()
  const check = async (re) => assert.match(await win.innerText('#calcResult'), re)
  await win.click('#calculate')
  await tool('Swatch gauge')
  await win.fill('#calc-sampleX', '56')
  await win.fill('#calc-sampleY', '72')
  await win.fill('#calc-sampleW', '20')
  await win.fill('#calc-sampleH', '20')
  await check(/28 stitches × 36 rows/)
  await win.click('#calcApply')
  assert.equal(await win.inputValue('#gaugeX'), '28')
  await win.click('#calculate')
  await win.fill('#calc-target', '42')
  await check(/118 stitches · L59 – R59/)
  await shot('calculator-fit')
  await win.selectOption('.calcTop select', 'in')
  await check(/118 stitches · L59 – R59/)
  await win.selectOption('.calcTop select', 'cm')
  await win.locator('.calcChoices button').nth(1).click()
  await check(/Add 3 left, 3 right/)
  await win.fill('#calc-target', '100')
  assert.ok(await win.isHidden('#calcApply'))
  await win.fill('#calc-target', '42')
  await tool('Convert pattern')
  await check(/112 stitches × 72 design rows/)
  await tool('Garments')
  await check(/Boat neck/)
  assert.equal(await win.inputValue('#calc-seam'), '0.5')
  await win.locator('.calcChoices button').nth(1).click()
  await check(/manual stops/)
  await shot('calculator-garment')
  await win.selectOption('#calc-style', '1')
  await check(/Hat · one flat piece/)
  await win.selectOption('#calc-style', '2')
  await check(/Scarf · one flat piece/)
  await win.selectOption('#calc-style', '3')
  await check(/Seamed mittens/)
  await win.locator('.calcChoices button').first().click()
  assert.ok((await win.locator('#calcResult tbody tr').count()) > 1)
  await shot('calculator-mittens')
  await tool('Yarn & cones')
  await win.selectOption('#calc-area', { label: 'Custom rectangle' })
  await check(/88 g including/)
  await win.fill('#calc-stock0', '150')
  await win.fill('#calc-core0', '50')
  await check(/12 g left/)
  await win.locator('#calculators summary').first().click()
  // The asynchronous details toggle populates the list and clears the name.
  await win
    .getByLabel('Saved cones')
    .first()
    .locator('option')
    .first()
    .waitFor({ state: 'attached' })
  await win.getByLabel('Cone name').first().fill('Test stock')
  await win.getByText('Save cone', { exact: true }).first().click()
  await win.fill('#calc-stock0', '110')
  await check(/28 g short/)
  await win.getByLabel('Saved cones').first().selectOption('Test stock')
  await check(/12 g left/)
  await win.selectOption('#calc-yarnMode', '1')
  await check(/Pink/)
  await tool('Knitting time')
  await check(/Passes\s+68/)
  await check(/Changes\s+27/)
  await tool('Bands & buttons')
  await check(/Pick up 96 stitches/)
  await tool('Neck & arms')
  await check(/22 stitches per shoulder/)
  await tool('Shape a piece')
  await win.selectOption('#calc-shapeType', '1')
  await check(/stitches in one row/)
  await win.selectOption('#calc-shapeType', '2')
  await check(/4 pairs/)
  await win.selectOption('#calc-shapeType', '0')
  await check(/4 manual stops/)
  await shot('calculator-shape')
  const file = path.join(profile, 'checklist.html')
  await app.evaluate(
    ({ session }, file) =>
      session.defaultSession.once('will-download', (_, item) => item.setSavePath(file)),
    file,
  )
  await win.click('.calcBottom button:first-of-type')
  for (let i = 0; i < 80 && !fs.existsSync(file); i++) await new Promise((r) => setTimeout(r, 50))
  assert.match(fs.readFileSync(file, 'utf8'), /4 manual stops/)
  assert.match(fs.readFileSync(file, 'utf8'), /<img src="data:image\/png;base64,/)
  const panel = path.join(profile, 'Taper.ayab.json')
  await app.evaluate(
    ({ session }, file) =>
      session.defaultSession.once('will-download', (_, item) => item.setSavePath(file)),
    panel,
  )
  await win.click('#savePanel')
  for (let i = 0; i < 80 && !fs.existsSync(panel); i++) await new Promise((r) => setTimeout(r, 50))
  const saved = JSON.parse(fs.readFileSync(panel, 'utf8'))
  assert.equal(saved.sections.length, 5)
  assert.equal(saved.settings.end, 8)
  if (process.env.SHOT_DIR) {
    fs.copyFileSync(file, path.join(process.env.SHOT_DIR, 'AYAB-taper.html'))
    fs.copyFileSync(panel, path.join(process.env.SHOT_DIR, 'AYAB-taper.ayab.json'))
  }
  await win.setViewportSize({ width: 960, height: 720 })
  await shot('calculator-compact')
  assert.ok(await win.locator('#calcResult').evaluate((el) => el.scrollWidth <= el.clientWidth))
  await win.setViewportSize({ width: 1390, height: 920 })
  await win.click('#calcApply')
  await win.click('#okay')
  await win.waitForSelector('#calculators', { state: 'hidden' })
  assert.match(await win.innerText('#size'), /48 stitches × 40 rows/)
  await win.click('#recover')
  await win.fill('#restartIndex', '30')
  await win.click('#setPass')
  assert.match(await win.innerText('#memo'), /Increase one each side/)
  await win.click('#forward')
  await win.click('#play')
  await win.click('#okay')
  await win.waitForFunction(() =>
    document.getElementById('size').textContent.includes('50 stitches'),
  )
  assert.match(await win.innerText('#row'), /Row 9/)
  await win.click('#projects')
  await win.click('#undoPanel')
  await win.click('#okay')
  await win.waitForFunction(() =>
    document.getElementById('size').textContent.includes('24 stitches'),
  )
}

async function guideChecks(app, win) {
  const state = () => win.locator('#name, #row, #pass, #action, #deviceName').allTextContents()
  const before = await state()
  await win.click('#help')
  const opened = app.waitForEvent('window', { timeout: 8000 })
  await win.click('#openGuide')
  const guide = await opened
  guide.setDefaultTimeout(6000)
  await guide.waitForSelector('#start.current')
  const ids = await guide.locator('article').evaluateAll((nodes) => nodes.map((n) => n.id))
  const topics = await win
    .locator('[data-topic]')
    .evaluateAll((nodes) => nodes.map((n) => n.dataset.topic))
  assert.ok(topics.every((t) => ids.includes(t)))
  assert.equal(new Set(ids).size, ids.length)
  const badLinks = await guide
    .locator('a[href]')
    .evaluateAll((nodes) =>
      nodes.filter((n) => !document.getElementById(n.hash.slice(1))).map((n) => n.href),
    )
  assert.deepEqual(badLinks, [])
  const capture = async (name) => {
    if (!process.env.SHOT_DIR) return
    await guide.evaluate(() => document.fonts.ready)
    await guide.screenshot({ path: path.join(process.env.SHOT_DIR, 'guide-' + name + '.png') })
  }
  await guide.setViewportSize({ width: 1040, height: 820 })
  await capture('start')
  await guide.keyboard.press('Control+f')
  await guide.keyboard.type('bogus-term')
  assert.ok(await guide.isVisible('#empty'))
  await guide.keyboard.press('Escape')
  assert.equal(await guide.inputValue('#search'), '')
  await guide.fill('#search', '118 stitches')
  await guide.press('#search', 'Enter')
  await guide.waitForSelector('#fit-pattern.current')
  await capture('fit')
  await guide.click('#next')
  await guide.waitForSelector('#convert-pattern.current')
  await guide.click('#bigger')
  await guide.setViewportSize({ width: 460, height: 700 })
  await guide.click('#topics')
  await guide.click('nav a[href="#recovery"]')
  await guide.waitForSelector('#recovery.current')
  await capture('compact')
  assert.ok(
    await guide.evaluate(
      () =>
        document.documentElement.scrollWidth <= innerWidth &&
        document.querySelector('main').scrollWidth <= document.querySelector('main').clientWidth,
    ),
  )
  await guide.click('#bigger')
  await guide.setViewportSize({ width: 1040, height: 820 })
  if (process.env.SHOT_DIR) {
    const pdf = await app.evaluate(async ({ BrowserWindow }) => {
      const owner = BrowserWindow.getAllWindows().find((w) =>
        w.webContents.getURL().includes('user-guide.html'),
      )
      return (
        await owner.webContents.printToPDF({ pageSize: 'A4', printBackground: true })
      ).toString('base64')
    })
    fs.writeFileSync(path.join(process.env.SHOT_DIR, 'user-guide.pdf'), Buffer.from(pdf, 'base64'))
  }
  // Switch in the real preferences dialog. The open guide should reuse its window.
  const languages = await win
    .locator('#language option')
    .evaluateAll((options) => options.map((o) => o.value))
  const headings = new Set()
  await guide.setViewportSize({ width: 420, height: 620 })
  await guide.click('#bigger')
  for (const locale of [...languages.slice(1), languages[0]]) {
    await win.bringToFront()
    await win.click('#prefs')
    await win.selectOption('#language', locale)
    await win.click('#prefsDone')
    await win.waitForSelector('html[lang="' + locale.replace('_', '-') + '"]')
    const english = locale.startsWith('en_')
    assert.equal((await win.textContent('#open')) === 'Open image', english, locale)
    assert.equal(await win.inputValue('#mode'), 'slip')
    assert.equal((await win.textContent('#action')) === 'Load yarn 1', english, locale)
    assert.equal((await win.getAttribute('#notes', 'placeholder')).split('\n').length, 2, locale)
    assert.equal((await win.getAttribute('#prefs', 'title')) === 'Preferences', english, locale)
    await win.check('#largeText')
    const viewport = win.viewportSize()
    for (const width of [940, 1581]) {
      await win.setViewportSize({ width, height: 700 })
      await win.waitForFunction(
        () => document.querySelector('#help').getBoundingClientRect().right <= window.innerWidth,
      )
    }
    await win.setViewportSize(viewport)
    await win.click('#coach')
    assert.equal((await win.innerText('#assistant h2')) === 'Knit with me', english, locale)
    await win.click('#assistant nav button:nth-child(3)')
    assert.ok(
      await win
        .locator('#assistant, #assistant nav, #assistant section')
        .evaluateAll((els) => els.every((el) => el.scrollWidth <= el.clientWidth + 1)),
      locale,
    )
    if (process.env.SHOT_DIR)
      await win.screenshot({ path: path.join(process.env.SHOT_DIR, 'setup-' + locale + '.png') })
    await win.keyboard.press('Escape')
    await win.uncheck('#largeText')
    if (english)
      assert.equal(
        await win.textContent('#mode option[value="slip"]'),
        locale === 'en_GB' ? 'Multicolour slip' : 'Multicolor slip',
      )
    if (process.env.SHOT_DIR && ['is_IS', 'de_DE', 'ja_JP'].includes(locale))
      await win.screenshot({ path: path.join(process.env.SHOT_DIR, 'desktop-' + locale + '.png') })
    await win.click('#calculate')
    assert.equal(await win.getAttribute('#calculators', 'data-topic'), 'fit-pattern')
    assert.equal(
      (await win.textContent('#calculators nav button:first-of-type')) === 'Fit pattern',
      english,
      locale,
    )
    await win.keyboard.press('Escape')
    await win.keyboard.press('F1')
    await guide.waitForSelector('html[lang="' + locale.replace('_', '-') + '"] #start.current')
    assert.equal(await guide.locator('nav a').count(), ids.length)
    if (locale.startsWith('en_')) {
      const caption = await guide.textContent('figcaption')
      assert.match(caption, locale === 'en_GB' ? /Two-colour/ : /Two-color/)
    }
    const heading = await guide.textContent('#fit-pattern h2')
    headings.add(heading)
    const guideName = await guide.textContent('h1 span')
    assert.equal(
      await win.textContent('#openGuide'),
      guideName.replace('Electron · ', '') + ' · F1',
    )
    await guide.fill('#search', heading)
    await guide.click('nav a[href="#fit-pattern"]')
    await guide.waitForSelector('#fit-pattern.current')
    await capture(locale)
    assert.ok(
      await guide.evaluate(
        () =>
          document.querySelector('h1').clientHeight < 45 &&
          document.getElementById('bigger').clientHeight < 65,
      ),
      locale,
    )
    assert.ok(
      await guide.evaluate(
        () =>
          document.documentElement.scrollWidth <= innerWidth &&
          document.querySelector('main').scrollWidth <= document.querySelector('main').clientWidth,
      ),
      locale,
    )
  }
  assert.equal(headings.size, languages.length - 1) // Two English locales
  await guide.click('#bigger')
  await guide.setViewportSize({ width: 1040, height: 820 })
  await win.bringToFront()
  await win.click('#calculate')
  await win.fill('#calc-target', '42')
  await win.click('.calcTop button:text-is("Guide")')
  await guide.waitForSelector('#fit-pattern.current')
  await win.bringToFront()
  await win.locator('#calculators nav button').filter({ hasText: 'Yarn & cones' }).click()
  await win.press('#calc-stock0', 'F1')
  await guide.waitForSelector('#yarn-cones.current')
  assert.equal(app.windows().length, 2)
  await guide.close()
  await win.bringToFront()
  await win.locator('#calculators nav button').filter({ hasText: 'Fit pattern' }).click()
  assert.equal(await win.inputValue('#calc-target'), '42')
  await win.keyboard.press('Escape')
  assert.deepEqual(await state(), before)
}

async function assistantChecks(win, shot, app, profile) {
  const press = (selector) => win.click(selector)
  const escape = () => win.keyboard.press('Escape')
  const next = () => press('#assistant .coachFoot .primary')
  const snapshot = () => win.locator('#name,#row,#pass,#action,#deviceName').allTextContents()
  const before = await snapshot()
  await press('#coach')
  await next()
  await shot('assistant-check')
  await press('#assistant .coachCheck button:last-child')
  await win.waitForSelector('#trace[open]')
  assert.equal(await win.isEnabled('#traceUndo'), true)
  await escape()
  await win.waitForSelector('#assistant[open]')
  await next()
  await shot('assistant-setup')
  await press('#assistant section .coachActions button:last-child')
  await press('#guide [data-close]')
  await win.waitForSelector('#assistant[data-topic=modes][open]')
  await next()
  await press('#assistant .coachActions:last-of-type button:nth-child(2)')
  assert.match(await win.textContent('.coachWarning'), /Wrong direction/)
  await press('#assistant section button.primary')
  await win.waitForSelector('#assistant .yarnChip')
  await press('#assistant section button.primary')
  assert.match(await win.textContent('.coachWarning'), /Change to yarn/)
  await win.locator('#assistant .yarnChip').nth(1).click()
  await press('#assistant section button.primary')
  assert.match(await win.textContent('.coachWarning'), /Change to yarn 1/)
  assert.equal(await win.locator('#assistant .recoveryRows canvas').count(), 0)
  await win.locator('#assistant .yarnChip').first().click()
  await press('#assistant section button.primary')
  await win.waitForSelector('#assistant .recoveryRows canvas')
  assert.match(await win.innerText('#assistant section'), /Keep yarn 1/)
  await shot('assistant-practice')
  await escape()
  assert.deepEqual(await snapshot(), before)
  await press('#recover')
  await win.fill('#recoverRow', '2')
  assert.equal(await win.inputValue('#restartIndex'), '3')
  await shot('assistant-recovery')
  await escape()
  await press('#help')
  await press('#glossary')
  await win.fill('#dictionary input', 'pass')
  assert.ok(await win.locator('.definitions strong').count())
  await press('#dictionary .line button')
  await press('#about form button')
  const png = await exported(win)
  await press('#prefs')
  await win.check('#safeColors')
  await win.check('#contrast')
  await press('#prefsDone')
  await win.waitForSelector('#safeNotice')
  assert.equal(await exported(win), png)
  await press('#prefs')
  await win.uncheck('#contrast')
  await win.uncheck('#safeColors')
  await press('#prefsDone')
  await win.waitForSelector('#safeNotice', { state: 'hidden' })
  const image = {
    name: 'swatch.png',
    mimeType: 'image/png',
    buffer: Buffer.from(png.split(',')[1], 'base64'),
  }
  await press('#projects')
  await press('#swatches')
  await win.getByLabel('Tension', { exact: true }).fill('6')
  await win.locator('#notebook input[type=number]').nth(0).fill('30')
  await win.locator('#notebook input[type=number]').nth(1).fill('40')
  await win.setInputFiles('#notebook input[type=file]', image)
  await win.locator('#notebook button:text-is("Save swatch")').click()
  await win.waitForSelector('#notebook select option:nth-child(2)', { state: 'attached' })
  await escape()
  await press('#projects')
  await press('#swatches')
  await win.selectOption('#notebook select', '0')
  await win.waitForSelector('#notebook img')
  await win.locator('#notebook img').evaluate((el) => el.decode())
  await shot('assistant-notebook')
  const file = path.join(profile, 'sample.ayab.json')
  await app.evaluate(
    ({ session }, file) =>
      session.defaultSession.once('will-download', (_, item) => item.setSavePath(file)),
    file,
  )
  await win.locator('#notebook button:text-is("Save project with photo")').click()
  for (let i = 0; i < 100 && !fs.existsSync(file); i++) await new Promise((r) => setTimeout(r, 50))
  const data = JSON.parse(fs.readFileSync(file, 'utf8'))
  assert.equal(data.swatch.tension, '6')
  assert.match(data.swatch.photo, /^data:image\/jpeg/)
  await escape()
  await press('#edit')
  await press('#pixelEdit')
  await press('#makeStamp')
  await win.locator('#designStamp select').first().selectOption({ label: 'Star' })
  await shot('assistant-motif')
  await press('#designStamp button.primary')
  await win.locator('#traceOutput').click({ position: { x: 6, y: 6 } })
  assert.equal(await win.isEnabled('#traceUndo'), true)
  await escape()
  await press('#projects')
  await press('#combine')
  for (const f of await win.locator('#joinPhotos input[type=file]').all())
    await f.setInputFiles(image)
  await win.waitForSelector('#joinPhotos .primary:enabled')
  assert.equal(await win.locator('#joinPhotos canvas').evaluate((el) => el.height), 64)
  await escape()
  assert.deepEqual(await snapshot(), before)
}

async function machineChecks(win, shot) {
  await win.setViewportSize({ width: 1100, height: 800 })
  await win.check('#largeText')
  const escape = () => win.keyboard.press('Escape')
  await win.click('#browse')
  await win.click('#firstSwatch')
  const names = ['KH-930', 'KH-900', 'KH-910', 'KH-940', 'KH-950i', 'KH-965i', 'KH-270']
  const secondRow = { single: 2, slip: 5, classic: 3, middle: 3, pluto: 3, circular: 5 }
  assert.equal(await win.locator('#machine option').count(), names.length)
  for (const [index, name] of names.entries()) {
    await win.selectOption('#machine', { index })
    const family = String([1, 1, 0, 1, 0, 1, 2][index])
    assert.equal(await win.inputValue('#machine'), family)
    const end = family === '2' ? 56 : 100
    await win.click('#browse')
    assert.equal(await win.isVisible('#bulkySamples'), end === 56)
    await escape()
    for (const [mode, pass] of Object.entries(secondRow)) {
      await win.selectOption('#mode', mode)
      await win.click('#coach')
      await win.click('#assistant nav button:nth-child(3)')
      const checkBed = async (root) => {
        assert.deepEqual(await win.locator(root + ' .machineBed b').allTextContents(), [
          'L' + end,
          'R' + end,
        ])
        assert.ok((await win.textContent(root + ' .machineBed strong')).includes(name))
        assert.equal(await win.locator(root + ' .needleStrip span').count(), 16)
      }
      await checkBed('#assistant')
      const reminder = await win.innerText('#assistant .machineSetup p:last-child')
      assert.equal(await win.getAttribute('#assistant .carriage', 'data-family'), family)
      const patternEnds = ['KH-930', 'KH-940'].includes(name) && ['single', 'slip'].includes(mode)
      assert.equal(await win.textContent('#assistant .carriage b'), patternEnds ? 'KC II' : 'KC')
      assert.deepEqual(
        await win.locator('#assistant .carriage .engaged').allTextContents(),
        mode === 'single' ? ['MC'] : mode === 'slip' ? ['PART', 'PART'] : [],
      )
      if (mode !== 'single' && mode !== 'slip')
        assert.deepEqual(await win.locator('.carriage span').allTextContents(), ['KH', 'KR'])
      assert.ok(
        await win
          .locator('#assistant section')
          .evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
        name + ' ' + mode,
      )
      if (mode === 'slip' && ['KH-270', 'KH-930', 'KH-910'].includes(name))
        await shot(name + '-setup')
      await escape()
      await win.click('#recover')
      await win.fill('#recoverRow', '2')
      assert.equal(await win.inputValue('#restartIndex'), String(pass), name + ' ' + mode)
      await checkBed('#recoverPicture')
      assert.equal(await win.innerText('#recoverPicture > div > p'), reminder)
      assert.equal(await win.locator('#recoverPicture .raised').count(), 8)
      if (mode === 'slip' && end === 56) {
        assert.ok(
          await win
            .locator('#restart')
            .evaluate(
              (el) => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight,
            ),
        )
        await shot('KH-270-recovery')
      }
      await escape()
    }
  }
  await win.click('#browse')
  await win.click('#bulkyDiamond')
  assert.equal(await win.inputValue('#mode'), 'slip')
  assert.equal(await win.innerText('#size'), '28 stitches × 16 rows')
  await win.click('#review')
  await win.fill('#gaugeX', '')
  await win.fill('#gaugeY', '')
  await win.click('#guideDone')
  await win.click('#calculate')
  assert.equal(await win.inputValue('#calc-gx'), '14')
  assert.equal(await win.inputValue('#calc-gy'), '18')
  await win.fill('#calc-target', '80')
  assert.match(await win.innerText('#calcResult'), /112 stitches/)
  await win.fill('#calc-target', '81')
  assert.ok(await win.isHidden('#calcApply'))
  await escape()
  await win.click('#browse')
  await win.click('#bulkyEdge')
  assert.equal(await win.inputValue('#mode'), 'single')
  assert.equal(await win.innerText('#needles'), 'L56 – R56')
  await win.click('#recover')
  assert.equal(await win.locator('#recoverPicture .needleStrip .raised').count(), 56)
  await escape()
  const { panel } = require('./marius.cjs')
  async function loadPanel(project) {
    await win.setInputFiles('#projectFile', {
      name: 'Setup.ayab.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(project)),
    })
    await win.waitForFunction(
      (title) => document.querySelector('#name').textContent === title,
      project.title,
    )
  }
  const setup = panel('Yarn setup', 12, 8).project
  setup.settings.copies = 12
  setup.colors = ['#112233', '#aa66cc']
  setup.slots = ['A', 'B']
  await loadPanel(setup)
  await win.selectOption('#machine', { index: 6 })
  await win.click('#okay')
  assert.equal(await win.inputValue('#copies'), '12')
  assert.equal(await win.inputValue('#machine'), '0')
  // White appears first in this chart. Slip and Fair Isle sort it differently.
  for (const [mode, color, name, slot] of [
    ['slip', '#aa66cc', 'White', 'B'],
    ['single', '#112233', 'Blue', 'A'],
  ]) {
    await win.selectOption('#mode', mode)
    await win.click('#review')
    assert.equal(await win.inputValue('#name0'), name)
    assert.equal(await win.inputValue('#slot0'), slot)
    assert.equal(await win.inputValue('#yarns input'), color)
    await escape()
  }
  const narrow = panel('Narrow', 24, 12).project
  narrow.settings.range = [87, 105]
  await loadPanel(narrow)
  for (const index of [6, 4]) {
    await win.selectOption('#machine', { index })
    assert.equal(await win.innerText('#needles'), 'L13 – R6')
  }
  narrow.title = 'Off center'
  narrow.settings.range = [10, 28]
  await loadPanel(narrow)
  await win.selectOption('#machine', { index: 6 })
  await win.click('#okay')
  assert.equal(await win.innerText('#needles'), 'L90 – L72')
  await loadPanel(panel('Placement', 20, 6).project)
  await win.selectOption('#machine', { index: 6 })
  await win.click('#rangeSetup')
  await win.click('#fitCopies')
  assert.equal(await win.inputValue('#placeCopies'), '5')
  assert.equal(await win.innerText('#firstNeedle'), 'L50')
  assert.equal(await win.innerText('#lastNeedle'), 'R50')
  await win.check('#placeMirror')
  await win.fill('#placeOffset', '3')
  assert.equal(await win.innerText('#lastNeedle'), 'R53')
  await escape()
  assert.equal(await win.innerText('#needles'), 'L10 – R10')
  assert.equal(await win.isChecked('#mirror'), false)
  await win.click('#rangeSetup')
  await win.check('#manual')
  await win.selectOption('#from', '80')
  assert.ok(await win.isDisabled('#place'))
  await win.selectOption('#from', '30')
  await win.selectOption('#to', '78')
  await win.click('#fitCopies')
  assert.equal(await win.inputValue('#placeCopies'), '2')
  const preview = () => win.locator('#bedPreview canvas').evaluate((c) => c.toDataURL())
  const original = await preview()
  await win.check('#placeMirror')
  const mirrored = await preview()
  assert.notEqual(mirrored, original)
  await win.click('#place')
  assert.equal(await win.innerText('#needles'), 'L21 – R19')
  assert.deepEqual(await win.locator('#chartEdges span').allTextContents(), ['L21', 'R19'])
  assert.equal(await exported(win), mirrored)
  await win.selectOption('#mode', 'classic')
  await win.click('#rangeSetup')
  assert.equal(await win.innerText('#firstNeedle'), 'L26')
  assert.equal(await win.innerText('#lastNeedle'), 'R23')
  assert.match(await win.innerText('#designNeedles'), /L21 – R19/)
  await escape()
  await win.click('#rotateFlip')
  await win.waitForSelector('#editor[open] [data-edit=vertical]')
  await escape()
  await loadPanel(panel('Wide', 140, 20).project)
  await win.click('#edit')
  await win.click('[data-edit=left]')
  await escape()
  await win.selectOption('#machine', { index: 6 })
  await win.click('#edit')
  await win.click('#original')
  await win.click('#okay')
  await escape()
  assert.equal(await win.inputValue('#copies'), '1')
  assert.equal(await win.innerText('#size'), '20 stitches × 140 rows')
  console.log('Machine setup and recovery passed for seven models × six modes')
}

async function garmentChecks(win, shot, app, profile) {
  const { jacket, panel } = require('./marius.cjs')
  const click = (selector) => win.click(selector)
  const txt = (selector) => win.textContent(selector)
  const open = async () => {
    await click('#projects')
    await click('#pieces')
  }
  const choose = async (i) => win.locator('#garment nav button').nth(i).click()
  const use = async () => {
    await click('#usePiece')
    await win.waitForSelector('#garment', { state: 'hidden' })
  }
  const file = (name, data) => ({
    name: name + '.ayab.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(data)),
  })
  await win.setViewportSize({ width: 1140, height: 820 })
  await win.check('#largeText')
  await win.setInputFiles('#projectFile', file('Marius', jacket()))
  await win.waitForFunction(() => document.querySelector('#name').textContent.includes('Marius'))
  assert.equal(await win.inputValue('#machine'), '0')
  assert.equal(await win.innerText('#size'), '168 stitches × 233 rows')
  await click('#recover')
  await win.fill('#recoverRow', '174')
  await click('#setPass')
  assert.match(await win.innerText('#memo'), /175.*Begin colorwork/)
  await click('#forward')
  assert.equal(await win.innerText('#memo'), 'Begin colorwork')
  const png = await exported(win)
  await open()
  await win.check('#pieceDone')
  await choose(1)
  assert.match(await win.innerText('#garment .coachWarning'), /55.*59.*4/)
  await shot('Marius-review')
  await choose(3)
  await click('#instructions summary')
  await shot('Marius-sleeve')
  await use()
  assert.equal(await win.innerText('#size'), '84 stitches × 172 rows')
  await click('#projects')
  await click('#shape')
  await win.locator('#sectionList button').nth(22).click()
  assert.match(await win.innerText('#row'), /Row 132 /)
  assert.match(await win.innerText('#memo'), /Increase/)
  await click('#forward')
  assert.match(await win.innerText('#memo'), /134.*Begin colorwork/)
  await click('#forward')
  assert.equal(await win.innerText('#memo'), 'Begin colorwork')
  await win.reload()
  await win.waitForSelector('.step')
  assert.match(await win.innerText('#row'), /Row 134 /)
  await open()
  assert.match(await win.innerText('#garment nav>strong'), /1 \/ 7/)
  await shot('Marius-pieces')
  await click('#pieceJournal summary')
  await win.fill('#pieceJournal textarea', 'Check shoulder fit')
  await win.setInputFiles('#pieceJournal input', {
    name: 'swatch.png',
    mimeType: 'image/png',
    buffer: Buffer.from(png.split(',')[1], 'base64'),
  })
  await choose(4)
  assert.equal(await win.inputValue('#pieceName'), 'Left sleeve')
  await click('#usePiece')
  assert.equal(await win.inputValue('#pieceJournal textarea'), 'Check shoulder fit')
  await click('#addEntry')
  await win.waitForSelector('#pieceJournal img')
  await choose(4)
  await use()
  assert.match(await win.innerText('#row'), /Row 1 /)
  await open()
  await choose(0)
  await use()
  assert.match(await win.innerText('#row'), /Row 175 /)
  const out = path.join(profile, 'jacket.ayab.json')
  await app.evaluate(({ session }, file) => {
    session.defaultSession.once('will-download', (_, item) => item.setSavePath(file))
  }, out)
  await click('#projects')
  await click('#saveProject')
  for (let i = 0; i < 100 && !fs.existsSync(out); i++)
    await new Promise((resolve) => setTimeout(resolve, 50))
  const saved = JSON.parse(fs.readFileSync(out, 'utf8'))
  const sleeve = saved.pieces[3]
  assert.equal(sleeve.project.position.index, 2)
  assert.equal(sleeve.journal[0].text, 'Check shoulder fit')
  assert.match(sleeve.journal[0].photo, /^data:image\/jpeg;base64,/)
  await win.setInputFiles('#projectFile', out)
  await click('#okay')
  await open()
  await choose(3)
  await click('#pieceJournal summary')
  await win.locator('#pieceJournal img').evaluate((el) => el.decode())
  await win.setInputFiles('#addPieceFile', file('New', panel('Cuff', 28, 40).project))
  await win.waitForFunction(() => document.querySelector('#pieceName').value === 'Cuff')
  await click('#instructions summary')
  await click('#addInstruction')
  await win.fill('.pieceStep input[type=text]', 'Hand transfer')
  await click('#instructions summary')
  await click('#resizePiece summary')
  await win.fill('#pieceWidth', '12')
  await win.fill('#pieceHeight', '15')
  await click('#resizePiece button')
  assert.match(await win.innerText('#garment .pieceInfo'), /34 stitches × 60 rows/)
  await click('#garment summary:text-is("Add a piece")')
  await click('#garment button:text-is("Linked mirror")')
  await win.fill('#pieceName', 'Other cuff')
  await choose(8)
  await win.fill('#pieceTension', '6')
  await choose(9)
  assert.equal(await win.inputValue('#pieceTension'), '8')
  await click('#garment button:has-text("Update from")')
  await click('#okay')
  await win.waitForFunction(() => document.querySelector('#pieceTension').value === '6')
  assert.equal(await win.inputValue('#pieceName'), 'Other cuff')
  await use()
  assert.equal(await win.isChecked('#mirror'), true)
  assert.match(await win.innerText('#memo'), /Hand transfer/)
  await click('#projects')
  await click('#swatches')
  await win.locator('#notebook input[type=text]').nth(1).fill('7')
  await click('#notebook button:text-is("Save swatch")')
  await win.waitForSelector('#notebook button:enabled:text-is("Use machine, yarns and gauge")')
  await click('#notebook button:text-is("Use machine, yarns and gauge")')
  await open()
  assert.equal(await win.inputValue('#pieceTension'), '7')
  assert.equal(await win.inputValue('#pieceName'), 'Other cuff')
  await win.setViewportSize({ width: 960, height: 700 })
  await click('#instructions summary')
  assert.ok(
    await win
      .locator('#garment, #garment nav, #garment section')
      .evaluateAll((els) => els.every((el) => el.scrollWidth <= el.clientWidth + 1)),
  )
  await win.keyboard.press('Escape')
  // Build a new garment from a version 1 slip chart. One manual action
  // applies to the design row even though the carriage crosses it repeatedly.
  const slip = panel('Slip test', 28, 12).project
  slip.settings.mode = 'slip'
  await win.setInputFiles('#projectFile', file('Slip', slip))
  await click('#okay')
  await win.waitForFunction(() => document.querySelector('#name').textContent === 'Slip test')
  await open()
  await win.fill('#garmentTitle', 'Pair')
  await click('#instructions summary')
  await click('#addInstruction')
  await win.selectOption('.pieceStep select', 'increase')
  const interval = win.locator('.pieceStep input[type=number]').nth(2)
  await interval.fill('0')
  await click('#usePiece')
  assert.ok(await win.isVisible('#garment'))
  await interval.fill('3')
  await use()
  assert.match(await win.innerText('#memo'), /Increase/)
  await click('#forward')
  assert.match(await win.innerText('#row'), /Row 1 /)
  assert.doesNotMatch(await win.textContent('#memo'), /Increase/)
  // Model an asymmetric transfer with the same total delta as paired shaping.
  const asymmetric = jacket()
  asymmetric.active = 3
  const left = asymmetric.pieces[3]
  delete left.castOn
  Object.assign(left.instructions[1], { side: 'left', count: 2 })
  Object.assign(left.project, {
    notes: [[2, 'Fit check']],
    colors: ['#bb0088', '#00bb55'],
    slots: ['A', 'B'],
  })
  await win.setInputFiles('#projectFile', file('Asymmetric', asymmetric))
  await click('#okay')
  await win.waitForFunction(() =>
    document.querySelector('#name').textContent.startsWith('Left sleeve'),
  )
  await win.selectOption('#machine', { index: 0 })
  assert.equal(await txt('#size'), '84 stitches × 172 rows')
  await win.selectOption('#machine', { index: 4 })
  await click('#name')
  await win.keyboard.press('Control+z')
  await win.keyboard.press('Control+y')
  await click('#forward')
  await click('#edit')
  await click('[data-edit=horizontal]')
  await win.keyboard.press('Escape')
  await open()
  await win.fill('#pieceName', 'Sleeve A')
  await win.fill('#pieceTension', '6')
  await use()
  await click('#edit')
  assert.ok(await win.isEnabled('#undo'))
  await win.keyboard.press('Control+z')
  await win.keyboard.press('Control+Shift+z')
  await click('#undo')
  await win.keyboard.press('Escape')
  assert.match(await txt('#row'), /Row 2 /)
  assert.match(await txt('#memo'), /Fit check/)
  assert.equal(await win.inputValue('#yarns input'), '#bb0088')
  await click('#review')
  assert.equal(await win.inputValue('#name0'), 'Blue')
  assert.equal(await win.inputValue('#slot0'), 'A')
  await win.keyboard.press('Escape')
  await open()
  assert.equal(await win.inputValue('#pieceName'), 'Sleeve A')
  assert.equal(await win.inputValue('#pieceTension'), '6')
  await click('#instructions summary')
  assert.equal(await win.getAttribute('#castOn', 'placeholder'), '84')
  assert.ok(await win.isHidden('#garment .coachWarning'))
  await click('#resizePiece summary')
  await win.waitForSelector('#resizePiece canvas')
  await win.fill('#goal', '132')
  assert.match(await txt('#resizePiece'), /132/)
  await win.fill('#goal', '140')
  const increase = win.locator('.pieceStep').nth(1)
  await increase.locator('input[type=number]').nth(1).fill('')
  await increase.locator('select').first().selectOption('note')
  await increase.locator('input[type=text]').fill('   ')
  await choose(0)
  assert.equal(await win.inputValue('#pieceName'), 'Sleeve A')
  await increase.locator('input[type=text]').fill('Manual transfer')
  await use()
  await open()
  await click('#instructions summary')
  await increase.locator('select').first().selectOption('increase')
  await increase.locator('input[type=number]').nth(1).fill('2')
  await increase.locator('input[type=text]').fill('')
  await use()
  await click('#recover')
  await win.fill('#recoverRow', '5')
  await click('#setPass')
  assert.equal((await txt('#memo')).match(/Increase/g)?.length, 1)
  assert.match(await txt('#memo'), /Increase 2 · Left/)
  await click('#forward')
  await click('#device')
  await win.fill('#url', 'invalid')
  await click('#choose')
  await click('#okay')
  assert.ok(await win.isVisible('#connection'))
  const url = 'ws://127.0.0.1:1234/ws'
  await win.fill('#url', url)
  await win.press('#url', 'Enter')
  assert.equal(await txt('#deviceName'), url)
  assert.equal(await txt('#play'), 'Next section')
  await click('#device')
  assert.equal(await win.inputValue('#port'), url)
  await win.selectOption('#port', '')
  await click('#choose')
  assert.equal(await txt('#deviceName'), 'Simulation')
  assert.equal(await txt('#play'), 'Next section')
  await click('#play')
  assert.match(await txt('#message'), /Increase 2 · Left/)
  await click('#okay')
  await win.waitForFunction(() => document.querySelector('#row').textContent.startsWith('Row 6 '))
  await click('#stationToggle')
  assert.match(await txt('#stationNote'), /Increase 2 · Left/)
  await click('#leaveStation')
  await click('#browse')
  await click('#firstSwatch')
  await click('#okay')
  await win.waitForFunction(() => document.querySelector('#name').textContent === 'First swatch')
  assert.equal(await win.inputValue('#gaugeX'), '')
  assert.equal(await win.inputValue('#gaugeY'), '')
  assert.ok(await win.isDisabled('#undo'))
  assert.ok(await win.isDisabled('#redo'))
  console.log(
    'Marius garment passed import, row checks, section changes, independent progress, journal, resize and mirror',
  )
}
