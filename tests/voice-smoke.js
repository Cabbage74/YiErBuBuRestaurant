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
import { fileURLToPath } from 'node:url'
import { newGame, tick } from '../game/logic.js'
import { levels, journal } from '../game/levels.js'
import { echoGuard, setupVoice } from '../game/voice.js'
import { measure, pace, sample, sampleRate } from '../game/sound.js'
import { hearRequest } from '../game/hearing.js'
import { partners } from '../game/partners.js'
import { openPhrase } from '../game/mind.js'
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
  [
    '布布我今天有点累',
    (g, _, crew) =>
      crew.memory.books.bubu.recent.some(
        (x) => x.speaker === '主厨' && x.text.includes('累'),
      ),
  ],
  [
    '一二今天考试考砸了，帮我做碗番茄汤',
    (g) => g.yier.job?.kind === 't' && g.yier.job?.type === 'meal',
  ],
  [
    '布布猫为什么会呼噜',
    (g, _, crew) =>
      !g.bubu.job &&
      crew.memory.books.bubu.recent.some((x) => x.text.includes('猫')),
  ],
  [
    '布布，我说的是不准动这几个字，不是让你停',
    (g) => g.bears.every((b) => !b.paused && !b.job),
  ],
  [
    '一二记住，我的猫叫年糕',
    (g, _, crew) =>
      crew.memory.books.yier.notes[0]?.includes('年糕') &&
      !crew.memory.books.bubu.notes.length,
  ],
  ['一二咱们放盏星灯吧', (g, _, crew, action) => action === 'lantern', true],
  ['布布，星星合奏', (g, _, crew, action) => action === 'music', true],
  ['布布我没让你做汤', (g) => g.bears.every((b) => !b.job)],
  ['布布，你拿一下番茄，等等，还是换成蘑菇吧', (g) => g.bubu.job?.kind === 'm'],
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
function mono16k(source, file) {
  execFileSync('afconvert', [
    '-f',
    'WAVE',
    '-d',
    'LEF32@16000',
    '-c',
    '1',
    source,
    file + '.wav',
  ])
  return readPCM(file + '.wav')
}
function readSentence(text, i) {
  const file = join(folder, String(i))
  const voice = process.env.KITCHEN_TTS || 'Tingting'
  execFileSync('say', ['-v', voice, '-r', '220', '-o', file + '.aiff', text])
  return mono16k(file + '.aiff', file)
}
function recognize(audio) {
  return execFileSync(engine, [], {
    cwd,
    input: audio,
    encoding: 'utf8',
    timeout: 30000,
  })
}

