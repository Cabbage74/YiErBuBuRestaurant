import test from 'node:test'
import assert from 'node:assert/strict'
import { newGame, tick } from '../game/logic.js'
import { instruction, voiceCommand } from '../game/commands.js'

function play() {
  const g = newGame()
  g.mode = 'play'
  return g
}

function until(g, condition, seconds = 15) {
  for (let i = 0; i < seconds * 60 && !condition(); i++) tick(g, 1 / 60)
  assert.ok(condition(), 'expected action did not complete in ' + seconds + 's')
}

for (const id of ['bubu', 'yier']) {
  test(id + ' can fetch, cut, cook and serve by name', () => {
    const g = play(),
      b = g[id]
    const ask = (text, code) => instruction(g, b.name + '，' + text).apply(code)
    ask('去拿蘑菇', 'G')
    until(g, () => b.job?.type === 'hold')
    assert.equal(b.hand, 'm')
    ask('切蘑菇', 'A')
    until(g, () => g.stations.board1.chef === id)
    until(g, () => g.stations.board1.item === 'cm')
    assert.equal(b.job, null)
    ask('用下面那口锅煮蘑菇汤', 'F')
    const pot = g.stations.pot2
    until(g, () => pot.item === 'sm')
    assert.equal(g.stations.board1.item, '')
    assert.equal(b.job.pot, pot.id)
    until(g, () => !pot.timer)
    assert.equal(b.hand, '')
    ask('送蘑菇汤', 'B')
    until(g, () => g.served === 1)
    assert.ok(
      g.events.some(
        ([event, text]) => event === 'serve' && text.startsWith(b.name),
      ),
    )
  })
  test(id + ' can complete a whole order in basic voice mode', () => {
    const g = newGame(),
      b = g[id]
    voiceCommand(g, b.name + '，做一碗番茄汤')
    assert.equal(b.job.type, 'meal')
    g.mode = 'play'
    until(g, () => g.served === 1, 30)
    assert.equal(g.score, 120)
    assert.ok(
      g.events.some(
        ([event, text]) => event === 'serve' && text.startsWith(b.name),
      ),
    )
  })
}

test('two requests can use different boards and pots without blocking each other', () => {
  for (const [food, delay] of [
    ['番茄', 0],
    ['蘑菇', 2],
  ]) {
    const g = play()
    instruction(g, '一二做一碗' + food + '汤').apply('F')
    for (let i = 0; i < delay * 60; i++) tick(g, 1 / 60)
    instruction(g, '布布做一碗蘑菇汤').apply('F')
    let bothChopping = false,
      bothCooking = false
    until(
      g,
      () => {
        const a = g.yier,
          b = g.bubu
        for (const key of ['board', 'pot']) {
          if (a.job?.[key] && b.job?.[key]) {
            assert.notEqual(a.job[key], b.job[key])
            if (key === 'board') bothChopping = true
            else bothCooking = true
          }
        }
        for (const bear of g.bears)
          assert.ok(Math.abs(bear.x) >= 2.87 || Math.abs(bear.z) >= 1.14)
        assert.ok(Math.hypot(a.x - b.x, a.z - b.z) >= 1.399)
        return g.served === 2
      },
      32,
    )
    assert.ok(bothChopping && bothCooking)
    assert.equal(g.score, 240)
    for (const b of g.bears)
      assert.ok(
        g.events.some(
          ([event, text]) => event === 'serve' && text.startsWith(b.name),
        ),
      )
  }
})

test('automatic work follows position when teammates trade places', () => {
  const g = play()
  g.bubu.x = -4.7
  g.yier.x = 4.7
  until(g, () => g.stations.board1.chef === 'bubu')
  g.stations.pot1.item = 'sm'
  until(g, () => g.yier.job?.type === 'deliver')
  until(g, () => g.served === 1)
})

test('an explicit request can take over automatic prep and be cancelled mid-chop', () => {
  const g = play()
  until(g, () => g.yier.cutting)
  instruction(g, '布布切番茄').apply('A')
  assert.equal(g.yier.job, null)
  until(g, () => g.bubu.cutting)
  instruction(g, '布布先别切了').apply('C')
  assert.equal(g.bubu.hand, 't')
  assert.equal(g.stations.board1.chef, null)
  assert.equal(g.stations.board1.item, '')
  assert.ok(g.bubu.paused)
})

test('the second board stays available when the first already has food', () => {
  const g = play()
  until(g, () => g.stations.board1.item === 'ct')
  instruction(g, '布布切菜').apply('A')
  until(g, () => g.stations.board2.item === 'cm')
  assert.equal(g.stations.board1.item, 'ct')
  instruction(g, '一二煮蘑菇汤').apply('F')
  until(g, () => g.stations.pot1.item === 'sm' || g.stations.pot2.item === 'sm')
  assert.equal(g.stations.board1.item, 'ct')
  assert.equal(g.stations.board2.item, '')
})

test('a clipped name overrides proximity without confusing pot numbers', () => {
  const g = play()
  g.yier.x = 4.7
  g.bubu.x = -4.7
  instruction(g, '二，帮我做一碗番茄汤').apply('F')
  assert.equal(g.yier.job.type, 'meal')
  assert.equal(g.bubu.job, null)
  g.stations.pot2.item = 'sm'
  instruction(g, '二号锅送出去').apply('B')
  assert.equal(g.bubu.job.pot, 'pot2')
  assert.equal(g.yier.job.type, 'meal')
})
