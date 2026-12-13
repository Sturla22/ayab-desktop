import { app, ipcMain, shell, dialog, BrowserWindow } from 'electron'
import { join, basename, resolve } from 'node:path'
import { createHash } from 'node:crypto'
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
const firmware = 'Sturla22/ayab-firmware'
const issues = 'https://github.com/' + desktop + '/issues/new'
const extension = /\.(png|jpg|jpeg|gif|webp|bmp|tiff?|cut|stp|pat)$/i
const recent = join(app.getPath('userData'), 'recent.json')
async function history(): Promise<string[]> {
  try {
    return JSON.parse(await readFile(recent, 'utf8'))
  } catch {
    return []
  }
}
async function open(path: string) {
  if (!extension.test(path)) throw Error('Choose a pattern or image file.')
  const bytes = /\.(tiff?|cut|stp|pat)$/i.test(path)
    ? (await run(helper, ['convert', path], { encoding: 'buffer', maxBuffer: 16000000 })).stdout
    : await readFile(path)
  return { bytes, name: basename(path), path }
}

type Asset = { name: string; browser_download_url: string; digest: string }
type Release = { tag_name: string; draft: boolean; assets: Asset[]; html_url: string }
async function github<T>(route: string): Promise<T> {
  const response = await fetch('https://api.github.com/repos/' + route, {
    signal: AbortSignal.timeout(12000),
  })
  if (!response.ok) throw Error('GitHub returned ' + response.status)
  return (await response.json()) as T
}
let update: Asset | undefined
let download: string | undefined
export let flashing = false
async function check() {
  const [releases, fw] = await Promise.all([
    github<Release[]>(desktop + '/releases'),
    github<Release>(firmware + '/releases/latest'),
  ])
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
  update = fw.assets.find(
    (a) => a.name === 'ayab_monolithic_uno.hex' && a.digest?.startsWith('sha256:'),
  )
  return {
    version: app.getVersion(),
    latest,
    newer: !!latest && gt(latest, app.getVersion()),
    firmware: fw.tag_name,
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
  ipcMain.handle('catalog', () => require('./catalog.json'))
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
  ipcMain.handle('feedback', async (_, title: string, body: string) => {
    const subject = '[Electron] ' + title.trim()
    const content =
      body.trim() +
      '\n\nAYAB Electron ' +
      app.getVersion() +
      ' · ' +
      process.platform +
      ' ' +
      process.arch
    try {
      const { stdout } = await run(
        'gh',
        ['issue', 'create', '--repo', desktop, '--title', subject, '--body', content],
        { timeout: 30000, windowsHide: true },
      )
      return 'Issue created. ' + stdout.trim()
    } catch {
      await shell.openExternal(
        issues + '?' + new URLSearchParams({ title: subject, body: content }),
      )
      return 'Check for an existing issue and review the draft on GitHub before submitting.'
    }
  })
  ipcMain.handle('flash', async (_, port: string, choice: string) => {
    const asset = update
    const board = choice === 'esp32c3' ? 'esp32c3' : 'uno'
    if (!['uno', 'esp32c3', 'release'].includes(choice)) throw Error('Choose a firmware version.')
    const source =
      choice === 'release'
        ? 'Uno R3 · ' + asset?.browser_download_url.split('/').at(-2)
        : board === 'uno'
          ? 'Uno R3 · 1.0.0'
          : 'ESP32-C3 · 1.11.1'
    if (!(await serialPorts()).includes(port)) throw Error('Select a connected USB port.')
    if (flashing || busy()) throw Error('Disconnect the active job or hardware test first.')
    flashing = true
    let temp: string | undefined
    try {
      const { response } = await dialog.showMessageBox(win, {
        message: 'Replace the firmware on ' + port + '?',
        detail: source + '. Verify the board and keep it connected until flashing completes.',
        buttons: ['Cancel', 'Flash firmware'],
        defaultId: 0,
        cancelId: 0,
      })
      if (!response) return 'Cancelled'
      let file = join(tools, board === 'uno' ? 'uno.hex' : 'esp32c3.bin')
      if (choice === 'release') {
        if (!asset) throw Error('Check for firmware updates first.')
        const response = await fetch(asset.browser_download_url, {
          signal: AbortSignal.timeout(30000),
        })
        if (!response.ok) throw Error('Firmware download failed.')
        const bytes = Buffer.from(await response.arrayBuffer())
        if (
          'sha256:' + createHash('sha256').update(bytes).digest('hex') !== asset.digest ||
          !bytes.toString('ascii').trim().endsWith(':00000001FF')
        )
          throw Error('Firmware verification failed.')
        temp = await mkdtemp(join(app.getPath('temp'), 'ayab-'))
        file = join(temp, 'uno.hex')
        await writeFile(file, bytes)
      }
      await run(helper, ['flash', board, port, file], { windowsHide: true })
      return 'Flashing complete.'
    } finally {
      flashing = false
      if (temp) await rm(temp, { recursive: true, force: true })
    }
  })
}