// No device loopback. Render the game's score and feed the Swift listener
// a quiet, delayed, nonlinear copy alongside the actual speaker reference.
function checkPlayback(check) {
  const rate = 16000
  const track = new Float32Array(24 * rate)
  for (const night of [false, true]) {
    for (let i = 0; i * pace(night) < 12; i++) {
      for (const [type, hz, volume, delay] of measure(i, night)) {
        const at = Math.round(
          ((night ? 12 : 0) + i * pace(night) + delay) * rate,
        )
        const audio = sample(type, hz)
        for (
          let j = 0;
          j * sampleRate < audio.length * rate && at + j < track.length;
          j++
        )
          track[at + j] +=
            audio[Math.floor((j * sampleRate) / rate)] * volume * 0.77
      }
    }
  }
  const rows = new Float32Array(track.length * 4)
  const decode = () =>
    recognize(
      execFileSync(check, ['--mix'], {
        input: Buffer.from(rows.buffer),
        maxBuffer: 4 * track.byteLength,
      }),
    )
  reflect(track, rows)
  assert.doesNotMatch(
    decode(),
    /^(F |long$)/m,
    '玩家沉默时不应把背景音乐转成话',
  )

  // Exercise real calls, including a name, a kitchen job and a negative.
  // Playback timing and gain follow the same index as the desktop app.
  const asset = (name) =>
    fileURLToPath(new URL('../game/assets/' + name, import.meta.url))
  const cast = mono16k(asset('cast.flac'), join(folder, 'bears'))
  const { yier, bubu } = JSON.parse(readFileSync(asset('lines.json')))
  for (const [second, line] of [
    [1, yier.food],
    [4, bubu.prep],
    [6, yier.smell],
    [8, bubu.here],
    [11, bubu.freeze],
    [14, yier.makeP],
    [17, bubu.makeM],
    [20, yier.freeze],
  ]) {
    const start = Math.round(rate * line.start)
    const at = second * rate
    for (let j = 0; j < Math.round(rate * line.duration); j++)
      track[at + j] =
        track[at + j] * (0.3 / 0.77) + 0.9 * cast.readFloatLE((start + j) * 4)
  }
  reflect(track, rows)
  assert.doesNotMatch(decode(), /^(F |long$)/m, '不应把伙伴的对话认作玩家输入')
  for (const [i, text] of ['布布你去切菜', '一二不准动'].entries()) {
    const player = readSentence(text, 'music-' + i)
    for (let j = 0; j < player.length / 4; j++) {
      const frame = (4 + 12 * i) * rate + j
      rows[Math.floor(frame / 1600) * 6400 + (frame % 1600)] +=
        0.15 * player.readFloatLE(j * 4)
    }
  }
  const words = []
  let phones
  for (const line of decode().split('\n')) {
    if (line === 'begin') phones = ''
    if (line.startsWith('N ')) phones = line.slice(2)
    if (line.startsWith('F '))
      words.push(hearRequest(line.slice(2), { phones }).words)
  }
  assert.deepEqual(words, ['布布你去切菜', '一二不准动'])
  console.log(
    '✓ 两段配乐和八句角色对白没有误触发，叠加玩家插话后只识别切菜、叫停两条口令',
  )
}
function reflect(track, rows) {
  for (let i = 0; i < track.length; i += 1600) {
    const end = i + 1600
    for (let j = i; j < end; j++) {
      const copy = (lag) => track[j - lag] ?? 0
      const mic =
        0.14 * copy(610) -
        0.047 * copy(641) +
        0.038 * copy(764) +
        0.019 * copy(1030)
      rows[4 * i + j - i] = Math.tanh(25 * mic) / 25
    }
    rows.set(
      track.subarray(Math.max(0, end - 4800), end),
      4 * i + 6400 - Math.min(end, 4800),
    )
  }
}
function transcript(text, i) {
  const pcm = readSentence(text, i)
  return recognize(
    Buffer.concat([Buffer.alloc(16384), pcm, Buffer.alloc(64000)]),
  )
    .split('\n')
    .filter((line) => /^[PNDF] |^(empty|begin)$/.test(line))
    .map((line) => [
      {
        P: 'partial',
        N: 'phonetics',
        D: 'draft',
        F: 'utterance',
        e: 'empty',
        b: 'onset',
      }[line[0]],
      line.slice(2),
    ])
}
try {
  const sdk = execFileSync('xcrun', ['--show-sdk-version'], {
    encoding: 'utf8',
  })
  if (parseInt(sdk, 10) >= 14) {
    const check = join(folder, 'voice-input')
    execFileSync('xcrun', [
      'swiftc',
      '-parse-as-library',
      '-O',
      '-module-cache-path',
      join(folder, 'swift-cache'),
      fileURLToPath(new URL('../src-tauri/src/Voice.swift', import.meta.url)),
      fileURLToPath(new URL('voice-input.swift', import.meta.url)),
      '-o',
      check,
    ])
    execFileSync(check)
    console.log(
      '✓ 48/44.1 kHz 收音转换、静音判断、轻声增益、外放回声和同时说话',
    )
    checkPlayback(check)
  } else console.log('跳过收音转换验证，需要 macOS SDK 14')
  const failures = []
  for (const [i, [prompt, expected, pier = false]] of cases.entries()) {
    const samples = transcript(prompt, i)
    const finals = samples
      .filter(([event]) => event === 'utterance')
      .map(([, text]) => text)
    const g = newGame(levels[0]),
      book = journal()
    g.mode = 'play'
    g.atPier = pier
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
    let action
    const crew = partners({
      core,
      track: { stop() {} },
      view: { show() {} },
      activity: (v) => {
        action = v
      },
    })
    crew.attach(g)
    const echo = echoGuard()
    const stop = setupVoice(
      core,
      button,
      () => {},
      () => g,
      undefined,
      undefined,
      (game, words, lines) => dressByVoice(game, words, book, lines),
      {
        filter: echo.filter,
        asked: echo.asked,
        openPhrase,
        request: crew.request,
        answer: crew.answer,
        predict: crew.predict,
      },
    )
    await button.onclick()
    channel.onmessage(['ready', 'Paraformer'])
    for (const event of samples) channel.onmessage(event)
    await new Promise((resolve) => setTimeout(resolve, 290))
    stop()
    crew.pause()
    const ok = finals.length && expected(g, book, crew, action)
    console.log(ok ? '✓' : '×', prompt, '→', finals.join(' / '))
    if (!ok) failures.push(prompt)
    if (i < 2 && ok) {
      for (let j = 0; j < 60 * 30; j++) tick(g, 1 / 60)
      assert.ok(g.byChef[i ? 'yier' : 'bubu'] > 0, '接单后没有完成送餐')
    }
  }
  assert.deepEqual(failures, [])
  // The forced VAD boundary must not turn the end of a 26 s monologue
  // into a fresh instruction. The following distinct utterance must work.
  function speech(s) {
    const bytes = readSentence(s, 'long')
    let start = 0,
      end = bytes.length
    while (start < end && Math.abs(bytes.readFloatLE(start)) < 0.009) start += 4
    while (end > start && Math.abs(bytes.readFloatLE(end - 4)) < 0.009) end -= 4
    return bytes.subarray(start, end)
  }
  const fragment = speech('布布我今天有点累')
  const monologue = Buffer.alloc(26 * 64000).fill(fragment)
  const result = recognize(
    Buffer.concat([
      Buffer.alloc(32768),
      monologue,
      speech('一二不准动'),
      Buffer.alloc(98304),
      speech('布布，你去干活'),
      Buffer.alloc(98304),
    ]),
  )
  assert.match(result, /^long$/m)
  const complete = result.split('\n').filter((x) => x.startsWith('F '))
  assert.equal(complete.length, 1)
  assert.match(complete[0], /干活/)
  console.log('✓ 超长句拒绝截尾，正常下一句可识别')
} finally {
  rmSync(folder, { recursive: true, force: true })
}
