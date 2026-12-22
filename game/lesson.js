import { names } from './levels.js'
import { setJob } from './team.js'

// Only replies attached to a committed instruction count. Ambient chatter,
// recognition previews and a bear volunteering on its own do not.
const actions = new Set([
  'prep',
  'cook',
  'deliver',
  'runner',
  'auto',
  'pair',
  'freeze',
  'resume',
  'fetch',
  'give',
  'take',
  'relay',
  'stop',
  'again',
  't',
  'm',
  'p',
  'x',
  'yourPrep',
  'yourCook',
  'yourServe',
])
export function voicePractice() {
  const heard = new Set()
  let nextTask = '你去干活'
  return {
    accept(lines) {
      for (const { id, cue } of lines) {
        if (!actions.has(cue)) continue
        nextTask = cue === 'prep' ? '煮汤' : '你去干活'
        if (id === 'both') {
          heard.add('yier')
          heard.add('bubu')
        } else heard.add(id)
      }
      return heard.size === 2
    },
    prompt(state) {
      if (state === 'asking') return ['等待麦克风授权', '允许后会自动开麦']
      if (state === 'loading') return ['麦克风准备中', '等小熊准备好再说']
      if (state === 'silent') return ['没收到声音', '检查麦克风输入或静音键']
      const active = state === 'listening'
      const invite = active ? '开麦啦，试着说' : '开麦指挥两只熊'
      if (heard.size === 1) {
        const [first, next] = heard.has('yier')
          ? ['一二', '布布']
          : ['布布', '一二']
        return [
          active ? first + '收到，再喊' + next : invite,
          '「' + next + '，' + nextTask + '」',
        ]
      }
      return [invite, '「一二切菜，布布煮汤」']
    },
  }
}

// The same two roles can be assigned either way round. Give this one ticket
// to both chefs, so the usual prep -> pot hand-off can run before the clock.
export function startRelay(g, words = '') {
  if (!g.learning) return false
  const willing = (b, type) =>
    b.job?.type === type || (!b.job && b.role === type)
  const prep = g.bears.find((a) => willing(a, 'prep'))
  const cook = g.bears.find((a) => willing(a, 'cook'))
  if (g.relay) {
    const r = g.relay
    if (
      r.cook === 'player' &&
      cook &&
      cook.id !== r.prep &&
      !g.player.hand &&
      !g.player.cutting &&
      !g.stations.pot1.item &&
      !g.stations.pot2.item &&
      !cook.steps &&
      !cook.job?.keep &&
      !cook.job?.fixedPot &&
      !cook.job?.notify &&
      (!/番茄|蘑菇/.test(words) || cook.job?.kind === r.kind)
    ) {
      r.cook = cook.id
      g[r.prep].role = 'prep'
      cook.role = 'cook'
      setJob(g, cook, { type: 'cook', kind: r.kind })
    }
    return relayActive(g)
  }
  if (
    !prep ||
    g.player.hand ||
    g.player.cutting ||
    g.playerRole ||
    g.bears.some(
      (a) =>
        (a.job && !['prep', 'cook'].includes(a.job.type)) ||
        a.hand ||
        a.paused ||
        a.cutting ||
        a.steps ||
        a.job?.keep ||
        a.job?.toPlayer ||
        a.job?.notify ||
        a.job?.fixedBoard ||
        a.job?.fixedPot,
    ) ||
    Object.values(g.stations).some((s) => s.item || s.chef)
  )
    return false
  if (!cook && !/切菜|备菜|切个?番茄|切个?蘑菇/.test(words)) return false
  if (cook && prep.job && cook.job && prep.job.kind !== cook.job.kind)
    return false
  const kind = prep.job?.kind || cook?.job?.kind || g.orders[0]
  g.relay = { prep: prep.id, cook: cook?.id || 'player', kind }
  setJob(g, prep, { type: 'prep', kind })
  if (cook) setJob(g, cook, { type: 'cook', kind })
  return true
}

export function relayActive(g) {
  if (!g.relay) return false
  const { prep, cook, kind } = g.relay
  const chef = g[prep]
  if (cook === 'player') {
    const other = g.bears.find((b) => b !== chef)
    if (other.job || other.role !== 'support' || chef.paused) return false
    return chef.job
      ? chef.job.type === 'prep' && chef.job.kind === kind && !chef.job.toPlayer
      : !!(
          g.player.hand ||
          g.stations.pot1.item ||
          g.stations.pot2.item ||
          [g.stations.board1, g.stations.board2].some(
            (s) => s.item === 'c' + kind,
          )
        )
  }
  return (
    [g[prep], g[cook]].every(
      (a) =>
        !a.paused &&
        (a.role === 'support' ||
          a.role === (a.id === prep ? 'prep' : 'cook')) &&
        (!a.job ||
          (a.job.type === (a.id === prep ? 'prep' : 'cook') &&
            a.job.kind === kind &&
            !a.job.toPlayer)),
    ) &&
    !!(
      g[cook].job ||
      g.stations.pot1.item ||
      g.stations.pot2.item ||
      g.player.hand
    )
  )
}

