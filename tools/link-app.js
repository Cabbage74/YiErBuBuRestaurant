import { existsSync, lstatSync, readlinkSync, symlinkSync } from 'node:fs'

// Finder follows the relative link even after the app is rebuilt in place.
if (process.platform === 'darwin') {
  const app = 'src-tauri/target/release/bundle/macos/一二布布餐厅.app'
  const link = '启动餐厅.app'
  const current = lstatSync(link, { throwIfNoEntry: false })
  if (existsSync(app)) {
    if (!current) symlinkSync(app, link)
    else if (!current.isSymbolicLink() || readlinkSync(link) !== app)
      console.warn('已保留同名文件，请从这里启动游戏', app)
  }
}
