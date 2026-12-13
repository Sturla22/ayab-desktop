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