// First shift only. Both sides of the island are walkable, but the middle
// is solid. Give one direction at a time and turn before hitting the boards.
function trail(player, target) {
  const { x, z } = player
  const points = []
  const via = (x, z) => {
    const last = points.at(-1) || player
    if (Math.hypot(last.x - x, last.z - z) > 0.16) points.push({ x, z })
  }
  if (target.id === 'hatch') {
    const side = Math.abs(x) < 3.24 && z > 0 ? (x < 0 ? -3.65 : 3.65) : x
    via(side, z)
    const lane = Math.min(-3.78, z)
    via(side, lane)
    via(0, lane)
  } else if (target.id.startsWith('board')) {
    const lane = Math.abs(z) >= 1.14 ? z : z < 0 ? -1.5 : 1.5
    via(x, lane)
    const column = Math.abs(x - target.x) <= 1.22 ? x : target.x
    via(column, lane)
    via(column, lane < 0 ? -1.36 : 1.36)
  } else {
    const side = target.x < 0 ? Math.min(-6.48, x) : Math.max(6.48, x)
    const lane =
      Math.abs(z) < 1.45 && x * side < 0 ? (target.z < 0 ? -1.86 : 1.86) : z
    via(x, lane)
    via(side, lane)
    via(side, target.z)
  }
  return points
}

// Derive the lesson from real ingredients and timers. Either ingredient,
// cutting board and pot are valid, even if the player ignores the arrow.
export function firstBowl(g, near) {
  const { player: p, stations: s } = g
  const h = p.hand
  const bySide = p.z < 0 ? s.pot1 : s.pot2
  const pot = s.pot1.item ? s.pot1 : s.pot2.item ? s.pot2 : bySide
  const board = s.board1.chef
    ? s.board1
    : s.board2.chef
      ? s.board2
      : p.x <= 0
        ? s.board1
        : s.board2
  const kind = (h || board.item || pot.item || g.relay?.kind || 't').at(-1)
  const dish = names['s' + kind]
  function step(index, target, task, area, cue, waiting = false) {
    const ready = target === near && !waiting
    const path = ready || waiting ? [] : trail(p, target)
    const goal = path[0]
    let key = ''
    if (goal) {
      const dx = goal.x - p.x,
        dz = goal.z - p.z
      key =
        Math.abs(dx) > Math.abs(dz) ? (dx > 0 ? 'D' : 'A') : dz > 0 ? 'S' : 'W'
    }
    const alternative = index === 0 && near === s.m
    return {
      index,
      target,
      task,
      area,
      cue,
      ready,
      alternative,
      waiting,
      path,
      key,
      kind,
      dish,
    }
  }
  if (h.startsWith('s'))
    return step(4, s.hatch, '送出' + dish, '上方的条纹棚', 'counter')
  if (pot.item) {
    if (pot.timer > 0)
      return step(
        2,
        pot,
        '正在煮汤',
        '再等 ' + Math.ceil(pot.timer) + ' 秒，汤就好啦',
        'bubbles',
        true,
      )
    return step(3, pot, '盛起' + dish, '冒着热气的锅', 'ladle')
  }
  if (g.relay && !h) {
    const prep = g[g.relay.prep],
      cook = g[g.relay.cook]
    const solo = cook === p
    const next = solo
      ? '切好后，你来下锅，也可以喊另一只熊煮汤'
      : '汤好后，轮到你盛汤送餐'
    if (solo && !prep.job) {
      const ready = s.board1.item === 'c' + kind ? s.board1 : s.board2
      return step(1, ready, '拿起' + names['c' + kind], '放着菜的砧板', '')
    }
    if (!prep.job) return step(2, pot, cook.name + '来下锅', next, '', true)
    if (prep.hand || prep.cutting)
      return step(
        1,
        s[prep.job.board] || board,
        prep.name + '来切菜',
        solo ? next : cook.name + '会接过去煮汤',
        '',
        true,
      )
    return step(0, s[kind], prep.name + '去拿' + names[kind], next, '', true)
  }
  if (h.startsWith('c'))
    return step(2, pot, '把' + names[h] + '放进锅里', '右边的锅', 'pourIt')
  if (p.cutting)
    return step(1, board, '正在切菜', '切好会自动拿起，不用连按', '', true)
  if (h) return step(1, board, '切' + names[kind], '中间的砧板', 'chopIt')
  return step(
    0,
    s[kind],
    '拿一个' + names[kind],
    '左边的' + names[kind] + '筐',
    'pickUp',
  )
}
