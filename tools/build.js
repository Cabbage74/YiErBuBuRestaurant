import { build } from 'esbuild'
import { mkdirSync, readFileSync, writeFileSync, readdirSync } from 'node:fs'
const read = (p) => readFileSync('game/' + p, 'utf8')
const { outputFiles } = await build({
  entryPoints: ['game/main.js'],
  bundle: true,
  minify: true,
  loader: { '.flac': 'base64' },
  write: false,
})
const license = ['assets/THREE-LICENSE.txt', 'assets/icons/LICENSE']
  .map(read)
  .join('\n')
let html = read('template.html')
  .replace(
    /<link rel="stylesheet" href="style.css"\s*\/?\s*>/,
    () => '<style>' + read('style.css') + '</style>',
  )
  .replace(
    '<!-- game bundle -->',
    () =>
      '<script>' +
      outputFiles[0].text.replaceAll('</script', '<\\/script') +
      '</script>',
  )
for (const file of readdirSync('game/assets/icons').filter((f) =>
  f.endsWith('.svg'),
)) {
  const path = 'assets/icons/' + file
  html = html.replaceAll(
    path,
    'data:image/svg+xml;base64,' +
      readFileSync('game/' + path).toString('base64'),
  )
}
for (const file of readdirSync('game/assets').filter((f) =>
  f.endsWith('.jpg'),
)) {
  const path = 'assets/' + file
  html = html.replaceAll(
    path,
    'data:image/jpeg;base64,' + readFileSync('game/' + path).toString('base64'),
  )
}
if (
  !html.includes('<script>') ||
  html.includes('assets/') ||
  html.includes('href="style.css"')
)
  throw Error('Incomplete standalone game bundle')
const standalone = html + '\n<!--\n' + license + '\n-->\n'
writeFileSync('一二布布餐厅.html', standalone)
// Keep the desktop bundle isolated from source files and the local Wiki.
const frontend = 'src-tauri/target/frontend'
mkdirSync(frontend, { recursive: true })
writeFileSync(frontend + '/index.html', standalone)
