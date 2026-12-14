const fs = require('node:fs')
const font = 'node_modules/@fontsource-variable/dm-sans/'
fs.copyFileSync(font + 'files/dm-sans-latin-wght-normal.woff2', 'dist/dm-sans.woff2')
fs.copyFileSync(font + 'LICENSE', 'dist/dm-sans-LICENSE.txt')
fs.copyFileSync('node_modules/lucide/LICENSE', 'dist/lucide-LICENSE.txt')
fs.copyFileSync('../LICENSE.txt', 'LICENSE.txt')
require('esbuild').buildSync({
  entryPoints: ['src/view.ts', 'src/user-guide.ts'],
  bundle: true,
  outdir: 'dist',
})

const resources = '../src/main/resources/base/'
const patterns = resources + 'patterns'
const names = fs
  .readdirSync(patterns, { recursive: true })
  .filter((n) => /\.png$/i.test(n))
  .map((n) => n.replaceAll('\\', '/'))
  .sort()
if (!names.length) throw Error('Initialize the patterns git submodule first.')
for (const name of names) {
  const dest = 'dist/patterns/' + name
  fs.mkdirSync(require('node:path').dirname(dest), { recursive: true })
  fs.copyFileSync(patterns + '/' + name, dest)
}
const strings = fs
  .readFileSync(resources + 'ayab/translations/ayab-translation-master.tsv', 'utf8')
  .split(/\r?\n/)
  .map((line) => line.split('\t').slice(1))
  .filter((row) => row[0])
const buildGuides = require('./build-guides.cjs')
const guideLabels = buildGuides(strings[0])
strings.push(guideLabels)
fs.writeFileSync('dist/catalog.json', JSON.stringify({ names, strings }))
