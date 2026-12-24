"""No downloads, permission prompts or access to the player's profile."""
from contextlib import redirect_stderr, redirect_stdout
from hashlib import sha256
from io import StringIO
import json
from pathlib import Path
from subprocess import CompletedProcess
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'tools'))
import install
import desktop
import packs


def device(ram=16, arch='arm64', mac='26.5', sdk='26.5', free=40):
    return dict(arch=arch, macOS=mac, sdk=sdk, memoryGiB=ram, freeGiB=free)


def choice(*args, hw=None, saved=None):
    return install.choose(hw or device(), install.arguments(list(args)), saved)


class Installation(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory(prefix='安装 test ')
        self.addCleanup(temp.cleanup)
        self.home = Path(temp.name)
        self.receipt = self.home / 'install.json'
        for obj, key, value in [(install, 'VOICE', self.home), (install, 'RECEIPT', self.receipt),
                                (desktop, 'VOICE', self.home)]:
            p = patch.object(obj, key, value)
            p.start()
            self.addCleanup(p.stop)

    def test_memory(self):
        for ram, size in [(8, '2B'), (16, '2B'), (18, '4B'), (24, '4B'), (48, '4B'), (128, '4B')]:
            p = choice(hw=device(ram))
            self.assertEqual(p['model'], size)
            self.assertTrue(p['asr'] and p['tts'])
            self.assertEqual(p['speechDefault'], ram > 8)
        self.assertEqual(choice('--model', '4b')['model'], '4B')
        with redirect_stderr(StringIO()), self.assertRaises(SystemExit):
            install.arguments(['--model', '9B'])

    def test_capabilities(self):
        for hw, model, asr, tts in [
            (device(mac='12.6'), 'off', False, False),
            (device(mac='13.3', sdk='13.3'), '2B', False, False),
            (device(mac='14.5', sdk='14.5'), '2B', True, False),
            (device(mac='15.4', sdk='15.4'), '2B', True, True),
            (device(sdk='13.3'), '2B', False, True),
            (device(arch='x86_64'), 'off', True, False),
        ]:
            p = choice(hw=hw)
            self.assertEqual((p['model'], p['asr'], p['tts']), (model, asr, tts))
        bad = install.plan(device(arch='x86_64'), install.arguments(['--model', '4b', '--tts']),
                           None, False, [])
        self.assertEqual(len(bad['problems']), 2)

    def test_opt_out_survives_upgrade(self):
        for model in ('off', '2B', '4B'):
            for asr in (True, False):
                for tts in (True, False):
                    saved = choice('--model', model, '--asr' if asr else '--no-asr',
                                   '--tts' if tts else '--no-tts')
                    saved['version'] = '0.1.0'
                    p = choice(saved=saved, hw=device(48))
                    self.assertEqual((p['model'], p['asr'], p['tts']), (model, asr, tts))
                    self.assertEqual(p['version'], desktop.PACKAGE['version'])
                    self.assertEqual(choice('--recommended', saved=saved), choice())
                    self.assertEqual(choice('--model', 'auto', saved=saved)['model'], '2B')

    def test_plan_does_not_write_or_install(self):
        text = StringIO()
        with patch.object(install, 'hardware', return_value=device(48)), \
                patch.object(desktop, 'current', return_value=False), \
                patch.object(desktop, 'missing_tools', return_value=['rust']), \
                patch.object(packs, 'use_local_tools'), patch.object(install, 'apply') as apply, \
                patch.object(desktop, 'authorize') as ask, redirect_stdout(text):
            install.main(['--plan', '--json'])
        result = json.loads(text.getvalue())
        self.assertEqual(result['selected']['model'], '4B')
        self.assertEqual(result['missingTools'], ['rust'])
        self.assertFalse(result['askMicNow'])
        self.assertTrue(result['problems'])
        self.assertFalse(self.receipt.exists())
        apply.assert_not_called()
        ask.assert_not_called()

    def test_missing_tools_and_disk_are_explicit(self):
        args = install.arguments(['--install', '--with-tools'])
        self.assertFalse(install.plan(device(), args, None, True, ['node'])['problems'])
        self.assertTrue(install.plan(device(free=2), args, None, True, ['node'])['problems'])
        args = install.arguments(['--install', '--no-asr', '--ask-mic'])
        self.assertTrue(install.plan(device(), args, None, False, [])['problems'])
        with redirect_stderr(StringIO()), self.assertRaises(SystemExit):
            install.arguments(['--verify', '--ask-mic'])

    def test_only_selected_packages(self):
        with patch.object(packs, 'models') as models, patch.object(packs, 'asr') as asr, \
                patch.object(packs, 'speech') as tts, patch.object(desktop, 'verify') as verify:
            install.apply(choice('--game-only'), True)
            self.assertEqual(install.read_profile(), choice('--game-only'))
            verify.assert_called_once()
            models.assert_not_called()
            tts.assert_not_called()
            asr.assert_not_called()
            install.apply(choice('--model', '2B', '--no-tts', '--no-asr'), True)
            models.assert_called_once_with(self.home, '2B')
            tts.assert_not_called()
            asr.assert_not_called()

    def test_failed_acceptance_restores_preferences(self):
        with patch.object(desktop, 'verify', side_effect=RuntimeError('test')):
            with self.assertRaises(RuntimeError):
                install.apply(choice('--game-only'), True)
            self.assertFalse(self.receipt.exists())
            before = json.dumps(choice('--no-asr')).encode()
            self.receipt.write_bytes(before)
            with self.assertRaises(RuntimeError):
                install.apply(choice('--game-only'), True)
            self.assertEqual(self.receipt.read_bytes(), before)

    def test_damaged_receipt_cannot_reenable_packages(self):
        for content in ['{', '{}', 'null', '[]', '{"schema": 2}', '{"asr": "false"}']:
            self.receipt.write_text(content)
            with self.assertRaises(RuntimeError):
                install.read_profile()
            self.assertEqual(self.receipt.read_text(), content)

    def test_runtime_must_match_exact_selection(self):
        profile = choice()
        actual = {k: profile[k] for k in ('version', 'model', 'tts', 'asr')}
        def run_with(info):
            return patch.object(desktop, 'run', return_value=CompletedProcess([], 0, json.dumps(info)))
        with patch.object(desktop, 'check_recognizer') as recognize:
            for changed in [{'version': '0'}, {'model': 'off'}, {'tts': False}, {'asr': False}]:
                with run_with({**actual, **changed}), self.assertRaises(RuntimeError):
                    desktop.verify(profile)
            recognize.assert_not_called()
            with run_with(actual):
                desktop.verify(profile)
            recognize.assert_called_once()
            with run_with(actual), self.assertRaises(RuntimeError):
                desktop.verify(choice('--game-only'))

    def test_download_checks_before_replace(self):
        target = self.home / 'test.gguf'
        target.write_bytes(b'previous')
        part = self.home / 'test.gguf.part'
        expected = sha256(b'complete').hexdigest()
        with patch.object(packs, 'run', side_effect=lambda *a: part.write_bytes(b'broken')), \
                self.assertRaises(RuntimeError):
            packs.fetch(target, 'https://example.invalid/', expected)
        self.assertEqual(target.read_bytes(), b'previous')
        part.write_bytes(b'complete')
        with patch.object(packs, 'run') as download:
            packs.fetch(target, 'https://example.invalid/', expected)
            packs.fetch(target, 'https://example.invalid/', expected)
            download.assert_not_called()
        self.assertEqual(target.read_bytes(), b'complete')

    def test_runtime_pins(self):
        src = (packs.ROOT / 'src-tauri/src/model.rs').read_text()
        self.assertIn('llama-' + packs.LLAMA + '/llama-server', src)
        self.assertEqual(set(packs.MODELS), {'2B', '4B'})
        for key in packs.MODELS:
            self.assertIn(f'Qwen3.5-{key}-Q4_K_M.gguf', src)
        files = [line.split() for line in packs.WEIGHTS.splitlines()]
        self.assertTrue(all(len(bytes.fromhex(digest)) == 32 for digest, _ in files))
        self.assertIn('model.safetensors', dict(files).values())
        self.assertIn('speech_tokenizer/model.safetensors', dict(files).values())


if __name__ == '__main__':
    unittest.main()
