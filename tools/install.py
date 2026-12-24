"""One install contract for players, agents, upgrades and offline verification."""
import argparse
import fcntl
import json
import os
from pathlib import Path
import platform
import shutil
import subprocess
import sys
import tempfile

sys.path.insert(0, str(Path(__file__).resolve().parent))
import desktop
import packs
from packs import ROOT, TARGET, log, run
from desktop import VOICE, PACKAGE, output, version

GIB = 1024**3
RECEIPT = VOICE / 'install.json'
REASONS = {'model': '本地模型需要 Apple 芯片和 macOS 13.3+',
           'asr': '本地开麦识别需要 macOS 14+ 和 macOS SDK 14+',
           'tts': '本地动态配音需要 Apple 芯片和 macOS 15+'}


def arguments(argv):
    cli = argparse.ArgumentParser(prog='bash tools/install.sh', allow_abbrev=False,
                                  description='默认只查看方案。仅玩单文件版可用 --web。')
    action = cli.add_mutually_exclusive_group()
    for name, help_text in [('plan', '只读检查（默认）'), ('install', '安装所选内容并验收'),
                            ('verify', '离线复验上次安装'), ('packs', '仅更新选定的本地包')]:
        action.add_argument('--' + name, dest='action', action='store_const',
                            const=name, help=help_text)
    cli.set_defaults(action='plan')
    cli.add_argument('--json', action='store_true', help='输出机器可读的安装计划')
    cli.add_argument('--recommended', action='store_true', help='重新按当前设备推荐')
    cli.add_argument('--game-only', action='store_true', help='桌面游戏，不使用本地模型')
    cli.add_argument('--model', type=str.lower, choices=['auto', '2b', '4b', 'off'])
    for opt in ('asr', 'tts'):
        pair = cli.add_mutually_exclusive_group()
        pair.add_argument('--' + opt, action='store_true', default=None)
        pair.add_argument('--no-' + opt, dest=opt, action='store_false')
    cli.add_argument('--ask-mic', action='store_true', help='本次安装结束时由游戏申请麦克风权限')
    cli.add_argument('--with-tools', action='store_true', help='缺少 Node/Rust 时在项目内补齐')
    args = cli.parse_args(argv)
    if args.json and args.action != 'plan':
        cli.error('--json 只用于查看计划')
    if args.action in ('verify', 'packs') and (args.ask_mic or args.with_tools):
        cli.error('仅完整安装可申请权限或补齐工具')
    overrides = args.model or args.asr is not None or args.tts is not None
    if args.game_only and (overrides or args.recommended):
        cli.error('--game-only 不能与模型选项混用')
    if args.action == 'verify' and (overrides or args.game_only or args.recommended):
        cli.error('--verify 只验收已保存的安装选择')
    return args


def hardware():
    arch = platform.machine()
    mac = output('sw_vers', '-productVersion')
    sdk = output('xcrun', '--show-sdk-version')
    ram = int(output('sysctl', '-n', 'hw.memsize') or 0)
    if platform.system() != 'Darwin' or arch not in ('arm64', 'x86_64') or version(mac) < (12, 0):
        raise RuntimeError('桌面安装需要 macOS 12+，其他设备可选 bash tools/install.sh --web')
    if ram <= 0 or not sdk:
        raise RuntimeError('无法读取物理内存或开发工具 SDK，请检查 sysctl 和 xcrun 后再试')
    return dict(arch=arch, macOS=mac, sdk=sdk, memoryGiB=ram / GIB,
                freeGiB=round(min(shutil.disk_usage(p).free for p in (ROOT, Path.home())) / GIB, 1))


def capabilities(hw):
    apple = hw['arch'] == 'arm64'
    mac = version(hw['macOS'])
    return dict(model=apple and mac >= (13, 3), tts=apple and mac >= (15, 0),
                asr=mac >= (14, 0) and version(hw['sdk']) >= (14, 0))


def read_profile():
    if not RECEIPT.exists():
        return None
    try:
        data = json.loads(RECEIPT.read_bytes())
        if (data['schema'] == 1 and data['model'] in ('off', '2B', '4B')
                and isinstance(data['version'], str)
                and all(isinstance(data[key], bool) for key in ('asr', 'tts', 'speechDefault'))):
            return data
    except (KeyError, ValueError, TypeError):
        pass
    raise RuntimeError(f'安装记录无法读取。请核对 {RECEIPT} 或明确选择 --recommended 重新配置')


