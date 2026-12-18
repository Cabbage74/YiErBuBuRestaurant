import test from 'node:test'
import assert from 'node:assert/strict'
import {
  newGame,
  action,
  interact,
  tick,
  owner,
  motion,
  suggestion,
} from '../game/logic.js'
import {
  levels,
  classic,
  objective,
  journal,
  recordKey,
  valueOfOrder,
  names,
  contribution,
} from '../game/levels.js'
import { instruction } from '../game/commands.js'
import { splitOrders, explicitCode } from '../game/language.js'
import { changeRole, priorities, statusOf } from '../game/team.js'

function open(index = 0) {
  const g = newGame(levels[index])
  g.mode = 'play'
  return g
}
function ask(g, words) {
  return splitOrders(words)
    .map((text) => instruction(g, text).apply(explicitCode(text) || 'D'))
    .join(' ')
}
function advance(g, seconds) {
  for (let i = 0; i < Math.round(seconds * 60); i++) tick(g, 1 / 60)
}
function until(g, done, limit = 35) {
  for (let i = 0; i < 60 * limit && !done(); i++) tick(g, 1 / 60)
  assert.ok(done(), g.bears.map(statusOf).join(' / ') + ' after ' + limit + 's')
}
function use(g, id) {
  const s = g.stations[id]
  Object.assign(g.player, {
    x: Math.max(-6.7, Math.min(6.7, s.x)),
    z: id.startsWith('board') ? 1.28 : Math.max(-4.1, Math.min(4.1, s.z)),
  })
  interact(g)
}
test('all six shifts have reachable first and second stars, a shared third star and a free-play alternative', () => {
  assert.equal(levels.length, 6)
  assert.equal(newGame().level, classic)
  for (const [i, l] of levels.entries()) {
    const g = open(i)
    assert.equal(g.orders.join(''), l.menu)
    assert.equal(Math.sign(g.stations.pot1.x), l.mirror ? -1 : 1)
    for (const k of l.menu)
      if (k !== 'x') assert.equal(g.stations[k].x, -g.stations.pot1.x)
    g.served = l.stars[0]
    if (i !== 0) assert.equal(objective(l, g).stars, 0)
    if (l.feature) g.counts[l.feature] = l.quota
    for (const k of l.menu) g.counts[k] ||= 1
    if (l.chain) g.bestCombo = l.chain
    assert.equal(objective(l, g).stars, 1)
    g.served = l.stars[2]
    assert.equal(objective(l, g).stars, 2)
    Object.assign(g.contributed, { player: true, yier: true, bubu: true })
    assert.equal(objective(l, g).stars, 3)
  }
})
test('records are monotonic, unlock the next island and survive bad data and blocked storage', () => {
  const data = new Map()
  const store = {
    getItem: (k) => data.get(k),
    setItem: (k, v) => data.set(k, v),
  }
  data.set(recordKey, '[{"score":-3,"stars":12,"served":"bad"}]')
  const book = journal(store)
  assert.deepEqual(book.best[0], { stars: 0, score: 0, served: 0 })
  const g = open()
  g.score = 560
  g.served = 5
  assert.deepEqual(book.save(g), { improved: true, stored: true })
  g.score = 80
  g.served = 1
  assert.equal(book.save(g).improved, false)
  const loaded = journal(store)
  assert.equal(loaded.total, 2)
  assert.equal(loaded.next, 1)
  assert.deepEqual(loaded.best[0], { stars: 2, score: 560, served: 5 })
  data.set(recordKey, '{')
  assert.equal(journal(store).next, 0)
  const fallback = journal()
  assert.equal(fallback.save(open()).stored, false)
  g.served = 3
  fallback.save(g)
  assert.equal(fallback.next, 1)
})
test('two different ingredients are required for the special pot in either order', () => {
  for (const first of ['t', 'm']) {
    const g = open(5)
    g.bears.forEach((b) => (b.paused = true))
    const pan = g.stations.pot1
    const second = first === 't' ? 'm' : 't'
    function chop(k) {
      use(g, k)
      use(g, 'board1')
      advance(g, 1.7)
      assert.equal(g.player.hand, 'c' + k)
    }
    chop(first)
    use(g, 'pot1')
    assert.equal(pan.base, first)
    assert.equal(pan.timer, 0)
    assert.equal(pan.item, '')
    chop(first)
    use(g, 'pot1')
    assert.equal(g.player.hand, 'c' + first)
    assert.ok(action(g, pan).includes(names[second]))
    use(g, 'bin')
    chop('p')
    use(g, 'pot1')
    assert.equal(g.player.hand, 'cp')
    use(g, 'pot2')
    assert.equal(g.stations.pot2.item, 'sp')
    chop(second)
    use(g, 'pot1')
    assert.equal(pan.item, 'sx')
    assert.equal(pan.base, '')
    assert.equal(pan.timer, 5)
    use(g, 'pot1')
    assert.equal(g.player.hand, '')
    advance(g, 5.1)
    use(g, 'pot1')
    use(g, 'hatch')
    assert.equal(g.score, 180)
    assert.equal(g.byChef.player, 1)
    assert.equal(g.passes, 0)
  }
})
for (const [id, other] of [
  ['bubu', 'yier'],
  ['yier', 'bubu'],
]) {
  for (const [index, kind] of [
    [1, 'p'],
    [3, 'x'],
    [5, 'x'],
  ]) {
    test(
      id +
        ' can independently make and serve ' +
        names[kind] +
        ' on ' +
        levels[index].name,
      () => {
        const g = open(index)
        g[other].paused = true
        ask(g, g[id].name + '做一碗' + names['s' + kind])
        if (kind === 'x') until(g, () => !!g.stations.pot1.base)
        until(g, () => g.served === 1, 50)
        assert.equal(g.byChef[id], 1)
        assert.equal(g.counts[kind], 1)
        assert.equal(g.passes, 0)
      },
    )
  }
  test(
    id +
      ' prepares once, handing a portion to their partner without duplicating ingredients',
    () => {
      const g = open()
      ask(g, g[id].name + '切番茄，' + g[other].name + '做一碗番茄汤')
      advance(g, 1)
      assert.equal(g[other].blocked, '等' + g[id].name + '切菜')
      until(g, () => g.served === 1)
      assert.equal(g.byChef[other], 1)
      assert.equal(g.passes, 1)
      assert.equal(g.triples, 0)
      assert.equal(g.score, 140)
    },
  )
  test(
    id +
      ' can wait for the other cook and deliver, then repeat a complete order',
    () => {
      const g = open()
      ask(g, g[other].name + '煮蘑菇汤，' + g[id].name + '送蘑菇汤')
      assert.equal(g[id].job.type, 'relay')
      until(g, () => g[id].job?.type === 'deliver')
      assert.equal(owner(g, g[id].job.pot), g[id])
      until(g, () => g.served === 1)
      assert.equal(g.byChef[id], 1)
      ask(g, g[id].name + '做碗番茄汤')
      until(g, () => g[id].hand === 'st')
      ask(g, '再来一碗')
      assert.equal(g[id].followUp, 't')
      until(g, () => g.served === 3, 45)
      assert.equal(g.counts.t, 2)
    },
  )
}
test('a chopped portion keeps its real contributors through player cooking and a bear delivery', () => {
  const g = open()
  ask(g, '一二帮我切蘑菇')
  until(g, () => g.stations.board1.item === 'cm')
  assert.equal(contribution(g, 'yier'), '一二切了 1 份')
  use(g, 'board1')
  use(g, 'pot2')
  ask(g, '布布帮我把下面那锅端出去')
  until(g, () => g.served)
  assert.equal(g.triples, 1)
  assert.equal(g.passes, 1)
  assert.equal(contribution(g, 'player', '我'), '我下锅 1 次')
  assert.equal(contribution(g, 'bubu'), '布布送了 1 碗')
  assert.equal(g.score, 200)
  assert.ok(g.events.some(([, s]) => s?.includes('三人接力')))
  assert.equal(g.stations.board1.helpers, null)
  assert.equal(g.stations.pot2.helpers, null)
  assert.equal(g.bubu.helpers, null)
})
test('time-limited guest and streak bonuses expire and score only once', () => {
  const g = open(4)
  g.bears.forEach((b) => (b.paused = true))
  advance(g, 32.1)
  const k = g.express.kind
  assert.equal(valueOfOrder(g, g.orders.indexOf(k)), 180)
  g.player.hand = 's' + k
  use(g, 'hatch')
  assert.equal(g.express, null)
  assert.equal(g.expressCount, 1)
  for (let i = 0; i < 6; i++) {
    g.player.hand = 's' + k
    const score = g.score
    use(g, 'hatch')
    assert.equal(g.score - score, 120 + 10 * Math.min(i + 1, 4))
  }
  assert.equal(g.bestCombo, 7)
  advance(g, 16.1)
  assert.equal(g.combo, 0)
  advance(g, 32.15)
  assert.ok(g.express)
  advance(g, 24.2)
  assert.equal(g.express, null)
  assert.equal(g.expressCount, 1)
  assert.equal(g.bestCombo, 7)
})
test('kitchen priorities use unfinished objectives, teammate commitments, express and player claims', () => {
  const g = open(1)
  assert.equal(priorities(g)[0], 'p')
  g.counts.p = 2
  g.express = { kind: 'm', left: 16 }
  assert.equal(priorities(g)[0], 'm')
  ask(g, '我来做蘑菇汤')
  assert.equal(priorities(g)[0], 'p')
  assert.equal(g.playerDish, 'm')
  g.player.hand = 'cm'
  use(g, 'pot2')
  assert.equal(g.playerDish, null)
  assert.equal(priorities(g)[0], 'p')
})
test('an empty-pot wait can be broken by parking food, serving and resuming the original request', () => {
  const g = open()
  g.bubu.paused = true
  for (const id of ['pot1', 'pot2']) g.stations[id].item = 'st'
  g.stations.pot2.keep = true
  ask(g, '一二帮我做碗蘑菇汤')
  until(g, () => g.yier.resumeJob)
  assert.equal(g.yier.job.pot, 'pot1')
  until(g, () => g.counts.m === 1, 55)
  assert.equal(g.counts.t, 1)
  assert.equal(g.stations.pot2.item, 'st')
  assert.equal(g.stations.pot2.keep, true)
})
test('both bears autonomously complete a full voyage from either starting side', () => {
  for (const [i, l] of levels.entries())
    for (const swap of [false, true]) {
      const g = open(i)
      if (swap) {
        g.bubu.x = -4.76
        g.yier.x = 4.78
      }
      changeRole(g, g.bears, 'auto')
      while (g.mode === 'play') {
        tick(g, 1 / 30)
        if (g.yier.job?.pot) assert.notEqual(g.yier.job.pot, g.bubu.job?.pot)
        if (g.yier.job?.board)
          assert.notEqual(g.yier.job.board, g.bubu.job?.board)
        for (const b of g.bears)
          assert.ok(Number.isFinite(b.x) && Number.isFinite(b.z))
      }
      assert.ok(
        objective(l, g).stars >= 1,
        l.name + ' ' + JSON.stringify([g.counts, g.bestCombo, swap]),
      )
      assert.ok(g.byChef.yier > 0 && g.byChef.bubu > 0)
      assert.equal(g.byChef.player, 0)
      assert.equal(g.left, 0)
      const score = g.score
      tick(g, 1)
      assert.equal(g.score, score)
    }
})
test('a raw ingredient in an idle player’s hands does not hide an unserved flavour', () => {
  const g = open(5)
  g.player.hand = 'm'
  changeRole(g, g.bears, 'auto')
  advance(g, 151)
  assert.equal(g.player.hand, 'm')
  assert.ok(g.counts.m)
  assert.ok(objective(g.level, g).stars >= 1)
})

