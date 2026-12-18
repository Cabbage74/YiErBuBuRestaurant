import { approach, yieldToPlayer, gap, sidestep, walkable } from './delivery.js'
import { firstBowl } from './lesson.js'
import { advancePlan } from './plans.js'
// The floor is x/z. Each station is also the single source for rendering and prompts.
import {
  owner,
  setJob,
  mealJob,
  dist,
  suitable,
  otherHalf,
  coordinate,
  unblock,
  say,
} from './team.js'
export { owner, setJob, closestBear } from './team.js'
export const chopSeconds = 1.6
import { classic, levels, names, comboWindow, valueOfOrder } from './levels.js'
export { names }
export function kitchenFor(level) {
  const side = level.mirror ? -1 : 1
  const crates = [...level.menu].filter((k) => k !== 'x')
  return [
    ...crates.map((id, i) => ({
      id,
      x: -7.87 * side,
      z: crates.length === 3 ? (i - 1) * 2.82 : (2 * i - 1) * 1.86,
      title: names[id],
    })),
    { id: 'board1', x: -1.21, z: 0, title: '切菜' },
    { id: 'board2', x: 1.21, z: 0, title: '切菜' },
    {
      id: 'pot1',
      x: 7.87 * side,
      z: -1.86,
      title: level.menu.includes('x') ? '双鲜专锅' : '煮汤',
      mixed: level.menu.includes('x'),
    },
    { id: 'pot2', x: 7.87 * side, z: 1.86, title: '煮汤' },
    { id: 'hatch', x: 0, z: -5.33, title: '出餐' },
    { id: 'bin', x: 6.92 * side, z: 5.15, title: '丢弃' },
  ]
}
export function newGame(level = classic) {
  const actor = (x, z) => ({
    x,
    z,
    a: 0,
    hand: '',
    step: 0,
    moving: false,
    cutting: 0,
  })
  const bear = (id, name, x) => ({
    ...actor(x, 0.79),
    id,
    name,
    job: null,
    paused: false,
    stay: false,
    role: 'support',
    bubbleTime: 0,
    cheer: 0,
    wait: 0,
    patrolZ: -1.86,
    patrolWait: 1.2,
  })
  const yier = bear('yier', '一二', -4.76),
    bubu = bear('bubu', '布布', 4.78)
  return {
    mode: 'ready',
    learning: false,
    relay: null,
    level,
    left: level.time,
    express: null,
    expressCount: 0,
    nextExpress: level.time - 32,
    counts: { t: 0, m: 0, p: 0, x: 0 },
    combo: 0,
    bestCombo: 0,
    streakLeft: 0,
    passes: 0,
    triples: 0,
    contributed: { player: false, yier: false, bubu: false },
    byChef: { player: 0, bubu: 0, yier: 0 },
    cuts: { player: 0, bubu: 0, yier: 0 },
    pours: { player: 0, bubu: 0, yier: 0 },
    score: 0,
    served: 0,
    orders: [...level.menu],
    age: [...level.menu].map(() => 0),
    player: actor(0, 3.46),
    yier,
    bubu,
    bears: [yier, bubu],
    stations: Object.fromEntries(
      kitchenFor(level).map((s) => [
        s.id,
        { ...s, item: '', timer: 0, base: '', readyAge: 0, chef: null },
      ]),
    ),
    events: [],
    lastBear: null,
    lastHold: null,
    planIn: 0,
    invites: 0,
    playerRole: null,
    playerDish: null,
    activeFor: 0,
    get leaveServing() {
      return this.playerRole === 'deliver'
    },
    handRevision: 0,
    lastRevision: 0,
    handAge: 0,
  }
}
export function nearest(g) {
  let best = null,
    d = Infinity
  for (const s of Object.values(g.stations)) {
    const x = Math.max(
      0,
      Math.abs(g.player.x - s.x) - (s.id === 'hatch' ? 1.1 : 0),
    )
    const r = Math.hypot(x, g.player.z - s.z)
    if (r < d && r < 1.98) {
      best = s
      d = r
    }
  }
  return best
}
// Make the first bowl playable before reading a guide. The marker follows
// the player's actual hand and stays out of the way of a busy assistant.
export function suggestion(g) {
  if (g.player.cutting || g.byChef.player || g.level !== levels[0]) return null
  if (g.learning) return firstBowl(g, nearest(g)).target
  const h = g.player.hand
  const { board1, board2, pot1, pot2, hatch } = g.stations
  const boards = [board1, board2],
    pots = [pot1, pot2]
  const open = (s) => !owner(g, s.id)
  const available = (options) => options.find(open) || options[0]
  if (h.startsWith('s')) return hatch
  if (h.startsWith('c') && g.playerRole !== 'prep') {
    return available(pots.filter((p) => accepts(p, h)))
  }
  if (h) return available(boards.filter((b) => !b.item))
  if (g.playerRole !== 'prep') {
    const hot = pots.find((s) => s.item && !s.timer && open(s))
    if (hot) return hot
    if (g.leaveServing) return null
    const chopped = boards.find((s) => s.item && !s.chef && open(s))
    if (chopped) return chopped
    if (g.playerRole === 'cook' || pots.some((s) => s.item && open(s)))
      return null
  }
  return g.stations[
    g.orders.find((k) => !g.bears.some((b) => b.job?.kind === k)) || g.orders[0]
  ]
}
export function action(g, s) {
  const h = g.player.hand
  if (!s) return ''
  if (s.chef)
    return s.chef === 'player' ? '切菜中…' : g[s.chef].name + '正在切菜'
  if (s.id === 'bin') return h ? '丢弃' + names[h] : '回收桶'
  if (s.id === 'hatch')
    return h.startsWith('s') ? '送出' + names[h] : '请先端来热汤'
  if (s.id.length === 1)
    return !h ? '拿' + s.title : h === s.id ? '放回' + s.title : '双手已占用'
  if (s.id.startsWith('board'))
    return s.item
      ? h
        ? '这块砧板有菜'
        : '拿' + names[s.item]
      : h.startsWith('c')
        ? '放下' + names[h]
        : h.length === 1
          ? '切' + names[h]
          : '带生食材来切菜'
  if (s.timer > 0) return '汤还在煮'
  if (s.item) return h ? '先腾出双手' : '盛' + names[s.item]
  if (s.mixed) {
    if (h === 'cp') return '南瓜请放下面的锅'
    if (s.base && (!h.startsWith('c') || h[1] === s.base))
      return '还缺' + names['c' + otherHalf(s.base)]
    if (h.startsWith('c')) return s.base ? '煮双鲜汤' : '放入' + names[h]
    return '双鲜需要番茄丁和蘑菇丁'
  }
  return h.startsWith('c') ? '煮' + names['s' + h[1]] : '放入切好的菜'
}
function serve(g, a) {
  const i = g.orders.indexOf(a.hand[1])
  if (i === -1) return false
  const points = valueOfOrder(g, i)
  const kind = g.orders.splice(i, 1)[0]
  g.counts[kind]++
  g.byChef[a.id || 'player']++
  g.contributed[a.id || 'player'] = true
  if (g.level.stars) {
    g.combo++
    g.bestCombo = Math.max(g.combo, g.bestCombo)
    g.streakLeft = comboWindow(g)
  }
  const rush = g.express?.kind === kind
  if (rush) {
    g.express = null
    g.expressCount++
  }
  // Credits travel with the actual ingredients, through boards, pots and
  // hand-offs. A change of assignment alone is never worth extra points.
  const team = new Set([...(a.helpers || []), a.id || 'player'])
  const pass = g.level.stars && team.size > 1 ? (team.size === 3 ? 80 : 20) : 0
  if (pass) {
    g.passes++
    if (team.size === 3) {
      g.triples++
      for (const b of g.bears) {
        b.cheer = 0.88
        say(b, b.id === 'yier' ? '三个人一起做的！' : '默契满分！')
      }
    }
  }
  a.helpers = null
  const chain = Math.min(4, Math.max(0, g.combo - 1)) * 10
  const bonus = chain + pass
  g.age.splice(i, 1)
  g.orders.push(kind)
  g.age.push(0)
  g.served++
  g.lastServed = { kind, chef: a.id || 'player', left: g.left }
  a.cheer = 0.74
  if (a.id && pass !== 80)
    say(
      a,
      g.combo >= 3
        ? g.combo + ' 连送！'
        : a.id === 'yier'
          ? '趁热喝呀～'
          : '下一碗！',
      1.5,
    )
  else if (g.level.stars && g.combo >= 2) {
    const buddy = g.bears.find((b) => !b.bubbleTime)
    if (buddy) say(buddy, buddy.id === 'yier' ? '配合得真好！' : '好快！再来！')
  }
  g.score += points + bonus
  a.hand = ''
  g.events.push([
    'serve',
    (a === g.player ? '你送出' : a.name + '送出') +
      names['s' + kind] +
      '  +' +
      (points + bonus) +
      (rush ? ' · 海鸥加急！' : '') +
      (pass === 80
        ? ' · 三人接力！'
        : pass
          ? ' · 默契接力！'
          : chain
            ? ' · ' + g.combo + ' 连送！'
            : ''),
  ])
  return true
}
export function accepts(s, h) {
  return (
    !s.item &&
    h.startsWith('c') &&
    (!s.mixed || (h !== 'cp' && s.base !== h[1]))
  )
}
function cook(g, s, actor) {
  const id = actor.id || 'player'
  g.pours[id]++
  g.contributed[id] = true
  const h = actor.hand
  s.helpers = [
    ...((s.base && s.helpers) || []),
    ...(actor.helpers || []),
    actor.id || 'player',
  ]
  actor.helpers = null
  if (s.mixed && !s.base) {
    s.base = h[1]
    return false
  }
  s.base = ''
  s.batch = (s.batch ?? 0) + 1
  s.keep = false
  s.item = s.mixed ? 'sx' : 's' + h[1]
  s.timer = 5
  s.readyAge = 0
  return true
}
function collect(g, s, actor) {
  const assigned = owner(g, s.id)
  actor.hand = s.item
  actor.helpers = s.helpers
  s.helpers = null
  s.item = ''
  s.keep = false
  if (assigned) {
    const resume = assigned.resumeJob
    const next = actor === assigned || resume ? assigned.followUp : null
    setJob(g, assigned, null, actor === assigned)
    assigned.resumeJob = resume
    assigned.followUp = next
    if (actor === g.player) say(assigned, '你送这碗，我去帮忙！')
  }
  if (actor === g.player) {
    g.handRevision++
    g.events.push([
      'pick',
      assigned ? '你来送，' + assigned.name + '去忙别的啦' : '',
    ])
  }
}

