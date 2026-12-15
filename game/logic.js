import { approach, yieldToPlayer, gap, sidestep } from './delivery.js'
// The floor is x/z. Each station is also the single source for rendering and prompts.
export const chopSeconds = 1.6
export const names = {
  t: '番茄',
  m: '蘑菇',
  ct: '番茄丁',
  cm: '蘑菇丁',
  st: '番茄汤',
  sm: '蘑菇汤',
}
export const kitchen = [
  { id: 't', x: -7.87, z: -1.86, title: '番茄' },
  { id: 'm', x: -7.87, z: 1.86, title: '蘑菇' },
  { id: 'board1', x: -1.21, z: 0, title: '切菜' },
  { id: 'board2', x: 1.21, z: 0, title: '切菜' },
  { id: 'pot1', x: 7.87, z: -1.86, title: '煮汤' },
  { id: 'pot2', x: 7.87, z: 1.86, title: '煮汤' },
  { id: 'hatch', x: 0, z: -5.33, title: '出餐' },
  { id: 'bin', x: 6.92, z: 5.15, title: '丢弃' },
]
export function newGame() {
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
    wait: 0,
    patrolZ: -1.86,
    patrolWait: 1.2,
  })
  const yier = bear('yier', '一二', -4.76),
    bubu = bear('bubu', '布布', 4.78)
  return {
    mode: 'ready',
    left: 180,
    score: 0,
    served: 0,
    orders: ['t', 'm'],
    age: [0, 0],
    player: actor(0, 3.46),
    yier,
    bubu,
    bears: [yier, bubu],
    stations: Object.fromEntries(
      kitchen.map((s) => [
        s.id,
        { ...s, item: '', timer: 0, readyAge: 0, chef: null },
      ]),
    ),
    events: [],
    lastBear: null,
    lastHold: null,
  }
}
const dist = (a, b) => Math.hypot(b.x - a.x, b.z - a.z)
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
      : h.length === 1
        ? '切' + names[h]
        : '带生食材来切菜'
  if (s.timer > 0) return '汤还在煮'
  if (s.item) return h ? '先腾出双手' : '盛' + names[s.item]
  return h.startsWith('c') ? '煮' + names['s' + h[1]] : '放入切好的菜'
}
function serve(g, a) {
  const i = g.orders.indexOf(a.hand[1])
  if (i === -1) return false
  const points = g.age[i] < 36 ? 120 : 100
  g.orders.splice(i, 1)
  g.age.splice(i, 1)
  g.orders.push(g.orders[0] === 't' ? 'm' : 't')
  g.age.push(0)
  g.served++
  g.score += points
  a.hand = ''
  g.events.push([
    'serve',
    (a === g.player ? '出餐成功' : a.name + '送餐') + '  +' + points,
  ])
  return true
}
function cook(s, h) {
  s.batch = (s.batch ?? 0) + 1
  s.keep = false
  s.item = 's' + h[1]
  s.timer = 5
  s.readyAge = 0
}
export function owner(g, id) {
  return g.bears.find((b) => b.job?.board === id || b.job?.pot === id)
}

export function closestBear(g, s) {
  const cost = (b) =>
    (b.paused ? 50 : 0) +
    (b.hand.startsWith('s') ? 100 : 0) +
    (b.job ? (b.job.auto ? 8 : 30) : 0) +
    dist(b, s)
  return g.bears.reduce((a, b) => (cost(a) <= cost(b) ? a : b))
}

// Only take back a raw ingredient from our own unfinished chop. Never
// delete a carried item or steal a player's work when replacing a job.
export function setJob(g, b, job) {
  if (
    b.cutting &&
    (!job ||
      job.kind !== b.job.kind ||
      !['prep', 'cook', 'meal'].includes(job.type))
  ) {
    const board = Object.values(g.stations).find((s) => s.chef === b.id)
    b.hand = board.item
    board.item = ''
    board.chef = null
    board.timer = b.cutting = 0
  }
  if (b.cutting) job.board = b.job.board
  if (b.job?.pot && b.job.pot !== job?.pot && !b.job.auto) {
    const pot = g.stations[b.job.pot]
    if (pot.item) pot.keep = true
  }
  b.trip = null
  b.yieldTime = 0
  b.job = job
  b.wait = 0
  b.paused = false
  if (job && !job.auto) g.lastBear = b.id
}

function collect(g, s, actor) {
  const assigned = owner(g, s.id)
  actor.hand = s.item
  s.item = ''
  s.keep = false
  if (assigned) setJob(g, assigned, null)
  if (actor === g.player)
    g.events.push([
      'pick',
      assigned ? '你来送，' + assigned.name + '去忙别的啦' : '',
    ])
}

