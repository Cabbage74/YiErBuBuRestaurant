import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { normalize } from '../game/language.js'
import { hearRequest } from '../game/hearing.js'
import { newGame, tick } from '../game/logic.js'
import { allLevels, levels } from '../game/levels.js'
import { changeRole, duty, offerLine, waitHere, setJob } from '../game/team.js'
import { brigade, kitchenFacts } from '../game/brigade.js'
import {
  hearTurn,
  resolveTurn,
  openPhrase,
  notebooks,
  chatPrompt,
  questionFacts,
  shiftReceipt,
  localAnswer,
  plainLine,
} from '../game/mind.js'
import { partners } from '../game/partners.js'
import { setupVoice, echoGuard } from '../game/voice.js'
import { voiceTrack } from '../game/dubbing.js'
import { starlight } from '../game/starlight.js'

const flush = () => new Promise((resolve) => setImmediate(resolve))
const play = (level = levels[0]) =>
  Object.assign(newGame(level), { mode: 'play' })
function fakeStore() {
  const items = new Map()
  return {
    getItem: (key) => items.get(key),
    setItem: (k, v) => items.set(k, v),
    items,
  }
}

test('the conversation boundary keeps the original 100 instructions, questions and non-orders apart', () => {
  for (const file of ['kitchen-plans', 'kitchen-eval']) {
    const rows = readFileSync(
      new URL('./' + file + '.txt', import.meta.url),
      'utf8',
    )
      .trim()
      .split('\n')
    for (const row of rows) {
      const [text, result] = row.split('|')
      const turn = hearTurn(normalize(text))
      const interactive = !['问答', '闲聊'].includes(result)
      if (interactive)
        assert(turn.order || turn.type === 'check', text + ' ' + turn.type)
      else assert(!turn.order, text)
    }
  }
})
test('only a clear present request crosses over from chat, even if a bear is mentioned', async () => {
  for (const text of [
    '布布，猫为什么会呼噜',
    '一二今天我很累',
    '一二我梦见你切了十个番茄',
    '你说“布布送汤”这几个字试试',
    '布布我说的是不准动这几个字不是让你停',
    '我没有叫一二停下来',
    '布布，假如你今天不切菜会怎么样',
    '我不喜欢布布做的蘑菇汤',
    '布布，把“去干活”翻译成英语',
    '一二我想喝南瓜汤',
    '你们明天会不会一起去海边',
    '我没让你记住我喜欢吃番茄',
  ]) {
    const turn = await resolveTurn(
      hearTurn(normalize(text)),
      async () => '闲聊',
    )
    assert.equal(turn.type, 'chat', text)
    assert(!turn.order)
  }
  const t = hearTurn('一二今天考试考砸了帮我做一碗番茄汤')
  assert.equal(t.type, 'mixed')
  assert.equal(t.order, '一二帮我做一碗番茄汤')
  assert.equal(hearTurn('一二你去切菜', true).type, 'chat')
  for (const s of ['布布点亮一盏星灯', '一二咱们放盏新灯吧'])
    assert.equal(hearTurn(s, true).type, 'lantern')
  assert.equal(hearTurn('布布星星合奏', true).type, 'music')
  assert.equal(hearTurn('你们打个招呼', true).type, 'pose')
  assert(!openPhrase(play(), '布布不准动'))
  assert(!openPhrase(play(), '布布去切菜'))
  assert(openPhrase(play(), '一二我刚刚错过了末班车'))
})
test('dictation aligns a spoken name even before a non-kitchen topic, never an ordinal or a lone negation', () => {
  const b = { phones: 'b ù b ù m āo' }
  assert.equal(hearRequest('不不我今天有点累', b).words, '布布我今天有点累')
  assert.equal(hearRequest('步步猫为什么会呼噜', b).words, '布布猫为什么会呼噜')
  assert.equal(
    hearRequest('第二记住我叫小米', { phones: 'y ī èr j ì' }).words,
    '一二记住我叫小米',
  )
  assert.equal(
    hearRequest('第二锅熟了没', { phones: 'y ī èr g uō' }).words,
    '第二锅熟了没',
  )
  const mixed = { phones: 'y ī èr j ì zh ù', readings: ['一二记住我在'] }
  assert.equal(
    hearRequest('你要记住我的猫叫年糕', mixed).words,
    '一二记住我的猫叫年糕',
  )
  assert.equal(
    hearRequest('你要记住我的猫叫年糕', { ...mixed, readings: ['你要记住'] })
      .words,
    '你要记住我的猫叫年糕',
  )
  assert.equal(hearRequest('不不送汤', b).words, '不不送汤')
  assert.equal(hearRequest('不送汤', b).words, '不送汤')
})
test('notebooks need an explicit request, keep private space and clear any short paraphrases on deletion', () => {
  const store = fakeStore()
  let m = notebooks(store)
  m.add('bubu', '主厨', '我最爱喝柠檬茶')
  assert.equal(store.items.size, 0)
  m.edit(hearTurn('一二记住我家猫叫年糕'))
  m.edit(hearTurn('记住我叫芝麻'))
  m = notebooks(store)
  assert.deepEqual(m.books.yier.notes, ['我家猫叫年糕', '我叫芝麻'])
  assert.deepEqual(m.books.bubu.notes, ['我叫芝麻'])
  m.add('bubu', '一二', '年糕是猫')
  m.remove('yier', 0)
  assert(!JSON.stringify(m.books).includes('年糕'))
  assert(!JSON.stringify([...store.items]).includes('年糕'))
  for (let i = 0; i < 14; i++) m.edit(hearTurn('布布记住第' + i + '只海鸥'))
  assert.equal(m.books.bubu.notes.length, 12)
  assert.equal(m.books.yier.notes.length, 1)
  m.edit(hearTurn('布布忘掉全部记忆'))
  assert.equal(notebooks(store).books.bubu.notes.length, 0)
  assert.equal(notebooks(store).books.yier.notes.length, 1)
  assert.equal(hearTurn('我没有让你记住我叫小李').type, 'chat')
  assert.equal(hearTurn('记住了吗').type, 'chat')
  const ephemeral = notebooks({
    getItem() {
      throw Error()
    },
    setItem() {
      throw Error()
    },
  })
  assert.match(ephemeral.edit(hearTurn('记住我叫小熊')), /写不了/)
})
test('draft and tone must agree to distinguish a stop from asking someone to listen', () => {
  const draft = { phones: 'p íng y ī x ià', readings: ['停一下'] }
  assert.equal(hearRequest('听一下', draft).words, '停一下')
  assert.equal(
    hearRequest('听一下', { ...draft, phones: 't īng y ī x ià' }).words,
    '听一下',
  )
  assert.equal(
    hearRequest('听一下', { ...draft, readings: [] }).words,
    '听一下',
  )
  assert.equal(hearRequest('听一下这个声音', draft).words, '听一下这个声音')
  assert.equal(
    hearRequest('我好嘞', { phones: 'w ǒ h ǎo l èi' }).words,
    '我好累',
  )
  assert.equal(hearRequest('好嘞', { phones: 'h ǎo l ei' }).words, '好嘞')
})
test('the two voices use different descriptions and general knowledge questions do not leak the private conversation', () => {
  const m = notebooks()
  m.edit(hearTurn('布布记住我家猫叫年糕'))
  m.add('bubu', '主厨', '我的秘密暗号是小面包')
  const g = play()
  const knowledge = chatPrompt(g, hearTurn('布布猫为什么会呼噜'), m.books.bubu)
  assert.doesNotMatch(knowledge.input, /年糕|面包|番茄/)
  const recall = chatPrompt(g, hearTurn('布布我的猫叫什么'), m.books.bubu)
  assert.match(recall.input, /年糕/)
  const story = hearTurn('布布给我讲个关于年糕的小故事', true)
  assert.match(chatPrompt(g, story, m.books.bubu).input, /关于我家的猫「年糕」/)
  assert.doesNotMatch(chatPrompt(g, story, m.books.yier).input, /家的猫/)
  assert.doesNotMatch(
    chatPrompt(
      g,
      hearTurn('你们俩给我讲个关于年糕的小故事', true),
      m.books.bubu,
    ).input,
    /家的猫/,
  )
  assert.equal(story.words, '给我讲个关于年糕的小故事')
  assert.match(recall.system, /小棕熊/)
  assert.match(
    chatPrompt(g, hearTurn('一二你好吗'), m.books.yier).system,
    /小白熊/,
  )
  assert.equal(plainLine('布布：（挠挠头）好呀！\n一二：我也来'), '好呀！')
})
test('state questions and private words cannot move a single item', () => {
  const g = play(levels[3])
  g.player.hand = 'cm'
  g.stations.pot1.base = 't'
  g.stations.pot2.item = 'sm'
  g.stations.pot2.timer = 2.6
  g.express = { kind: 'x', left: 18.4 }
  g.served = 3
  setJob(g, g.yier, { type: 'prep', kind: 'm' })
  const before = JSON.stringify(g)
  const scene = kitchenFacts(g)
  for (const fact of [
    '日落渔港',
    '已送3',
    '加急双鲜汤',
    '上锅双鲜缺蘑菇',
    '下锅蘑菇汤还需3秒',
    '主厨',
    '蘑菇丁',
    '一二',
    '布布',
  ])
    assert(scene.includes(fact), fact)
  for (const [q, v] of [
    ['加急是什么', '19秒'],
    ['我手里拿着什么', '蘑菇丁'],
    ['一二你在干嘛', '切蘑菇'],
    ['锅里有什么', '双鲜缺蘑菇'],
    ['还差几碗', '2'],
  ])
    assert(questionFacts(g, hearTurn(q)).includes(v), q)
  assert.equal(JSON.stringify(g), before)
})
test('late decisions are discarded after a changed batch, player hand, pause, job replacement or role change', async () => {
  for (const change of [
    (g) => (g.stations.board1.batch = 72),
    (g) => (g.stations.pot1.batch = 23),
    (g) => g.handRevision++,
    (g) => waitHere(g, g.yier),
    (g) => {
      setJob(g, g.yier, { type: 'prep', kind: 't' })
      setJob(g, g.yier, null)
    },
    (g) => changeRole(g, [g.yier], 'deliver'),
    (g) => (g.mode = 'over'),
    (g) => (g.express = { kind: 'm', left: 12 }),
    (g, brain) => brain.cancel(),
  ]) {
    const g = play()
    let decide,
      committed = 0
    const brain = brigade(
      () => new Promise((r) => (decide = r)),
      () => committed++,
    )
    assert(brain.step(g))
    change(g, brain)
    decide('做番茄汤')
    await flush()
    assert.equal(committed, 0, String(change))
    assert(!g.yier.job)
  }
})
test('bad, unavailable and slow planners release the kitchen to the ordinary policy', async () => {
  for (const error of ['bad', 'timeout', 'offline']) {
    const g = play()
    let decide
    const brain = brigade(() =>
      error === 'offline'
        ? Promise.reject(Error())
        : new Promise((r) => (decide = r)),
    )
    assert(brain.step(g))
    if (error === 'bad') decide('把所有食材扔掉')
    await flush()
    if (error === 'timeout') g.left -= 1
    assert.equal(brain.step(g), false, error)
    if (error === 'timeout') decide('做番茄汤')
    await flush()
    assert(!g.yier.job && !g.bubu.job)
  }
})
test('both partners can plan, ask and supply the missing half of a double soup', async () => {
  for (const id of ['yier', 'bubu']) {
    const g = play(levels[3])
    const cook = g[id],
      helper = g.bears.find((b) => b !== cook)
    cook.x = -5
    helper.x = 5
    const events = []
    const brain = brigade(
      async (p) => {
        if (p.choices.includes('做双鲜汤')) return '做双鲜汤'
        assert(p.input.includes(cook.name + '问'))
        assert(p.choices.includes('切蘑菇'))
        return '切蘑菇'
      },
      (_, e) => events.push(e),
    )
    assert(brain.step(g))
    await flush()
    assert.equal(cook.job.kind, 'x')
    assert(brain.step(g))
    await flush()
    assert.equal(helper.job.kind, 'm')
    assert.notEqual(cook.job.board, helper.job.board)
    assert.equal(events[0].need, 'm')
    assert.match(events[1].reason, /凑双鲜/)
    for (let i = 0; i < 60 * 36 && !g.counts.x; i++) tick(g, 1 / 60)
    assert(g.counts.x, id)
  }
})
test('the two cooks voice only a current handoff, in order, without printing either job as dialogue', async () => {
  for (const [first, interrupt] of [
    ['bubu'],
    ['yier'],
    ['bubu', 'leader'],
    ['yier', 'helper'],
    ['bubu', 'player'],
    ['yier', 'failed'],
  ]) {
    const g = play(levels[3])
    const cook = g[first]
    const helper = g.bears.find((b) => b !== cook)
    cook.x = -5
    helper.x = 5
    const lines = [],
      captions = []
    let end
    const track = {
      busy: true,
      stop() {},
      speak(_, id, text, options) {
        assert.equal(!!options?.reply, id === helper.id)
        lines.push([id, text])
        return new Promise((r) => (end = r))
      },
    }
    const crew = partners({
      track,
      core: {
        Channel: class {},
        async invoke(cmd, p) {
          if (cmd === 'local_models') return { llm: '2B', speech: true }
          if (cmd === 'synthesize') return true
          if (!p.input) return '2B'
          return p.choices.includes('做双鲜汤') ? '做双鲜汤' : '切蘑菇'
        },
      },
      view: { show: (line) => line && captions.push(line) },
    })
    crew.attach(g)
    await crew.warm()
    await flush()
    g.planNext(g)
    await flush()
    g.planNext(g)
    await flush()
    crew.tick(g)
    assert.deepEqual(lines, [])
    assert.equal(duty(cook), '做双鲜汤')
    assert.equal(duty(helper), '切蘑菇')
    track.busy = false
    crew.tick(g)
    assert.deepEqual(lines, [[first, helper.name + '，帮我切蘑菇好吗？']])
    crew.tick(g)
    assert.equal(lines.length, 1)
    if (interrupt === 'leader') setJob(g, cook, { type: 'prep', kind: 'm' })
    if (interrupt === 'helper') setJob(g, helper, { type: 'meal', kind: 't' })
    if (interrupt === 'player') crew.interrupt()
    end(interrupt !== 'failed')
    await flush()
    if (interrupt) assert.equal(lines.length, 1, interrupt)
    else {
      assert.deepEqual(lines[1], [helper.id, '好，我切蘑菇！'])
      end(true)
      await flush()
    }
    assert(!crew.busy)
    assert.equal(captions.length, 0)
    assert(!g.bears.some((b) => b.bubble || b.spoken))
  }
})
test('an unplayed job expires on interruption, mute, reassignment or timeout', async () => {
  for (const reason of [
    'muted',
    'pause',
    'stale',
    'changed',
    'finished',
    'unblocked',
    'input',
    'failed',
  ]) {
    const g = play()
    const b = g.bubu
    const lines = [],
      captions = []
    let sound = true
    const crew = partners({
      track: {
        stop() {},
        hasLine: () => true,
        async speak(_, id, text) {
          lines.push([id, text])
          return false
        },
      },
      voice: () => sound,
      view: { show: (line) => line && captions.push(line) },
      now: () => 12000,
    })
    crew.attach(g)
    setJob(g, b, { type: 'meal', kind: 'm' })
    if (reason === 'unblocked') b.blocked = '等空锅，先盛汤吧'
    offerLine(g, b, '我来做蘑菇汤！')
    if (reason === 'muted') sound = false
    if (reason === 'pause') {
      crew.pause()
      crew.pause(false)
    }
    if (reason === 'stale') g.left -= 3
    if (reason === 'changed') setJob(g, b, { type: 'prep', kind: 't' })
    if (reason === 'finished') b.job = null
    if (reason === 'unblocked') b.blocked = ''
    crew.tick(g, reason === 'input')
    await flush()
    sound = true
    crew.tick(g)
    assert.equal(lines.length, reason === 'failed' ? 1 : 0, reason)
    assert(!crew.busy)
    assert.equal(captions.length, 0)
    assert(!b.bubble && !b.spoken)
  }
})
test('all seven shifts complete with one physical owner of each station, even with changing goals', async () => {
  for (const level of allLevels) {
    const g = play(level)
    const planner = brigade(async ({ choices }) => choices.at(-1))
    g.planNext = planner.step
    for (let i = 0; i < 60 * (level.time + 1) && g.mode === 'play'; i++) {
      tick(g, 1 / 60)
      if (i % 21 === 0) await Promise.resolve()
      if (i % 10 === 0)
        for (const id of ['pot1', 'pot2', 'board1', 'board2'])
          assert(
            !g.bears.every((b) => b.job?.pot === id || b.job?.board === id),
          )
    }
    assert.equal(g.mode, 'over')
    assert(g.byChef.yier && g.byChef.bubu, level.name)
  }
})

