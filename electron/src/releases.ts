import { msg } from './i18n'
import { createHash } from 'node:crypto'
const firmware = 'Sturla22/ayab-firmware'
export type Asset = { name: string; browser_download_url: string; digest: string }
export type Release = { tag_name: string; draft: boolean; assets: Asset[]; html_url: string }
export async function github<T>(route: string): Promise<T> {
  const response = await fetch('https://api.github.com/repos/' + route, {
    signal: AbortSignal.timeout(12000),
  })
  if (!response.ok) throw Error(msg('GitHub returned {0}', response.status))
  return (await response.json()) as T
}

export async function unoRelease() {
  const release = await github<Release>(firmware + '/releases/latest')
  const asset = release.assets.find(
    (a) => a.name === 'ayab_monolithic_uno.hex' && a.digest?.startsWith('sha256:'),
  )
  return { tag: release.tag_name, asset }
}
export async function downloadUno(asset: Asset) {
  const response = await fetch(asset.browser_download_url, {
    signal: AbortSignal.timeout(30000),
  })
  if (!response.ok) throw Error(msg('Firmware download failed.'))
  const bytes = Buffer.from(await response.arrayBuffer())
  if (
    'sha256:' + createHash('sha256').update(bytes).digest('hex') !== asset.digest ||
    !bytes.toString('ascii').trim().endsWith(':00000001FF')
  )
    throw Error(msg('Firmware verification failed.'))

  return bytes
}
