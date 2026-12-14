import { msg } from './i18n'
import { app, BrowserWindow, ipcMain, shell, dialog, powerSaveBlocker } from 'electron'
import WebSocket from 'ws'
import { services, flashing, serialPorts } from './services'
import { join } from 'node:path'
import { SerialPort } from 'serialport'
import { Controller, Decoder, frame } from './protocol'
import { Pattern, Settings, plan } from './pattern'

app.setName('AYAB Electron')
app.setPath('userData', join(app.getPath('appData'), 'ayab-electron'))
let win: BrowserWindow
let port: SerialPort | WebSocket | undefined
let active: Controller | undefined
let timer: NodeJS.Timeout | undefined
let power: number | undefined
function stop() {
  const device = port
  const driver = active
  active = undefined
  port = undefined
  if (
    device &&
    driver?.version &&
    (device instanceof WebSocket ? device.readyState === WebSocket.OPEN : device.isOpen)
  ) {
    const quit = frame([0x2f])
    if (device instanceof WebSocket) device.send(quit)
    else device.write(quit)
  }
  clearInterval(timer)
  if (power !== undefined) powerSaveBlocker.stop(power)
  power = undefined
  if (device instanceof WebSocket) device.close()
  else if (device?.isOpen) device.drain(() => device.close())
}
function start(path: string, pattern: Pattern, settings: Settings, testing: boolean) {
  if (port || flashing) throw Error(msg('A job is already running.'))
  const job = plan(pattern, settings)
  const device = /^wss?:\/\//.test(path)
    ? new WebSocket(path, { handshakeTimeout: 10000 })
    : new SerialPort({ path, baudRate: 115200, autoOpen: false, lock: true })
  port = device
  power = powerSaveBlocker.start('prevent-app-suspension')
  const decoder = new Decoder()
  const fail = (err: Error) => {
    if (port !== device) return
    stop()
    win.webContents.send('failure', err.message)
  }
  const driver = new Controller(
    job,
    (bytes) => {
      const done = (e?: Error | null) => {
        if (e) fail(e)
      }
      if (device instanceof WebSocket) device.send(bytes, done)
      else device.write(bytes, done)
    },
    testing,
  )
  active = driver
  let since = Date.now()
  const report = () => win.webContents.send('progress', driver.status())
  device.on('error', fail)
  device.on('close', () => fail(Error(msg('Controller disconnected. Stop the carriage.'))))
  const receive = (bytes: Buffer) => {
    if (port !== device) return
    try {
      // Publish each pass immediately, but only one snapshot of a burst of
      // sensor readings or diagnostic text from the same device read.
      let pending = false
      decoder.read(bytes, (packet) => {
        if (port !== device) return
        const phase = driver.phase,
          line = driver.line
        driver.receive(packet)
        if (phase !== driver.phase || line !== driver.line) {
          since = Date.now()
          report()
          pending = false
        } else if (packet[0] === 0xee || packet[0] === 0x84) pending = true
      })
      if (pending && port === device) report()
    } catch (error) {
      fail(error as Error)
    }
  }
  const ready = (error?: Error | null) => {
    if (error) return fail(error)
    if (port !== device) return device.close()
    driver.info()
    report()
    timer = setInterval(() => {
      if (
        ['info', 'init', 'start', 'select', 'flush', 'testing'].includes(driver.phase) &&
        Date.now() - since > 12000
      )
        return fail(Error(msg('No reply from the controller. Check the port and API version.')))
      if (driver.phase === 'info' || driver.phase === 'flush') driver.info()
    }, 500)
  }
  if (device instanceof WebSocket) {
    device.on('message', receive)
    device.on('open', ready)
  } else {
    device.on('data', receive)
    device.open(ready)
  }
}
ipcMain.handle('command', (_, code: number, ...args: number[]) => active?.command(code, ...args))
ipcMain.handle(
  'start',
  async (_, path: string, pattern: Pattern, settings: Settings, testing = false) => {
    if (!/^wss?:\/\//.test(path) && !(await serialPorts()).includes(path))
      throw Error(msg('Refresh ports and choose a connected controller.'))
    start(path, pattern, settings, testing)
  },
)
ipcMain.handle('stop', stop)
// Keep the guide independent of the knitting controls and close it with Desktop.
let guideWindow: BrowserWindow | undefined
ipcMain.handle('user-guide', async (_, topic: string, locale: string) => {
  if (!guideWindow) {
    guideWindow = new BrowserWindow({
      width: 1040,
      height: 820,
      minWidth: 420,
      minHeight: 520,
      show: false,
      backgroundColor: '#ffffff',
      icon: join(__dirname, '../ui/icon.png'),
      webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false },
    })
    guideWindow.removeMenu()
    guideWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    guideWindow.webContents.on('will-navigate', (e) => e.preventDefault())
    guideWindow.on('closed', () => {
      guideWindow = undefined
    })
  }
  const guide = guideWindow
  const language = require('./catalog.json').locales.includes(locale) ? locale : 'en_US'
  await guide.loadFile(join(__dirname, language + '.user-guide.html'), { hash: topic })
  if (!guide.isDestroyed()) guide.show()
})
ipcMain.handle('visit', (_, section: string) => {
  if (section === 'manual') return shell.openExternal('https://manual.ayab-knitting.com/')
  const base = 'https://github.com/Sturla22/'
  return shell.openExternal(
    base + (section === 'firmware' ? 'ayab-firmware/releases' : 'ayab-desktop/releases?q=electron'),
  )
})
app.whenReady().then(() => {
  win = new BrowserWindow({
    width: 1390,
    height: 920,
    minWidth: 940,
    minHeight: 700,
    title: 'AYAB Electron',
    backgroundColor: '#f6f8f9',
    autoHideMenuBar: true,
    icon: join(__dirname, '../ui/icon.png'),
    webPreferences: {
      preload: join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  })
  services(win, () => !!port)
  win.removeMenu()
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.webContents.on('will-navigate', (e) => e.preventDefault())
  win.webContents.on('render-process-gone', stop)
  win.on('closed', () => guideWindow?.destroy())
  win.on('close', (e) => {
    if (flashing) {
      e.preventDefault()
      return
    }
    if (
      port &&
      dialog.showMessageBoxSync(win, {
        message: msg('Disconnect the knitting machine?'),
        detail: msg('Stop the carriage before disconnecting.'),
        buttons: [msg('Stay connected'), msg('Disconnect')],
        cancelId: 0,
      }) !== 1
    ) {
      e.preventDefault()
      return
    }
    stop()
  })
  win.loadFile(join(__dirname, '../ui/index.html'))
})
app.on('window-all-closed', () => app.quit())
