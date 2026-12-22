import test from 'node:test'
import assert from 'node:assert/strict'
import { newGame, interact, tick } from '../game/logic.js'
import { levels } from '../game/levels.js'
import { instruction } from '../game/commands.js'
import { normalize, splitOrders, explicitCode } from '../game/language.js'
import { setupVoice } from '../game/voice.js'

function kitchen(i = 5) {
  const g = newGame(levels[i])
  g.mode = 'play'
  g.bubu.x = -4
  g.yier.x = 4
  return g
}
function ask(g, text, code) {
  return splitOrders(text)
    .map((s) => instruction(g, s).apply(code || explicitCode(s) || 'D'))
    .filter(Boolean)
    .join(' ')
}
function run(g, seconds = 15, done = () => false) {
  for (let i = 0; i < seconds * 60 && !done(); i++) tick(g, 1 / 60)
}
test('kitchen homophones work even with swapped start positions and preserve real negations', () => {
  for (const name of [
    '布布',
    '补补',
    '步步',
    '小布',
    '小棕熊',
    '瀑布',
    '不不帮我',
    '不不你',
  ]) {
    const g = kitchen()
    ask(g, name + '切个南瓜')
    assert.equal(g.bubu.job?.kind, 'p', name)
    assert.equal(g.yier.job, null)
  }
  for (const name of [
    '一二',
    '一儿',
    '幺二',
    '小白',
    '白熊',
    '壹贰',
    '第二',
    '12',
  ]) {
    const g = kitchen()
    ask(g, name + '帮我煮蘑孤糖')
    assert.equal(g.yier.job?.type, 'cook', name)
    assert.equal(g.yier.job.kind, 'm')
    assert.equal(g.bubu.job, null)
  }
  assert.equal(normalize('二号锅'), '二号锅')
  assert.equal(normalize('第二锅'), '第二锅')
  assert.equal(normalize('不送汤'), '不送汤')
  assert.equal(normalize('不不送汤'), '不不送汤')
  assert.equal(normalize('应该做什么'), '应该做什么')
})
test('a spoken name in praise, questions, personal plans or forbidden requests never starts cooking', () => {
  for (const phrase of [
    '我去拿番茄',
    '我想吃番茄汤',
    '我打算切菜',
    '一二我去拿个蘑菇',
    '布布切得真好',
    '布布要不要煮汤',
    '你是不是把蘑菇切了',
    '一二送了吗',
    '布布先别送',
    '布布不要切菜',
    '不要做南瓜汤',
    '今天已经做了三碗',
    '不不送蘑菇汤',
    '不做番茄汤',
    '布布做碗萝卜汤',
    '布布上次做的汤真好喝',
    '发个消息',
    '你们先别动',
  ]) {
    const g = kitchen()
    ask(g, phrase, 'H')
    assert.ok(
      g.bears.every((b) => !b.job && b.role === 'support'),
      phrase,
    )
  }
})
test('team turns retain the right actors, distinguish the two legs of a relay, and share the same dish', () => {
  const g = kitchen()
  assert.deepEqual(splitOrders('步步你去被踩，一二去煮汤'), [
    '布布你去备菜',
    '一二去煮汤',
  ])
  assert.deepEqual(splitOrders('一二和布布你俩看着办'), [
    '一二和布布你俩看着办',
  ])
  ask(g, '布布你去备菜，一二你去煮汤')
  assert.equal(g.bubu.job.type, 'prep')
  assert.equal(g.yier.job.type, 'cook')
  assert.equal(g.bubu.job.kind, g.yier.job.kind)
  ask(g, '一二负责切菜，布布负责送餐')
  assert.equal(g.bubu.role, 'deliver')
  assert.equal(g.yier.role, 'prep')
  assert.ok(g.bears.every((a) => !a.job))
  ask(g, '你们俩自己分工')
  assert.ok(g.bears.every((a) => a.role === 'auto'))
  ask(g, '你们都先停一下')
  assert.ok(g.bears.every((a) => a.paused))
  ask(g, '你俩继续')
  assert.ok(g.bears.every((a) => !a.paused && a.role === 'auto'))
})
test('a one-off group order assigns two portions without changing the standing policy', () => {
  const g = kitchen(0)
  ask(g, '你们俩一人做一碗')
  assert.notEqual(g.yier.job.kind, g.bubu.job.kind)
  run(g, 48)
  assert.equal(g.served, 2)
  assert.equal(g.yier.role, 'support')
})
test('status, recipes and advice use the present kitchen and never mutate it', () => {
  const g = kitchen()
  g.counts.p = 1
  g.stations.pot1.item = 'sx'
  const before = structuredClone(g)
  assert.match(ask(g, '布布你在忙什么'), /布布.*帮厨/)
  assert.match(ask(g, '现在应该做什么'), /先送双鲜汤/)
  assert.match(ask(g, '我们还缺什么'), /还缺双鲜、番茄、蘑菇/)
  assert.match(ask(g, '现在还有多久'), /150 秒/)
  assert.match(ask(g, '哪锅能送了'), /上锅.*双鲜汤可以送/)
  assert.match(ask(g, '怎么拿三星'), /14 碗/)
  assert.match(ask(g, '双鲜汤怎么做'), /番茄丁.*蘑菇丁/)
  assert.deepEqual(g, before)
})
test('a sentence can correct an ingredient or change an action without cancelling its replacement', () => {
  const g = kitchen()
  ask(g, '布布切番茄')
  ask(g, '换成蘑菇', 'D')
  assert.equal(g.bubu.job.kind, 'm')
  assert.equal(g.bubu.job.type, 'prep')
  ask(g, '小布别切了改做南瓜汤', 'C')
  assert.equal(g.bubu.job.type, 'meal')
  assert.equal(g.bubu.job.kind, 'p')
  ask(g, '一二你来煮番茄汤')
  assert.equal(g.yier.job.type, 'cook')
  ask(g, '一二帮布布送一下')
  assert.equal(g.yier.job.type, 'relay')
  ask(g, '布布改切蘑菇')
  run(g, 0.5)
  assert.equal(g.yier.job, null)
})
test('a player serving role starts the cooks and leaves both pots available for the player', () => {
  const g = kitchen(0)
  ask(g, '我负责送餐，剩下的交给你们')
  run(g, 45)
  assert.ok(g.leaveServing)
  assert.equal(g.served, 0)
  assert.ok(g.stations.pot1.item)
  assert.ok(g.stations.pot2.item)
  ask(g, '你们看着办')
  run(g, 18)
  assert.equal(g.leaveServing, false)
  assert.ok(g.served >= 2)
})
test('a single bowl can be reserved at cooking time without disabling other deliveries', () => {
  const g = kitchen(0)
  ask(g, '布布煮番茄汤，我来送')
  run(g, 36)
  const pan = [g.stations.pot1, g.stations.pot2].find((s) => s.item === 'st')
  assert.ok(pan?.keep)
  assert.equal(g.served, 0)
  assert.equal(g.leaveServing, false)
  ask(g, '一二来送番茄汤')
  run(g, 16)
  assert.equal(g.byChef.yier, 1)
})
for (const id of ['bubu', 'yier']) {
  test(
    id +
      ' can bring raw and chopped ingredients and receive a bowl from a moving player',
    () => {
      for (const [text, hand] of [
        ['帮我拿个南瓜过来', 'p'],
        ['切好蘑菇递给我', 'cm'],
      ]) {
        const g = kitchen()
        const b = g[id]
        ask(g, b.name + text)
        for (let i = 0; i < 75; i++) tick(g, 1 / 60, 1, 0)
        run(g, 20, () => g.player.hand === hand)
        assert.equal(g.player.hand, hand)
        assert.equal(b.hand, '')
        assert.ok(Math.hypot(b.x - g.player.x, b.z - g.player.z) <= 2.1)
        if (hand === 'cm') assert.deepEqual(g.player.helpers, [id])
      }
      const g = kitchen()
      g.player.hand = 'sm'
      ask(g, g[id].name + '过来接一下')
      for (let i = 0; i < 85; i++) tick(g, 1 / 60, -1, 0)
      run(g, 24)
      assert.equal(g.byChef[id], 1)
      assert.equal(g.player.hand, '')
      assert.equal(g.counts.m, 1)
    },
  )
  test(
    id +
      ' will cook a handed-off ingredient and never take a replacement portion',
    () => {
      const g = kitchen(0)
      g.player.hand = 'ct'
      g.player.helpers = ['player']
      ask(g, g[id].name + '这个交给你了')
      run(g, 30)
      assert.equal(g.byChef[id], 1)
      assert.equal(g.passes, 1)
      const changed = kitchen(0)
      changed.player.hand = 'm'
      ask(changed, changed[id].name + '过来接一下')
      Object.assign(changed.player, { x: -6.6, z: 1.86 })
      interact(changed)
      interact(changed)
      assert.equal(changed.player.hand, 'm')
      run(changed, 1)
      assert.equal(changed[id].job, null)
      assert.equal(changed.player.hand, 'm')
    },
  )
}
function mic(g, model) {
  let channel
  const button = { lastElementChild: {}, setAttribute() {}, blur() {} }
  const calls = [],
    replies = []
  const core = {
    Channel: class {},
    async invoke(name, args) {
      if (name === 'voice_available' || name === 'request_microphone')
        return true
      if (name === 'listen') channel = args.events
      if (name !== 'classify') return
      if (args.input === '玩家：你好') return 'D'
      calls.push(args.input)
      return model(args.input)
    },
  }
  const stop = setupVoice(
    core,
    button,
    () => {},
    () => g,
    (t, r) => {
      if (r) replies.push([t, r])
    },
  )
  return {
    start: () => button.onclick(),
    stop,
    send: (...event) => channel.onmessage(event),
    calls,
    replies,
  }
}
const wait = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms))
test('a distorted follow-up stop needs the same recent, explicitly assigned task', async (t) => {
  let now = 0
  t.mock.method(performance, 'now', () => now)
  for (const condition of [
    '姑姑',
    '姑公',
    'different',
    'late',
    'new job',
    'unrelated',
  ]) {
    const g = kitchen(0)
    const v = mic(g, () => null)
    await v.start()
    v.send(
      'utterance',
      (condition === 'different' ? '一二' : '布布') + '你帮我切番茄',
    )
    await wait()
    if (condition === 'new job') ask(g, '布布去拿蘑菇')
    now += condition === 'late' ? 6500 : 4800
    const name = condition === '姑公' ? condition : '姑姑'
    v.send(
      'utterance',
      name + '你先别动' + (condition === 'unrelated' ? '这锅汤' : ''),
    )
    await wait()
    assert.equal(!!g.bubu.stay, condition === name, condition)
    assert.ok(!g.yier.stay)
    v.stop()
  }
})
test('a stop targets only the named bear, regardless of last job, distance or intent guess', () => {
  const cases = {
    bubu: [
      '不不不准动',
      '步步不准动',
      '不不不准动画',
      '瀑布不许动',
      '不不不尊重',
      '不不准动',
      '布布你先不要动',
      '不不停一下',
      '布布站住',
      '步步别乱动',
      '步步站着别动',
      '不不我叫你不要动',
    ],
    yier: [
      '第二不准动',
      '第二部准动户',
      '一二不许动',
      '比尔不尊重',
      '一二你给我停下',
      '一二先别动',
      '一二站住',
      '一儿停一下',
      '一尔不尊重',
      '第二名不准动',
    ],
  }
  for (const [id, phrases] of Object.entries(cases))
    for (const phrase of phrases) {
      const g = kitchen(0)
      const other = g.bears.find((b) => b !== g[id])
      ask(g, '你们去干活')
      run(g, 0.8)
      g.lastBear = other.id
      const old = other.job
      const stop = instruction(g, phrase)
      assert.ok(stop.apply('H')?.includes(g[id].name), phrase)
      assert.deepEqual(stop.lines, [{ id, cue: 'freeze' }])
      assert.equal(other.paused, false)
      assert.equal(other.job, old)
      const { x, z, hand } = g[id]
      run(g, 4)
      assert.equal(g[id].paused, true, phrase)
      assert.equal(g[id].x, x)
      assert.equal(g[id].z, z)
      assert.equal(g[id].hand, hand)
      ask(g, g[id].name + '继续')
      assert.ok(!g[id].paused && !g[id].stay)
    }
})
test('stay means no movement even with a full bowl, resume preserves the delivery', () => {
  for (const id of ['bubu', 'yier']) {
    const g = kitchen(0)
    const b = g[id]
    b.hand = 'st'
    ask(g, b.name + '原地别动')
    run(g, 7)
    assert.equal(g.served, 0)
    assert.equal(b.hand, 'st')
    ask(g, b.name + '继续')
    run(g, 8)
    assert.equal(g.byChef[id], 1)
  }
})
test('the player can brush past a stopped bear without pushing them or walking through', () => {
  const g = kitchen(0)
  ask(g, '布布站住')
  const { x, z } = g.bubu
  Object.assign(g.player, { x, z: z + 3 })
  for (let i = 0; i < 40; i++) tick(g, 1 / 60, 0, -1)
  assert.equal(g.bubu.x, x)
  assert.equal(g.bubu.z, z)
  assert.ok(g.player.z - z >= 1.37)
  for (let i = 0; i < 16; i++) tick(g, 1 / 60, -1, -1)
  assert.ok(g.player.x < x)
})
test('negations, questions, blurry addresses and two distinct requests', () => {
  const g = kitchen(0)
  ask(g, '你俩去干活')
  run(g, 0.3)
  g.lastBear = 'yier'
  for (const s of [
    '不不送汤',
    '不不送蘑菇汤',
    '布布别停',
    '一二不准偷懒',
    '布布为什么不准动',
    '小明不准动',
    '我说的不是布布不准动',
    '布布不尊重一二',
    '不不这边不准送',
  ]) {
    ask(g, s, 'C')
    assert.ok(
      g.bears.every((b) => !b.paused),
      s,
    )
  }
  assert.deepEqual(splitOrders('不不不准动，第二继续'), [
    '布布不准动',
    '一二继续',
  ])
  ask(g, '不不不准动，第二继续')
  assert.equal(g.bubu.paused, true)
  assert.equal(g.yier.paused, false)
  ask(g, '第二别动步步去干活')
  assert.equal(g.bubu.paused, false)
  assert.equal(g.yier.paused, true)
  ask(g, '你们两个别动')
  assert.ok(g.bears.every((b) => b.stay))
})
test('a paused chop frees its board, and a resume does not steal a newer pot', () => {
  for (const id of ['yier', 'bubu']) {
    const g = kitchen(0)
    const b = g[id]
    ask(g, b.name + '做一碗番茄汤')
    run(g, 12, () => b.cutting > 0)
    assert.ok(b.cutting)
    const board = g.stations[b.job.board]
    ask(g, b.name + '不准动')
    ask(g, b.name + '别动')
    assert.equal(board.chef, null)
    assert.equal(board.item, '')
    assert.equal(b.hand, 't')
    assert.equal(b.job, null)
    ask(g, b.name + '继续')
    assert.equal(b.job?.kind, 't')
    assert.equal(b.job?.type, 'meal')
    run(g, 15, () => b.job?.boiling)
    const pot = g.stations[b.job.pot]
    assert.ok(pot?.item)
    ask(g, b.name + '不准动')
    pot.batch++
    pot.item = 'sm'
    ask(g, b.name + '继续')
    assert.equal(b.job, null)
    assert.equal(pot.item, 'sm')
    assert.ok(pot.keep)
  }
})
test('a clear subsequent assignment supersedes the frozen job', () => {
  const g = kitchen(0)
  ask(g, '布布去做番茄汤')
  ask(g, '布布不准动')
  ask(g, '布布你负责送餐')
  ask(g, '布布继续')
  assert.ok(!g.bubu.stay)
  assert.equal(g.bubu.job, null)
  assert.equal(g.bubu.role, 'deliver')
  g.bubu.hand = 'sm'
  ask(g, '布布不准动')
  ask(g, '布布把汤送给客人')
  run(g, 8)
  assert.equal(g.byChef.bubu, 1)
})
test('a split name stays pending and only final stop requests bypass model latency', async () => {
  const g = kitchen(0)
  const v = mic(g, () => 'H')
  await v.start()
  v.send('utterance', '不不')
  v.send('draft', '不准动')
  await wait()
  assert.equal(g.bubu.paused, false)
  v.send('utterance', '不准动')
  await wait()
  assert.equal(g.bubu.paused, true)
  assert.equal(g.yier.paused, false)
  assert.equal(v.calls.length, 0)
  assert.deepEqual(v.replies[0], ['布布不准动', '布布在原地等你'])
  v.send('utterance', '第二')
  v.send('utterance', '不许动')
  await wait()
  assert.equal(g.yier.paused, true)
  assert.equal(v.calls.length, 0)
  v.stop()
})
test('a later call replaces a pending name, and partials can only support the same speaker', async () => {
  const g = kitchen(0)
  const v = mic(g, () => 'D')
  await v.start()
  v.send('utterance', '第二')
  v.send('utterance', '不不')
  v.send('utterance', '不准动')
  await wait()
  assert.equal(g.bubu.stay, true)
  assert.equal(g.yier.stay, false)
  ask(g, '布布继续')
  v.send('partial', '不不不准')
  v.send('utterance', '一二不稳重')
  await wait()
  assert.ok(g.bears.every((b) => !b.paused))
  v.send('partial', '不不不准')
  v.send('utterance', '不不不稳重')
  await wait()
  assert.equal(g.bubu.stay, true)
  assert.equal(g.yier.stay, false)
  v.stop()
})
test('granted permission starts a single listener after refocus, cancellation and denial never start one', async (t) => {
  const button = { lastElementChild: {}, setAttribute() {}, blur() {} }
  let focused = true,
    grant,
    opened = 0,
    lastMessage
  const game = kitchen(0)
  const core = {
    Channel: class {},
    async invoke(method, args) {
      if (method === 'voice_available') return true
      if (method === 'request_microphone')
        return new Promise((resolve) => {
          grant = resolve
        })
      if (method === 'listen') {
        assert.ok(focused)
        opened++
        args.events.onmessage(['ready', 'Paraformer'])
      }
    },
  }
  const stop = setupVoice(
    core,
    button,
    (msg) => (lastMessage = msg),
    () => game,
  )
  globalThis.document = { hasFocus: () => focused }
  globalThis.window = new EventTarget()
  t.after(() => {
    stop()
    delete globalThis.document
    delete globalThis.window
  })
  const initial = button.onclick()
  focused = false
  assert.ok(stop.requesting())
  grant(true)
  await wait()
  assert.equal(opened, 0)
  focused = true
  window.dispatchEvent(new Event('focus'))
  await initial
  assert.equal(opened, 1)
  assert.equal(button.lastElementChild.textContent, '正在听')
  assert.ok(!stop.requesting())
  stop()
  const denied = button.onclick()
  grant(false)
  await denied
  assert.match(lastMessage, /系统设置/)
  const cancelled = button.onclick()
  stop()
  grant(true)
  await cancelled
  focused = false
  const late = button.onclick()
  grant(true)
  await wait()
  await button.onclick()
  focused = true
  window.dispatchEvent(new Event('focus'))
  await late
  assert.equal(opened, 1)
  assert.equal(button.lastElementChild.textContent, '开启语音')
})
test('native focus may trail WebKit after approval, without reopening a cancelled mic', async (t) => {
  const button = { lastElementChild: {}, setAttribute() {}, blur() {} }
  const game = kitchen()
  const attempts = []
  let foreground = false
  const core = {
    Channel: class {},
    async invoke(method, args) {
      if (method === 'voice_available' || method === 'request_microphone')
        return true
      if (method === 'listen') {
        attempts.push(args.events)
        if (!foreground) throw 'window_unfocused'
        args.events.onmessage(['ready', 'Paraformer'])
      }
    },
  }
  const stop = setupVoice(
    core,
    button,
    () => {},
    () => game,
  )
  t.after(stop)
  await button.onclick()
  assert.equal(attempts.length, 1)
  assert.equal(button.lastElementChild.textContent, '正在开启')
  foreground = true
  await wait(105)
  assert.equal(attempts.length, 2)
  assert.notEqual(attempts[0], attempts[1])
  assert.equal(button.lastElementChild.textContent, '正在听')
  stop()
  foreground = false
  await button.onclick()
  stop()
  foreground = true
  await wait(105)
  assert.equal(attempts.length, 3)
  assert.equal(button.lastElementChild.textContent, '开启语音')
})
test('an end-of-speech prediction can save inference time, with no action until exact final confirmation', async () => {
  const g = kitchen()
  const v = mic(g, () => 'A')
  await v.start()
  v.send('draft', '步步帮我切个蘑菇')
  await wait()
  assert.equal(v.calls.length, 1)
  assert.equal(g.bubu.job, null)
  v.send('utterance', '布布帮我切个蘑菇')
  await wait()
  assert.equal(v.calls.length, 1)
  assert.equal(g.bubu.job.type, 'prep')
  assert.equal(v.replies.length, 1)
  v.stop()
})
test('revised, cancelled and overlong drafts cannot trigger stale commands', async () => {
  const g = kitchen()
  const v = mic(g, () => 'H')
  await v.start()
  v.send('draft', '一二做一碗蘑菇汤')
  v.send('utterance', '一二先别做蘑菇汤')
  await wait()
  assert.equal(v.calls.length, 2)
  assert.equal(g.yier.job, null)
  v.send('draft', '布布做番茄汤')
  v.send('retry', '太长')
  v.stop()
  v.send('utterance', '布布做番茄汤')
  await wait()
  assert.equal(g.bubu.job, null)
})
test('slow inference has a bounded wait, action only once, and a split name still overrides proximity', async () => {
  const g = kitchen()
  let resolve
  const v = mic(
    g,
    () =>
      new Promise((r) => {
        resolve = r
      }),
  )
  await v.start()
  v.send('utterance', '一二')
  v.send('utterance', '帮我切个蘑菇')
  await wait(315)
  const job = g.yier.job
  assert.equal(job?.kind, 'm')
  assert.equal(g.bubu.job, null)
  assert.equal(v.replies.length, 1)
  resolve('G')
  await wait()
  assert.equal(g.yier.job, job)
  assert.equal(v.replies.length, 1)
  v.stop()
})
test('a precise recipe question overrides a general advice prediction, including unavailable ingredients', () => {
  const g = kitchen()
  assert.match(ask(g, '双鲜汤是怎么做的', 'M'), /番茄丁.*蘑菇丁/)
  assert.match(ask(g, '南瓜汤的做法', 'M'), /南瓜.*下面的锅/)
  assert.match(ask(kitchen(0), '双鲜汤怎么做', 'L'), /没有双鲜汤/)
})
test('counts and delivery questions get a live answer even with a wrong intent or ASR homophone', () => {
  const g = kitchen()
  assert.match(ask(g, '帮我看看现在还差几碗', 'L'), /差 8 碗.*还缺双鲜/)
  assert.match(ask(g, '拿三星还需要送几碗', 'M'), /差 14 碗/)
  assert.match(ask(g, '唐宋了吗', 'B'), /还没送/)
  assert.match(ask(g, '汤宋了吗', 'D'), /还没送/)
  g.stations.pot2.item = 'sm'
  g.stations.pot2.timer = 3.1
  assert.match(ask(g, '蘑菇汤送了吗', 'B'), /还要 4 秒/)
  assert.ok(g.bears.every((b) => !b.job))
  ask(g, '一二来送蘑菇汤')
  run(g, 20, () => !!g.yier.hand)
  assert.match(ask(g, '一二送了吗', 'C'), /一二正端着蘑菇汤/)
  run(g, 20, () => g.served)
  assert.match(ask(g, '一二送了吗', 'L'), /一二.*送出了蘑菇汤/)
  assert.match(ask(g, '还差几碗', 'M'), /差 7 碗.*还缺双鲜、南瓜、番茄$/)
  assert.match(ask(g, '已经送了几碗', 'L'), /1 碗/)
})
test('ambiguous endings are never substituted as repeat orders', () => {
  const g = kitchen()
  g.bubu.memory = { type: 'meal', kind: 'p' }
  for (const text of ['布布再来一碗茶', '你们俩一人做一碗饭']) ask(g, text, 'H')
  assert.equal(g.bubu.job, null)
  assert.equal(g.yier.job, null)
})
test('active roles and held ingredients cannot turn corrections into an internal job with missing prerequisites', () => {
  const g = kitchen()
  g.player.hand = 'st'
  ask(g, '布布过来接一下')
  const original = g.bubu.job
  assert.doesNotMatch(ask(g, '换成南瓜', 'H'), /undefined/)
  assert.equal(g.bubu.job, original)
  run(g, 18)
  assert.equal(g.byChef.bubu, 1)
})