for (const id of ['yier', 'bubu']) {
  test(
    id +
      ' can be the runner for a chef who only chops, including a moving hand-off',
    () => {
      const g = open()
      ask(g, '我负责切菜，其他的交给你们')
      assert.equal(g.playerRole, 'prep')
      g.bears.find((b) => b.id !== id).paused = true
      advance(g, 4)
      assert.equal(g[id].job, null)
      use(g, 'm')
      use(g, 'board1')
      advance(g, 1.8)
      assert.equal(g[id].job?.type, 'take')
      for (let n = 0; n < 40; n++) tick(g, 1 / 60, 0, 1)
      until(g, () => g.served)
      assert.equal(g.counts.m, 1)
      assert.equal(g.byChef[id], 1)
      assert.equal(g.passes, 1)
      assert.equal(g.player.hand, '')
      assert.ok(!g.contributed[g.bears.find((b) => b.id !== id).id])
    },
  )
}
test('both chefs work from the boards for a two-part soup and never fetch missing ingredients in prep mode', () => {
  const g = open(3)
  ask(g, '我来备菜')
  function prep(part) {
    use(g, part)
    use(g, 'board1')
    advance(g, 1.6)
    use(g, 'board1')
  }
  prep('m')
  until(g, () => g.stations.pot1.base === 'm')
  advance(g, 8)
  assert.equal(g.stations.pot1.item, '')
  assert.ok(g.bears.every((b) => !b.hand && !b.job))
  prep('t')
  until(g, () => g.counts.x === 1)
  assert.equal(g.served, 1)
  assert.equal(g.stations.pot1.base, '')
  ask(g, '你俩看着办')
  assert.equal(g.playerRole, null)
  until(g, () => g.served > 1)
})
test('a cook can reserve the pots, rely on both neighbours and then switch roles', () => {
  const g = open()
  ask(g, '我负责下锅')
  assert.equal(g.playerRole, 'cook')
  advance(g, 20)
  assert.equal(g.served, 0)
  const board = [g.stations.board1, g.stations.board2].find((s) =>
    s.item.startsWith('c'),
  )
  assert.ok(board)
  use(g, board.id)
  use(g, 'pot1')
  until(g, () => g.served)
  assert.equal(g.passes, 1)
  assert.equal(g.byChef.player, 0)
  ask(g, '我负责送餐')
  assert.ok(g.leaveServing)
  until(g, () => g.stations.pot1.item && g.stations.pot2.item)
  advance(g, 10)
  assert.equal(g.served, 1)
  ask(g, '你俩恢复默认')
  assert.equal(g.playerRole, null)
  assert.ok(g.bears.every((b) => b.role === 'support'))
  until(g, () => g.served === 3)
})