def choose(hw, args, saved):
    supported = capabilities(hw)
    automatic = '4B' if hw['memoryGiB'] > 16 else '2B'
    model = automatic if supported['model'] else 'off'
    asr, tts = supported['asr'], supported['tts']
    if args.action == 'packs' and not args.recommended:
        model, asr, tts = 'off', False, False
    if saved and not args.recommended:
        model, asr, tts = saved['model'], saved['asr'], saved['tts']
    if args.game_only:
        model, asr, tts = 'off', False, False
    if args.model:
        model = automatic if args.model == 'auto' else (
            'off' if args.model == 'off' else args.model.upper())
    if args.asr is not None:
        asr = args.asr
    if args.tts is not None:
        tts = args.tts
    return dict(schema=1, version=PACKAGE['version'], model=model, asr=asr, tts=tts,
                speechDefault=tts and hw['memoryGiB'] > 8)


def space(profile, build, missing):
    # Additional persistent pack files and conservative working space, in GiB.
    items = []
    if profile['model'] != 'off':
        items.append(('Qwen3.5-2B-Q4_K_M.gguf', 1.23))
    if profile['model'] == '4B':
        items.append(('Qwen3.5-4B-Q4_K_M.gguf', 2.55))
    if profile['asr']:
        items.append(('mandarin/model.int8.onnx', .31))
    if profile['tts']:
        items.append(('qwen3-tts/env/bin/python', 2.6))
    total = sum(size for _, size in items)
    extra = sum(size for path, size in items if not (VOICE / path).is_file())
    reserve = (5 if build else 0) + (1.5 if missing else 0)
    if profile['tts'] and not (VOICE / 'qwen3-tts/env/bin/python').is_file():
        reserve += 1.5
    return round(total, 1), round(extra + reserve + .5, 1)


def plan(hw, args, saved, build, missing):
    profile = choose(hw, args, saved)
    total, required = space(profile, build, missing)
    constraints = [REASONS[key] for key, ok in capabilities(hw).items() if not ok]
    errors = [REASONS[key] for key, ok in capabilities(hw).items()
              if not ok and profile[key] not in (False, 'off')]
    if args.ask_mic and not profile['asr']:
        errors.append('只有选择普通话识别才能提前申请麦克风权限')
    if hw['freeGiB'] < required:
        errors.append('可用空间不足，请释放空间、精简选项或使用 --web')
    if missing and not args.with_tools:
        errors.append('缺少匹配的构建工具。选择 --with-tools 可只在项目内补齐')
    return dict(device=hw, recommended=choose(hw, arguments([]), None),
                selected=profile, previous=saved, limitations=constraints,
                packsGiB=total, suggestedFreeGiB=required, rebuild=build, missingTools=missing,
                askMicNow=args.ask_mic, problems=errors)


def describe(p):
    hw, selection = p['device'], p['selected']
    print(f"一二布布餐厅 V{PACKAGE['version']} · macOS {hw['macOS']} / {hw['arch']} / "
          f"{hw['memoryGiB']:g} GiB / SDK {hw['sdk']} / 空闲 {hw['freeGiB']:g} GiB")
    if p['previous']:
        print('沿用上次已选项，命令行选项优先。--recommended 可恢复本机推荐。')
    for reason in p['limitations']:
        print('本机限制 · ' + reason)
    print('桌面版 · ' + ('需要构建' if p['rebuild'] else '无需构建'))
    if p['missingTools']:
        print('需要补齐 · ' + ', '.join(p['missingTools']))
    print('① 对话和选工 · ' + selection['model'] +
          '  (--model auto|2B|4B|off，开启时含 2B 厨房指令。关闭仍能自动协作)')
    print('② 普通话识别 · ' + ('装' if selection['asr'] else '跳过') +
          '  (--asr / --no-asr，跳过后可用 T 与已装的模型对话)')
    print('③ 两只熊动态配音 · ' + ('装' if selection['tts'] else '跳过') +
          '  (--tts / --no-tts，跳过后保留固定配音和字幕)')
    if selection['tts'] and not selection['speechDefault']:
        print('小内存设备首次默认关闭动态配音，可在设置中打开。')
    if selection['asr']:
        print('④ 麦克风 · ' + ('本次授权' if p['askMicNow'] else '首次按 F 时申请，选 --ask-mic 可提前授权'))
    print(f"所选本地包约 {p['packsGiB']} GiB，含构建和缓存建议额外留出 {p['suggestedFreeGiB']} GiB。")
    for reason in p['problems']:
        print('待处理 · ' + reason)
    print('也可选 --game-only 仅桌面游戏，或 --web 仅离线 HTML。', flush=True)


