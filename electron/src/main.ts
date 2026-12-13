import { app, BrowserWindow, ipcMain, shell, dialog, powerSaveBlocker } from 'electron'
import { join } from 'node:path'
import { SerialPort } from 'serialport'
import { Controller, Decoder } from './protocol'
import { Pattern, Settings, plan } from './pattern'

app.setName('AYAB Electron')
app.setPath('userData', join(app.getPath('appData'), 'ayab-electron'))
let win: BrowserWindow
let port: SerialPort | undefined
let timer: NodeJS.Timeout | undefined
let power: number | undefined
function stop() {
  const device = port
  port = undefined
  clearInterval(timer)
  if (power !== undefined) powerSaveBlocker.stop(power)
  power = undefined
  if (device?.isOpen) device.close()
}
function start(path: string, pattern: Pattern, settings: Settings) {
  if (port) throw Error('A job is already running.')
  const job = plan(pattern, settings)
  const device = new SerialPort({ path, baudRate: 115200, autoOpen: false, lock: true })
  port = device
  power = powerSaveBlocker.start('prevent-app-suspension')
  const decoder = new Decoder()
  const fail = (err: Error) => {
    if (port !== device) return
    stop()
    win.webContents.send('failure', err.message)
  }
  const driver = new Controller(job, (bytes) =>
    device.write(bytes, (err) => {
      if (err) fail(err)
    }),
  )
  let since = Date.now()
  const report = () => win.webContents.send('progress', driver.status())
  device.on('error', fail)
  device.on('close', () => fail(Error('USB disconnected. Stop the carriage.')))
  device.on('data', (bytes: Buffer) => {
    if (port !== device) return
    try {
      decoder.read(bytes, (packet) => {
        if (port !== device) return
        const phase = driver.phase,
          line = driver.line
        driver.receive(packet)
        if (phase !== driver.phase || line !== driver.line) {
          since = Date.now()
          report()
        }
      })
    } catch (error) {
      fail(error as Error)
    }
  })
  device.open((error) => {
    if (error) return fail(error)
    if (port !== device) return device.close()
    driver.info()
    report()
    timer = setInterval(() => {
      if (
        ['info', 'init', 'start', 'select', 'flush'].includes(driver.phase) &&
        Date.now() - since > 12000
      )
        return fail(Error('No reply from the controller. Check the port and API version.'))
      if (driver.phase === 'info' || driver.phase === 'flush') driver.info()
    }, 500)
  })
}
ipcMain.handle('ports', async () => (await SerialPort.list()).map((p) => p.path))
ipcMain.handle('start', async (_, path: string, pattern: Pattern, settings: Settings) => {
  if (!(await SerialPort.list()).some((p) => p.path === path))
    throw Error('Refresh ports and choose a connected controller.')
  start(path, pattern, settings)
})
ipcMain.handle('stop', stop)
ipcMain.handle('visit', (_, section: string) => {
  const base = 'https://github.com/Sturla22/'
  return shell.openExternal(
    base +
      (section === 'firmware'
        ? 'ayab-firmware/releases'
        : section === 'feedback'
          ? 'ayab-desktop/issues/new?title=%5BElectron%5D%20'
          : 'ayab-desktop/releases?q=electron'),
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
  win.removeMenu()
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.webContents.on('will-navigate', (e) => e.preventDefault())
  win.webContents.on('render-process-gone', stop)
  win.on('close', (e) => {
    if (
      port &&
      dialog.showMessageBoxSync(win, {
        message: 'Disconnect the knitting machine?',
        detail: 'Stop the carriage before disconnecting.',
        buttons: ['Stay connected', 'Disconnect'],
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
