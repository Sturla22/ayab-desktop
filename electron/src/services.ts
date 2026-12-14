import { msg, setMessages } from './i18n'
import { app, ipcMain, shell, dialog, BrowserWindow, clipboard } from 'electron'
import { join, basename, resolve } from 'node:path'
import { Asset, Release, github, unoRelease, downloadUno } from './releases'
import { readFile, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { valid, gt, rsort } from 'semver'
import { SerialPort } from 'serialport'
import Bonjour from 'bonjour-service'

const run = promisify(execFile)
const tools = app.isPackaged ? join(process.resourcesPath, 'tools') : join(__dirname, '../tools')
const helper = join(tools, 'ayab-tools' + (process.platform === 'win32' ? '.exe' : ''))
const desktop = 'Sturla22/ayab-desktop'

const issues = 'https://github.com/' + desktop + '/issues/new'
const extension = /\.(png|jpg|jpeg|gif|webp|bmp|tiff?|cut|stp|pat|ayab\.json)$/i
const recent = join(app.getPath('userData'), 'recent.json')
async function history(): Promise<string[]> {
  try {
    return JSON.parse(await readFile(recent, 'utf8'))
  } catch {
    return []
  }
}
async function open(path: string) {
  if (!extension.test(path)) throw Error(msg('Choose a pattern or image file.'))
  const bytes = /\.(tiff?|cut|stp|pat)$/i.test(path)
    ? (await run(helper, ['convert', path], { encoding: 'buffer', maxBuffer: 16000000 })).stdout
    : await readFile(path)
  return { bytes, name: basename(path), path }
}

let update: Asset | undefined
let download: string | undefined
export let flashing = false
async function check() {
  const [releases, fw] = await Promise.all([github<Release[]>(desktop + '/releases'), unoRelease()])
  const builds = releases.filter(
    (r) => !r.draft && r.tag_name.startsWith('electron-v') && valid(r.tag_name.slice(10)),
  )
  const latest = rsort(builds.map((r) => r.tag_name.slice(10)))[0]
  const build = builds.find((r) => r.tag_name === 'electron-v' + latest)
  const suffix =
    process.platform === 'linux'
      ? '-linux-x86_64.AppImage'
      : process.platform === 'win32'
        ? '-win-x64.exe'
        : '-mac-' + process.arch + '.zip'
  download =
    build?.assets.find((a) => a.name.endsWith(suffix))?.browser_download_url ?? build?.html_url
  update = fw.asset
  return {
    version: app.getVersion(),
    latest,
    newer: !!latest && gt(latest, app.getVersion()),
    firmware: fw.tag,
    available: !!update,
  }
}
export async function serialPorts() {
  return (await SerialPort.list()).map((p) => p.path)
}
async function discover() {
  const urls = new Set<string>()
  const network = new Bonjour()
  try {
    const browser = network.find({ type: 'ayab', protocol: 'tcp' }, (s) => {
      const host = s.addresses?.find((a) => !a.includes(':')) ?? s.host
      if (host) urls.add('ws://' + host + ':' + s.port + (s.txt?.path || '/ws'))
    })
    await new Promise((resolve) => setTimeout(resolve, 1400))
    browser.stop()
    return [...urls]
  } finally {
    network.destroy()
  }
}

export function services(win: BrowserWindow, busy: () => boolean) {
  ipcMain.handle('usb', async () =>
    (await SerialPort.list()).map((p) => {
      const uno =
        ['2341', '2a03'].includes(p.vendorId?.toLowerCase() ?? '') && p.productId === '0043'
      const label = [p.path, uno ? 'Arduino Uno' : p.manufacturer].filter(Boolean).join(' · ')
      return { path: p.path, uno, label }
    }),
  )
  const catalog = require('./catalog.json')
  ipcMain.handle('catalog', () => catalog)
  ipcMain.handle('language', (_, locale: string) => {
    const messages =
      catalog.locales.includes(locale) && locale !== 'en_US' ? require('./' + locale + '.json') : {}
    setMessages(messages)
    return messages
  })
  ipcMain.handle('discover', discover)
  ipcMain.handle('history', history)
  ipcMain.handle('initial', () => {
    const arg = process.argv.slice(app.isPackaged ? 1 : 2).find((a) => extension.test(a))
    return arg ? resolve(arg) : ''
  })
  ipcMain.handle('image', (_, path: string) => open(path))
  ipcMain.handle('remember', async (_, path: string) => {
    if (extension.test(path))
      await writeFile(
        recent,
        JSON.stringify([path, ...(await history()).filter((p) => p !== path)].slice(0, 5)),
      )
  })
  ipcMain.handle('check', check)
  ipcMain.handle('download', () => download && shell.openExternal(download))
  ipcMain.handle('feedback', async (_, title: string, body: string, action: 'copy' | 'github') => {
    const subject = '[Electron] ' + title.trim()
    const content =
      body.trim() +
      '\n\nAYAB Electron ' +
      app.getVersion() +
      ' · ' +
      process.platform +
      ' ' +
      process.arch
    if (action !== 'github') {
      clipboard.writeText([title.trim(), content.trim()].filter(Boolean).join('\n\n'))
      return { created: false, message: msg('Copied. Paste it into a message or email.') }
    }
    try {
      const { stdout } = await run(
        'gh',
        ['issue', 'create', '--repo', desktop, '--title', subject, '--body', content],
        { timeout: 30000, windowsHide: true },
      )
      return { created: true, message: msg('Issue created. {0}', stdout.trim()) }
    } catch {
      await shell.openExternal(
        issues + '?' + new URLSearchParams({ title: subject, body: content }),
      )
      return {
        created: false,
        message: msg(
          'Check for an existing issue and review the draft on GitHub before submitting.',
        ),
      }
    }
  })
  ipcMain.handle('flash', async (_, port: string, choice: string) => {
    const asset = update
    const board = choice === 'esp32c3' ? 'esp32c3' : 'uno'
    if (!['uno', 'esp32c3', 'release'].includes(choice))
      throw Error(msg('Choose a firmware version.'))
    if (choice === 'release' && !asset) throw Error(msg('Check for firmware updates first.'))
    const release = choice === 'release' ? asset : undefined
    const source = release
      ? 'Uno R3 · ' + release.browser_download_url.split('/').at(-2)
      : board === 'uno'
        ? 'Uno R3 · 1.0.0'
        : 'ESP32-C3 · 1.11.1'
    const device = (await SerialPort.list()).find((p) => p.path === port)
    if (!device) throw Error(msg('Select a connected USB port.'))
    const knownUno =
      ['2341', '2a03'].includes(device.vendorId?.toLowerCase() ?? '') && device.productId === '0043'
    if (knownUno && board !== 'uno')
      throw Error(msg('This port belongs to an Uno R3. Choose an Uno image.'))
    const identity = knownUno
      ? 'Arduino Uno R3'
      : device.manufacturer?.trim() || msg('Unidentified USB board')
    if (flashing || busy()) throw Error(msg('Disconnect the active job or hardware test first.'))
    flashing = true
    let temp: string | undefined
    try {
      const { response } = await dialog.showMessageBox(win, {
        message: msg('Replace the firmware on {0}?', port),
        detail:
          identity +
          ' · ' +
          port +
          '\n' +
          msg(
            'Install {0}. Verify the board and keep it connected until flashing completes.',
            source,
          ),
        buttons: [msg('Cancel'), msg('Flash firmware')],
        defaultId: 0,
        cancelId: 0,
      })
      if (!response) return false
      let file = join(tools, board === 'uno' ? 'uno.hex' : 'esp32c3.bin')
      if (release) {
        const bytes = await downloadUno(release)
        temp = await mkdtemp(join(app.getPath('temp'), 'ayab-'))
        file = join(temp, 'uno.hex')
        await writeFile(file, bytes)
      }
      await run(helper, ['flash', board, port, file], { windowsHide: true })
      return true
    } finally {
      flashing = false
      if (temp) await rm(temp, { recursive: true, force: true })
    }
  })
}
