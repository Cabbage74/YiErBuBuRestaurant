// Optional Mac test: locally generated speech -> installed ASR -> the same
// language and kitchen handlers used while the intent model is warming up.
// No microphone, network access, saved recordings or player storage.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import {
  accessSync,
  constants,
  readFileSync,
  mkdtempSync,
  rmSync,
} from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { newGame, tick } from '../game/logic.js'
import { levels, journal } from '../game/levels.js'
import { setupVoice } from '../game/voice.js'
import { dressByVoice } from '../game/wardrobe.js'

assert.equal(process.platform, 'darwin', '本机合成语音验证需要 macOS')
const cwd = join(
  homedir(),
  'Library/Application Support/com.cabbage74.yierbuburestaurant/voice/mandarin',
)
const engine = join(cwd, 'recognize')
accessSync(engine, constants.X_OK)
const folder = mkdtempSync(join(tmpdir(), 'soup-asr-'))
const cases = [
  [
    '布布，你去干活',
    (g) => g.bubu.role === 'auto' && g.yier.role === 'support',
  ],
  [
    '一二你去干活吧',
    (g) => g.yier.role === 'auto' && g.bubu.role === 'support',
  ],
  [
    '一二先别切番茄，改切蘑菇',
    (g) => g.yier.job?.kind === 'm' && g.yier.job.type === 'prep',
  ],
  ['布布你去切菜', (g) => g.bubu.job?.type === 'prep'],
  ['我负责切菜', (g) => g.playerRole === 'prep'],
  [
    '我来送餐，你们去干活',
    (g) => g.leaveServing && g.bears.every((b) => b.role === 'auto'),
  ],
  ['你俩自己分工', (g) => g.bears.every((b) => b.role === 'auto')],
  [
    '我切菜，一二下锅，布布送餐',
    (g) =>
      g.playerRole === 'prep' &&
      g.yier.role === 'cook' &&
      g.bubu.role === 'deliver',
  ],
  [
    '布布，厨房就交给你了',
    (g) => g.bubu.role === 'auto' && g.yier.role === 'support',
  ],
  [
    '我切菜你俩负责剩下的',
    (g) => g.playerRole === 'prep' && g.bears.every((b) => b.role === 'auto'),
  ],
  ['你俩比个心', (g) => g.bears.every((b) => b.heartTime > 0)],
  ['布布先不要干活', (g) => g.bubu.paused && !g.bubu.job && !g.yier.paused],
  ['布布不准动', (g) => g.bubu.stay && !g.yier.paused],
  ['一二不准动', (g) => g.yier.stay && !g.bubu.paused],
  ['布布，不许动', (g) => g.bubu.stay && !g.yier.paused],
  ['一二别动，布布去干活', (g) => g.yier.stay && g.bubu.role === 'auto'],
  [
    '一二把番茄切好递给我',
    (g) => g.yier.job?.kind === 't' && g.yier.job.toPlayer,
  ],
  ['布布拿个蘑菇给我', (g) => g.bubu.job?.kind === 'm' && g.bubu.job.toPlayer],
  [
    '一二做碗蘑菇汤，布布做碗番茄汤',
    (g) => g.yier.job?.kind === 'm' && g.bubu.job?.kind === 't',
  ],
  [
    '你俩换一套衣服',
    (g, book) =>
      book.worn.yier === 'classic' &&
      book.worn.bubu === 'classic' &&
      book.coins === 0,
  ],
]
function readPCM(path) {
  const bytes = readFileSync(path)
  assert.equal(bytes.toString('ascii', 0, 4), 'RIFF')
  for (let i = 12; i < bytes.length - 8; ) {
    const size = bytes.readUInt32LE(i + 4)
    if (bytes.toString('ascii', i, i + 4) === 'data') {
      assert.ok(size > 8000, '系统缺少所需的普通话合成声音')
      return bytes.subarray(i + 8, i + 8 + size)
    }
    i += 8 + size + (size % 2)
  }
  throw Error('音频数据不完整')
}
function recognize(text, i) {
  const file = join(folder, String(i))
  const voice = process.env.KITCHEN_TTS || 'Tingting'
  execFileSync('say', ['-v', voice, '-r', '220', '-o', file + '.aiff', text])
  execFileSync('afconvert', [
    '-f',
    'WAVE',
    '-d',
    'LEF32@16000',
    '-c',
    '1',
    file + '.aiff',
    file + '.wav',
  ])
  const pcm = readPCM(file + '.wav')
  const audio = Buffer.concat([Buffer.alloc(16384), pcm, Buffer.alloc(64000)])
  const result = execFileSync(engine, [], {
    cwd,
    input: audio,
    encoding: 'utf8',
    timeout: 15000,
  })
  return result
    .split('\n')
    .filter((line) => /^[PNDF] |^empty$/.test(line))
    .map((line) => [
      { P: 'partial', N: 'phonetics', D: 'draft', F: 'utterance', e: 'empty' }[
        line[0]
      ],
      line.slice(2),
    ])
}
try {
  const failures = []
  for (const [i, [prompt, expected]] of cases.entries()) {
    const samples = recognize(prompt, i)
    const finals = samples
      .filter(([event]) => event === 'utterance')
      .map(([, text]) => text)
    const g = newGame(levels[0]),
      book = journal()
    g.mode = 'play'
    g.bubu.x = -4.8
    g.yier.x = 4.8
    let channel
    const button = { lastElementChild: {}, setAttribute() {}, blur() {} }
    const core = {
      Channel: class {},
      async invoke(name, args) {
        if (name === 'request_microphone' || name === 'voice_available')
          return true
        if (name === 'listen') channel = args.events
        if (name === 'classify') throw Error('测试未加载模型时的语音')
      },
    }
    const stop = setupVoice(
      core,
      button,
      () => {},
      () => g,
      undefined,
      undefined,
      (game, words, lines) => dressByVoice(game, words, book, lines),
    )
    await button.onclick()
    channel.onmessage(['ready', 'Paraformer'])
    for (const event of samples) channel.onmessage(event)
    await new Promise((resolve) => setImmediate(resolve))
    stop()
    const ok = finals.length && expected(g, book)
    console.log(ok ? '✓' : '×', prompt, '→', finals.join(' / '))
    if (!ok) failures.push(prompt)
    if (i < 2 && ok) {
      for (let j = 0; j < 60 * 30; j++) tick(g, 1 / 60)
      assert.ok(g.byChef[i ? 'yier' : 'bubu'] > 0, '接单后没有完成送餐')
    }
  }
  assert.deepEqual(failures, [])
} finally {
  rmSync(folder, { recursive: true, force: true })
}