test('open delegation follows a name, takes a live ticket and keeps working without a dish prompt', () => {
  for (const id of ['yier', 'bubu']) {
    const names =
      id === 'yier'
        ? ['一二', '一儿', '小白', '第二', '12']
        : ['布布', '步步', '不不', '小布', '瀑布']
    for (const [i, ending] of [
      '你去干活',
      '你去干活吧',
      '你去干点儿活',
      '你自己看着办',
      '你去做饭',
      '你去帮忙',
      '你去工作',
      '你自己决定吧',
      '你看着来',
      '你去赶活儿',
      '你快点干活',
    ].entries()) {
      const g = kitchen(0)
      g.express = { kind: 'm', left: 23 }
      const words = names[i % names.length] + ending
      const reply = ask(g, words, ['E', 'I', 'D', 'H', 'B', 'A', 'C'][i % 7])
      assert.doesNotMatch(reply, /还是|选择|什么|[？?]/, words)
      assert.equal(g[id].role, 'auto', words)
      assert.equal(g.bears.find((b) => b !== g[id]).role, 'support', words)
      run(g, 0.2)
      assert.equal(g[id].job?.kind, 'm', words)
      run(g, 47, () => g.byChef[id] === 2)
      assert.equal(g.byChef[id], 2, words)
    }
  }
})