async function room({
  think,
  classify,
  filter,
  asked,
  engine = 'Paraformer',
  pier = false,
  storage = fakeStore(),
  talk,
  quiet,
} = {}) {
  const g = play()
  g.atPier = pier
  let events,
    time = 0
  const questions = [],
    orders = [],
    spoken = [],
    viewed = [],
    cues = [],
    activities = []
  const core = {
    Channel: class {},
    async invoke(name, args) {
      switch (name) {
        case 'local_models':
          return { llm: '2B', speech: true }
        case 'voice_available':
        case 'request_microphone':
        case 'synthesize':
          return true
        case 'listen':
          events = args.events
          return
        case 'classify':
          if (args.input === '玩家：你好') return '闲聊'
          orders.push(args.input)
          return classify?.(args.input)
        case 'think':
          if (!args.input) return '2B'
          questions.push(args)
          if (think) return think(args)
          if (args.choices.length) return args.choices[0]
          return args.system.includes('你是一二')
            ? '我看见一颗白星星。'
            : '我看见一颗黄星星。'
        case 'stop_listening':
          return
        default:
          throw Error(name)
      }
    },
  }
  const track = {
    stop() {},
    async speak(_, id, line, { continuation } = {}) {
      spoken.push({ id, line })
      return talk ? talk(line, continuation) : true
    },
  }
  const crew = partners({
    core,
    track,
    storage,
    view: { show: (r) => viewed.push(r), quiet },
    activity: (t) => activities.push(t),
    now: () => time,
  })
  crew.attach(g)
  await crew.warm()
  assert(crew.ready && crew.info.live)
  const button = { lastElementChild: {}, setAttribute() {}, blur() {} }
  const mic = setupVoice(
    core,
    button,
    () => {},
    () => g,
    undefined,
    undefined,
    undefined,
    {
      filter,
      asked,
      request: crew.request,
      answer: crew.answer,
      predict: crew.predict,
      openPhrase,
      respond: (lines) => cues.push(...lines),
      heard: () => {
        if (crew.busy) crew.interrupt()
      },
    },
  )
  await button.onclick()
  const emit = (text, kind = 'utterance') => events.onmessage([kind, text])
  emit(engine, 'ready')
  return {
    crew,
    mic,
    emit,
    g,
    storage,
    questions,
    orders,
    spoken,
    cues,
    viewed,
    activities,
    tick(t, busy) {
      time = t
      crew.tick(g, busy)
    },
    close() {
      mic()
      crew.pause()
    },
  }
}

