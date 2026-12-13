const fs = require('node:fs')
const font = 'node_modules/@fontsource-variable/dm-sans/'
fs.copyFileSync(font + 'files/dm-sans-latin-wght-normal.woff2', 'dist/dm-sans.woff2')
fs.copyFileSync(font + 'LICENSE', 'dist/dm-sans-LICENSE.txt')
fs.copyFileSync('node_modules/lucide/LICENSE', 'dist/lucide-LICENSE.txt')
fs.copyFileSync('../LICENSE.txt', 'LICENSE.txt')
require('esbuild').buildSync({
  entryPoints: ['src/view.ts'],
  bundle: true,
  outfile: 'dist/view.js',
})