def save(data):
    with tempfile.NamedTemporaryFile(dir=VOICE, delete=False) as temp:
        temp.write(data)
    os.replace(temp.name, RECEIPT)


def apply(profile, full_install):
    if profile['asr']:
        packs.asr(VOICE)
    if profile['model'] != 'off':
        packs.models(VOICE, profile['model'])
    if profile['tts']:
        packs.speech(VOICE)
    old = RECEIPT.read_bytes() if RECEIPT.exists() else None
    data = (json.dumps(profile, indent=2) + '\n').encode()
    try:
        if data != old:
            save(data)
        if full_install:
            desktop.verify(profile)
    except BaseException:
        if data != old:
            if old is not None:
                save(old)
            else:
                RECEIPT.unlink(missing_ok=True)
        raise


def report(profile):
    print(f"验收通过 · V{profile['version']} · 桌面签名、启动链接、内置资源、离线页")
    if profile['model'] != 'off':
        print('通过 · 2B 指令、' + profile['model'] + ' 对话和选工')
    if profile['asr']:
        print('通过 · 普通话样本识别。验收没有开麦，输入设备和实际收音需在游戏中按 F 体验。')
    if profile['tts']:
        print('通过 · 一二和布布分别生成有效语音，无外放')
    skipped = [name for key, name in [('model', '本地模型'), ('asr', '开麦识别'), ('tts', '动态配音')]
               if profile[key] in (False, 'off')]
    if skipped:
        print('未启用 · ' + '、'.join(skipped))
    print('双击启动 · ' + str(desktop.LINK), flush=True)


def main(argv):
    args = arguments(argv)
    os.chdir(ROOT)
    packs.use_local_tools()
    hw = hardware()
    source = desktop.fingerprint(hw['arch'], hw['sdk'])
    build = args.action != 'packs' and not desktop.current(source)
    missing = desktop.missing_tools(hw['arch']) if build else []
    if args.action != 'plan':
        if output('pgrep', '-x', PACKAGE['name']):
            raise RuntimeError('请先保存进度并用 ⌘Q 退出餐厅，再重新执行原命令')
        if args.action != 'verify':
            VOICE.mkdir(parents=True, exist_ok=True)
        if not VOICE.is_dir():
            raise RuntimeError('尚未安装，请先运行 bash tools/install.sh --install')
        # Different checkouts for the same player share the same voice folder.
        lock = os.open(VOICE, os.O_RDONLY)
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            raise RuntimeError('另一个安装或验收正在运行')
    saved = None if args.recommended or args.game_only else read_profile()
    if args.action == 'verify':
        if not saved or saved['version'] != PACKAGE['version'] or build:
            raise RuntimeError('桌面包或安装记录与源码不一致，请执行 bash tools/install.sh --install')
        desktop.verify(saved)
        report(saved)
        return
    selected = plan(hw, args, saved, build, missing)
    if args.json:
        print(json.dumps(selected, ensure_ascii=False, indent=2))
        return
    describe(selected)
    if args.action == 'plan':
        print('仅查看，没有安装。选定后执行 bash tools/install.sh --install 并带上所选参数。')
        return
    if selected['problems']:
        raise RuntimeError('请先处理上面的待办，再重新安装')
    if missing:
        packs.bootstrap(hw['arch'], missing)
        if desktop.missing_tools(hw['arch']):
            raise RuntimeError('未能补齐本机架构的 Node 或 Rust 工具')
    if build:
        desktop.build(source, hw['sdk'])
    profile = selected['selected']
    apply(profile, args.action == 'install')
    if args.action == 'packs':
        print('本地包处理完成，未构建或验收桌面版。完整安装请执行 bash tools/install.sh --install')
        return
    report(profile)
    if args.ask_mic:
        desktop.authorize()


if __name__ == '__main__':
    try:
        main(sys.argv[1:])
    except (OSError, RuntimeError, ValueError, subprocess.SubprocessError) as exc:
        sys.exit('未完成 · ' + str(exc))
    except KeyboardInterrupt:
        sys.exit('已取消，可重新执行相同的安装命令')