test('role announcements, negative instructions and conversations do not silently re-enable chores', () => {
  for (const phrase of [
    '布布先不要干活',
    '布布你先别干活了',
    '布布你歇一会儿',
    '小布先别动',
    '布布你休息一下',
    '不不先不要干活',
    '布布先停一下',
  ]) {
    const g = kitchen(0)
    ask(g, '布布你去干活')
    run(g, 0.8)
    ask(g, phrase, 'I')
    assert.equal(g.bubu.paused, true, phrase)
    run(g, 6)
    assert.equal(g.bubu.job, null)
    assert.equal(g.byChef.bubu, 0)
    ask(g, '布布继续')
    run(g, 23)
    assert.ok(g.byChef.bubu >= 1)
  }
  for (const text of [
    '布布你在干活吗',
    '我想问问你在干活吗',
    '你俩干活了吗',
    '一二为什么不干活',
    '布布你有在干活吗',
    '布布你怎么不干活',
    '布布你在忙什么',
    '你们已经在干活了吧',
    '你们干活了没',
    '没叫你干活',
    '昨天布布去干活了',
    '布布你去干活了吗',
  ]) {
    const g = kitchen(0)
    ask(g, text, 'I')
    assert.ok(
      g.bears.every((a) => a.role === 'support' && !a.job),
      text,
    )
  }
})