function startChop(g, s, chef) {
  const a = g[chef]
  a.moving = false
  s.item = a.hand
  s.keep = false
  a.hand = ''
  s.chef = chef
  s.timer = a.cutting = chopSeconds
}
function advanceChop(g, s, dt) {
  if (!s.chef) return
  const a = g[s.chef]
  const beats = Math.ceil((s.timer * 4) / chopSeconds)
  s.timer = a.cutting = Math.max(0, s.timer - dt)
  if (s.timer < 1e-8) {
    s.timer = a.cutting = 0
    g.contributed[s.chef] = true
    g.cuts[s.chef]++
    const ready = 'c' + s.item
    if (s.chef === 'player') {
      g.handRevision++
      a.hand = ready
      a.helpers = ['player']
      s.item = ''
      g.events.push(['cut', names[ready] + '切好了'])
    } else {
      a.job.board = null
      if (a.job.type === 'prep' && !a.job.toPlayer) {
        s.item = ready
        s.keep = !!a.job.keep
        s.helpers = [a.id]
        if (a.job.notify)
          g.events.push([
            'hint',
            a.name + '切好了' + names[ready] + '，来拿吧！',
            { id: a.id, cue: 'here' },
          ])
        if (!a.job.auto || g.level.stars) say(a, names[ready] + '好啦！', 1.6)
        a.job = null
      } else {
        a.hand = ready
        a.helpers = [a.id]
        if (a.job.toPlayer) a.job.type = 'give'
        s.item = ''
      }
      a.wait = 0.3
    }
    s.chef = null
  } else if (
    s.chef === 'player' &&
    Math.ceil((s.timer * 4) / chopSeconds) < beats
  )
    g.events.push(['tap'])
}
export function interact(g) {
  if (g.mode !== 'play' || g.player.cutting) return
  const s = nearest(g),
    p = g.player,
    h = p.hand
  if (!s) {
    g.events.push(['hint', '靠近工作台再按空格'])
    return
  }
  p.a = Math.atan2(s.x - p.x, s.z - p.z)
  // During the first bowl a second tap must not put the tomato back,
  // abandon a chopped portion or throw away the finished soup.
  if (g.learning) {
    const step = firstBowl(g, s)
    if (!step.ready && !step.alternative) return
  }
  if (s.chef) {
    g.events.push(['hint', action(g, s)])
    return
  }
  if (s.id === 'bin' && h) {
    p.hand = ''
    p.helpers = null
  } else if (s.id === 'hatch' && h.startsWith('s')) {
    serve(g, p)
    g.handRevision++
    return
  } else if (s.id.length === 1 && (!h || h === s.id)) {
    p.hand = h ? '' : s.id
  } else if (s.id.startsWith('board') && !s.item && h.length === 1) {
    startChop(g, s, 'player')
    g.handRevision++
    return
  } else if (s.id.startsWith('board') && !s.item && h.startsWith('c')) {
    s.item = h
    s.keep = false
    s.helpers = p.helpers
    p.helpers = null
    p.hand = ''
  } else if (s.id.startsWith('board') && s.item && !h) {
    p.hand = s.item
    s.keep = false
    p.helpers = s.helpers
    s.helpers = null
    s.item = ''
  } else if (s.id.startsWith('pot') && accepts(s, h)) {
    const reserved = owner(g, s.id)
    const boiling = cook(g, s, p)
    if (boiling && s.item === 's' + g.playerDish) g.playerDish = null
    if (boiling && g.level.stars) g.invites = 1
    if (s.mixed) {
      if (!boiling)
        g.events.push(['hint', '还差一份' + names['c' + otherHalf(s.base)]])
      if (reserved) {
        // If the chef lends a hand, leave any unused portion with its owner.
        const job = reserved.job
        if (boiling) {
          setJob(g, reserved, {
            type: job.type,
            kind: 'x',
            pot: s.id,
            boiling: true,
          })
        } else if (job.part === s.base) {
          setJob(g, reserved, {
            type: job.type,
            kind: 'x',
            pot: s.id,
            part: otherHalf(s.base),
          })
        }
      }
    } else if (reserved) reserved.job.pot = null
    p.hand = ''
  } else if (s.id.startsWith('pot') && s.item && !s.timer && !h) {
    collect(g, s, p)
    return
  } else {
    g.events.push(['hint', action(g, s)])
    return
  }
  g.handRevision++
  g.events.push([s.id.startsWith('pot') ? 'simmer' : 'pick'])
}
const clamp = (v, r) => Math.min(r, Math.max(-r, v))
function move(a, x, z, dt, speed) {
  const l = Math.hypot(x, z)
  a.moving = l > 0.001
  if (!a.moving) return
  const k = Math.min(dt * speed, l) / l
  a.a = Math.atan2(x, z)
  a.step += dt * speed * 2.9
  const nx = clamp(a.x + x * k, 6.75),
    nz = clamp(a.z + z * k, 4.15)
  if (Math.abs(nx) >= 2.87 || Math.abs(a.z) >= 1.14) a.x = nx
  if (Math.abs(nz) >= 1.14 || Math.abs(a.x) >= 2.87) a.z = nz
}
function go(a, x, z, dt, tolerance = 0.06) {
  if (Math.hypot(a.x - x, a.z - z) < tolerance) return true
  // Turn in place before setting off, including when reversing the patrol.
  const diff = Math.atan2(x - a.x, z - a.z) - a.a
  const angle = Math.atan2(Math.sin(diff), Math.cos(diff))
  if (Math.abs(angle) > 0.25) {
    a.a += clamp(angle, dt * 13)
    return false
  }
  const pace =
    a.job?.type === 'follow'
      ? 5.4
      : a.job?.type === 'walk' ||
          a.job?.type === 'give' ||
          a.job?.type === 'take'
        ? 3.25
        : 2.25
  move(a, x - a.x, z - a.z, dt, pace)
  return Math.hypot(a.x - x, a.z - z) < tolerance
}
const boards = ['board1', 'board2']
const pots = ['pot1', 'pot2']
const free = (b) => !b.steps && !b.paused && !b.job && !b.hand && !b.cutting