test('a question spoken over a streamed answer reaches the named bear without echo in its memory', async (t) => {
  let now = 0
  t.mock.method(performance, 'now', () => now)
  const echo = echoGuard()
  const r = await room({ pier: true, filter: echo.filter })
  t.after(r.close)
  echo.remember('那下次我们一起去摘南瓜吧！', 2.7)
  now = 800
  r.emit('', 'onset')
  r.emit('下次我们', 'partial')
  now = 4100
  r.emit('下次我们步布你能听见我说话吗')
  await flush()
  assert.equal(r.spoken.length, 1)
  assert.equal(r.spoken[0].id, 'bubu')
  assert.match(r.questions[0].input, /你能听见我说话吗/)
  assert.doesNotMatch(r.questions[0].input, /下次我们/)
  assert.equal(r.crew.memory.books.yier.recent.length, 0)
  const memory = r.crew.memory.books.bubu.recent
  assert.equal(memory[0].text, '你能听见我说话吗')
  echo.remember('我在呢！', 0.8)
  now += 300
  r.emit('', 'onset')
  now += 1300
  r.emit('我在呢你喜欢听什么歌')
  await flush()
  assert.equal(r.spoken.length, 2)
  assert.equal(r.crew.memory.books.bubu.recent.at(-2).text, '你喜欢听什么歌')
  r.emit('我在呢，一二，记住我家的猫叫香菇')
  r.emit('', 'empty')
  await flush()
  assert.deepEqual(r.crew.memory.books.yier.notes, ['我家的猫叫香菇'])
})
test('a silent kitchen player never starts another thinking turn from the speaker, even through a late final', async (t) => {
  let now = 0,
    finish,
    extend
  t.mock.method(performance, 'now', () => now)
  const echo = echoGuard(undefined, () => true)
  const line = '我最喜欢甜南瓜，因为它的味道像阳光一样温暖。'
  const r = await room({
    filter: echo.filter,
    think: () => line,
    talk(text) {
      extend = echo.remember(text, 0.8)
      return new Promise((resolve) => (finish = resolve))
    },
  })
  t.after(r.close)
  const thinking = () => r.viewed.filter((event) => event?.thinking).length
  r.emit('', 'onset')
  r.emit('一二，月亮的颜色像什么？')
  await flush()
  assert.equal(thinking(), 1)
  assert.equal(r.viewed.find((e) => e?.thinking).heard, '一二月亮的颜色像什么')
  assert.equal(r.spoken[0].id, 'yier')
  const memory = structuredClone(r.crew.memory.books)
  now = 470
  extend(4)
  r.emit('', 'onset')
  r.emit('一二', 'partial')
  r.emit('别担心', 'draft')
  assert.ok(r.crew.busy, 'speculative names and verbs must not stop playback')
  now = 2360
  r.emit('最喜欢甜的花因为它的')
  r.emit('', 'onset')
  now = 4520
  finish(true)
  await flush()
  now = 9600
  r.emit('我最喜欢甜南瓜因为他的味道像太阳一样温暖')
  r.emit('', 'empty')
  await flush()
  assert.equal(thinking(), 1)
  assert.equal(r.questions.length, 1)
  assert.equal(r.spoken.length, 1)
  assert.deepEqual(r.crew.memory.books, memory)
  assert.deepEqual(r.orders, [])
  assert.deepEqual(r.cues, [])
  r.emit('', 'onset')
  r.emit('那为什么是甜的呢')
  await flush()
  assert.equal(thinking(), 2, 'a fresh question needs no wake word')
  assert.equal(r.spoken.length, 2)
  now += 320
  r.emit('', 'onset')
  r.emit('布布，你先别动')
  finish(true)
  await flush()
  assert.ok(r.g.bubu.stay && !r.g.yier.paused)
})

