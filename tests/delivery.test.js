import test from 'node:test'
import assert from 'node:assert/strict'
import { newGame, tick, interact } from '../game/logic.js'
import { setupVoice } from '../game/voice.js'
import { instruction, voiceCommand } from '../game/commands.js'

const ask = '布布，帮我送汤！'
function cooking() {
  const g = newGame()
  g.mode = 'play'
  Object.assign(g.player, { x: 6.75, z: 1.86, hand: 'cm' })
  interact(g)
  return g
}
function advance(g, seconds) {
  for (let i = 0; i < seconds * 60; i++) tick(g, 1 / 60)
}

test('a spoken request can be made while cooking but never shortens cooking', () => {
  const g = cooking()
  assert.match(voiceCommand(g, ask), /布布来送蘑菇汤/)
  advance(g, 4.9)
  assert.equal(g.stations.pot2.item, 'sm')
  assert.equal(g.bubu.hand, '')
  advance(g, 1)
  assert.equal(g.bubu.hand, 'sm')
  assert.match(voiceCommand(g, ask), /正在送/)
  advance(g, 4)
  assert.equal(g.served, 1)
  assert.equal(g.score, 120)
  assert.equal(
    g.bears.some((b) => b.job?.type === 'deliver'),
    false,
  )
})

test('no command keeps the six-second wait, even with player parked at the pot', () => {
  const g = cooking()
  advance(g, 11)
  assert.equal(g.stations.pot2.item, 'sm')
  advance(g, 8)
  assert.equal(g.served, 1)
})

test('either pot can be delivered around a stationary player at either station or on the route', () => {
  for (const id of ['pot1', 'pot2']) {
    for (const [x, z] of [
      [6.56, 1.86],
      [6.56, -1.86],
      [0.6, -4.05],
      [1.7, -4.15],
      [4, -3.21],
      [3.12, -1.26],
    ]) {
      const g = newGame()
      g.mode = 'play'
      Object.assign(g.player, { x, z })
      Object.assign(g.stations[id], { item: 'st', timer: 5 })
      voiceCommand(g, ask)
      for (let i = 0; i < 600; i++) {
        tick(g, 1 / 60)
        assert.ok(Math.abs(g.bubu.x) >= 2.87 || Math.abs(g.bubu.z) >= 1.14)
      }
      assert.equal(g.served, 1, id + ' parked at ' + [x, z])
    }
  }
})

test('specific soup wins over proximity, a pending trip cannot be overwritten', () => {
  const g = cooking()
  assert.match(voiceCommand(g, '布布，帮我送番茄汤'), /还没有番茄汤/)
  Object.assign(g.stations.pot1, { item: 'st', timer: 1 })
  assert.match(
    voiceCommand(g, '步步 请你帮忙送一下西红柿汤吧。'),
    /布布来送番茄汤/,
  )
  assert.match(voiceCommand(g, ask), /已经接了番茄汤/)
  advance(g, 3)
  assert.equal(g.bubu.hand, 'st')
  assert.equal(g.stations.pot2.item, 'sm')
})

test('unnamed soup prefers the player’s pot, otherwise the earliest ready one', () => {
  for (const near of [true, false]) {
    const g = cooking()
    if (!near) g.player.x = 4
    Object.assign(g.stations.pot1, { item: 'st', timer: 1 })
    voiceCommand(g, ask)
    assert.equal(g.bubu.job?.pot, near ? 'pot2' : 'pot1')
  }
})

test('taking over clears only this batch and does not reserve the next one', () => {
  const g = cooking()
  advance(g, 5.1)
  voiceCommand(g, ask)
  interact(g)
  assert.equal(g.player.hand, 'sm')
  assert.equal(
    g.bears.some((b) => b.job?.type === 'deliver'),
    false,
  )
  g.player.hand = 'ct'
  interact(g)
  advance(g, 10)
  assert.equal(g.stations.pot2.item, 'st')
  assert.equal(g.score, 0)
})

test('silence, negation and unavailable orders cannot create a trip', () => {
  const g = newGame()
  assert.match(voiceCommand(g, ask), /开始营业/)
  g.mode = 'play'
  assert.match(voiceCommand(g, ask), /锅里/)
  g.stations.pot1.item = 'sm'
  for (const words of [
    '',
    '布布不要送汤',
    '帮我送汤',
    '布布，帮我送汤了吗',
    '布布，送汤，不用送了',
  ]) {
    assert.equal(voiceCommand(g, words), undefined)
  }
  g.mode = 'over'
  assert.equal(voiceCommand(g, ask), undefined)
  assert.equal(
    g.bears.some((b) => b.job?.type === 'deliver'),
    false,
  )
})