// Offer shared work to the nearest available teammate. Give the player
// first pick of prepared food and leave the second board free by default.
function volunteer(g, s, job) {
  const available = g.bears.filter(free).sort((a, b) => dist(a, s) - dist(b, s))
  if (available.length) setJob(g, available[0], { ...job, auto: true })
}
function schedule(g) {
  unblock(g)
  for (const id of pots) {
    const s = g.stations[id]
    if (s.item && !s.keep && !s.timer && s.readyAge > 6 && !owner(g, id))
      volunteer(g, s, { type: 'deliver', pot: id, kind: s.item[1] })
  }
  if (g.level.time - g.left < 1.8) return
  const board = g.stations.board1
  if (
    boards.some((id) => g.stations[id].item || owner(g, id)) ||
    g.bears.some(
      (b) => b.job && ['prep', 'meal', 'cook', 'fetch'].includes(b.job.type),
    )
  )
    return
  const used = [
    g.player.hand,
    ...g.bears.map((b) => b.hand),
    ...pots.map((id) => g.stations[id].item),
  ]
  const base = g.stations.pot1.base
  const kind = base
    ? otherHalf(base)
    : g.orders.find((k) => k !== 'x' && !used.some((i) => i.endsWith(k)))
  if (kind && !g.bears.some((b) => b.paused && b.stoppedPrep === kind))
    volunteer(g, g.stations[kind], { type: 'prep', kind, board: board.id })
}
function patrol(g, b, dt) {
  const side = b.x < 0 ? -1 : 1
  const other = g.bears.find((a) => a !== b)
  if ((other.job || other.hand) && dist(b, other) < 2.6) return
  const { x, z } = b
  if (Math.abs(b.x) < 2.88) {
    go(b, side * 3.6, Math.sign(b.z) * 2.8, dt)
  } else if (b.patrolWait > 0) {
    b.patrolWait -= dt
    b.a = 0
  } else {
    if (go(b, side * 4.73, b.patrolZ, dt)) {
      b.patrolZ = -b.patrolZ
      b.patrolWait = 1.65
    }
  }
  if (dist(b, g.player) < gap || dist(b, other) < 1.4) {
    b.x = x
    b.z = z
  }
}