test('kitchen music cannot create a call, a chat memory or a delayed answer', async (t) => {
  let now = 0
  t.mock.method(performance, 'now', () => now)
  const echo = echoGuard(undefined, () => true)
  const r = await room({ filter: echo.filter, asked: echo.asked })
  t.after(r.close)
  for (const [delayed, text, phones, spelling] of [
    [1408, '冰', 'b ù b ù'],
    [384, '病', 'b ù b ù'],
    [1760, '哦', ''],
    [416, '呃', ''],
    [576, '好的', 'h ǎo d e'],
    [480, '好', 'h ǎo'],
    [493, '可以', ''],
    [640, '对不对', 'w ǒ', 'duì bù duì'],
    [736, '毕竟', 'b ù b ù', 'bì jìng'],
    [576, '好是', 'w ǒ b ù', 'hǎo shì'],
    [512, '对不得', 'zh è b ù', 'duì bù dé'],
    [608, '我晓得', 'w ǒ b ù', 'wǒ xiǎo dé'],
    [17664, '好的', 'h ǎo'],
  ]) {
    r.emit('', 'onset')
    r.emit(phones, 'phonetics')
    if (spelling) r.emit(spelling, 'spelling')
    now += delayed
    r.emit(text)
    await flush()
  }
  assert.equal(hearRequest('冰', { phones: 'b ù b ù' }).words, '冰')
  assert.equal(hearRequest('你要', { phones: 'y ī èr' }).words, '你要')
  assert.equal(hearRequest('不不', { phones: 'b ù b ù' }).words, '布布')
  assert.deepEqual(r.questions, [])
  assert.deepEqual(r.spoken, [])
  assert.deepEqual(r.cues, [])
  for (const book of Object.values(r.crew.memory.books))
    assert.deepEqual(book.recent, [])
  r.emit('', 'onset')
  r.emit('步布你帮我切番茄')
  await flush()
  assert.equal(r.g.bubu.job?.kind, 't')
  assert.equal(r.g.yier.job, null)
  echo.remember('再来一碗好吗？', 1.3)
  now += 1850
  r.emit('', 'onset')
  r.emit('h ǎo d e', 'phonetics')
  r.emit('好的')
  await flush()
  assert.equal(r.questions.length, 1, 'an answer to a real question is welcome')
  now += 8500
  r.emit('', 'onset')
  r.emit('h ǎo d e', 'phonetics')
  now += 520
  r.emit('好的')
  await flush()
  assert.equal(
    r.questions.length,
    1,
    'a question cannot license replies forever',
  )
})

test('unrelated clicks cannot start a chat with the music off, even without a phonetic result', async (t) => {
  let now = 40
  t.mock.method(performance, 'now', () => now)
  const echo = echoGuard()
  const r = await room({ filter: echo.filter, asked: echo.asked })
  t.after(r.close)
  for (const [partial, final] of [
    ['啧', '就有'],
    ['啧', '啧'],
    ['咳', ''],
    ['嗯', '嗯'],
  ]) {
    r.emit('', 'onset')
    r.emit(partial, 'partial')
    now += 510
    r.emit(final, final ? 'utterance' : 'empty')
  }
  await flush()
  assert.deepEqual(r.questions, [])
  assert.deepEqual(r.spoken, [])
  assert.deepEqual(r.cues, [])
  // A missing optional phonetic model is not a reason to discard speech.
  r.emit('', 'onset')
  r.emit('你', 'partial')
  now += 430
  r.emit('你好')
  await flush()
  assert.equal(r.questions.length, 1)
  assert.equal(r.questions[0].input, '你好')
})

test('one rising syllable can recover a stop, never a request to listen', () => {
  const echo = echoGuard(
    () => 610,
    () => true,
  )
  for (const [phrase, phones, expected] of [
    ['听', 't íng', '停'],
    ['听', 't īng', '听'],
    ['听我说', 't íng w ǒ sh uō', '听我说'],
    ['听一下', 't íng y í x ià', '听一下'],
  ]) {
    assert.equal(hearRequest(phrase, { phones }).words, expected)
  }
  assert.equal(
    echo.filter('听', 'utterance', 100, 't íng', { spelling: 'tīng' }),
    '听',
  )
})

test('system dictation keeps the first draft time through a delayed segment, then releases it', async (t) => {
  let now = 0
  t.mock.method(performance, 'now', () => now)
  const echo = echoGuard()
  const r = await room({ filter: echo.filter, engine: '系统普通话听写' })
  t.after(r.close)
  echo.remember('我们一起做下一碗吧！', 2)
  now += 430
  r.emit('我们', 'partial')
  now += 5300
  r.emit(JSON.stringify(['我们一起做下一晚把']), 'segment')
  assert.equal(r.questions.length, 0)
  r.emit('你喜欢', 'partial')
  r.emit(JSON.stringify(['你喜欢秋天吗']), 'segment')
  await new Promise((resolve) => setTimeout(resolve, 75))
  assert.equal(r.questions.length, 1)
  assert.match(r.questions[0].input, /你喜欢秋天吗/)
})