test('voice is opt-in, acts once on final text, and ignores stale channels and denied permission', async () => {
  const button = {
    hidden: true,
    lastElementChild: {},
    setAttribute() {},
    blur() {},
  }
  const channels = [],
    messages = [],
    requests = []
  const core = {
    Channel: class {},
    async invoke(method, args) {
      requests.push(method)
      if (method === 'voice_available' || method === 'request_microphone')
        return true
      if (method === 'classify') throw Error('model missing')
      if (method === 'listen') channels.push(args.events)
    },
  }
  let g = cooking()
  const stop = setupVoice(
    core,
    button,
    (text) => messages.push(text),
    () => g,
  )
  await Promise.resolve()
  assert.deepEqual(requests, ['voice_available'])
  assert.equal(button.hidden, false)
  await button.onclick()
  channels[0].onmessage(['ready', ''])
  channels[0].onmessage(['partial', ask])
  assert.equal(
    g.bears.some((b) => b.job?.type === 'deliver'),
    false,
  )
  channels[0].onmessage(['segment', '["布布，"]'])
  await new Promise((resolve) => setTimeout(resolve, 90))
  channels[0].onmessage(['segment', '["帮我送汤"]'])
  await new Promise((resolve) => setTimeout(resolve, 90))
  assert.equal(g.bubu.job?.pot, 'pot2')
  stop()
  assert.equal(requests.at(-1), 'stop_listening')
  g = cooking()
  await button.onclick()
  channels[0].onmessage(['segment', JSON.stringify([ask])])
  channels[1].onmessage(['error', '请允许麦克风'])
  channels[1].onmessage(['segment', JSON.stringify([ask])])
  assert.equal(
    g.bears.some((b) => b.job?.type === 'deliver'),
    false,
  )
  assert.equal(messages.at(-1), '请允许麦克风')
  assert.equal(button.lastElementChild.textContent, '开启语音')
})

test('Bubu can leave a corner after being pushed against both walls', () => {
  const g = cooking()
  Object.assign(g.player, { x: 6.75, z: 4.15 })
  Object.assign(g.bubu, { x: 6.75, z: 4.15 })
  voiceCommand(g, ask)
  advance(g, 10)
  assert.equal(g.served, 1)
})

test('Bubu eases sideways before a walking or sprinting chef reaches the corner', () => {
  for (const dash of [false, true]) {
    const g = newGame()
    g.mode = 'play'
    Object.assign(g.player, { x: 6.75, z: -1 })
    Object.assign(g.bubu, { x: 6.75, z: 4.15 })
    const speeds = []
    for (let i = 0; i < 72; i++) {
      const { x, z } = g.bubu
      tick(g, 1 / 60, 0, 1, dash)
      const speed = Math.hypot(g.bubu.x - x, g.bubu.z - z) * 60
      if (speed > 0) speeds.push(speed)
      assert.ok(speed <= 3.6)
      assert.ok(Math.hypot(g.bubu.x - g.player.x, g.bubu.z - g.player.z) >= 1.4)
      assert.ok(Math.abs(g.bubu.z - 4.15) < 1e-6)
    }
    assert.ok(speeds.length > 30)
    assert.ok(speeds[0] < 0.5 && speeds.at(-1) < 0.5)
    assert.ok(Math.max(...speeds) > 2.25)
  }
})

test('a corner sidestep is continuous and takes the same time at different frame rates', () => {
  for (const fps of [30, 60, 120]) {
    const g = cooking()
    Object.assign(g.player, { x: 6.75, z: 4.15 })
    Object.assign(g.bubu, { x: 6.75, z: 4.15 })
    for (let i = 0; i < fps * 0.7; i++) {
      const { x, z } = g.bubu
      tick(g, 1 / fps)
      assert.ok(Math.hypot(g.bubu.x - x, g.bubu.z - z) <= 3.6 / fps)
      if (i + 1 === fps * 0.3) {
        const d = Math.hypot(g.bubu.x - 6.75, g.bubu.z - 4.15)
        assert.ok(d > 0.68 && d < 0.75)
      }
    }
    assert.ok(Math.hypot(g.bubu.x - 6.75, g.bubu.z - 4.15) >= 1.4)
  }
})

