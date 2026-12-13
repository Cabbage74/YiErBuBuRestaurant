import test from 'node:test'
import assert from 'node:assert/strict'
import { newGame, tick, interact, nearest } from '../game/logic.js'
function advance(g, sec, x = 0, z = 0) {
  for (let i = 0; i < Math.round(sec * 60); i++) tick(g, 1 / 60, x, z)
}
const play = () => ({ ...newGame(), mode: 'play' })
test('ready, timed finish and fresh restart', () => {
  const g = newGame()
  advance(g, 1)
  assert.equal(g.left, 180)
  g.mode = 'play'
  advance(g, 181)
  assert.equal(g.mode, 'over')
  assert.equal(g.left, 0)
  assert.equal(g.score, 0)
  assert.equal(play().stations.board1.item, '')
})
test('move, collect mushroom, chop, cook and serve with player controls', () => {
  const g = play()
  function use(id, h) {
    assert.equal(nearest(g)?.id, id)
    interact(g)
    assert.equal(g.player.hand, h)
  }
  advance(g, 1.55, -1)
  advance(g, 0.36, 0, -1)
  use('m', 'm')
  advance(g, 1.71, 1)
  use('board2', '')
  assert.equal(g.stations.board2.chef, 'player')
  advance(g, 1.6)
  assert.equal(g.player.hand, 'cm')
  advance(g, 1.27, 1)
  use('pot2', '')
  use('pot2', '')
  advance(g, 5.1)
  use('pot2', 'sm')
  advance(g, 1.4, 0, -1)
  advance(g, 1.42, -1)
  use('hatch', '')
  assert.equal(g.score, 120)
  assert.equal(g.served, 1)
})
test('Yier preps and Bubu delivers a neglected soup', () => {
  const g = play()
  advance(g, 8)
  assert.equal(g.stations.board1.item, 'ct')
  advance(g, 0.26, -1)
  advance(g, 0.36, 0, -1)
  interact(g)
  assert.equal(g.player.hand, 'ct')
  advance(g, 1.9, 1)
  interact(g)
  assert.equal(g.stations.pot2.item, 'st')
  advance(g, 10, 0, -1)
  assert.equal(g.score, 0)
  advance(g, 9, 0, 0)
  assert.equal(g.score, 120)
})
test('island collision and bin recovery', () => {
  const g = play()
  advance(g, 1, 0, -1)
  assert.ok(g.player.z >= 1.14)
  advance(g, 1, 0, 1)
  advance(g, 1.5, 1)
  g.player.hand = 'cm'
  assert.equal(nearest(g).id, 'bin')
  interact(g)
  assert.equal(g.player.hand, '')
})
test('chopping is timed, cannot be skipped, and gives the player the result once', () => {
  const g = play()
  Object.assign(g.player, { x: -1.21, z: 1.42, hand: 't' })
  interact(g)
  advance(g, 0.8, 1)
  assert.equal(g.player.x, -1.21)
  assert.equal(g.stations.board1.item, 't')
  assert.ok(g.stations.board1.timer > 0)
  interact(g)
  assert.equal(g.player.hand, '')
  advance(g, 0.8)
  assert.equal(g.player.hand, 'ct')
  assert.equal(g.stations.board1.item, '')
  assert.equal(g.stations.board1.chef, null)
})
test('Yier needs time to chop too, and the board is reserved until completion', () => {
  const g = play()
  // The turn before walking changes arrival time. Check the chop itself.
  for (let frame = 0; frame < 8 * 60 && !g.prep.cutting; frame++)
    tick(g, 1 / 60)
  assert.equal(g.prep.cutting, 1.6)
  Object.assign(g.player, { x: -1.2, z: 1.51 })
  interact(g)
  assert.equal(g.player.hand, '')
  advance(g, 1.6)
  interact(g)
  assert.equal(g.player.hand, 'ct')
})
test('Bubu faces the real displacement while patrolling, yielding and delivering', () => {
  const g = play()
  const b = g.runner
  let up = 0,
    down = 0,
    carried = 0,
    stopped = 0
  for (let i = 0; i < 60 * 25; i++) {
    if (i === 60 * 10)
      Object.assign(g.stations.pot2, { item: 'sm', readyAge: 8 })
    const { x, z, step } = b
    tick(
      g,
      1 / 60,
      i >= 420 && i < 478 ? 1 : i >= 478 && i < 536 ? -1 : 0,
      i >= 350 && i < 378 ? -1 : 0,
    )
    const dx = b.x - x,
      dz = b.z - z,
      d = Math.hypot(dx, dz)
    if (d > 1e-5) {
      assert.ok(b.moving && b.step > step)
      assert.ok((dx * Math.sin(b.a) + dz * Math.cos(b.a)) / d > 0.9999)
      if (i < 420) {
        if (dz < -0.01) up++
        if (dz > 0.01) down++
      }
      if (b.hand) carried++
    } else {
      assert.equal(b.moving, false)
      if (i < 420) stopped++
    }
  }
  assert.ok(up > 45 && down > 45 && stopped > 60 && carried > 60)
  assert.equal(g.served, 1)
})