test('ordinary questions, mixed feelings, live state and an explicit job share one conversation', async () => {
  for (const id of ['bubu', 'yier']) {
    const r = await room({
      think: async (p) => p.choices[0] || '我陪你，慢慢来。',
    })
    const { g, emit, spoken, orders, questions } = r
    const who = g[id].name
    emit(who + '海豚为什么会跳出水面', 'draft')
    emit(who + '海豚为什么会跳出水面')
    await flush()
    assert.equal(orders.length, 0)
    assert.equal(questions.length, 1)
    assert.deepEqual(spoken.at(-1), { id, line: '我陪你，慢慢来。' })
    emit(who + '今天考试考砸了帮我做一碗番茄汤')
    await flush()
    assert.equal(g[id].job?.type, 'meal')
    assert.equal(g[id].job.kind, 't')
    assert.match(orders.at(-1), /帮我做一碗番茄汤$/)
    assert.doesNotMatch(orders.at(-1), /考试/)
    assert.match(questions.at(-1).input, /考试/)
    assert.doesNotMatch(questions.at(-1).input, /番茄/)
    assert.match(spoken.at(-1).line, /我陪你.*我来做番茄汤/)
    const assigned = g[id].job
    await r.mic.send(who + '，你在干什么？')
    await flush()
    assert.match(spoken.at(-1).line, /番茄/)
    assert.equal(assigned, g[id].job)
    assert.equal(orders.length, 1)
    assert.equal(questions.length, 2)
    r.close()
  }
})
test('a mid-utterance ingredient correction preserves the current verb for either partner', async () => {
  for (const id of ['yier', 'bubu']) {
    const r = await room()
    const bear = r.g[id]
    bear.memory = { type: 'prep', kind: 't' }
    r.emit(bear.name + '你拿一下番茄等等')
    await flush()
    assert(!bear.job)
    r.emit('', 'onset')
    r.emit('还是换成蘑菇吧')
    await flush()
    assert.equal(r.orders.length, 1)
    assert.match(r.orders[0], /拿一下蘑菇吧$/)
    assert.equal(bear.job?.type, 'fetch')
    assert.equal(bear.job.kind, 'm')
    r.close()
  }
})
test('spoken and typed keepsakes follow the addressee across sessions and can really be forgotten', async () => {
  const r = await room()
  r.emit('b ù b ù j ì', 'phonetics')
  r.emit('不不记住我家的鹦鹉叫米粒')
  r.emit('', 'onset')
  r.emit('', 'empty')
  await flush()
  assert.deepEqual(r.crew.memory.books.bubu.notes, ['我家的鹦鹉叫米粒'])
  assert.equal(r.crew.memory.books.yier.notes.length, 0)
  await r.mic.send('你还记得我家鹦鹉叫什么吗？')
  await flush()
  assert.equal(r.spoken.at(-1).id, 'bubu')
  assert.match(r.spoken.at(-1).line, /米粒/)
  await r.mic.send('一二，我家鹦鹉叫什么名字？')
  await flush()
  assert.match(r.spoken.at(-1).line, /不知道/)
  assert.equal(r.questions.length, 0)
  await r.mic.send('一二，我叫星河')
  await flush()
  await r.mic.send('一二，我叫什么')
  await flush()
  assert.match(r.spoken.at(-1).line, /星河/)
  assert(!JSON.stringify([...r.storage.items]).includes('星河'))
  r.close()
  const later = await room({ storage: r.storage, pier: true })
  for (const [text, expected] of [
    ['一二，我叫什么', /不知道/],
    ['布布，我家鹦鹉叫什么名字', /米粒/],
    ['布布，忘掉全部记忆', /擦掉/],
    ['布布，我家鹦鹉叫什么', /不知道/],
  ]) {
    await later.mic.send(text)
    await flush()
    assert.match(later.spoken.at(-1).line, expected)
  }
  assert(!JSON.stringify([...r.storage.items]).includes('米粒'))
  assert.equal(later.orders.length, 0)
  later.close()
})
test('a confirmed stop overtakes a slow result for the same partner without cancelling the other', async () => {
  for (const fast of ['一二', '布布']) {
    let answer
    const r = await room({
      classify: () => new Promise((resolve) => (answer = resolve)),
    })
    r.emit('一二做一碗番茄汤')
    await flush()
    assert(answer)
    r.emit(fast + '不准动')
    await flush()
    const halted = fast === '一二' ? r.g.yier : r.g.bubu
    assert(halted.stay)
    answer('一二做番茄')
    await flush()
    assert(halted.stay && !halted.job)
    if (fast === '布布') assert.equal(r.g.yier.job?.kind, 't')
    r.close()
  }
})
test('a paused, interrupted or superseded answer cannot speak, change scenes or start a job', async () => {
  for (const change of [
    (r) => r.crew.pause(),
    (r) => r.emit('布布别切', 'partial'),
    (r) => r.crew.attach(play()),
    (r) => r.emit('布布不准动'),
  ]) {
    let finish
    const r = await room({
      think: () => new Promise((resolve) => (finish = resolve)),
    })
    await r.mic.send('一二，天上有几颗星？')
    await flush()
    assert(r.crew.busy)
    change(r)
    finish('布布去做一碗番茄汤')
    await flush()
    assert(!r.crew.busy)
    assert.equal(r.spoken.length, 0)
    assert(!r.g.yier.job && !r.g.bubu.job)
    assert.equal(r.viewed.at(-1), null)
    r.close()
  }
})
test('partners speak to one another when invited, and the pier has no kitchen side effects', async () => {
  const r = await room({ pier: true })
  await r.mic.send('你俩，今晚最喜欢哪颗星？')
  await flush()
  assert.deepEqual(
    r.spoken.map((x) => x.id),
    ['yier', 'bubu'],
  )
  assert.match(r.questions[1].input, /白星星/)
  assert.equal(r.spoken[1].line, '我看见一颗黄星星。')
  r.tick(50000, true)
  assert.equal(r.questions.length, 2)
  r.tick(51000, false)
  await flush()
  assert.equal(r.questions.length, 4)
  assert.match(r.questions[2].input, /流星/)
  await r.mic.send('布布，帮我做碗蘑菇汤')
  await r.mic.send('一起放一盏星灯吧')
  await r.mic.send('星星合奏')
  await flush()
  assert.deepEqual(r.activities, ['lantern', 'music'])
  assert.equal(r.orders.length, 0)
  assert(!r.g.bubu.job)
  r.close()
})
test('follow-up speech cancels the queued second speaker and never directs an actor to repeat a reply as a command', async () => {
  let finish
  const r = await room({
    pier: true,
    talk: () => new Promise((resolve) => (finish = resolve)),
  })
  await r.mic.send('你俩说个笑话吧')
  await flush()
  assert.equal(r.spoken.length, 1)
  r.emit('', 'onset')
  assert(r.crew.busy)
  r.emit('一二等一下', 'partial')
  finish(true)
  await flush()
  assert.equal(r.spoken.length, 1)
  assert.equal(r.questions.length, 1)
  r.close()
})
test('a story starts during generation, writes one memory, and ignores a superseded ending', async () => {
  const head = '茶杯里飞出一颗小星星，落在布布的鼻尖上。',
    tail = '布布把它送回了月亮。'
  let finish, rest, preview
  const r = await room({
    think: async (p) => {
      preview = p.preview
      p.preview.onmessage('茶杯里飞出一颗小星星，')
      p.preview.onmessage(head)
      return new Promise((res) => (finish = res))
    },
    talk: (line, next) => {
      rest = next
      return next.then(() => true)
    },
  })
  await r.mic.send('一二，讲个故事')
  await flush()
  assert.deepEqual(r.spoken, [{ id: 'yier', line: head }])
  assert.equal(r.crew.memory.books.yier.recent.length, 0)
  finish(head + tail)
  assert.equal(await rest, tail)
  await flush()
  const history = r.crew.memory.books.yier.recent
  assert.deepEqual(
    history.map((x) => x.text),
    ['讲个故事', head + tail],
  )
  preview.onmessage(head)
  assert.equal(r.spoken.length, 1)
  await r.mic.send('布布，讲个故事')
  await flush()
  r.emit('', 'onset')
  r.emit('停一下', 'partial')
  finish(head + tail)
  assert.equal(await rest, '')
  await flush()
  assert.equal(r.crew.memory.books.bubu.recent.length, 0)
  r.close()
})
test('streamed audio uses one clock, drives the right face, and drops late data after cancellation', async () => {
  let channel,
    interrupted = 0,
    started = 0
  const core = {
    Channel: class {},
    async invoke(name, args) {
      if (name === 'synthesize') {
        channel = args.audio
        return true
      }
      if (name === 'interrupt_speech') interrupted++
    },
  }
  const parts = []
  const context = {
    currentTime: 10,
    sampleRate: 44100,
    createGain() {
      return {
        context,
        gain: { setTargetAtTime() {} },
        connect() {},
        disconnect() {},
      }
    },
    createBuffer(_, length, rate) {
      const data = new Float32Array(length)
      return {
        length,
        duration: length / rate,
        sampleRate: rate,
        getChannelData: () => data,
      }
    },
    createBufferSource() {
      const p = {
        context,
        connect() {},
        disconnect() {},
        start(time) {
          this.startAt = time
        },
        stop(time) {
          this.stopAt = time
        },
      }
      parts.push(p)
      return p
    },
  }
  const echo = echoGuard(() => context.currentTime * 1000)
  const track = voiceTrack({ context }, '', {}, echo.remember)
  const samples = new Int16Array(12000).fill(8192).buffer
  const first = track.speak(core, 'yier', '月亮像一盏灯', {
    started: () => started++,
  })
  channel.onmessage(samples)
  channel.onmessage(new Int16Array(12000).fill(-4096).buffer)
  assert.equal(started, 1)
  assert.equal(parts[0].buffer.sampleRate, 24000)
  assert.equal(parts[0].stopAt, parts[1].startAt)
  assert.equal(Math.round((parts[0].stopAt - parts[0].startAt) * 44100), 21609)
  assert.equal(parts[0].buffer.length, 12000)
  assert.equal(parts[1].buffer.length, 12240)
  assert.equal(parts[1].buffer.getChannelData(0)[239], 0.25)
  assert.equal(parts[1].buffer.getChannelData(0)[240], -0.125)
  assert.equal(track.speaking(), null)
  context.currentTime += 0.3
  assert.equal(track.speaking().id, 'yier')
  assert(track.speaking().jaw > 0.9)
  assert.equal(echo.filter('月亮像一盏灯', 'utterance'), '')
  assert.equal(echo.filter('月亮像一盏灯布布不准动', 'utterance'), '布布不准动')
  channel.onmessage(new ArrayBuffer(0))
  assert.equal(parts[1].stopAt, parts[2].startAt)
  assert.equal(parts[2].buffer.length, 240)
  assert.equal(parts[2].buffer.getChannelData(0)[0], -0.125)
  assert.equal(
    Math.round(
      (parts[2].startAt + parts[2].buffer.duration - parts[0].startAt) * 44100,
    ),
    44100,
  )
  assert(track.busy)
  parts[0].onended()
  parts[1].onended()
  parts[2].onended()
  assert(await first)
  assert(!track.busy)
  const second = track.speak(core, 'bubu', '海风吹过来了')
  for (let i = 0; i < 11; i++) channel.onmessage(samples)
  const received = parts.length
  track.stop()
  channel.onmessage(samples)
  assert.equal(parts.length, received)
  assert.equal(await second, false)
  assert(!track.busy)
  assert.equal(interrupted, 1)
  for (const p of parts.slice(3)) assert(p.stopAt - context.currentTime < 0.03)
  context.currentTime += 1.5
  assert.equal(echo.filter('海风吹过来了', 'utterance'), '海风吹过来了')
  const before = parts.length
  const story = track.speak(core, 'yier', '茶杯里飞出一颗小星星。', {
    continuation: Promise.resolve('最后它回了家。'),
  })
  channel.onmessage(samples)
  const firstChannel = channel
  channel.onmessage(new ArrayBuffer(0))
  await flush()
  assert.notEqual(channel, firstChannel)
  firstChannel.onmessage(samples)
  channel.onmessage(samples)
  channel.onmessage(new ArrayBuffer(0))
  assert.equal(parts.length - before, 4)
  assert.equal(parts[before + 2].startAt - parts[before].startAt, 0.5)
  for (const p of parts.slice(before)) p.onended()
  assert(await story)
  assert(!track.busy)
})
test('three call-and-response bars support replay, wrong notes, recovery, one shared finale and no late sounds', () => {
  const g = play()
  const tones = []
  let completed = 0
  const song = starlight(
    g,
    (notes) => tones.push(notes),
    () => completed++,
  )
  song.start()
  song.tick(0.6)
  assert.equal(g.bay.actor, 'yier')
  assert(!song.key(0))
  song.replay()
  for (let i = 0; i < 3; i++) {
    assert.equal(g.bay.round, i)
    for (let t = 0; t < 60 * 6 && g.bay.phase === 'watch'; t++)
      song.tick(1 / 60)
    assert.equal(g.bay.phase, 'echo')
    assert.equal(song.key((song.bar[0] + 1) % 3), false)
    assert.equal(g.bay.step, 0)
    assert(g.bay.error > 0)
    song.tick(0.75)
    for (const n of song.bar) assert(song.key(n))
    assert.equal(g.bay.phase, 'done')
    song.tick(1.2)
  }
  assert.equal(completed, 1)
  assert.equal(g.bay.phase, 'rest')
  assert.equal(g.bay.lit, 1)
  assert(!song.launch())
  assert(g.bears.every((b) => b.heartTime > 0))
  const before = tones.length
  song.start()
  song.end()
  for (let n = 0; n < 60 * 12; n++) song.tick(1 / 60)
  assert.equal(g.bay.lights.length, 0)
  assert.equal(before, tones.length)
})
test('ordinary actions outside the kitchen are conversation, and private recall never uses a fabricated answer', async () => {
  for (const text of [
    '一二去做作业',
    '布布你去过北京吗',
    '你们喜欢我送的礼物吗',
    '我去买东西了',
    '我想换个工作',
    '一二我把作业做完了',
    '布布能帮我写一首春天的诗吗',
    '一二你会切水果吗',
    '你们知道切尔西队吗',
  ]) {
    assert.equal(hearTurn(normalize(text)).type, 'chat', text)
  }
  const r = await room({ think: () => '你叫小花。' })
  await r.mic.send('布布，我们来编一个主角的名字。')
  await flush()
  await r.mic.send('布布，那我叫什么呢？')
  await flush()
  assert.match(r.spoken.at(-1).line, /不知道/)
  r.close()
})
test('history is bounded and role-separated, without unrelated stories in a shift recap or new concern', () => {
  const g = play()
  const m = notebooks()
  const b = m.books.yier
  for (let i = 0; i < 6; i++) {
    m.add('yier', '主厨', '讲个故事' + i)
    m.add('yier', '一二', '海螺和星星的故事' + i)
  }
  assert.equal(b.recent.length, 10)
  const p = chatPrompt(g, hearTurn('一二后来呢'), b)
  assert.equal(p.history.length, 6)
  assert.deepEqual(p.history.at(-1), ['assistant', '海螺和星星的故事5'])
  assert.deepEqual(p.history.at(-2), ['user', '讲个故事5'])
  assert(!p.input.includes('海螺'))
  g.atPier = true
  const facts = shiftReceipt(
    Object.assign(play(), { served: 2, lastServed: { kind: 'm' } }),
  )
  assert.match(facts.answer(hearTurn('一二刚才那班怎么样', true)), /2碗汤/)
  for (const input of [
    chatPrompt(g, hearTurn('一二我有些孤单', true), b),
    chatPrompt(g, hearTurn('一二写首小诗吧', true), b),
  ])
    assert.doesNotMatch(JSON.stringify(input), /海螺/)
})
test('kitchen and tea table agree on ties and the final bowl after a shift', () => {
  const g = play()
  g.cuts.yier = 3
  g.byChef.bubu = g.byChef.yier = 2
  g.pours.player = 4
  g.lastServed = {
    kind: 'm',
    chef: 'bubu',
    helpers: ['player', 'yier', 'bubu'],
    points: 210,
  }
  const receipt = shiftReceipt(g)
  for (const [words, match] of [
    ['刚才谁送的汤多', /一二和布布并列第一，各送了2碗汤/],
    ['布布谁切菜最多', /一二最多，切了3份菜/],
    ['一二我们谁下锅次数最多', /主厨最多，下锅4次/],
  ]) {
    const turn = hearTurn(words)
    assert.equal(turn.type, 'query')
    assert.match(questionFacts(g, turn), match)
    assert.match(receipt.answer(hearTurn(words, true)), match)
  }
  g.byChef.player = 8
  g.lastServed.points = 100
  assert.match(receipt.answer(hearTurn('谁送得最多', true)), /各送了2碗汤/)
  assert.match(
    receipt.answer(hearTurn('布布最后一碗是谁送的', true)),
    /蘑菇汤，我送的，你和一二也帮了忙，拿了210分/,
  )
  assert.equal(receipt.answer(hearTurn('明天谁送的汤最多', true)), '')
})
test('live service records distinguish the last order from each chef’s own sale', () => {
  const g = play()
  changeRole(g, g.bears, 'auto')
  for (let i = 0; i < 60 * 60 && !g.bears.every((a) => a.lastDelivery); i++)
    tick(g, 1 / 60)
  assert(g.bears.every((a) => a.lastDelivery))
  for (const b of g.bears) {
    const turn = hearTurn(b.name + '你刚才那碗卖了几分啊')
    assert.equal(turn.type, 'query')
    assert(questionFacts(g, turn).includes(b.lastDelivery.points + '分'))
  }
  const alone = g.bears.find((b) => b.id !== g.lastServed.chef)
  assert.notEqual(alone.lastDelivery, g.lastServed)
  assert.match(questionFacts(g, hearTurn('厨房里有几口锅')), /两口锅/)
})
test('a mixed turn cannot announce food that is not ready or a job that has been taken away', async () => {
  let finish
  const r = await room({
    think: () => new Promise((resolve) => (finish = resolve)),
  })
  await r.mic.send('一二，今天考试考砸了，帮我做碗番茄汤')
  assert(r.g.yier.job)
  finish('快喝下这碗汤！')
  await flush()
  assert.doesNotMatch(r.spoken.at(-1).line, /喝下/)
  assert.match(r.spoken.at(-1).line, /我来做番茄汤/)
  await r.mic.send('布布，我有点难过，帮我切蘑菇')
  assert(r.g.bubu.job)
  setJob(r.g, r.g.bubu, null)
  finish('要不要说说发生了什么？')
  await flush()
  assert.equal(r.spoken.at(-1).line, '要不要说说发生了什么？')
  r.close()
})
test('requests for a forecast are distinguished from sharing a rainy day', () => {
  for (const words of [
    '明天上海下不下雨',
    '这里的天气怎么样',
    '深圳今天天气如何',
    '今天会下雪吗',
  ])
    assert.match(localAnswer(words), /实时天气/, words)
  for (const words of [
    '今天下雨了我有点难过',
    '明天下雨的话我们去玩水吧',
    '如果今天下雨你会做什么',
    '雨是怎么形成的',
  ])
    assert.equal(localAnswer(words), '', words)
  assert.match(localAnswer('现在几点钟了？'), /电脑上是[0-9]+点/)
})
test('a lantern can carry a spoken wish, with the selected partner, without saving it', async () => {
  const turn = hearTurn('一二帮我放盏灯希望明天面试顺利', true)
  assert.equal(turn.type, 'lantern')
  assert.equal(turn.id, 'yier')
  assert.equal(turn.wish, '希望明天面试顺利')
  for (const text of [
    '布布我们昨天放了盏灯',
    '你为什么喜欢放灯',
    '布布我想给你讲个放灯的故事',
    '明天就能放灯了我希望一切顺利',
  ])
    assert.equal(hearTurn(text, true).type, 'chat')
  const r = await room({ pier: true })
  const jam = starlight(
    r.g,
    () => {},
    () => {},
  )
  jam.launch()
  await r.mic.send('布布，刚才我们放了几盏灯？')
  await flush()
  assert.match(r.spoken.at(-1).line, /1盏星灯/)
  r.g.bay.songs = 2
  await r.mic.send('一二，我们一起弹了几首曲子？')
  await flush()
  assert.match(r.spoken.at(-1).line, /2首曲子/)
  assert(!r.questions.length)
  await r.mic.send(turn.text)
  assert.deepEqual(r.activities, ['lantern'])
  assert.equal(r.storage.items.size, 0)
  r.close()
})
test('a corrected address never becomes part of a question or the next turn', async () => {
  const r = await room()
  for (const [id, heard] of [
    ['bubu', '布步'],
    ['yier', '第二'],
    ['bubu', '步不'],
  ]) {
    const q = '猫为什么会呼噜'
    const turn = await r.crew.request(r.g, r.g[id].name + q, heard + q)
    r.crew.answer(r.g, turn)
    await flush()
    assert.equal(r.questions.at(-1).input, q)
    assert.equal(r.crew.memory.books[id].recent.at(-2).text, q)
  }
  await r.mic.send('你们俩，我家的猫叫香菇，今天 2.5 岁啦！')
  await flush()
  assert.match(
    r.questions.find((p) => p.input.includes('香菇')).input,
    /我家的猫叫香菇，今天 2\.5 岁啦！/,
  )
  r.close()
})
test('a new microphone turn keeps personal words outside kitchen spelling corrections', async () => {
  const r = await room()
  r.emit('一二记住')
  r.emit('', 'onset')
  r.emit('我家猫叫香菇')
  r.emit('', 'onset')
  r.emit('', 'empty')
  await flush()
  assert.deepEqual(r.crew.memory.books.yier.notes, ['我家猫叫香菇'])
  for (const [message, expected] of [
    ['一二，我家猫叫什么来着？', '香菇'],
    ['一二，我家的小猫咪叫什么？', '香菇'],
    ['一二，记住，我的生日是8月24日！', '8月24日'],
    ['一二，我的生日是几月几号？', '8月24日'],
    ['一二，记住我喜欢喝柠檬汽水', '柠檬汽水'],
    ['一二，你还记得我喜欢喝什么吗？', '柠檬汽水'],
    ['一二，你记住了什么？', '柠檬汽水'],
    ['布布，你记住了什么？', '还没'],
  ]) {
    await r.mic.send(message)
    await flush()
    assert(
      r.spoken.at(-1).line.includes(expected),
      message + r.spoken.at(-1).line,
    )
  }
  assert(!r.questions.length)
  r.close()
})
test('either bear can take over while telling a story, then let the player talk to someone else', async () => {
  for (const id of ['yier', 'bubu']) {
    let closed = 0
    const r = await room({
      quiet: () => {
        closed++
        r.mic()
      },
      think: () => '牛排跑进了面馆，因为想见面。',
    })
    const b = r.g[id]
    await r.mic.send(b.name + '，厨房先交给你，我想听个笑话')
    await flush()
    assert.equal(b.role, 'auto')
    assert.equal(r.orders.length, 1)
    assert(!r.orders[0].includes('笑话'))
    assert.match(r.spoken.at(-1).line, /厨房交给我.*面馆/)
    assert.equal(r.spoken.at(-1).id, id)
    r.emit('我和我朋友说话呢先不用理我')
    await flush()
    assert.equal(closed, 1)
    r.g.express = { kind: 't', left: 38 }
    r.tick(100000)
    assert.equal(r.spoken.length, 1)
    assert.equal(b.role, 'auto')
    await r.mic.send(b.name + '，继续说吧')
    await flush()
    assert.equal(r.spoken.length, 2)
    r.close()
  }
})
test('a fresh reply can catch the end of warm-up but an interrupted reply never comes back', async () => {
  const heard = []
  const shown = []
  let warmed
  const core = {
    Channel: class {},
    async invoke(name) {
      if (name === 'local_models') return { llm: '', speech: true }
      if (name === 'synthesize') return new Promise((done) => (warmed = done))
      throw Error(name)
    },
  }
  const crew = partners({
    core,
    view: { show: (line) => shown.push(line?.text) },
    track: {
      stop() {},
      async speak(_, id, line) {
        heard.push([id, line])
        return true
      },
    },
  })
  crew.attach(play())
  await crew.warm()
  await flush()
  crew.prompt('yier', '第一句', '我也想去海边。')
  await flush()
  assert(shown.includes('我也想去海边。'))
  assert.equal(heard.length, 0)
  crew.prompt('bubu', '后来一句', '你要喝点热茶吗？')
  await flush()
  assert(shown.includes('你要喝点热茶吗？'))
  warmed(true)
  await flush()
  assert.deepEqual(heard, [['bubu', '你要喝点热茶吗？']])
  assert(!crew.busy)
  crew.pause()
})
test('lightweight setup stays silent until enabled and cannot revive an unloaded synthesizer', async () => {
  let warmed = 0,
    unloaded = 0
  const pending = []
  const core = {
    Channel: class {},
    async invoke(name) {
      if (name === 'local_models')
        return { llm: '2B', speech: true, speechDefault: false }
      if (name === 'think') return '2B'
      if (name === 'synthesize') {
        warmed++
        return new Promise((done) => pending.push(done))
      }
      if (name === 'unload_speech') {
        unloaded++
        return true
      }
      throw Error(name)
    },
  }
  const storage = fakeStore()
  const crew = partners({
    core,
    storage,
    view: { show() {} },
    track: { stop() {} },
  })
  crew.attach(play())
  await crew.warm()
  assert(!crew.info.live && !crew.info.enabled)
  assert.equal(warmed, 0)
  crew.dubbing(true)
  await flush()
  assert.equal(warmed, 1)
  crew.dubbing(false)
  pending.shift()(true)
  await flush()
  assert.equal(unloaded, 1)
  assert(!crew.info.live)
  crew.pause()
  crew.pause(false)
  await flush()
  assert.equal(warmed, 1)
  assert.equal(storage.getItem('bay.dubbing'), 'off')
  crew.dubbing(true)
  await flush()
  pending.shift()(true)
  await flush()
  assert(crew.info.live)
  assert.equal(warmed, 2)
  crew.pause()
})
test('the player taking a break never pauses a cook and questions about time or roles never change assignments', async () => {
  for (const name of ['你们', '一二', '布布']) {
    const r = await room()
    await r.mic.send(name + '帮我照看一下店里，我去歇会儿')
    const selected = r.g.bears.filter((a) => name === '你们' || name === a.name)
    assert(selected.every((a) => a.role === 'auto'))
    assert(r.g.bears.every((a) => !a.paused))
    assert.doesNotMatch(r.orders[0], /歇/)
    const before = JSON.stringify(r.g)
    await r.mic.send('还有几秒收摊？')
    await flush()
    assert.match(r.spoken.at(-1).line, /90秒/)
    await r.mic.send('你俩是怎么分工的？')
    await flush()
    assert.match(r.spoken.at(-1).line, /看单出餐/)
    assert.equal(JSON.stringify(r.g), before)
    r.close()
  }
  assert.equal(hearTurn('我去休息一下').type, 'chat')
  assert.equal(hearTurn('我只是说昨天你们替我看店').type, 'chat')
})
test('asking a partner to relay a question is a two-voice conversation, never an indirect order or memory transfer', async () => {
  for (const [from, to] of [
    ['yier', 'bubu'],
    ['bubu', 'yier'],
  ]) {
    const r = await room()
    const speaker = r.g[from].name,
      friend = r.g[to].name
    r.crew.memory.edit(hearTurn(friend + '记住我的猫叫雪团'))
    await r.mic.send(speaker + '，你能问问' + friend + '晚上想吃什么吗？')
    await flush()
    assert.deepEqual(
      r.spoken.map((x) => x.id),
      [from, to],
    )
    assert.equal(r.spoken[0].line, friend + '，晚上想吃什么？')
    assert.equal(r.questions.length, 1)
    assert.match(r.questions[0].input, /晚上想吃什么/)
    assert.doesNotMatch(JSON.stringify(r.questions[0]), /雪团/)
    await r.mic.send(speaker + '，帮我问问' + friend + '可不可以去切菜')
    await flush()
    assert(!r.orders.length)
    assert(r.g.bears.every((a) => !a.job))
    r.close()
  }
})
