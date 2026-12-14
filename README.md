# 一二布布餐厅 · 海湾汤屋

一个玩家，两只小熊，三分钟的海上汤屋。目标是在打烊前尽量多送几碗汤。

V0.2 新增 [Tauri 2 桌面版](#tauri-2-桌面版)，保留双击即玩的单文件版。两种入口玩法相同，均可完全离线运行。桌面版需从源码构建，已在 Apple Silicon Mac 上试玩。

## 试玩

[下载单文件版](https://github.com/Cabbage74/YiErBuBuRestaurant/raw/refs/heads/main/%E4%B8%80%E4%BA%8C%E5%B8%83%E5%B8%83%E9%A4%90%E5%8E%85.html)，保存为 `一二布布餐厅.html`，双击用支持 WebGL 2 的桌面浏览器打开。已有完整项目时，直接打开根目录的 [一二布布餐厅.html](一二布布餐厅.html) 即可。使用键盘，建议横屏。

也可以把这句话发给有本地文件权限的桌面助手。

> 帮我安装并打开 https://github.com/Cabbage74/YiErBuBuRestaurant 的《一二布布餐厅》。按 README 下载单文件版，放到桌面，用浏览器打开，告诉我以后从哪里启动。

**给安装助手**　只需保存上方链接的 HTML 原文件，保留 `.html` 扩展名。若桌面不可写，改存到用户授权的目录。遇到同名文件请另存，避免覆盖。打开后应看到「一二布布餐厅」游戏画面。如果看到 GitHub 页面或源码，请核对下载的文件和打开方式。无需克隆仓库、安装 Node.js、运行构建脚本或启动服务器。

## 玩法

- 按 WASD 或方向键移动，Shift 加速，靠近工位按空格。右上角齿轮调节角色抬头角度（默认 20°），V 临时对比自选角度、46° 和 0°，H 看玩法，M 开关音效，Esc 暂停或返回。
- 左边拿菜 → 中间空砧板切菜 1.6 秒 → 右边空锅煮 5 秒 → 空手盛汤 → 上方条纹棚交单。
- 也可以直接拿一二切好的菜。汤熟后超过 6 秒，布布会来帮忙送餐。两位队友由本地规则驱动。

## 开发

使用 Node.js 20+，在项目根目录执行以下命令。

```sh
npm ci
npm test
npm run build
```

编辑 game/、index.html、style.css 后重新构建，刷新浏览器。index.html 使用本地 assets 文件夹，一二布布餐厅.html 为可独立分享的打包版本。

### Tauri 2 桌面版

桌面版与单文件版共用同一份游戏。开发桌面版还需安装稳定版 Rust 和 [Tauri 平台依赖](https://v2.tauri.app/start/prerequisites/)。完成上面的 `npm ci` 后，在项目根目录运行：

```sh
npm run desktop        # 启动开发窗口
npm run desktop:build  # 打包当前平台的应用
```

两个命令都会先构建前端。修改游戏源码后，重新运行命令即可。macOS 本机构建产物为 `src-tauri/target/release/bundle/macos/一二布布餐厅.app`，双击启动，运行时无需 Node.js、Rust 或本地服务器。浏览器和桌面版各自保存抬头角度。

第三方资源包括 [Three.js](assets/THREE-LICENSE.txt) 和 [Lucide 图标](assets/icons/LICENSE)，单文件版已包含两份许可。桌面图标取自同一套 Lucide 厨师帽。
