import test from 'node:test'
import assert from 'node:assert/strict'
import { newGame, nearest, interact, tick } from '../game/logic.js'
import { firstBowl } from '../game/lesson.js'
import { levels, objective } from '../game/levels.js'
import { walkable } from '../game/delivery.js'

const keys = { A: [-1, 0], D: [1, 0], W: [0, -1], S: [0, 1] }
function practice() {
  const g = newGame(levels[0])
  g.learning = true
  g.mode = 'play'
  return g
}
const watch = (g) => firstBowl(g, nearest(g))
function move(g, ticks, key) {
  const [x, z] = keys[key] || [0, 0]
  for (let i = 0; i < ticks; i++) tick(g, 1 / 60, x, z)
}

test('a new chef can follow only the displayed keys at different reaction times', () => {
  for (const delay of [1, 5, 9, 14, 18]) {
    const g = practice()
    move(g, 6000)
    assert.equal(g.left, 90)
    assert.deepEqual(g.age, [0, 0])
    assert.ok(g.bears.every((b) => !b.job && !b.hand))
    const taps = []
    for (let i = 0; i < 1500 && !g.served; i++) {
      const step = watch(g)
      if (step.ready) {
        taps.push(step.index)
        interact(g)
        if (!g.served) interact(g)
      } else {
        if (!step.waiting) assert.ok(step.key in keys, step.task)
        move(g, delay, step.key)
      }
    }
    assert.deepEqual(taps, [0, 1, 2, 3, 4], 'reaction ' + delay)
    assert.equal(g.counts.t, 1)
    assert.equal(g.byChef.player, 1)
    assert.equal(g.cuts.player, 1)
    assert.equal(g.pours.player, 1)
    assert.equal(g.score, 120)
    assert.equal(g.left, 90)
    g.learning = false
    move(g, 60)
    assert.ok(Math.abs(g.left - 89) < 1e-5)
    assert.equal(objective(g.level, g).stars, 0)
  }
})

test('the alternate crate, cutting board and pot give a complete mushroom lesson', () => {
  const g = practice()
  function use(x, z) {
    Object.assign(g.player, { x, z })
    interact(g)
    return watch(g)
  }
  assert.equal(use(-6.5, 1.86).kind, 'm')
  assert.ok(use(1.21, 1.46).waiting)
  assert.equal(g.stations.board2.chef, 'player')
  move(g, 110)
  assert.equal(g.player.hand, 'cm')
  assert.equal(use(6.48, 1.86).cue, 'bubbles')
  assert.equal(g.stations.pot2.item, 'sm')
  assert.equal(use(-6.5, -1.86).target, g.stations.pot2)
  move(g, 360)
  assert.equal(watch(g).cue, 'ladle')
  assert.equal(use(6.43, 1.86).cue, 'counter')
  use(6.46, 4.03)
  assert.equal(g.player.hand, 'sm')
  use(0, -3.7)
  assert.equal(g.counts.m, 1)
})

test('directions recover if a beginner wanders to the other side of the island', () => {
  for (const hand of ['', 't', 'ct', 'st'])
    for (const x of [-6.75, -3.1, -1, 0, 3.1, 6.75])
      for (const z of [-4.15, -1.26, 0, 1.26, 4.15]) {
        if (!walkable(x, z)) continue
        const g = practice()
        Object.assign(g.player, { x, z, hand })
        for (let i = 0; i < 85 && !watch(g).ready; i++) move(g, 8, watch(g).key)
        assert.ok(watch(g).ready, JSON.stringify({ hand, x, z, end: g.player }))
      }
})