function wallet(data) {
  let bytes = JSON.stringify(data)
  return {
    getItem(k) {
      assert.equal(k, recordKey)
      return bytes
    },
    setItem(k, v) {
      assert.equal(k, recordKey)
      bytes = v
    },
  }
}
test('each bowl and star pays once across live updates, early closing, finish and replay', () => {
  const storage = wallet()
  const book = journal(storage)
  const g = open()
  assert.equal(book.coins, 0)
  g.served = 1
  g.passes = 1
  g.triples = 1
  g.expressCount = 1
  for (let i = 0; i < 10; i++) book.save(g)
  assert.equal(book.earned(g), 8)
  g.served = 2
  book.save(g)
  assert.equal(book.earned(g), 8 + 3 + 8)
  g.served = 6
  book.save(g)
  assert.equal(book.coins, 39)
  Object.assign(g.contributed, { player: true, yier: true, bubu: true })
  book.save(g)
  book.save(g)
  assert.equal(book.coins, 47)
  const replay = open()
  replay.served = 6
  Object.assign(replay.contributed, g.contributed)
  const again = journal(storage)
  assert.equal(again.coins, 47)
  again.save(replay)
  assert.equal(again.coins, 65)
  assert.equal(again.earned(replay), 18)
})
test('a pair only costs once and either bear can mix looks after reopening', () => {
  const storage = wallet([{ score: 600, stars: 3, served: 7 }])
  const book = journal(storage)
  assert.equal(book.coins, 24)
  assert.equal(book.next, 1)
  assert.equal(book.wear('berry'), null)
  assert.equal(book.wear('sailor', 'nobody'), null)
  assert.equal(book.wear('hat'), null)
  assert.deepEqual(book.wear('sailor', 'bubu'), { price: 12, stored: true })
  assert.equal(book.coins, 12)
  assert.deepEqual(journal(storage).worn, { bubu: 'sailor', yier: 'apron' })
  assert.equal(book.wear('sailor').price, 0)
  assert.equal(book.wear('classic', 'bubu').price, 0)
  const reloaded = journal(storage)
  assert.equal(reloaded.coins, 12)
  assert.deepEqual(reloaded.worn, { yier: 'sailor', bubu: 'classic' })
  assert.equal(reloaded.total, 3)
  assert.equal(reloaded.best[0].score, 600)
})
test('invalid balances and unowned or unknown looks do not reach the renderer', () => {
  const bad = journal(
    wallet({
      coins: -4,
      owned: ['nonsense', {}, null, 'winter'],
      worn: { bubu: 'nonsense', yier: 'rain' },
    }),
  )
  assert.deepEqual(bad.worn, { yier: 'apron', bubu: 'apron' })
  assert.deepEqual([...bad.owned], ['apron', 'classic', 'noel', 'winter'])
  assert.equal(bad.coins, 0)
  assert.ok(!bad.wear('star'))
  assert.equal(journal().wear('classic').stored, false)
})
test('first bowl cue follows valid stations and retires after a player delivery', () => {
  const g = open()
  assert.equal(suggestion(g).id, 't')
  use(g, 't')
  g.bubu.job = { type: 'prep', board: 'board1', kind: 'm' }
  assert.equal(suggestion(g).id, 'board2')
  use(g, 'board2')
  assert.equal(suggestion(g), null)
  g.bubu.job = null
  advance(g, 1.61)
  assert.equal(suggestion(g).id, 'pot1')
  use(g, 'pot1')
  assert.equal(suggestion(g), null)
  advance(g, 5.1)
  assert.equal(suggestion(g).id, 'pot1')
  use(g, 'pot1')
  assert.equal(suggestion(g).id, 'hatch')
  use(g, 'hatch')
  assert.equal(suggestion(g), null)
  assert.equal(suggestion(open(1)), null)
})
test('variable refresh, 60 Hz and 120 Hz preserve timing and visibly continuous walking', () => {
  for (const gaps of [
    [16, 17, 17],
    [8, 8, 9],
    [14, 19, 16, 18, 16, 17],
  ]) {
    const g = open()
    const draw = motion(g)
    const dt = 1 / 60
    let time = 0,
      last = draw(dt, 1, 0)[0].x
    for (let i = 0; i < 52; i++) {
      const ms = gaps[i % gaps.length]
      time += ms
      const pose = draw(ms / 1000, 1, 0)[0]
      assert.ok(Math.abs(pose.x - last - (6 * ms) / 1000) < 1e-8)
      assert.ok(pose.x <= g.player.x + 1e-8)
      assert.ok(g.player.x - pose.x <= 6 * dt + 0.0001)
      last = pose.x
    }
    assert.ok(Math.abs((90 - g.left - dt) * 1000 - time) < 17)
  }
})
