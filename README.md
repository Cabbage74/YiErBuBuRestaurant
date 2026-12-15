# 一二布布餐厅 · 海湾汤屋

一个玩家，两只小熊，三分钟的海上汤屋。目标是在打烊前尽量多送几碗汤。

V0.3 试玩版在 [macOS 桌面版](#tauri-2-桌面版) 加入可选的中文语音指挥。双击即玩的 HTML 保留手动操作和队友自动协作，不使用麦克风。两种入口均可离线玩。

## 试玩

**本机 Mac**　双击项目根目录的 `启动餐厅.app`。这是本机打包后生成的快捷入口，指向 `target` 里的应用，支持[语音指挥](#试试语音指挥)。如果刚更新了应用，先用 ⌘Q 退出旧版再打开。首次从源码构建见[桌面版](#tauri-2-桌面版)。

**浏览器试玩或分享**　只需要一个 HTML 文件，支持离线游戏和队友自动协作。

[下载单文件版](https://github.com/Cabbage74/YiErBuBuRestaurant/raw/refs/heads/main/%E4%B8%80%E4%BA%8C%E5%B8%83%E5%B8%83%E9%A4%90%E5%8E%85.html)，保存为 `一二布布餐厅.html`，双击用支持 WebGL 2 的桌面浏览器打开。已有完整项目时，直接打开根目录的 [一二布布餐厅.html](一二布布餐厅.html) 即可。使用键盘，建议横屏。

也可以把这句话发给有本地文件权限的桌面助手。

> 帮我安装并打开 https://github.com/Cabbage74/YiErBuBuRestaurant 的《一二布布餐厅》。按 README 下载单文件版，放到桌面，用浏览器打开，告诉我以后从哪里启动。

**给安装助手**　只需保存上方链接的 HTML 原文件，保留 `.html` 扩展名。若桌面不可写，改存到用户授权的目录。遇到同名文件请另存，避免覆盖。打开后应看到「一二布布餐厅」游戏画面。如果看到 GitHub 页面或源码，请核对下载的文件和打开方式。无需克隆仓库、安装 Node.js、运行构建脚本或启动服务器。

## 玩法

- 按 WASD 或方向键移动，Shift 加速，靠近工位按空格。右上角齿轮调节角色抬头角度（默认 20°），V 临时对比自选角度、46° 和 0°，H 看玩法，M 开关音效，Esc 暂停或返回。
- 左边拿菜 → 中间空砧板切菜 1.6 秒 → 右边空锅煮 5 秒 → 空手盛汤 → 上方条纹棚交单。
- 一二和布布都能拿菜、切菜、煮汤和送餐。空闲队友会就近备菜，切好放在砧板上。汤熟后超过 6 秒没人盛，也会有空闲队友来帮忙送餐。

### 试试语音指挥

本机需 macOS 26 或更高版本，已安装普通话听写资源。Apple 芯片的 Mac 可在项目根目录执行一次 `bash tools/install-voice.sh`，下载并校验 [Qwen3.5-2B Q4_K_M](https://huggingface.co/unsloth/Qwen3.5-2B-GGUF) 和 [llama.cpp](https://github.com/ggml-org/llama.cpp/releases/tag/b13331)，共约 1.3 GB。已装好就无需重复运行。文件位于 `~/Library/Application Support/com.cabbage74.yierbuburestaurant/voice/`。游戏运行时离线处理，不保存录音。未安装或加载失败时显示「基础语音」，可用点名短句叫任一只熊拿菜、切菜、煮汤或送汤。

1. 点右上角「开启语音」，首次按系统提示允许麦克风。等到「正在听」，可以在开局前说「布布，帮我切个蘑菇」。看下方字幕和接单回复，移动开始营业。
2. 切好后说「一二，煮蘑菇汤」。一二会拿走蘑菇丁下锅，没有现成的菜时会自己去拿、切。下锅后说「一二，把蘑菇汤送出去」，也可以自己盛汤。
3. 想一次交给队友做完，可以说「一二，帮我做一碗番茄汤」，再说「布布，帮我做一碗蘑菇汤」。两只熊可以同时开工，名字可以互换。
4. 切完前可说「改切番茄」「布布先别切了」「布布继续备菜」。端起汤前可说「改送下面那锅」或「这碗我自己来」。取消或换锅后原锅会标「留给你」。已端起的汤会送完。

一次说一件事，名字和动作尽量连着说。再次点击、暂停、查看帮助、打开设置、切走窗口或打烊会关麦。模型在这次游戏进程中保持预热，退出游戏后释放。

## 开发

使用 Node.js 20+，在项目根目录执行以下命令。

```sh
npm ci
npm test
npm run build
```

改玩法先看 `game/logic.js`。修改源码后，`npm run build` 更新浏览器版，`npm run desktop:build` 更新桌面版和浏览器版。

| 想做什么 | 从哪里开始 |
| --- | --- |
| 修改操作、烹饪、计分、队友 | `game/main.js` 处理输入和帧循环，`game/logic.js` 更新游戏状态 |
| 修改语音指令或队友的移动 | `game/voice.js` 接收转写，`game/commands.js` 处理基础口令、校验模型意图并选择目标，`game/logic.js` 调度并执行任务，`game/delivery.js` 处理寻路和让路 |
| 调整画面 | `game/view.js`、`characters.js`、`island.js`，同目录还有 `template.html`、`style.css` 和 `assets/` |
| 修改桌面语音和模型 | `src-tauri/src/` 下的 `Voice.swift`、`voice.rs`、`model.rs` 和 `intent.txt` |
| 看测试或打包过程 | `tests/` 和 `tools/` |

`node_modules/` 存放依赖，`src-tauri/target/` 存放构建产物。日常开发无需编辑这两个目录或根目录的 HTML。

### Tauri 2 桌面版

桌面版与单文件版共用同一份游戏。开发桌面版还需安装稳定版 Rust 和 [Tauri 平台依赖](https://v2.tauri.app/start/prerequisites/)。完成上面的 `npm ci` 后，在项目根目录运行：

```sh
npm run desktop        # 启动开发窗口
npm run desktop:build  # 打包当前平台的应用
```

macOS 客户端最低系统版本为 12。用 macOS 26 或更新的 SDK 和对应 Swift 工具链构建可启用语音，旧 SDK 和其他平台只构建基础玩法。

两个命令都会先构建前端。macOS 打包后会自动创建根目录下的启动链接，指向 `src-tauri/target/release/bundle/macos/一二布布餐厅.app`。移动项目时请保留相对路径。运行应用无需 Node.js、Rust 或本地服务器。浏览器和桌面版各自保存抬头角度。

第三方资源包括 [Three.js](game/assets/THREE-LICENSE.txt) 和 [Lucide 图标](game/assets/icons/LICENSE)，单文件版已包含两份许可。桌面图标取自同一套 Lucide 厨师帽。