test('giving an order in the ready state starts the shift only when there is work to do', async () => {
  const g = newGame(levels[0])
  let channel,
    starts = 0
  const button = { lastElementChild: {}, setAttribute() {}, blur() {} }
  const core = {
    Channel: class {},
    async invoke(name, args) {
      if (name === 'request_microphone') return true
      if (name === 'listen') channel = args.events
      if (name === 'classify')
        throw new Error('no local language model installed')
    },
  }
  const stop = setupVoice(
    core,
    button,
    () => {},
    () => g,
    () => {},
    () => {
      starts++
      g.mode = 'play'
    },
  )
  await button.onclick()
  channel.onmessage(['ready', 'Paraformer'])
  channel.onmessage(['utterance', '一二现在还差几碗'])
  await wait()
  assert.equal(starts, 0)
  channel.onmessage(['utterance', '布布'])
  channel.onmessage(['utterance', '你去干活'])
  await wait()
  assert.equal(starts, 1)
  assert.equal(g.bubu.role, 'auto')
  run(g, 26)
  assert.ok(g.byChef.bubu > 0)
  channel.onmessage(['utterance', '一二你去七彩'])
  await wait()
  assert.equal(g.yier.job?.type, 'prep')
  assert.equal(starts, 1)
  stop()
})

import { dressByVoice } from '../game/wardrobe.js'
import { journal } from '../game/levels.js'
test('the Christmas pair is a gift on a new or existing save and stays separate from the winter outfit', () => {
  for (const storage of [
    undefined,
    { getItem: () => JSON.stringify({ coins: 4, owned: ['rain'] }) },
  ]) {
    const game = kitchen()
    const book = journal(storage)
    const coins = book.coins
    assert.ok(book.owned.has('noel'))
    assert.match(dressByVoice(game, '你们俩换上圣诞装', book), /圣诞送礼/)
    assert.deepEqual(book.worn, { yier: 'noel', bubu: 'noel' })
    assert.match(dressByVoice(game, '布布穿上初雪来信', book), /75/)
    assert.equal(book.coins, coins)
    dressByVoice(game, '布布换回散步日和', book)
    assert.deepEqual(book.worn, { yier: 'noel', bubu: 'classic' })
  }
})
test('voice changes worn looks on either teammate, never pays or drops their work', () => {
  const g = kitchen(0)
  const book = journal({
    getItem: () => JSON.stringify({ coins: 65, owned: ['dream', 'rain'] }),
  })
  ask(g, '布布来碗番茄汤')
  run(g, 0.75)
  const task = g.bubu.job
  const change = (words) =>
    splitOrders(words).map((s) => dressByVoice(g, s, book))
  assert.equal(change('小白穿兔兔睡衣，布布戴青蛙帽').length, 2)
  assert.deepEqual(book.worn, { yier: 'dream', bubu: 'rain' })
  assert.equal(g.bubu.job, task)
  assert.match(change('布布换上水手服')[0], /12/)
  assert.equal(book.coins, 65)
  assert.equal(g.bubu.look, 'rain')
  assert.equal(change('一二先别穿围裙')[0], undefined)
  assert.equal(change('一二换成南瓜汤')[0], undefined)
  assert.equal(change('布布你去切菜')[0], undefined)
  change('你俩换一套衣服')
  assert.equal(book.worn.yier, book.worn.bubu)
  assert.equal(book.coins, 65)
  assert.equal(g.bubu.job, task)
  run(g, 25)
  assert.equal(g.byChef.bubu, 1)
})