test('walking or sprinting straight at Bubu from two units away never crosses the dodge', () => {
  for (const fps of [30, 60, 120]) {
    for (const dash of [false, true]) {
      const g = newGame()
      g.mode = 'play'
      const { x, z } = g.bubu
      Object.assign(g.player, { x, z: z + 2 })
      for (let i = 0; i < fps; i++) {
        tick(g, 1 / fps, 0, -1, dash)
        const expectedZ = Math.max(
          -4.15,
          z + 2 - ((i + 1) * (dash ? 7.5 : 4.65)) / fps,
        )
        assert.equal(g.player.x, x)
        assert.ok(Math.abs(g.player.z - expectedZ) < 1e-8)
        assert.ok(
          Math.hypot(g.bubu.x - g.player.x, g.bubu.z - g.player.z) >=
            1.7 - 1e-8,
        )
      }
      assert.ok(g.player.z < z, 'the player can continue past the sidestep')
    }
  }
})

test('the same keys give identical player motion with Bubu in the way or across the room', () => {
  for (const dash of [false, true]) {
    const g = newGame()
    const empty = newGame()
    g.mode = empty.mode = 'play'
    Object.assign(empty.bubu, { x: 0.6, z: -4.05 })
    empty.bubu.paused = true
    const speed = dash ? 7.5 : 4.65
    for (const [dx, dz, length] of [
      [1, 0, 4.78],
      [0, -1, 3.5],
      [1, -1, 2],
      [0, 1, 8],
      [0, -1, 6],
      [-1, -1, 2],
    ]) {
      for (let i = 0; i < Math.round((60 * length) / speed); i++) {
        tick(g, 1 / 60, dx, dz, dash)
        tick(empty, 1 / 60, dx, dz, dash)
        assert.deepEqual(g.player, empty.player)
      }
    }
  }
})

test('a quick turn towards the sidestep leaves room to pass and Bubu resumes delivery', () => {
  const g = cooking()
  Object.assign(g.player, { x: 4.78, z: 2.8 })
  voiceCommand(g, ask)
  for (const [dx, dz] of [
    [0, -1],
    [1, 1],
    [0, 1],
    [-1, 0],
  ]) {
    for (let i = 0; i < 30; i++) {
      tick(g, 1 / 60, dx, dz, true)
      assert.ok(
        Math.hypot(g.bubu.x - g.player.x, g.bubu.z - g.player.z) >= 1.5 - 1e-8,
      )
    }
  }
  advance(g, 12)
  assert.equal(g.served, 1)
})

test('continuous pursuit never stops the chef or teleports Bubu through the chef', () => {
  const g = cooking()
  const empty = newGame()
  empty.mode = 'play'
  Object.assign(empty.bubu, { x: 0.6, z: -4.05 })
  empty.bubu.paused = true
  Object.assign(g.player, { x: 4.78, z: 2.8 })
  Object.assign(empty.player, g.player)
  voiceCommand(g, ask)
  for (let i = 0; i < 240; i++) {
    const { x, z } = g.bubu
    const dx = x - g.player.x,
      dz = z - g.player.z
    tick(g, 1 / 60, dx, dz, true)
    tick(empty, 1 / 60, dx, dz, true)
    assert.deepEqual(g.player, empty.player)
    assert.ok(dx * (g.bubu.x - g.player.x) + dz * (g.bubu.z - g.player.z) > 0)
    assert.ok(Math.hypot(g.bubu.x - x, g.bubu.z - z) <= (7.5 + 3.6) / 60 + 1e-8)
    assert.ok(Math.abs(g.bubu.x) >= 2.87 || Math.abs(g.bubu.z) >= 1.14)
  }
  advance(g, 12)
  assert.equal(g.served, 1)
})

test('Bubu can use the edge of the back aisle when the chef stands in the middle', () => {
  const g = cooking()
  Object.assign(g.player, { x: 2.75, z: -2.65 })
  voiceCommand(g, ask)
  for (let i = 0; i < 720; i++) {
    tick(g, 1 / 60)
    assert.equal(g.player.x, 2.75)
    assert.equal(g.player.z, -2.65)
    assert.ok(
      Math.hypot(g.bubu.x - g.player.x, g.bubu.z - g.player.z) >= 1.5 - 1e-8,
    )
  }
  assert.equal(g.served, 1)
})

