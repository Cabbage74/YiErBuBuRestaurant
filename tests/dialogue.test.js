import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { newGame } from '../game/logic.js'
import { journal, levels } from '../game/levels.js'
import { instruction } from '../game/commands.js'
import { dressByVoice } from '../game/wardrobe.js'
import { conversations } from '../game/dialogue.js'
import { voiceTrack } from '../game/dubbing.js'
import { echoGuard, setupVoice } from '../game/voice.js'
import { explicitCode, splitOrders, clean } from '../game/language.js'
const script = JSON.parse(
  readFileSync(new URL('../game/assets/lines.json', import.meta.url)),
)
const wait = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms))

function spoken(g, phrase) {
  const lines = []
  for (const words of splitOrders(phrase)) {
    const plan = instruction(g, words)
    assert.equal(plan.lines.length, 0)
    plan.apply(explicitCode(words) || 'D')
    lines.push(...plan.lines)
  }
  return lines.map(({ id, cue }) => id + '.' + cue)
}
test('both partners speak for their own committed orders and keep working through small talk', () => {
  for (const [name, id, other] of [
    ['布布', 'bubu', '一二'],
    ['一二', 'yier', '布布'],
  ]) {
    const g = newGame(levels[0])
    for (const [phrase, cue] of [
      ['你去干活', 'auto'],
      ['你去切菜', 'prep'],
      ['切番茄', 'prep'],
      ['拿个蘑菇给我', 'fetch'],
      ['做一碗番茄汤', 't'],
      ['煮碗蘑菇汤', 'cook'],
      ['先别干活', 'stop'],
      ['继续', 'resume'],
    ])
      assert.deepEqual(
        spoken(g, name + phrase),
        [id + '.' + cue],
        name + phrase,
      )
    const ready = g[id].job
    for (const [phrase, cue] of [
      ['早上好', 'morning'],
      ['你喜欢吃什么', 'food'],
      ['你喜欢' + other + '吗', 'dear'],
      ['你最喜欢谁', 'dear'],
      ['你饿了吗', 'hungry'],
      ['你想我了吗', 'miss'],
      ['你能听见我说话吗', 'here'],
      ['我喜欢你', 'love'],
      ['晚安', 'sleep'],
    ]) {
      assert.deepEqual(
        spoken(g, name + phrase),
        [id + '.' + cue],
        name + phrase,
      )
      assert.equal(g[id].job, ready)
      assert.equal(g.mode, 'ready')
    }
    assert.deepEqual(spoken(g, name + '做一碗牛肉汤'), [])
  }
})
test('answers describe real pots and a rejected request cannot promise a delivery', () => {
  const g = newGame(levels[0])
  g.mode = 'play'
  const before = structuredClone(g)
  assert.deepEqual(spoken(g, '布布，汤好了吗'), ['bubu.empty'])
  assert.deepEqual(spoken(g, '布布你去送餐'), [])
  assert.deepEqual(g, before)
  Object.assign(g.stations.pot1, { item: 'st', timer: 2 })
  assert.deepEqual(spoken(g, '一二，番茄汤好了吗'), ['yier.simmer'])
  g.stations.pot1.timer = 0
  assert.deepEqual(spoken(g, '汤好了吗'), ['both.ready'])
  assert.deepEqual(spoken(g, '一二去送餐'), ['yier.deliver'])
})
test('pair, solo, holiday, repeated work, voluntary chatter and interruptions', () => {
  const logs = [],
    player = {
      busy: false,
      play(t) {
        logs.push(t.map((x) => x.id + '.' + x.cue))
      },
    }
  const team = conversations(player)
  const g = newGame(levels[0])
  const order = (phrase) => {
    const cues = []
    for (const w of splitOrders(phrase)) {
      const p = instruction(g, w)
      p.apply(explicitCode(w) || 'D')
      cues.push(...p.lines)
    }
    team.respond(cues)
  }
  team.begin(g)
  order('布布你去干活')
  order('布布去干活吧')
  assert.deepEqual(logs.slice(-2), [['bubu.auto'], ['bubu.busy']])
  order('我切菜一二下锅布布送餐')
  assert.deepEqual(logs.at(-1), ['yier.cook', 'bubu.runner'])
  order('你俩比个心')
  assert.deepEqual(logs.at(-1), ['yier.heart', 'bubu.heart'])
  const lines = []
  dressByVoice(g, '你们换上圣诞装', journal(), lines)
  team.respond(lines)
  assert.deepEqual(logs.at(-1), ['yier.holiday', 'bubu.holiday'])
  const n = logs.length
  g.mode = 'play'
  g.left = 65
  g.stations.pot1.timer = 3
  team.update(g, true, true)
  assert.equal(logs.length, n)
  g.left = 60
  team.update(g, false, true)
  assert.deepEqual(logs.at(-1), ['yier.smell', 'bubu.smell'])
  g.left = 30
  team.update(g, false, true)
  player.busy = true
  g.events.push(['express'])
  team.update(g, false, true)
  assert.equal(logs.length, n + 1)
})
test('voice bank covers both bears with distinct, non-overlapping clips and rejects their own lines', () => {
  let end = 0,
    now = 0
  assert.deepEqual(Object.keys(script.yier), Object.keys(script.bubu))
  for (const id of ['yier', 'bubu']) {
    for (const [key, { duration, start, text, heard }] of Object.entries(
      script[id],
    )) {
      assert.ok(
        start >= end && duration > 0.4 && duration < 3 && text,
        id + '.' + key,
      )
      end = start + duration
      const guard = echoGuard(() => now)
      guard.remember(text, duration, heard)
      for (const form of [text, ...(heard || [])])
        assert.equal(guard.filter(form), '', text)
      assert.equal(guard.filter('一二先别干活'), '一二先别干活', text)
      now += 1000 * duration + 1300
      assert.equal(guard.filter(text), text)
    }
  }
  const size = readFileSync(
    new URL('../game/assets/cast.mp3', import.meta.url),
  ).length
  assert.ok(Math.abs(end - (size * 8) / 80000) < 0.4, 'MP3 duration at 80 kbps')
})
test('split and joined echoes keep the real follow-up, especially a negation', () => {
  const guard = echoGuard(() => 0)
  guard.remember('包在我身上！', 1)
  for (const human of [
    '一二你去切菜',
    '布布停手',
    '我切菜你们下锅',
    '不要送餐',
  ]) {
    assert.equal(guard.filter('包在我身上，' + human), human)
  }
  assert.equal(guard.filter('一二，别切', 'draft'), '一二别切')
  guard.remember('收到，双鲜汤！', 1.6)
  assert.equal(guard.filter('烧鲜汤'), '')
  assert.equal(guard.filter('包在我身上收到双鲜汤'), '')
  assert.equal(guard.filter('别烧鲜汤'), '别烧鲜汤')
  assert.equal(guard.filter('布布'), '布布')
})
test('a delayed transcript of a duet cannot claim a job for the player', () => {
  let now = 0
  const guard = echoGuard(() => now)
  const one = script.yier.prep
  const two = script.bubu.cook
  guard.remember(one.text, one.duration, one.heard)
  now += one.duration * 1000
  guard.remember(two.text, two.duration + 0.095, two.heard, true)
  const both = one.text + two.text
  now += 1000 * two.duration + 1350
  assert.equal(guard.filter(both, 'utterance'), '')
  for (const human of ['布布', '一二别切菜', '我来切菜', '改做蘑菇汤']) {
    assert.equal(guard.filter(both + human, 'utterance'), human)
    assert.equal(guard.filter(human, 'utterance'), human)
  }
  assert.equal(guard.filter('帮我拿个番茄', 'draft'), '帮我拿个番茄')
  now += 500
  assert.equal(guard.filter(one.text, 'utterance'), one.text)
})
test('only consecutive turns of the same reply share an echo window', () => {
  let now = 0
  const guard = echoGuard(() => now)
  const first = script.yier.heart
  const second = script.bubu.here
  guard.remember(first.text, first.duration, first.heard)
  now = 900
  guard.remember(second.text, second.duration, second.heard)
  now = first.duration * 1000 + 1150
  assert.equal(guard.filter(first.text), clean(first.text))
  assert.equal(guard.filter(second.text), '')
})
test('a short name gets an answer, the next clause retains the addressee, closing the mic cancels late replies', async (t) => {
  let clock = 0
  t.mock.method(performance, 'now', () => clock)
  const echo = echoGuard(() => clock)
  const g = newGame(levels[0])
  let channel
  const button = { lastElementChild: {}, blur() {}, setAttribute() {} }
  const core = {
    Channel: class {},
    async invoke(cmd, args) {
      if (cmd === 'listen') channel = args.events
      if (cmd === 'voice_available' || cmd === 'request_microphone') return true
    },
  }
  const heard = []
  const stop = setupVoice(
    core,
    button,
    () => {},
    () => g,
    () => {},
    () => {},
    () => {},
    {
      respond: (lines) => heard.push(...lines),
      filter: echo.filter,
    },
  )
  await button.onclick()
  const say = (words) => channel.onmessage(['utterance', words])
  say('瀑布')
  await wait(390)
  assert.deepEqual(heard, [{ id: 'bubu', cue: 'here' }])
  clock = 390
  echo.remember('我在呢！', 0.807)
  clock = 1470
  channel.onmessage(['partial', '你去'])
  clock = 3960
  channel.onmessage(['draft', '你去干'])
  clock = 4810
  say('你去干活')
  await wait()
  assert.equal(g.bubu.role, 'auto')
  assert.deepEqual(heard[1], { id: 'bubu', cue: 'auto' })
  say('布布')
  say('你俩比个心')
  await wait()
  assert.deepEqual(heard[2], { id: 'both', cue: 'heart' })
  say('一二')
  stop()
  await wait(370)
  assert.equal(heard.length, 3)
})
test('one decode, latest request wins, voice envelope, muting and cancellation of the second half of a duet', async () => {
  let release,
    decodes = 0
  const sources = [],
    remembered = []
  const audio = {
    currentTime: 0,
    state: 'running',
    decodeAudioData() {
      decodes++
      return new Promise((r) => (release = r))
    },
    createBufferSource() {
      const s = {
        context: audio,
        connect() {},
        start(...args) {
          this.args = args
        },
        stop() {
          this.stopped = true
        },
      }
      sources.push(s)
      return s
    },
    createGain() {
      return {
        connect() {},
        disconnect() {},
        gain: { cancelScheduledValues() {}, setTargetAtTime() {} },
      }
    },
  }
  const voice = voiceTrack(
    { context: audio },
    'AA==',
    script,
    (t) => remembered.push(clean(t)),
    assert.fail,
  )
  const talk = conversations(voice)
  talk.say('yier', 'hello')
  talk.say('both', 'heart')
  release({
    sampleRate: 100,
    getChannelData: () => new Float32Array(20000).fill(0.12),
  })
  await wait()
  assert.equal(decodes, 1)
  assert.equal(sources.length, 1)
  assert.deepEqual(remembered, ['送你一颗心'])
  assert.equal(voice.speaking().id, 'yier')
  assert.ok(voice.speaking().jaw > 0.5)
  talk.say('bubu', 'stop')
  sources[0].onended()
  assert.ok(sources[0].stopped)
  assert.equal(sources.length, 2)
  voice.settings(true, false)
  assert.equal(voice.busy, false)
  talk.say('bubu', 'hello')
  assert.equal(sources.length, 2)
  assert.equal(voice.speaking(), null)
})
test('idle preparation uses one silent 24 kHz decode and can fall back on the first click', async (t) => {
  const previous = Object.getOwnPropertyDescriptor(
    globalThis,
    'OfflineAudioContext',
  )
  t.after(() => {
    if (previous)
      Object.defineProperty(globalThis, 'OfflineAudioContext', previous)
    else delete globalThis.OfflineAudioContext
  })
  const calls = []
  let reject = false
  globalThis.OfflineAudioContext = class {
    constructor(channels, length, rate) {
      calls.push([channels, length, rate])
    }
    async decodeAudioData(data) {
      assert.equal(data.byteLength, 1)
      if (reject) throw new Error('Unsupported idle decoder')
      return 'decoded'
    }
  }
  const sound = {}
  const make = () => voiceTrack(sound, 'AA==', script, assert.fail, assert.fail)
  const voice = make()
  voice.settings(true, false)
  voice.prepare()
  assert.deepEqual(calls, [])
  voice.settings(false, false)
  const first = voice.prepare()
  assert.equal(first, voice.prepare())
  assert.equal(await first, 'decoded')
  assert.deepEqual(calls, [[1, 1, 24000]])
  assert.equal(voice.busy, false)
  reject = true
  const fallback = make()
  await fallback.prepare()
  sound.context = { decodeAudioData: async () => 'on demand' }
  assert.equal(await fallback.prepare(), 'on demand')
})
