# 浮岛小厨 · 海湾汤屋

一个玩家，两只小熊，三分钟的海上汤屋。V0.1 完全离线，目标是在打烊前尽量多送几碗汤。

## 试玩

[下载单文件版](https://github.com/Cabbage74/YiErBuBuRestaurant/raw/refs/heads/main/%E6%B5%AE%E5%B2%9B%E5%B0%8F%E5%8E%A8.html)，保存为 `浮岛小厨.html`，双击用支持 WebGL 2 的桌面浏览器打开。已有完整项目时，直接打开根目录的 [浮岛小厨.html](浮岛小厨.html) 即可。使用键盘，建议横屏。

也可以把这句话发给有本地文件权限的桌面助手。

> 帮我安装并打开 https://github.com/Cabbage74/YiErBuBuRestaurant 的《浮岛小厨》。按 README 下载单文件版，放到桌面，用浏览器打开，告诉我以后从哪里启动。

**给安装助手**　只需保存上方链接的 HTML 原文件，保留 `.html` 扩展名。若桌面不可写，改存到用户授权的目录。遇到同名文件请另存，避免覆盖。打开后应看到「浮岛小厨」游戏画面。如果看到 GitHub 页面或源码，请核对下载的文件和打开方式。无需克隆仓库、安装 Node.js、运行构建脚本或启动服务器。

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

编辑 game/、index.html、style.css 后重新构建，刷新浏览器。index.html 使用本地 assets 文件夹，浮岛小厨.html 为可独立分享的打包版本。资源来源见 [角色与美术](docs/design/characters.md)。

[Wiki](docs/index.md) · [当前进度](docs/progress.md) · [版本路线](docs/roadmap.md)