test('real-time captions never dispatch, and a pending model result cannot act after pause', async () => {
  const button = {
    hidden: true,
    lastElementChild: {},
    setAttribute() {},
    blur() {},
  }
  let events, reply
  const calls = [],
    captions = []
  const game = cooking()
  const stop = setupVoice(
    {
      Channel: class {},
      async invoke(method, args) {
        if (method === 'voice_available' || method === 'request_microphone')
          return true
        if (method === 'listen') events = args.events
        if (method === 'classify') {
          calls.push(args.input)
          if (calls.length === 1) return 'D'
          return new Promise((resolve) => {
            reply = resolve
          })
        }
      },
    },
    button,
    () => {},
    () => game,
    (text) => captions.push(text),
  )
  await button.onclick()
  events.onmessage(['ready', ''])
  events.onmessage(['partial', ask])
  assert.equal(captions.at(-1), ask)
  assert.equal(calls.length, 1)
  events.onmessage(['segment', '["不不送","布布送"]'])
  events.onmessage(['segment', '["蘑菇糖","蘑菇汤"]'])
  await new Promise((resolve) => setTimeout(resolve, 90))
  assert.equal(calls.length, 2)
  assert.match(calls.at(-1), /玩家：布布送蘑菇汤/)
  stop()
  reply('B')
  await new Promise((resolve) => setImmediate(resolve))
  assert.equal(
    game.bears.some((b) => b.job?.type === 'deliver'),
    false,
  )
})

test('Yier can change an ingredient mid-chop and return the previous one', () => {
  const g = newGame()
  instruction(g, '一二，备点番茄').apply('A')
  assert.equal(g.mode, 'ready')
  g.mode = 'play'
  for (let i = 0; i < 480 && !g.yier.cutting; i++) tick(g, 1 / 60)
  assert.equal(g.stations.board1.chef, 'yier')
  instruction(g, '先别切番茄了改切蘑菇').apply('A')
  assert.equal(g.yier.hand, 't')
  assert.equal(g.stations.board1.chef, null)
  advance(g, 12)
  assert.equal(g.stations.board1.item, 'cm')
  assert.equal(g.yier.job?.kind ?? '', '')
})

test('cancelling prep never clears a player chop and automatic prep can resume', () => {
  const g = newGame()
  g.mode = 'play'
  Object.assign(g.player, { x: -1.21, z: 1.42, hand: 'm' })
  interact(g)
  instruction(g, '一二来点西红柿').apply('A')
  instruction(g, '一二别切了').apply('A')
  advance(g, 9)
  assert.equal(g.player.hand, 'cm')
  assert.equal(g.stations.board1.item, '')
  instruction(g, '一二继续备菜').apply('A')
  advance(g, 10)
  assert.equal(g.stations.board1.item, 'ct')
})

test('changing pots, withdrawing a request and explicitly restarting respect player reservations', () => {
  const g = cooking()
  Object.assign(g.stations.pot1, { item: 'st', timer: 2 })
  instruction(g, '上面这锅麻烦你端出去').apply('B')
  assert.equal(g.bubu.job?.pot, 'pot1')
  instruction(g, '改成另外一锅').apply('B')
  assert.equal(g.bubu.job?.pot, 'pot2')
  assert.equal(g.stations.pot1.keep, true)
  instruction(g, '别送了我自己来').apply('B')
  advance(g, 18)
  assert.equal(g.served, 0)
  instruction(g, '把蘑菇汤端出去').apply('B')
  advance(g, 10)
  assert.equal(g.served, 1)
  assert.equal(g.stations.pot1.item, 'st')
})

test('this pot is captured at speech time and a later batch cannot receive an old order', () => {
  const g = cooking()
  Object.assign(g.stations.pot1, { item: 'st', timer: 1 })
  const first = instruction(g, '这锅你来')
  g.player.z = -1.86
  first.apply('B')
  assert.equal(g.bubu.job?.pot, 'pot2')
  const delayed = instruction(g, '送下面那锅')
  g.player.z = 1.86
  g.stations.pot2.timer = 0
  interact(g)
  g.player.hand = 'cm'
  interact(g)
  delayed.apply('B')
  assert.equal(
    g.bears.some((b) => b.job?.type === 'deliver'),
    false,
  )
  for (const phrase of ['我去切蘑菇', '我想吃番茄汤', '汤送了吗', '不不送汤']) {
    instruction(g, phrase).apply('B')
    assert.equal(
      g.bears.some((b) => b.job?.type === 'deliver'),
      false,
    )
  }
})

test('two halves of a withdrawal cannot reserve both pots', () => {
  const g = cooking()
  Object.assign(g.stations.pot1, { item: 'st', timer: 4 })
  instruction(g, '上面那锅交给你了').apply('B')
  instruction(g, '别送了').apply('C')
  advance(g, 1)
  instruction(g, '我自己来').apply('C')
  assert.equal(g.stations.pot1.keep, true)
  assert.equal(g.stations.pot2.keep, false)
})
