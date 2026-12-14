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
const locales = fs
  .readFileSync(resources + 'ayab/translations/ayab-translation-master.tsv', 'utf8')
  .split(/\r?\n/, 1)[0]
  .split('\t')
  .slice(1)
const buildGuides = require('./build-guides.cjs')
const guideLabels = buildGuides(locales)
const keys = Object.keys(require('./locales/de_DE.json'))
const placeholders = (text) => (text.match(/\{\d+\}/g) || []).sort().join()
for (const [index, locale] of locales.entries()) {
  if (locale === 'en_US') continue
  const messages =
    locale === 'en_GB'
      ? Object.fromEntries(
          keys
            .map((key) => [key, buildGuides.british(key)])
            .filter(([key, value]) => key !== value),
        )
      : require('./locales/' + locale + '.json')
  if (locale !== 'en_GB') {
    for (const key of keys) {
      if (!messages[key]?.trim() || placeholders(key) !== placeholders(messages[key]))
        throw Error(locale + ' missing translation or incorrect placeholders for ' + key)
    }
    if (Object.keys(messages).length !== keys.length)
      throw Error(locale + ' has extra translations')
  }
  messages['User guide · F1'] = guideLabels[index]
  fs.writeFileSync('dist/' + locale + '.json', JSON.stringify(messages))
}
fs.writeFileSync('dist/catalog.json', JSON.stringify({ names, locales }))
