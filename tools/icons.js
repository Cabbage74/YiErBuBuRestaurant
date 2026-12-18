// Keep only the three desktop formats referenced by tauri.conf.json.
import { execFileSync } from 'node:child_process'
import { copyFileSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs'

mkdirSync('src-tauri/target', { recursive: true })
const dir = mkdtempSync('src-tauri/target/icons-')
try {
  execFileSync(
    process.execPath,
    [
      'node_modules/.bin/tauri',
      'icon',
      'game/assets/icons/soup-house.svg',
      '--output',
      dir,
    ],
    { stdio: 'pipe' },
  )
  for (const format of ['png', 'icns', 'ico']) {
    const name = 'icon.' + format
    copyFileSync(dir + '/' + name, 'src-tauri/icons/' + name)
  }
} finally {
  rmSync(dir, { recursive: true, force: true })
}
