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
  return {
    mode: 'ready',
    left: 180,
    score: 0,
    served: 0,
    orders: ['t', 'm'],
    age: [0, 0],
    player: actor(0, 3.46),
    prep: actor(-4.76, 0.79),
    runner: actor(4.78, 0.79),
    stations: Object.fromEntries(
      kitchen.map((s) => [
        s.id,
        { ...s, item: '', timer: 0, readyAge: 0, chef: null },
      ]),
    ),
    events: [],
    wait: 1.8,
    runnerWait: 0,
    patrolZ: -1.86,
    patrolWait: 1.2,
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
  if (s.chef) return s.chef === 'prep' ? '一二正在切菜' : '切菜中…'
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
    (a === g.runner ? '布布送餐' : '出餐成功') + '  +' + points,
  ])
  return true
}
function cook(s, h) {
  s.item = 's' + h[1]
  s.timer = 5
  s.readyAge = 0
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
      s.item = ready
      g.wait = 0.4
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
    cook(s, h)
    p.hand = ''
  } else if (s.id.startsWith('pot') && s.item && !s.timer && !h) {
    p.hand = s.item
    s.item = ''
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
function go(a, x, z, dt) {
  if (Math.hypot(a.x - x, a.z - z) < 0.06) return true
  // Turn in place before setting off, including when reversing the patrol.
  const diff = Math.atan2(x - a.x, z - a.z) - a.a
  const angle = Math.atan2(Math.sin(diff), Math.cos(diff))
  if (Math.abs(angle) > 0.25) {
    a.a += clamp(angle, dt * 13)
    return false
  }
  move(a, x - a.x, z - a.z, dt, 2.25)
  return Math.hypot(a.x - x, a.z - z) < 0.06
}
// Teammates yield their space. Keep each bear on its side of the island.
function yieldSpace(a, p, side) {
  const d = dist(a, p)
  if (d >= 1.4) return
  let dx = (a.x - p.x) / (d || 1),
    dz = (a.z - p.z) / (d || 1)
  const minX = side < 0 ? -6.75 : a.z < -1.15 ? 0.32 : 2.88
  const maxX = side < 0 ? -2.88 : 6.75
  const x = Math.max(minX, Math.min(maxX, p.x + dx * 1.4))
  const room = Math.sqrt(Math.max(0, 1.4 ** 2 - (x - p.x) ** 2))
  const z = p.z + room * (dz < 0 ? -1 : 1)
  if (side > 0 && x < 2.88 && z > -1.15) return
  a.z = clamp(z, 4.15)
  a.x = x
}
function teammates(g, dt) {
  const b = g.prep,
    r = g.runner,
    { t, m, board1, pot1, pot2 } = g.stations
  b.moving = r.moving = false
  // Yier prepares a missing ingredient, leaving the second board free for the player.
  if (b.cutting) b.a = Math.PI / 2
  else if (g.wait > 0) g.wait -= dt
  else if (board1.item) {
    if (go(b, -4.72, -0.1, dt)) b.a = 0
  } else if (b.hand) {
    if (go(b, -2.93, 0, dt)) {
      b.a = Math.PI / 2
      startChop(g, board1, 'prep')
    }
  } else {
    const wanted = g.orders.find(
      (k) =>
        ![
          g.player.hand,
          r.hand,
          pot1.item,
          pot2.item,
          g.stations.board2.item,
        ].some((i) => i.endsWith(k)),
    )
    if (wanted) {
      if (go(b, -6.56, wanted === 't' ? t.z : m.z, dt)) {
        b.hand = wanted
        b.a = -Math.PI / 2
        g.wait = 0.65
      }
    } else if (go(b, -4.62, -0.3, dt)) b.a = 0
  }
  // Give the player time to collect soup first. Cross only behind the island.
  const pot = [pot1, pot2].find((s) => s.item && !s.timer && s.readyAge > 6)
  if (r.hand) {
    if (r.z > -3.12) go(r, 4, -3.21, dt)
    else if (go(r, 0.6, -4.05, dt)) {
      serve(g, r)
      g.runnerWait = 1
    }
  } else if (g.runnerWait > 0) {
    g.runnerWait -= dt
    r.a = 0
  } else if (r.x < 3.4) {
    go(r, 3.56, -3.21, dt)
  } else if (pot) {
    if (go(r, 6.56, pot.z, dt)) {
      r.hand = pot.item
      pot.item = ''
    }
  } else {
    const busy = [pot1, pot2].find((s) => s.item)
    if (busy) {
      if (go(r, 4.73, busy.z, dt)) r.a = Math.PI / 2
    } else if (g.patrolWait > 0) {
      g.patrolWait -= dt
      r.a = 0
    } else if (go(r, 4.73, g.patrolZ, dt)) {
      g.patrolZ = -g.patrolZ
      g.patrolWait = 1.65
    }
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
  if (g.mode !== 'play') return
  g.left = Math.max(0, g.left - dt)
  if (!g.left) {
    g.mode = 'over'
    return
  }
  const n = Math.hypot(x, z) || 1
  if (!g.player.cutting) move(g.player, x / n, z / n, dt, dash ? 7.5 : 4.65)
  for (const s of [g.stations.board1, g.stations.board2]) advanceChop(g, s, dt)
  for (const s of [g.stations.pot1, g.stations.pot2]) {
    if (s.timer > 0) {
      s.timer = Math.max(0, s.timer - dt)
      if (!s.timer) g.events.push(['ding', '汤好了！空手去盛汤'])
    } else if (s.item) s.readyAge += dt
  }
  g.age = g.age.map((a) => a + dt)
  const beforePrep = { ...g.prep },
    beforeRunner = { ...g.runner }
  teammates(g, dt)
  if (!g.prep.cutting) yieldSpace(g.prep, g.player, -1)
  yieldSpace(g.runner, g.player, 1)
  finishStep(g.prep, beforePrep)
  finishStep(g.runner, beforeRunner)
}