test('a single utterance can delegate an order to one teammate and give the other a precise task', () => {
  for (const worker of ['yier', 'bubu']) {
    const g = kitchen(0)
    const other = worker === 'bubu' ? 'yier' : 'bubu'
    ask(g, g[worker].name + '你去干活，' + g[other].name + '帮我切个番茄')
    assert.equal(g[worker].role, 'auto')
    assert.equal(g[other].job?.kind, 't')
    assert.equal(g[other].job?.type, 'prep')
    run(g, 35)
    assert.ok(g.byChef[worker])
  }
})
test('a roll call respects all three roles in either order, including the player doing the cutting', () => {
  for (const phrase of [
    '我切菜，一二下锅，布布送餐',
    '布布来送餐，一二负责煮汤，我负责备菜',
  ]) {
    const g = kitchen(0)
    ask(g, phrase)
    assert.equal(g.playerRole, 'prep')
    assert.equal(g.yier.role, 'cook')
    assert.equal(g.bubu.role, 'deliver')
    g.player.hand = 'ct'
    g.player.helpers = ['player']
    run(g, 36)
    assert.equal(g.byChef.bubu, 1)
    assert.equal(g.pours.yier, 1)
    assert.equal(g.triples, 1)
  }
})
test('casual encouragement and cancellations are kept separate', () => {
  for (const phrase of [
    '你做主',
    '别傻站着了，快去干活',
    '别站着了',
    '忙你的吧',
    '自己做主',
    '别光看着',
  ]) {
    const g = kitchen(0)
    ask(g, '布布' + phrase, 'D')
    assert.equal(g.bubu.role, 'auto', phrase)
    assert.equal(g.yier.role, 'support')
  }
  for (const phrase of [
    '别去忙了',
    '不要自己做主',
    '别站着了也别去干活',
    '不用干活',
    '还在干活吗',
  ]) {
    const g = kitchen(0)
    ask(g, '布布' + phrase, 'I')
    assert.equal(g.bubu.role, 'support', phrase)
  }
})

