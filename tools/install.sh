#!/bin/bash
# macOS ships Bash. Even a machine without developer tools can play the HTML.
set -euo pipefail
cd "$(dirname "$0")/.."
if [[ "${1:-}" == --web && $# == 1 ]]; then
  page="一二布布餐厅.html"
  export LC_ALL=C
  if [[ ! -s "$page" ]] || ! grep -Fq '<script>' "$page" || ! grep -Fq '</html>' "$page" ||
      grep -Eq 'assets/|href="style.css"|<script [^>]*src=' "$page"; then
    echo "离线版不完整，请重新获取仓库里的 $page" >&2
    exit 1
  fi
  echo "单文件检查通过。请用支持 WebGL 2 的桌面浏览器打开 $PWD/$page"
  echo "包含关卡、自动协作和固定配音。没有安装桌面端和 AI，也没有申请权限。"
  exit 0
fi
if [[ "$(uname -s)" != Darwin ]]; then
  echo '自动安装桌面版目前仅支持 Mac。可选 bash tools/install.sh --web 检查离线版。' >&2
  exit 2
fi
if [[ "$(sysctl -in sysctl.proc_translated 2>/dev/null || true)" == 1 ]]; then
  exec /usr/bin/arch -arm64 /bin/bash tools/install.sh "$@"
fi
if ! /usr/bin/xcode-select -p >/dev/null 2>&1 || ! /usr/bin/xcrun -f python3 >/dev/null 2>&1; then
  echo 'Mac 桌面版需要 Apple 命令行开发工具（占用数 GB）。尚未安装或当前开发目录不可用。' >&2
  echo '若选择桌面版，请先运行 xcode-select --install，按系统提示完成后重新执行原命令。' >&2
  echo '也可跳过全部工具和模型，使用 bash tools/install.sh --web。' >&2
  exit 2
fi
exec /usr/bin/python3 -I -B tools/install.py "$@"