function work(g, b, dt) {
  const blocked = (message) => {
    if (b.blocked !== message) say(b, message, 3)
    b.blocked = message
  }
  const job = b.job,
    h = b.hand
  const visit = (s) => {
    b.blocked = ''
    return approach(g, b, s, dt, go)
  }
  if (b.cutting) return
  if (b.wait > 0) {
    b.wait -= dt
    return
  }
  if (job?.type === 'discard') {
    if (!h || visit(g.stations.bin)) {
      b.hand = ''
      b.helpers = null
      b.job = null
    }
    return
  }
  // A hand-off is a moving destination. Check the actual item on arrival.
  // Changing what the player holds, even to a new portion, revokes consent.
  const meet = () => visit({ id: 'player', x: g.player.x, z: g.player.z })
  if (job?.type === 'walk' || job?.type === 'follow') {
    const friend = g[job.target]
    const target = friend
      ? { id: 'player', x: friend.x, z: friend.z }
      : g.stations[job.target]
    if (visit(target) && job.type === 'walk') {
      b.job = null
      b.trip = null
      b.stay = b.paused = !b.steps?.length
      if (b.stay) say(b, '到啦，在这儿等你！')
      advancePlan(g, b, true)
    }
    return
  }
  if (job?.type === 'give') {
    if (!h) {
      setJob(g, b, null)
      return
    }
    if (g.player.hand || g.player.cutting) return blocked('等你空手来接～')
    if (meet()) {
      g.player.hand = h
      g.player.helpers = b.helpers
      g.handRevision++
      b.hand = ''
      b.helpers = null
      setJob(g, b, null, true)
      say(b, '接好啦！')
      g.events.push([
        'pick',
        b.name + '递给你' + names[h],
        { id: b.id, cue: 'giveDone' },
      ])
    }
    return
  }
  if (job?.type === 'take') {
    if (g.player.hand !== job.item || g.handRevision !== job.revision) {
      setJob(g, b, null)
      say(b, '你换手啦，那我先去帮忙')
      return
    }
    if (!h) {
      if (!meet()) return
      b.hand = g.player.hand
      b.helpers = g.player.helpers
      g.player.hand = ''
      g.player.helpers = null
      g.handRevision++
      const next = b.hand.startsWith('s')
        ? null
        : mealJob(g, b, job.dish || job.kind, job.next, g.stations[job.pot])
      if (next && job.auto) next.auto = true
      setJob(g, b, next, true)
      say(b, b.hand.startsWith('s') ? '热汤我来送！' : '交给我吧！')
      g.events.push([
        'pick',
        b.name + '接过了' + names[b.hand],
        { id: b.id, cue: 'takeDone' },
      ])
      return
    }
  }
  if (h.startsWith('s')) {
    if (visit(g.stations.hatch) && serve(g, b)) b.wait = 1
    return
  }
  if (job?.type === 'hold') return
  if (job?.type === 'relay') {
    const source = g[job.source]
    if (source.job !== job.waitingFor) {
      setJob(g, b, null)
      say(b, '计划改了，我先帮忙')
    } else if (source.job.boiling) {
      const pot = source.job.pot
      setJob(g, source, null, true)
      g.stations[pot].keep = false
      setJob(g, b, { type: 'deliver', kind: job.kind, pot }, true)
      say(source, '下锅啦！交给' + b.name)
    }
    return
  }
  const kind = job?.part || job?.kind
  // A change of plan can leave raw or chopped food in hand.
  if (
    h &&
    (!job ||
      job.type === 'deliver' ||
      job.type === 'take' ||
      kind !== h.at(-1) ||
      job.boiling ||
      (h.length === 2 && ['prep', 'fetch'].includes(job.type)))
  ) {
    if (h.length === 1) {
      if (visit(g.stations[h])) b.hand = ''
    } else {
      const board = boards
        .map((id) => g.stations[id])
        .find((s) => !s.item && !owner(g, s.id))
      if (!board) {
        // Both boards are full. Return the spare portion to its crate
        // rather than blocking a pending delivery indefinitely.
        if (visit(g.stations[h[1]])) {
          b.hand = ''
          b.helpers = null
        }
      } else if (visit(board)) {
        board.item = h
        board.keep = false
        board.helpers = b.helpers
        b.helpers = null
        b.hand = ''
      }
    }
    return
  }
  if (!job) {
    b.blocked = ''
    if (!b.paused) patrol(g, b, dt)
    return
  }
  const { type } = job
  if (type === 'deliver' || job.boiling) {
    const pot = g.stations[job.pot]
    if (!pot.item) {
      b.job = null
      return
    }
    if (type === 'cook' && !pot.timer) {
      g.events.push([
        'hint',
        b.name +
          '煮好了' +
          names[pot.item] +
          (job.notify ? '，快来盛吧！' : ''),
        job.notify ? { id: b.id, cue: 'ready' } : undefined,
      ])
      b.job = null
    } else if (visit(pot) && !pot.timer) collect(g, pot, b)
    return
  }
  if (type === 'fetch') {
    if (h || visit(g.stations[kind])) {
      b.hand = kind
      job.type = job.toPlayer ? 'give' : 'hold'
      if (job.type === 'hold') advancePlan(g, b)
    }
    return
  }
  if (h.startsWith('c')) {
    if (job.fixedPot) {
      const target = g.stations[job.fixedPot]
      const assigned = owner(g, target.id)
      if (target.item || (assigned && assigned !== b))
        return blocked('等指定的锅空出来')
      job.pot = target.id
    }
    let pot = g.stations[job.pot]
    if (pot?.item || (pot && !suitable(pot, job.kind))) {
      job.pot = null
      pot = null
    }
    if (!pot) {
      pot = pots
        .map((id) => g.stations[id])
        .filter((s) => !s.item && !owner(g, s.id) && suitable(s, job.kind))
        .sort((a, c) => dist(a, b) - dist(c, b))[0]
      if (!pot) return blocked('等空锅，先盛汤吧')
      job.pot = pot.id
    }
    if (visit(pot)) {
      job.boiling = cook(g, pot, b)
      g.events.push(['simmer'])
      if (!job.boiling && job.auto && g.playerRole === 'prep') {
        say(b, '双鲜还缺' + names['c' + otherHalf(pot.base)] + '！')
        b.job = null
      } else if (!job.boiling) job.part = otherHalf(pot.base)
      else if (job.keep) pot.keep = true
      b.hand = ''
      job.board = null
    }
    return
  }
  // A named prep + cook pair forms a hand-off. Do not fetch a duplicate.
  if (
    !h &&
    type !== 'prep' &&
    !job.board &&
    !boards.some(
      (id) => !g.stations[id].keep && g.stations[id].item === 'c' + kind,
    )
  ) {
    const partner = g.bears.find(
      (other) =>
        other !== b &&
        other.job?.type === 'prep' &&
        !other.job.keep &&
        !other.job.toPlayer &&
        other.job.kind === kind,
    )
    if (partner) {
      if (!b.blocked) say(b, '等' + partner.name + '切好就下锅')
      b.blocked = '等' + partner.name + '切菜'
      return
    }
  }
  // A cooking request can use a portion already on either board.
  if (job.fixedBoard && !job.board) {
    const target = g.stations[job.fixedBoard]
    if (owner(g, target.id) || target.item) return blocked('等指定的砧板空出来')
    job.board = target.id
  }
  let board = g.stations[job.board]
  if (
    board?.item &&
    (board.keep || type === 'prep' || board.item !== 'c' + kind || h)
  ) {
    if (job.fixedBoard) return blocked('等指定的砧板空出来')
    board = null
    job.board = null
  }
  if (!board) {
    const available = boards
      .map((id) => g.stations[id])
      .filter((s) => !owner(g, s.id))
    if (type !== 'prep') {
      const chopped = available.find((s) => !s.keep && s.item === 'c' + kind)
      if (chopped && h) {
        if (visit(g.stations[h])) b.hand = ''
        return
      }
      board = chopped
    }
    if (!board && job.auto && g.playerRole === 'prep') {
      setJob(g, b, null)
      return
    }
    board ??= available.find((s) => !s.item)
    if (!board) {
      if (job.auto && type === 'prep') {
        setJob(g, b, null)
        return
      }
      return blocked('等空砧板，帮我拿菜')
    }
    job.board = board.id
  }
  if (board.item) {
    if (visit(board)) {
      b.hand = board.item
      b.helpers = board.helpers
      board.helpers = null
      board.keep = false
      board.item = ''
      job.board = null
    }
  } else if (!h) {
    if (visit(g.stations[kind])) {
      b.hand = kind
      b.wait = 0.35
    }
  } else if (visit(board)) startChop(g, board, b.id)
}
function teammates(g, dt, start) {
  for (const b of g.bears) {
    if (b.steps && !b.job && !b.hand && !b.paused) advancePlan(g, b)
    if (b.job || b.hand || b.paused) continue
    if (b.resumeJob) {
      const next = b.followUp
      setJob(g, b, b.resumeJob)
      b.followUp = next
      say(b, '锅空了，继续做' + names[b.job.kind] + '！')
      continue
    }
    if (!b.followUp) continue
    const kind = b.followUp
    if (kind === 'x' && (g.stations.pot1.item || owner(g, 'pot1'))) continue
    setJob(g, b, mealJob(g, b, kind))
  }
  // Leave the first bowl to the new chef. Still step out of the way.
  if (!g.learning) {
    if (g.level.stars || g.directed) {
      g.planIn -= dt
      if (g.planIn <= 0) {
        coordinate(g)
        g.planIn = 0.16
      }
    } else schedule(g)
  }
  for (const b of g.bears) {
    const before = { x: b.x, z: b.z, a: b.a, step: b.step }
    b.moving = false
    if (b.stay) continue
    if (
      !b.cutting &&
      !sidestep(
        b,
        start,
        (g.player.x - start.x) / dt,
        (g.player.z - start.z) / dt,
        dt,
      ) &&
      (!g.learning || g.relay)
    )
      work(g, b, dt)
    if (!b.cutting) yieldToPlayer(b, before, g.player, start, dt)
    else if (dist(b, g.player) < 1.35) {
      // Slide around the same board if there is room to keep chopping.
      yieldToPlayer(b, before, g.player, start, dt)
      if (dist(b, g.stations[b.job.board]) > 1.98) Object.assign(b, before)
    }
    const buddy = g.bears.find((c) => c !== b)
    const distance = dist(b, buddy)
    if (distance < 1.4 && !b.cutting) {
      // Sidesteps can push two teammates into the same tile. Separate
      // gradually and keep the player's input unmodified.
      const delta = Math.min(1.4 - distance, 2.5 * dt)
      const a = Math.atan2(b.z - buddy.z, b.x - buddy.x)
      for (const offset of [0, 0.8, -0.8, 1.4, -1.4]) {
        const x = b.x + delta * Math.cos(a + offset),
          z = b.z + delta * Math.sin(a + offset)
        if (
          !walkable(x, z) ||
          dist({ x, z }, g.player) < Math.min(gap, dist(b, g.player))
        )
          continue
        b.x = x
        b.z = z
        b.dodge = null
        b.trip = null
        break
      }
    }
    finishStep(b, before)
  }
}
// Avoidance can change the direction or cancel a step. Use the final
// displacement rather than the goal to animate both bears.
function finishStep(a, from) {
  const dx = a.x - from.x,
    dz = a.z - from.z
  const distance = Math.hypot(dx, dz)
  a.moving = distance > 1e-5
  a.step = from.step + distance * 5.6
  if (a.moving) a.a = Math.atan2(dx, dz)
  else if (!a.cutting && Math.abs(a.a - from.a) > 1e-5) {
    const delta = a.a - from.a
    a.a = from.a + Math.atan2(Math.sin(delta), Math.cos(delta))
  }
}
export function tick(g, dt, x = 0, z = 0, dash = false) {
  if (g.mode !== 'play' || dt <= 0) return
  if (!g.learning) g.left = Math.max(0, g.left - dt)
  if (!g.left) {
    g.mode = 'over'
    return
  }
  for (const b of g.bears) b.bubbleTime = Math.max(0, b.bubbleTime - dt)
  for (const a of [g.player, ...g.bears])
    if (a.cheer > 0) a.cheer = Math.max(0, a.cheer - dt)
  g.handAge = g.lastRevision === g.handRevision ? g.handAge + dt : 0
  g.lastRevision = g.handRevision
  const playerStart = { x: g.player.x, z: g.player.z }
  const n = Math.hypot(x, z) || 1
  g.activeFor = x || z ? 12 : Math.max(0, g.activeFor - dt)
  if (!g.player.cutting) {
    move(g.player, x / n, z / n, dt, dash ? 7.5 : g.level.stars ? 6 : 4.65)
    // Usually the bears sidestep. Once told to stay, let the chef slide
    // along their outline instead of walking through a stationary teammate.
    for (const b of g.bears) {
      if (!b.stay) continue
      const d = dist(g.player, b)
      const radius = Math.min(1.38, dist(playerStart, b))
      if (d >= radius) continue
      const scale = radius / (d || 1)
      const x = b.x + (g.player.x - b.x) * scale
      const z = b.z + (g.player.z - b.z) * scale
      if (d && walkable(x, z)) Object.assign(g.player, { x, z })
      else Object.assign(g.player, playerStart)
      g.player.moving = dist(playerStart, g.player) > 1e-5
    }
  }
  for (const s of [g.stations.board1, g.stations.board2]) {
    advanceChop(g, s, dt)
  }
  for (const s of [g.stations.pot1, g.stations.pot2]) {
    if (s.timer > 0) {
      s.timer = Math.max(0, s.timer - dt)
      if (!s.timer) {
        const bear = owner(g, s.id)
        g.events.push([
          'ding',
          bear && bear.job.type !== 'cook'
            ? '汤好了，' + bear.name + '来送！'
            : '汤好了！空手去盛汤',
        ])
      }
    } else if (s.item) s.readyAge += dt
  }
  if (g.level.stars && !g.learning) {
    if (g.express) {
      g.express.left -= dt
      if (g.express.left <= 0) g.express = null
    } else if (g.left <= g.nextExpress && g.left >= 24) {
      g.nextExpress -= 48
      const kind =
        g.orders.find(
          (k) => k !== 'x' && !g.bears.some((b) => b.hand === 's' + k),
        ) || g.orders[0]
      g.express = { kind, left: 24 }
      g.events.push([
        'express',
        '海鸥加急 · ' + names['s' + kind] + ' 限时加 60 分！',
      ])
      const b = g.bears.find((a) => !a.bubbleTime && !a.paused)
      if (b) say(b, '海鸥要喝' + names['s' + kind] + '！')
    }
  }
  if (g.streakLeft > 0) {
    g.streakLeft = Math.max(0, g.streakLeft - dt)
    if (!g.streakLeft) g.combo = 0
  }
  if (!g.learning) g.age = g.age.map((a) => a + dt)
  teammates(g, dt, playerStart)
}

// A steady simulation tick does not necessarily coincide with a display
// refresh. Interpolate only poses. Cooking, handoffs and input always use
// the latest authoritative state, even at 120 Hz or on a slow device.
export function motion(g) {
  const step = 1 / 60
  const actors = [g.player, ...g.bears]
  const before = actors.map((a) => ({ x: a.x, z: a.z, step: a.step }))
  const figures = actors.map((a) => Object.create(a))
  let remaining = 0
  return function advance(elapsed, x, z, dash = false) {
    if (g.mode !== 'play') return actors
    remaining += elapsed
    while (remaining >= step - 1e-9) {
      for (let i = 0; i < 3; i++) {
        before[i].x = actors[i].x
        before[i].z = actors[i].z
        before[i].step = actors[i].step
      }
      tick(g, step, x, z, dash)
      remaining -= step
    }
    const u = Math.max(0, remaining / step)
    for (let i = 0; i < 3; i++) {
      const a = actors[i],
        b = before[i],
        pose = figures[i]
      pose.x = b.x + (a.x - b.x) * u
      pose.z = b.z + (a.z - b.z) * u
      pose.step = b.step + (a.step - b.step) * u
    }
    return figures
  }
}