function startChop(g, s, chef) {
  const a = g[chef]
  a.moving = false
  s.item = a.hand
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
    const ready = 'c' + s.item
    if (s.chef === 'player') {
      a.hand = ready
      s.item = ''
      g.events.push(['cut', names[ready] + '切好了'])
    } else {
      a.job.board = null
      if (a.job.type === 'prep') {
        s.item = ready
        a.job = null
      } else {
        a.hand = ready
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
  if (s.chef) {
    g.events.push(['hint', action(g, s)])
    return
  }
  if (s.id === 'bin' && h) {
    p.hand = ''
  } else if (s.id === 'hatch' && h.startsWith('s')) {
    serve(g, p)
    return
  } else if (s.id.length === 1 && (!h || h === s.id)) {
    p.hand = h ? '' : s.id
  } else if (s.id.startsWith('board') && !s.item && h.length === 1) {
    startChop(g, s, 'player')
    return
  } else if (s.id.startsWith('board') && s.item && !h) {
    p.hand = s.item
    s.item = ''
  } else if (s.id.startsWith('pot') && !s.item && h.startsWith('c')) {
    const reserved = owner(g, s.id)
    if (reserved) reserved.job.pot = null
    cook(s, h)
    p.hand = ''
  } else if (s.id.startsWith('pot') && s.item && !s.timer && !h) {
    collect(g, s, p)
    return
  } else {
    g.events.push(['hint', action(g, s)])
    return
  }
  g.events.push(['pick'])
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
  move(a, x - a.x, z - a.z, dt, 2.25)
  return Math.hypot(a.x - x, a.z - z) < tolerance
}
const boards = ['board1', 'board2']
const pots = ['pot1', 'pot2']
const free = (b) => !b.paused && !b.job && !b.hand && !b.cutting

// Offer shared work to the nearest available teammate. Give the player
// first pick of prepared food and leave the second board free by default.
function volunteer(g, s, job) {
  const available = g.bears.filter(free).sort((a, b) => dist(a, s) - dist(b, s))
  if (available.length) setJob(g, available[0], { ...job, auto: true })
}
function schedule(g) {
  for (const id of pots) {
    const s = g.stations[id]
    if (s.item && !s.keep && !s.timer && s.readyAge > 6 && !owner(g, id))
      volunteer(g, s, { type: 'deliver', pot: id, kind: s.item[1] })
  }
  if (g.left > 178.2) return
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
  const kind = g.orders.find((k) => !used.some((i) => i.endsWith(k)))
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
  const job = b.job,
    h = b.hand
  const visit = (s) => approach(g, b, s, dt, go)
  if (b.cutting) return
  if (b.wait > 0) {
    b.wait -= dt
    return
  }
  if (job?.type === 'discard') {
    if (!h || visit(g.stations.bin)) {
      b.hand = ''
      b.job = null
    }
    return
  }
  if (h.startsWith('s')) {
    if (visit(g.stations.hatch) && serve(g, b)) b.wait = 1
    return
  }
  if (job?.type === 'hold') return
  // A change of plan can leave raw or chopped food in hand.
  if (
    h &&
    (!job ||
      job.type === 'deliver' ||
      job.kind !== h.at(-1) ||
      (h.length === 2 && ['prep', 'fetch'].includes(job.type)))
  ) {
    if (h.length === 1) {
      if (visit(g.stations[h])) b.hand = ''
    } else {
      const board = boards
        .map((id) => g.stations[id])
        .find((s) => !s.item && !owner(g, s.id))
      if (board && visit(board)) {
        board.item = h
        b.hand = ''
      }
    }
    return
  }
  if (!job) {
    if (!b.paused) patrol(g, b, dt)
    return
  }
  const { kind, type } = job
  if (type === 'deliver' || job.boiling) {
    const pot = g.stations[job.pot]
    if (!pot.item) {
      b.job = null
      return
    }
    if (type === 'cook' && !pot.timer) {
      g.events.push(['hint', b.name + '煮好了' + names[pot.item]])
      b.job = null
    } else if (visit(pot) && !pot.timer) collect(g, pot, b)
    return
  }
  if (type === 'fetch') {
    if (h || visit(g.stations[kind])) {
      b.hand = kind
      job.type = 'hold'
    }
    return
  }
  if (h.startsWith('c')) {
    let pot = g.stations[job.pot]
    if (pot?.item) {
      job.pot = null
      pot = null
    }
    if (!pot) {
      pot = pots
        .map((id) => g.stations[id])
        .filter((s) => !s.item && !owner(g, s.id))
        .sort((a, c) => dist(a, b) - dist(c, b))[0]
      if (!pot) return
      job.pot = pot.id
    }
    if (visit(pot)) {
      cook(pot, h)
      b.hand = ''
      job.boiling = true
      job.board = null
    }
    return
  }
  // A cooking request can use a portion already on either board.
  let board = g.stations[job.board]
  if (board?.item && (type === 'prep' || board.item !== 'c' + kind || h)) {
    board = null
    job.board = null
  }
  if (!board) {
    const available = boards
      .map((id) => g.stations[id])
      .filter((s) => !owner(g, s.id))
    if (type !== 'prep' && !h)
      board = available.find((s) => s.item === 'c' + kind)
    board ??= available.find((s) => !s.item)
    if (!board) return
    job.board = board.id
  }
  if (board.item) {
    if (visit(board)) {
      b.hand = board.item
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
  schedule(g)
  for (const b of g.bears) {
    const before = { x: b.x, z: b.z, a: b.a, step: b.step }
    b.moving = false
    if (
      !b.cutting &&
      !sidestep(
        b,
        start,
        (g.player.x - start.x) / dt,
        (g.player.z - start.z) / dt,
        dt,
      )
    )
      work(g, b, dt)
    if (!b.cutting) yieldToPlayer(b, before, g.player, start, dt)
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
  g.left = Math.max(0, g.left - dt)
  if (!g.left) {
    g.mode = 'over'
    return
  }
  const playerStart = { x: g.player.x, z: g.player.z }
  const n = Math.hypot(x, z) || 1
  if (!g.player.cutting) move(g.player, x / n, z / n, dt, dash ? 7.5 : 4.65)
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
  g.age = g.age.map((a) => a + dt)
  teammates(g, dt, playerStart)
}
