import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { newGame } from '../game/logic.js'
import { journal, levels } from '../game/levels.js'
import { instruction } from '../game/commands.js'
import { dressByVoice } from '../game/wardrobe.js'
import { conversations } from '../game/dialogue.js'
import { voiceTrack } from '../game/dubbing.js'
import { soundtrack } from '../game/sound.js'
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
  const bank = readFileSync(
    new URL('../game/assets/cast.flac', import.meta.url),
  )
  assert.equal(bank.toString('ascii', 0, 4), 'fLaC')
  // The first block is STREAMINFO. Read the format and sample count together.
  const format = bank.readBigUInt64BE(18)
  assert.equal(format >> 44n, 24000n)
  assert.equal((format >> 41n) & 7n, 0n, 'mono')
  assert.equal((format >> 36n) & 31n, 15n, '16-bit PCM')
  const seconds = Number(format & ((1n << 36n) - 1n)) / 24000
  assert.ok(end <= seconds && seconds - end < 0.3, 'complete voice bank')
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
test('a clipped speaker reply cannot give the bear’s job back to the player', async (t) => {
  let now = 0,
    events
  t.mock.method(performance, 'now', () => now)
  const echo = echoGuard()
  const g = newGame(levels[0])
  const button = { lastElementChild: {}, blur() {}, setAttribute() {} }
  const turns = [],
    interrupts = []
  const stop = setupVoice(
    {
      Channel: class {},
      async invoke(command, input) {
        if (command === 'listen') events = input.events
        return command === 'request_microphone' || command === 'voice_available'
      },
    },
    button,
    () => {},
    () => g,
    undefined,
    undefined,
    undefined,
    {
      filter: echo.filter,
      request(_, text) {
        turns.push(text)
      },
      heard(kind) {
        interrupts.push(kind)
      },
    },
  )
  t.after(stop)
  await button.onclick()
  const send = (kind, line = '') => events.onmessage([kind, line])
  send('ready', 'Paraformer')
  send('utterance', '布布你帮我切番茄')
  await wait()
  const job = g.bubu.job
  assert.equal(job?.type, 'prep')
  assert.equal(job?.kind, 't')
  assert.ok(stop.inConversation(3500))
  assert.ok(!stop.inConversation(4600))
  const role = g.playerRole
  const reply = script.bubu.prep
  now = 3940
  echo.remember(reply.text, reply.duration, reply.heard)
  now = 4270
  send('onset')
  assert.ok(stop.inConversation(5280))
  send('partial', '我切')
  now = 4910
  send('draft', '我切菜')
  now = 5510
  send('utterance', '我切菜')
  await wait()
  assert.equal(turns.length, 1)
  assert.deepEqual(interrupts, ['utterance'])
  assert.equal(g.playerRole, role)
  assert.equal(g.bubu.job, job)
  assert.equal(echo.filter('我切菜', 'segment'), '')
  assert.equal(echo.filter('我切菜', 'utterance', 5340), '我切菜')
  send('onset')
  send('utterance', '布布你先别动')
  await wait()
  assert.ok(g.bubu.stay && !g.yier.paused)
  assert.equal(turns.length, 2)
  for (const [line, clipped] of [
    [script.yier.prep, '我来切菜'],
    [script.bubu.runner, '我来送餐'],
  ]) {
    now += 3000
    echo.remember(line.text, line.duration, line.heard)
    const onset = now + 230
    now += line.duration * 1000 + 420
    assert.equal(echo.filter(clipped, 'utterance', onset), '')
    assert.equal(echo.filter(clipped.replace('来', ''), 'utterance', onset), '')
    for (const phrase of ['我来煮汤', '布布先别动', '一二改切蘑菇']) {
      assert.equal(echo.filter(phrase, 'utterance', onset), phrase)
    }
    assert.equal(echo.filter(clipped, 'utterance', now - 100), clipped)
  }
})
test('a mangled response cannot create another reply, but the player can interrupt and follow up immediately', () => {
  let now = 0
  const echo = echoGuard(() => now)
  echo.remember('好，我不动了！', 1.6)
  now = 2010
  const final = (text, onset = 360) => echo.filter(text, 'utterance', onset)
  for (const fragment of ['好我不能了', '嗯', '嗯嗯'])
    assert.equal(final(fragment), '')
  for (const player of [
    '布布',
    '一二你等我',
    '你俩比个心',
    '站住',
    '我来切菜',
    '别送餐',
    '帮我拿番茄',
    '今天好累',
    '布布我好想你',
    '停一下',
    '晚安',
    '关麦',
  ]) {
    assert.equal(final(player), player)
  }
  echo.remember('抱歉让你失望了。', 2)
  now = 3400
  assert.equal(final('八千', 2610), '')
  assert.equal(final('不要钱', 2610), '')
  now = 4650
  assert.equal(final('八千', 4320), '八千')
  assert.equal(final('不要钱', 4320), '不要钱')
  assert.equal(final('抱歉让你失望了我想唱歌', 2610), '我想唱歌')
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
test('one long input can cross two kitchen calls without donating the second one to the player', () => {
  let now = 1000
  const echo = echoGuard(() => now)
  const onset = 710
  echo.remember('好，我切番茄！', 1.45)
  now = 3860
  echo.remember('好，我切蘑菇！', 1.4)
  now = 6120
  assert.equal(echo.filter('好我切番茄好我切萝卜', 'utterance', onset), '')
  assert.equal(
    echo.filter('好我切番茄好我切蘑菇你们俩停下', 'utterance', onset),
    '你们俩停下',
  )
  assert.equal(echo.filter('好我切番茄', 'utterance', 5800), '好我切番茄')
})
test('a call between partners cannot wake the other bear through dictation', () => {
  let now = 0
  const echo = echoGuard(() => now)
  echo.remember('一二，帮我切番茄好吗？', 2.6)
  now = 1350
  for (const words of ['一二', '第二帮我切个番茄', '你今天在干什么'])
    assert.equal(echo.filter(words, 'segment'), '')
  assert.equal(echo.filter('你们今天在干什么', 'segment'), '你们今天在干什么')
  assert.equal(echo.filter('一二别切，改切蘑菇', 'segment'), '一二别切改切蘑菇')
  assert.equal(echo.filter('布布，今天高兴吗', 'segment'), '布布今天高兴吗')
  now = 3750
  assert.equal(echo.filter('一二', 'segment'), '一二')
})
test('short phrases allow a similar sound but not just a shared pronoun', () => {
  const echo = echoGuard(
    () => 860,
    () => true,
  )
  const final = (words, phones, spelling) =>
    echo.filter(words, 'utterance', 200, phones, { spelling })
  assert.equal(final('好是', 'w ǒ b ù', 'hǎo shì'), '')
  assert.equal(final('我是', 'w ǒ b ù', 'wǒ shì'), '')
  assert.equal(final('不要', 'b ù b ù g uǎn', 'bù yào'), '')
  assert.equal(final('不要', 'ń b ú y ào', 'bù yào'), '不要')
  assert.equal(final('你好', 'n ǐ h ǎo', 'nǐ hǎo'), '你好')
  assert.equal(final('冷吗', 'n éng m a', 'lěng ma'), '冷吗')
  assert.equal(final('猫', 'm āo', 'māo'), '猫')
  assert.equal(final('停', 't īng', 'tíng'), '停')
  assert.equal(final('布布', 'd iàn h uà', 'bù bù'), '布布')
  assert.equal(final('一二你最近怎么样', 'w ǒ', ''), '一二你最近怎么样')
})
test('a late, overlapping question preserves a distinct group instruction and a corroborated name', () => {
  let time = 0
  const echo = echoGuard(() => time)
  echo.remember('一二，你觉得今晚的星星像什么呀？', 3.7)
  time = 4800
  assert.equal(
    echo.filter('你觉得天亮的星星像什么呀你俩比个心', 'utterance', 550),
    '你俩比个心',
  )
  echo.remember('听得见，我在认真听你讲每一句话。', 4)
  time = 9600
  assert.equal(
    echo.filter('那你帮我切番茄', 'utterance', 8360, 'b ù b ù n ǐ b āng w ǒ'),
    '那你帮我切番茄',
  )
})
test('background music cannot start a conversation with a hum', () => {
  let playing = true
  const echo = echoGuard(
    () => 1200,
    () => playing,
  )
  for (const kind of ['partial', 'draft', 'utterance', 'segment']) {
    assert.equal(echo.filter('嗯嗯。', kind), '')
    assert.equal(echo.filter('嗯，我今天有点累。', kind), '嗯，我今天有点累。')
    assert.equal(echo.filter('布布，先别切。', kind), '布布，先别切。')
  }
  for (const kind of ['partial', 'draft'])
    assert.equal(echo.filter('好的', kind), '')
  assert.equal(echo.filter('好的', 'utterance', 130, 'b ù b ù'), '')
  assert.equal(echo.filter('好的', 'utterance', 130, 'h ǎo d e'), '好的')
  assert.equal(echo.filter('好的', 'utterance'), '好的')
  assert.equal(echo.filter('好的布布', 'utterance', 30, 'b ù b ù'), '好的布布')
  playing = false
  assert.equal(echo.filter('嗯', 'utterance'), '嗯')
})
test('misheard bear-to-bear calls and incomplete self-echo cannot interrupt a line', () => {
  const guard = echoGuard(() => 20)
  guard.remember('一二，帮我切番茄好吗？', 2.6)
  for (const words of ['第二', '第二帮我', '第二帮我切翻', '一二帮我切番茄']) {
    assert.equal(guard.filter(words, 'partial'), '')
    assert.equal(guard.filter(words, 'draft'), '')
  }
  const own = '第二帮我切番茄好吗'
  assert.equal(guard.filter(own, 'utterance'), '')
  assert.equal(guard.filter(own + '布布停一下', 'utterance'), '布布停一下')
  assert.equal(guard.filter('一二先别切', 'partial'), '一二先别切')
  assert.equal(guard.filter('一二', 'utterance'), '一二')
  assert.equal(guard.filter('布布来煮汤', 'partial'), '布布来煮汤')
  guard.remember('我来切菜吧！', 1.4)
  assert.equal(guard.filter('我来切菜', 'partial'), '')
  assert.equal(guard.filter('我来切菜', 'utterance'), '我来切菜')
})

test('input health, recovery and focus loss stay bound to the active microphone', async () => {
  const attrs = {},
    sessions = [],
    messages = [],
    turns = [],
    packets = []
  const button = {
    lastElementChild: {},
    blur() {},
    setAttribute(key, value) {
      attrs[key] = value
    },
  }
  const g = newGame(levels[0])
  const core = {
    Channel: class {},
    async invoke(method, value) {
      if (method === 'listen') sessions.push(value.events)
      if (method === 'playback_reference') packets.push(value)
      if (method === 'voice_available' || method === 'request_microphone')
        return true
    },
  }
  const stop = setupVoice(
    core,
    button,
    () => {},
    () => g,
    (s) => messages.push(s),
    undefined,
    undefined,
    {
      reference: (n) => new Uint8Array([n]),
      request: (_, text) => {
        turns.push(text)
      },
    },
  )
  await button.onclick()
  const send = (kind, data = '') => sessions[0].onmessage([kind, data])
  const label = () => button.lastElementChild.textContent
  assert.equal(label(), '正在开启')
  send('level', '0')
  assert.equal(label(), '正在开启')
  send('reference', '29')
  assert.deepEqual(packets, [new Uint8Array([29])])
  send('ready', 'Paraformer')
  send('level', '4')
  assert.equal(label(), '正在听')
  assert.equal(attrs['data-level'], '4')
  send('level', '0')
  assert.equal(attrs['data-level'], '0')
  send('utterance', '布布')
  send('silent')
  assert.equal(label(), '无输入')
  assert.match(messages.at(-1), /麦克风/)
  const total = messages.length
  send('silent')
  assert.equal(messages.length, total)
  send('ready', 'Paraformer')
  send('utterance', '一二')
  send('recovering')
  assert.equal(label(), '重连中')
  assert.equal(attrs['data-level'], '')
  send('ready', 'Paraformer')
  send('utterance', '今天真开心')
  assert.deepEqual(turns, ['今天真开心'])
  assert.match(button.title, /今天真开心/)
  send('closed')
  assert.doesNotMatch(button.title, /今天真开心/)
  assert.equal(label(), '开启语音')
  assert.equal(attrs['aria-pressed'], 'false')
  await button.onclick()
  send('ready', 'Paraformer')
  send('reference', '30')
  send('utterance', '布布切番茄')
  send('closed')
  assert.equal(label(), '正在开启')
  assert.equal(packets.length, 1)
  assert.equal(turns.length, 1)
  stop()
})

test('music and effects stay audible when requesting the local speaker mix', (t) => {
  const gains = []
  const routes = []
  const analyser = {
    connect() {},
    getFloatTimeDomainData(samples) {
      samples.fill(0)
      samples[samples.length - 4] = 0.375
      samples[samples.length - 1] = -0.25
    },
  }
  globalThis.document = { hidden: false, hasFocus: () => true }
  globalThis.window = {
    AudioContext: class {
      state = 'running'
      currentTime = 0
      sampleRate = 48000
      async resume() {}
      createAnalyser() {
        return analyser
      }
      createGain() {
        const gain = {
          value: 1,
          cancelScheduledValues() {},
          setTargetAtTime(n) {
            this.value = n
          },
        }
        gains.push(gain)
        return { gain, connect: (node) => routes.push(node) }
      }
      createBuffer() {
        return { copyToChannel() {} }
      }
      createBufferSource() {
        return { start() {}, connect() {} }
      }
    },
  }
  t.after(() => {
    delete globalThis.document
    delete globalThis.window
  })
  const audio = soundtrack()
  audio.unlock()
  audio.update(true, true, false)
  const levels = () => gains.slice(0, 2).map((g) => g.value)
  assert.deepEqual(routes.slice(0, 2), [analyser, analyser])
  assert.deepEqual(levels(), [1, 0.77])
  const packet = audio.reference(2718)
  assert.equal(new Uint32Array(packet.buffer)[0], 2718)
  const samples = new Float32Array(packet.buffer, 4)
  assert.equal(samples.length, 4800)
  assert.deepEqual([...samples.slice(-2)], [0.375, -0.25])
  assert.deepEqual(levels(), [1, 0.77])
  audio.update(true, true, false, true)
  assert.deepEqual(levels(), [1, 0.3])
  audio.update(true, true, false, false)
  assert.deepEqual(levels(), [1, 0.77])
  audio.update(true, false, false)
  assert.deepEqual(levels(), [1, 0])
  audio.update(false, true, true)
  assert.deepEqual(levels(), [0, 0])
  assert.equal(audio.reference(3000).length, 4)
})
test('the last block of a spoken kitchen reply extends both halves of its echo window', () => {
  let now = 0
  const guard = echoGuard(() => now)
  const one = script.yier.askM
  const two = script.bubu.helpM
  guard.remember(one.text, one.duration, one.heard)
  now += one.duration * 1000
  const extend = guard.remember(two.text, 0.4, two.heard, true)
  now += 300
  extend(two.duration - 0.3)
  now += two.duration * 1000 + 1000
  for (const start of [one.text, ...one.heard]) {
    assert.equal(guard.filter(start + two.text, 'utterance'), '')
    assert.equal(
      guard.filter(start + two.text + '布布别切', 'utterance'),
      '布布别切',
    )
  }
  now += 350
  assert.equal(guard.filter(one.text, 'utterance'), one.text)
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
    getChannelData: () => new Float32Array(35000).fill(0.12),
  })
  await wait()
  assert.equal(decodes, 1)
  assert.equal(sources.length, 1)
  assert.deepEqual(remembered, ['送你一颗心'])
  assert.equal(voice.speaking().id, 'yier')
  assert.ok(voice.speaking().jaw > 0.5)
  for (const state of ['suspended', 'interrupted', 'closed']) {
    audio.state = state
    assert.equal(voice.speaking(), null)
  }
  audio.state = 'running'
  talk.say('bubu', 'stop')
  sources[0].onended()
  assert.ok(sources[0].stopped)
  assert.equal(sources.length, 2)
  voice.settings(true)
  assert.equal(voice.busy, false)
  talk.say('bubu', 'hello')
  assert.equal(sources.length, 2)
  assert.equal(voice.speaking(), null)
})
test('a familiar sentence always reuses the right actor’s original audio, even in a continuation', async () => {
  const core = { Channel: class {}, invoke: assert.fail }
  const sources = []
  const context = {
    currentTime: 10,
    async decodeAudioData() {
      return {
        sampleRate: 100,
        getChannelData: () => new Float32Array(35000).fill(0.12),
      }
    },
    createGain() {
      return { connect() {}, disconnect() {}, gain: { setTargetAtTime() {} } }
    },
    createBufferSource() {
      const part = {
        context,
        connect() {},
        disconnect() {},
        start(...args) {
          this.args = args
        },
        stop() {
          this.stopped = true
        },
      }
      sources.push(part)
      return part
    },
  }
  const memories = []
  const track = voiceTrack(
    { context },
    'AA==',
    script,
    (...args) => {
      memories.push(args)
    },
    assert.fail,
  )
  const same = script.yier.chopIt.text
  assert.equal(same, script.bubu.chopIt.text)
  assert.notEqual(script.yier.chopIt.start, script.bubu.chopIt.start)
  let started = 0
  for (const id of ['yier', 'bubu']) {
    const lines = script[id]
    const playback = track.speak(core, id, same, {
      started: () => started++,
      continuation: Promise.resolve(lines.hello.text),
    })
    await wait()
    const [head, tail] = sources.splice(0)
    assert.deepEqual(head.args.slice(1), [
      lines.chopIt.start,
      lines.chopIt.duration,
    ])
    assert.equal(
      Math.round((tail.args[0] - head.args[0]) * 24000),
      lines.chopIt.duration * 24000,
    )
    assert.deepEqual(tail.args.slice(1), [
      lines.hello.start,
      lines.hello.duration,
    ])
    assert.deepEqual(memories.at(-2).slice(2), [
      lines.chopIt.heard || [],
      false,
    ])
    assert.deepEqual(memories.at(-1).slice(2), [lines.hello.heard || [], true])
    context.currentTime = head.args[0] + 0.1
    assert.equal(track.speaking().id, id)
    head.onended()
    assert(track.busy)
    tail.onended()
    assert(await playback)
    assert(!track.busy)
  }
  assert.equal(started, 2)
  const stopped = track.speak(core, 'bubu', same)
  track.stop()
  assert(sources[0].stopped)
  assert.equal(await stopped, false)
})
test('a bubble follows real speech through a breath, never silence, padding or a failed take', async () => {
  const pcm = new Float32Array(24000)
  pcm.fill(0.19, 2400, 4800)
  pcm.fill(-0.16, 8400, 9600)
  const lines = {
    yier: { a: { start: 0, duration: 0.5, text: '接住啦！' } },
    bubu: { b: { start: 0.5, duration: 0.5, text: '落空啦！' } },
  }
  let source,
    errors = 0
  const context = {
    state: 'running',
    currentTime: 1,
    async decodeAudioData() {
      return { sampleRate: 24000, getChannelData: () => pcm }
    },
    createGain() {
      return { connect() {}, disconnect() {}, gain: { setTargetAtTime() {} } }
    },
    createBufferSource() {
      source = {
        context,
        connect() {},
        disconnect() {},
        start(at) {
          this.at = at
        },
      }
      return source
    },
  }
  const player = voiceTrack(
    { context },
    'AA==',
    lines,
    () => {},
    () => errors++,
  )
  assert(player.hasLine('yier', '接住啦！'))
  assert(!player.hasLine('bubu', '接住啦！'))
  assert.equal(await player.speak(null, 'bubu', '接住啦！'), false)
  const playing = player.speak(null, 'yier', '接住啦！')
  await wait()
  for (const [t, visible] of [
    [-0.01, false],
    [0.08, false],
    [0.12, true],
    [0.27, true],
    [0.38, true],
    [0.41, false],
    [0.53, false],
  ]) {
    context.currentTime = source.at + t
    assert.equal(
      player.speaking()?.text,
      visible ? '接住啦！' : undefined,
      String(t),
    )
  }
  source.onended()
  assert(await playing)
  player.play([{ id: 'bubu', cue: 'b' }])
  assert.equal(errors, 1)
  assert.equal(await player.speak(null, 'bubu', '落空啦！'), false)
  assert(!player.busy)
  assert.equal(player.speaking(), null)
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
  voice.settings(true)
  voice.prepare()
  assert.deepEqual(calls, [])
  voice.settings(false)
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
