import { build } from 'esbuild'
import { mkdirSync, readFileSync, writeFileSync, readdirSync } from 'node:fs'
const read = (p) => readFileSync(p, 'utf8')
await build({
  entryPoints: ['game/main.js'],
  bundle: true,
  minify: true,
  outfile: 'assets/kitchen.js',
})
const license = ['assets/THREE-LICENSE.txt', 'assets/icons/LICENSE']
  .map(read)
  .join('\n')
let html = read('index.html')
  .replace(
    /<link rel="stylesheet" href="style.css"\s*\/?\s*>/,
    () => '<style>' + read('style.css') + '</style>',
  )
  .replace(
    '<script src="assets/kitchen.js"></script>',
    () =>
      '<script>' +
      read('assets/kitchen.js').replaceAll('</script', '<\\/script') +
      '</script>',
  )
for (const file of readdirSync('assets/icons').filter((f) =>
  f.endsWith('.svg'),
)) {
  const path = 'assets/icons/' + file
  html = html.replaceAll(
    path,
    'data:image/svg+xml;base64,' + readFileSync(path).toString('base64'),
  )
}
if (html.includes('assets/') || html.includes('href="style.css"'))
  throw Error('Standalone file still has external dependencies')
const standalone = html + '\n<!--\n' + license + '\n-->\n'
writeFileSync('一二布布餐厅.html', standalone)
// Keep the desktop bundle isolated from source files and the local Wiki.
mkdirSync('dist', { recursive: true })
writeFileSync('dist/index.html', standalone)