test('phonetic variations in casual delegation keep a clear addressee and leave negations alone', () => {
  for (const sentence of [
    '不不厨房就交给你了',
    '不不剩下的你决定吧',
    '步布看着订单来',
    '不步你把能做的都做一下',
    '不不我有点忙你来帮我一下',
    '布布你来就行',
    '步步你去看看有什么能做的',
  ]) {
    const g = kitchen(0)
    ask(g, sentence, 'D')
    assert.equal(g.bubu.role, 'auto', sentence)
    assert.equal(g.yier.role, 'support', sentence)
  }
  const g = kitchen(0)
  ask(g, '我切菜你俩负责剩下的')
  assert.equal(g.playerRole, 'prep')
  assert.ok(g.bears.every((b) => b.role === 'auto'))
  ask(g, '先别忙了，休息一下')
  assert.ok(g.bears.every((b) => b.paused))
  ask(g, '不不送蘑菇汤', 'B')
  assert.ok(g.bears.every((b) => b.paused))
})
test('the team can report how many bowls remain and whether a pot is ready during preparation', () => {
  const g = kitchen(0)
  ask(g, '一二七菜步步送餐')
  assert.equal(g.yier.role, 'prep')
  assert.equal(g.bubu.role, 'deliver')
  assert.match(ask(g, '第二还有几晚才能过关'), /差 2 碗/)
  Object.assign(g.stations.pot1, { item: 'st', timer: 2.9 })
  assert.match(ask(g, '肠快好了吗'), /番茄汤还要 3 秒/)
  assert.equal(g.yier.role, 'prep')
  assert.equal(g.bubu.role, 'deliver')
})
test('a missing half of the mixed soup takes priority over asking about specific ingredients', () => {
  for (const [name, id] of [
    ['一二', 'yier'],
    ['布布', 'bubu'],
  ]) {
    for (const [base, other] of [
      ['t', 'm'],
      ['m', 't'],
    ]) {
      const g = kitchen()
      g.stations.pot1.base = base
      ask(g, name + '千个双鲜', 'A')
      assert.equal(g[id].job.type, 'prep')
      assert.equal(g[id].job.kind, other)
      run(g, 16)
      assert.ok(
        ['board1', 'board2'].some((k) => g.stations[k].item === 'c' + other),
      )
    }
    const g = kitchen()
    g.lastServed = { kind: 'p' }
    ask(g, name + '再来一碗一样的', 'N')
    assert.equal(g[id].job.kind, 'p')
  }
})
test('a photo gesture is optional, respects a name and cannot replace an active order', () => {
  for (const [name, id, other] of [
    ['小白', 'yier', 'bubu'],
    ['步步', 'bubu', 'yier'],
  ]) {
    const g = kitchen(0)
    ask(g, name + '你去做番茄汤')
    const job = g[id].job
    ask(g, name + '比个心', 'D')
    assert.equal(g[id].job, job)
    assert.equal(g[id].heartTime, 2.2)
    assert.equal(g[other].heartTime, undefined)
    ask(g, '你们别比心', 'D')
    assert.notEqual(g[other].heartTime, 2.2)
    assert.equal(g[id].job, job)
    ask(g, '你俩比个心', 'D')
    assert.ok(g.bears.every((b) => b.heartTime > 0))
  }
})

test('noisy roll calls require a kitchen context and keep stops intact', () => {
  const g = kitchen()
  ask(g, '我七彩一二下锅互步送餐')
  assert.equal(g.playerRole, 'prep')
  assert.equal(g.yier.role, 'cook')
  assert.equal(g.bubu.role, 'deliver')
  ask(g, '户户先不要干活')
  assert.ok(g.bubu.paused && !g.yier.paused)
  ask(g, '第二做碗蘑菇汤腹户做碗三茄汤')
  assert.equal(g.bubu.job?.kind, 't')
  assert.equal(g.yier.job?.kind, 'm')
  ask(g, '户布拿个模菇给我')
  assert.equal(g.bubu.job.type, 'fetch')
  assert.equal(g.bubu.job.kind, 'm')
  ask(g, '明俩比克星')
  assert.ok(g.bears.every((b) => b.heartTime > 0))
  for (const text of [
    '我七彩的围裙',
    '每户户主',
    '姑姑不要去干活',
    '不不送汤',
    '二号锅里有啥',
    '魔术给我看看',
  ]) {
    assert.equal(normalize(text), text)
  }
})
