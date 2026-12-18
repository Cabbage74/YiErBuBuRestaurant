import { test } from 'node:test'
import assert from 'node:assert/strict'
import { newGame, tick, interact, nearest } from '../game/logic.js'
import { levels } from '../game/levels.js'
import {
  listenAt,
  executePlan,
  decodePlan,
  groundedPlan,
} from '../game/plans.js'
import { startRelay, relayActive, firstBowl } from '../game/lesson.js'
import { hearRequest } from '../game/hearing.js'
import { setupVoice } from '../game/voice.js'
import { setJob, dist } from '../game/team.js'

function game() {
  const g = newGame(levels[0])
  g.mode = 'play'
  ;[g.yier.x, g.bubu.x] = [g.bubu.x, g.yier.x]
  return g
}
function run(g, s, x = 0, z = 0) {
  for (let i = 0; i < Math.round(s * 60); i++) tick(g, 1 / 60, x, z)
}
function until(g, done, seconds = 15) {
  for (let i = 0; i < seconds * 60 && !done(); i++) tick(g, 1 / 60)
  assert.ok(
    done(),
    g.bears
      .map((b) => b.name + ' ' + b.job?.type + ' ' + b.hand + ' ' + b.blocked)
      .join(' · '),
  )
}
function ask(g, plan, at = listenAt(g, '')) {
  const steps = decodePlan(plan)
  assert.ok(steps, plan)
  return executePlan(g, steps, at)
}
const bears = ['yier', 'bubu']
for (const id of bears) {
  const other = bears.find((k) => k !== id)
  // Replay two incorrect model outputs with the item actually in hand.
  // Neither a fresh pot nor another round of chopping should be needed.
  test(
    id + ' takes the soup from the player instead of looking for a pot',
    () => {
      const g = game()
      const name = g[id].name
      g.player.hand = 'st'
      const words = name + '我把手里这碗汤交给你去送'
      const at = listenAt(g, words)
      executePlan(g, groundedPlan(g, words, name + '送这锅', at), at)
      assert.equal(g[id].job.type, 'take')
      until(g, () => g.byChef[id] === 1)
      assert.equal(g.player.hand, '')
      assert.equal(g.counts.t, 1)
      assert.equal(g.byChef[other], 0)
    },
  )
  test(id + ' cooks the portion the player already chopped', () => {
    const g = game()
    const name = g[id].name
    g.player.hand = 'cm'
    const words = name + '菜我切好了你来接走放锅里'
    const at = listenAt(g, words)
    executePlan(g, groundedPlan(g, words, name + '切按单留给我', at), at)
    assert.equal(g[id].job.type, 'take')
    until(g, () => g.pours[id] === 1)
    assert.equal(g.player.hand, '')
    assert.equal(g.cuts[id], 0)
    assert.ok([g.stations.pot1, g.stations.pot2].some((p) => p.item === 'sm'))
  })
  test(
    id +
      ' can cut on the requested board, reserve the portion, wait at the hatch and pose',
    () => {
      const g = game(),
        b = g[id],
        partner = g[other]
      const answer = ask(
        g,
        b.name + '切蘑菇左板留给我；' + b.name + '到出餐口；' + b.name + '比心',
      )
      assert.equal(answer.lines[0].id, id)
      assert.equal(b.job.board, 'board1')
      assert.equal(b.steps.length, 2)
      until(g, () => b.stay)
      const board = g.stations.board1
      assert.equal(board.item, 'cm')
      assert.equal(board.keep, true)
      assert.ok(b.stay && b.heartTime > 0)
      assert.ok(Math.abs(b.z - g.stations.hatch.z) < 2)
      ask(g, partner.name + '做蘑菇')
      until(g, () => g.byChef[other] > 0, 29)
      assert.equal(board.item, 'cm')
      assert.equal(g.cuts[other], 1)
      assert.ok(g.byChef[other] > 0)
      Object.assign(g.player, { x: board.x, z: 1.4 })
      interact(g)
      assert.equal(g.player.hand, 'cm')
      assert.equal(board.keep, false)
    },
  )
  test(
    id +
      ' holds a chopped portion until the chef is free then goes to the requested place',
    () => {
      const g = game(),
        b = g[id]
      g.player.hand = 'm'
      ask(g, b.name + '切番茄给我；' + b.name + '到下锅')
      until(g, () => b.job?.type === 'give')
      assert.equal(b.hand, 'ct')
      assert.equal(g.player.hand, 'm')
      assert.equal(b.job.type, 'give')
      g.player.hand = ''
      run(g, 9)
      assert.equal(g.player.hand, 'ct')
      assert.equal(b.hand, '')
      assert.ok(b.stay && dist(b, g.stations.pot2) < 2.01)
    },
  )
  test(
    id +
      ' can carry, follow, stop, resume and change course without losing an item',
    () => {
      const g = game(),
        b = g[id]
      ask(g, b.name + '拿番茄；' + b.name + '跟我')
      until(g, () => b.job?.type === 'follow' && dist(g.player, b) < 2)
      assert.equal(b.hand, 't')
      assert.ok(dist(g.player, b) < 2.1)
      ask(g, b.name + '停住')
      const { x, z } = b
      run(g, 1, 1)
      assert.deepEqual([b.x, b.z], [x, z])
      ask(g, b.name + '继续')
      run(g, 3)
      assert.ok(dist(g.player, b) < 2.1)
      ask(g, b.name + '给我')
      run(g, 1)
      assert.equal(g.player.hand, 't')
      assert.equal(b.hand, '')
    },
  )
  test(
    id + ' can cook, notify and wait without sending the player’s soup',
    () => {
      const g = game(),
        b = g[id]
      ask(g, b.name + '煮蘑菇下锅留给我叫我；' + b.name + '到左板')
      run(g, 23)
      assert.equal(g.stations.pot2.item, 'sm')
      assert.equal(g.stations.pot2.keep, true)
      assert.equal(g.stations.pot2.timer, 0)
      assert.ok(g.events.some((e) => e[2]?.cue === 'ready' && e[2].id === id))
      assert.ok(b.stay)
      assert.ok(dist(b, g.stations.board1) < 2.01)
    },
  )
  test(
    id + ' can interrupt a sequence, and never carries out the abandoned tail',
    () => {
      const g = game(),
        b = g[id]
      ask(g, b.name + '切番茄；' + b.name + '到出餐口；' + b.name + '比心')
      run(g, 2)
      ask(g, b.name + '到我身边')
      run(g, 7)
      assert.ok(b.stay && dist(b, g.player) < 2)
      assert.ok(!b.heartTime)
      assert.ok(!b.steps)
    },
  )
  test(
    id +
      ' and the other cook can share a single portion even if named in separate utterances',
    () => {
      const g = game(),
        b = g[id],
        c = g[other]
      g.learning = true
      ask(g, b.name + '切按单')
      assert.ok(startRelay(g, b.name + '切菜'))
      until(g, () => !b.job)
      const ready = firstBowl(g, null)
      assert.equal(ready.target.item, 'ct')
      assert.ok(ready.task.includes('拿起'))
      ask(g, c.name + '煮按单')
      assert.ok(startRelay(g, c.name + '煮汤'))
      until(g, () => firstBowl(g, null).index === 3, 18)
      assert.ok(relayActive(g))
      assert.equal(g.cuts[id], 1)
      assert.equal(g.cuts[other], 0)
      assert.equal(g.pours[other], 1)
      assert.equal(g.left, g.level.time)
      const step = firstBowl(g, null)
      assert.equal(step.index, 3)
      Object.assign(g.player, { x: 6.45, z: step.target.z })
      interact(g)
      Object.assign(g.player, { x: 0, z: -3.7 })
      interact(g)
      assert.equal(g.byChef.player, 1)
      assert.equal(g.triples, 1)
    },
  )
}
test('a new batch and a new portion never accept a stale speech request', () => {
  const g = game()
  Object.assign(g.stations.pot1, { item: 'st', batch: 1 })
  g.player.hand = 't'
  const at = listenAt(g, '布布送上面这锅')
  assert.match(at.input, /上番茄好.*\n玩家：布布送上面这锅/)
  g.stations.pot1.batch++
  g.handRevision++
  assert.equal(ask(g, '布布送上锅', at).lines.length, 0)
  assert.equal(ask(g, '一二接手煮', at).lines.length, 0)
  assert.ok(g.bears.every((b) => !b.job))
})
test('an invalid plan cannot execute its valid prefix, buy anything or dispatch a different bear', () => {
  const g = game()
  for (const s of [
    '一二切番茄；x',
    '一二买新衣',
    '布布切双鲜',
    '我拿番茄',
    '一二煮蘑菇右板',
    '布布切蘑菇；',
    '布布到__proto__',
    '布布比心；一二比心；布布比心；一二比心；两只比心',
  ])
    assert.equal(decodePlan(s), undefined)
  const plan = groundedPlan(g, '布布先帮我备菜', '一二切按单')
  executePlan(g, plan, listenAt(g, ''))
  assert.equal(g.bubu.job.type, 'prep')
  assert.equal(g.yier.job, null)
  const previous = g.bubu.job
  assert.equal(ask(g, '布布切番茄；布布拿南瓜').lines.length, 0)
  assert.equal(g.bubu.job, previous)
})
test('same-utterance acoustic evidence can recover an address without erasing objections', () => {
  assert.equal(
    hearRequest('去做番茄汤', { readings: ['你儿', '你儿去'] }).words,
    '一二去做番茄汤',
  )
  assert.equal(
    hearRequest('不过先别动', { phones: 'b ù b ù x iān b ié d òng' }).words,
    '布布先别动',
  )
  for (const s of [
    '我不负责送餐',
    '我不想切',
    '不不送汤',
    '第二锅汤好了吗',
    '不许送',
    '不要煮汤',
  ]) {
    assert.equal(
      hearRequest(s, { phones: 'b ù b ù', readings: ['布布'] }).words,
      s,
    )
  }
})
test('the model sees the full utterance and current scene once, and issues simultaneous assignments', async () => {
  const g = game()
  const calls = [],
    captions = [],
    traces = []
  let channel
  const button = { lastElementChild: {}, setAttribute() {}, blur() {} }
  const core = {
    Channel: class {},
    async invoke(method, args) {
      if (method === 'voice_available' || method === 'request_microphone')
        return true
      if (method === 'listen') channel = args.events
      if (method === 'classify') {
        if (args.input === '玩家：你好') return '闲聊'
        calls.push(args.input)
        return '一二负责切菜；布布负责煮汤'
      }
    },
  }
  const stop = setupVoice(
    core,
    button,
    () => {},
    () => g,
    (text, reply) => {
      if (reply) captions.push(text)
    },
    undefined,
    undefined,
    { trace: (t) => traces.push(t) },
  )
  await button.onclick()
  channel.onmessage(['ready', 'Paraformer'])
  channel.onmessage(['draft', '第二切菜步步煮汤'])
  assert.equal(g.yier.role, 'support')
  channel.onmessage(['utterance', '一二切菜布布煮汤'])
  await new Promise((r) => setImmediate(r))
  assert.equal(calls.length, 1)
  assert.match(calls[0], /菜单番茄蘑菇.*\n玩家：一二切菜布布煮汤/)
  assert.equal(g.yier.role, 'prep')
  assert.equal(g.bubu.role, 'cook')
  assert.deepEqual(captions, ['一二切菜布布煮汤'])
  assert.equal(traces[0].steps[0].plan, '一二负责切菜；布布负责煮汤')
  channel.onmessage(['utterance', '我不负责送餐'])
  channel.onmessage(['utterance', '不不不准动'])
  await new Promise((r) => setImmediate(r))
  assert.equal(g.playerRole, null)
  assert.equal(calls.length, 1)
  assert.equal(g.bubu.stay, true)
  assert.equal(g.yier.stay, false)
  stop()
})
test('helping with a handoff, an indirect fetch, and an interrupted handoff respect the chef and the addressee', () => {
  const g = game()
  g.player.hand = 'st'
  const at = listenAt(g, '')
  const goals = groundedPlan(
    g,
    '布布我把手里这碗汤交给你去送',
    '一二送这锅',
    at,
  )
  executePlan(g, goals, at)
  assert.equal(g.bubu.job.type, 'take')
  assert.ok(!g.yier.job)
  g.handRevision++
  run(g, 1)
  assert.ok(!g.bubu.job)
  g.player.hand = ''
  const plan = groundedPlan(g, '布布帮我拿个番茄呗', '布布拿番茄')
  executePlan(g, plan, listenAt(g, ''))
  assert.equal(g.bubu.job.toPlayer, true)
  until(g, () => g.player.hand === 't')
})
test('the player can finish a tutorial after calling only one partner', () => {
  const g = game()
  g.learning = true
  ask(g, '布布切蘑菇')
  assert.ok(startRelay(g, '布布切个蘑菇'))
  until(g, () => !g.bubu.job)
  const board = firstBowl(g, null).target
  Object.assign(g.player, { x: board.x, z: 1.35 })
  assert.equal(nearest(g), board)
  interact(g)
  assert.equal(g.player.hand, 'cm')
  const step = firstBowl(g, null)
  assert.equal(step.index, 2)
  assert.equal(step.kind, 'm')
})
test('cancelling a walking job releases an old plan and a pose never interrupts cooking', () => {
  const g = game()
  setJob(g, g.yier, { type: 'cook', kind: 't' })
  ask(g, '一二比心')
  assert.equal(g.yier.job.type, 'cook')
  ask(g, '一二到上锅；一二到出餐口')
  ask(g, '一二取消')
  assert.ok(!g.yier.steps)
})
