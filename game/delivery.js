// Clip a straight path to the island's width. Both the front and back
// passages connect the shelves, cutting boards, pots and serving counter.
export const gap = 1.5
const approachGap = 1.7
export function walkable(x, z) {
  return (
    Math.abs(x) <= 6.75 &&
    Math.abs(z) <= 4.15 &&
    (Math.abs(x) >= 2.88 || Math.abs(z) >= 1.15)
  )
}
function inAisle(a, b) {
  // A waypoint can be reached one sub-pixel before its exact coordinate.
  // Use the same margin here as in approach(), inside the collision bounds.
  if (a.x > b.x) return inAisle(b, a)
  if (a.x >= 2.879 || b.x <= -2.879) return true
  const slope = (b.z - a.z) / (b.x - a.x || 1)
  const left = a.z + Math.max(0, -2.88 - a.x) * slope
  const right = b.z - Math.max(0, b.x - 2.88) * slope
  return Math.min(left, right) >= 1.149 || Math.max(left, right) <= -1.149
}
function avoids(a, b, p, radius) {
  const dx = b.x - a.x,
    dz = b.z - a.z
  const u = Math.min(
    1,
    Math.max(
      0,
      ((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz || 1),
    ),
  )
  return (
    u === 0 ||
    Math.hypot(a.x + u * dx - p.x, a.z + u * dz - p.z) >= radius - 1e-9
  )
}
function around(p, radius = 1.57) {
  const nodes = []
  for (let i = 0; i < 16; i++) {
    const angle = (i * Math.PI) / 8
    const x = p.x + radius * Math.cos(angle),
      z = p.z + radius * Math.sin(angle)
    if (walkable(x, z)) nodes.push({ x, z })
  }
  return nodes
}

// Predict the closest approach during the next step. Commit to one
// short step so small steering changes don't flip the bear between sides.
export function sidestep(r, p, vx, vz, dt) {
  if (!r.dodge) {
    const speed2 = vx * vx + vz * vz
    const closest = speed2 ? ((r.x - p.x) * vx + (r.z - p.z) * vz) / speed2 : 0
    // Aim across the player's path at our current depth, not back towards them.
    const t = closest > 0 && closest < 0.76 ? closest : 0
    const center = { x: p.x + vx * t, z: p.z + vz * t }
    const radius = t ? approachGap + 0.04 : gap + 0.02
    if (
      Math.hypot(r.x - center.x, r.z - center.z) >=
      (t ? approachGap : gap - 0.001)
    )
      return false
    let best = Infinity
    for (const point of around(center, radius)) {
      if (!inAisle(r, point)) continue
      const dx = point.x - r.x,
        dz = point.z - r.z
      // Don't pick a step back through the chef, even when hemmed in.
      if ((r.x - p.x) * dx + (r.z - p.z) * dz < 0 && !avoids(r, point, p, gap))
        continue
      const distance = Math.hypot(dx, dz)
      // Prefer a lateral step over running ahead of or back through the chef.
      const along = t
        ? Math.abs((point.x - center.x) * vx + (point.z - center.z) * vz) /
          Math.sqrt(speed2)
        : 0
      const cost = distance + 1.5 * along
      if (cost >= best) continue
      best = cost
      r.dodge = {
        x: r.x,
        z: r.z,
        dx,
        dz,
        elapsed: 0,
        duration: Math.max(0.2, distance / 2.4),
        // With less time to react, start mid-stride rather than from rest.
        urgency: t ? Math.max(0, Math.min(1, (distance / 2.6 - t) * 3.5)) : 0,
      }
    }
    if (!r.dodge) return false
    r.trip = null
  }
  const step = r.dodge
  step.elapsed += dt
  const t = Math.min(1, step.elapsed / step.duration)
  const eased = t * t * (3 - 2 * t) + step.urgency * 2 * t * (1 - t) ** 2
  r.x = step.x + step.dx * eased
  r.z = step.z + step.dz * eased
  if (t === 1) r.dodge = null
  return true
}

// The chef owns their input. When they change course mid-step or start
// very close, move only the teammate. Carry the correction into the rest of the step.
export function yieldToPlayer(r, before, p, start, dt) {
  const dx = r.x - p.x,
    dz = r.z - p.z
  const d = Math.hypot(dx, dz)
  const oldDistance = Math.hypot(before.x - start.x, before.z - start.z)
  const movingCloser =
    (p.x - start.x) * (before.x - start.x) +
      (p.z - start.z) * (before.z - start.z) >
    0
  const radius = Math.min(
    Math.max(oldDistance, gap),
    movingCloser ? approachGap : gap,
  )
  if (
    d >= radius - 1e-9 ||
    !d ||
    (oldDistance < gap && d > oldDistance && !movingCloser)
  )
    return
  let x = p.x + (dx * radius) / d,
    z = p.z + (dz * radius) / d
  // At a wall, slide along the closest reachable edge of the aisle.
  if (!walkable(x, z) || !inAisle(before, { x, z })) {
    let best = Infinity
    function consider(cx, cz) {
      if (!walkable(cx, cz) || !inAisle(before, { x: cx, z: cz })) return
      const cost = Math.hypot(cx - r.x, cz - r.z)
      if (cost >= best) return
      best = cost
      x = cx
      z = cz
    }
    for (const wall of [-6.75, -2.88, 2.88, 6.75]) {
      const offset = Math.sqrt(radius * radius - (wall - p.x) ** 2)
      consider(wall, p.z + offset)
      consider(wall, p.z - offset)
    }
    for (const wall of [-4.15, -1.15, 1.15, 4.15]) {
      const offset = Math.sqrt(radius * radius - (wall - p.z) ** 2)
      consider(p.x + offset, wall)
      consider(p.x - offset, wall)
    }
    if (!Number.isFinite(best)) return
  }
  const length = Math.hypot(x - before.x, z - before.z)
  const stride = Math.hypot(p.x - start.x, p.z - start.z)
  // A sudden turn may need a quicker step, but never jump to the far side.
  const k = Math.min(1, (3.6 * dt + stride) / length)
  x = before.x + (x - before.x) * k
  z = before.z + (z - before.z) * k
  if (r.dodge) {
    const end = { x: r.dodge.x + r.dodge.dx, z: r.dodge.z + r.dodge.dz }
    // Keep moving towards the chosen side, but don't undo a sidestep on the next frame.
    const fx = x - r.x,
      fz = z - r.z
    if (
      walkable(end.x + fx, end.z + fz) &&
      inAisle({ x, z }, { x: end.x + fx, z: end.z + fz })
    ) {
      r.dodge.x += fx
      r.dodge.z += fz
    } else r.dodge = null
  }
  r.trip = null
  r.x = x
  r.z = z
}

function positions(s) {
  if (s.id === 'player') return around(s, 1.74).filter((p) => inAisle(s, p))
  if (s.id === 'hatch') return [0.6, -1.5, 2.63].map((x) => ({ x, z: -4.15 }))
  const side = Math.sign(s.x)
  if (s.id === 'bin')
    return [
      { x: side * 6.75, z: 4.15 },
      { x: side * 5.4, z: 4.15 },
    ]
  if (s.id.startsWith('board'))
    return [
      { x: side * 2.9, z: 0 },
      ...[-1.15, 1.15].flatMap((z) =>
        [s.x, side * 2.7, side * 0.1].map((x) => ({ x, z })),
      ),
    ]
  return [0, -1.6, 1.6].map((dz) => ({ x: side * 6.75, z: s.z + dz }))
}
function route(a, p, station, other) {
  const stops = positions(station)
  if (!stops.length) return []
  if (station.id === 'player')
    stops.sort(
      (b, c) =>
        Math.hypot(b.x - a.x, b.z - a.z) - Math.hypot(c.x - a.x, c.z - a.z),
    )
  const clear = (a, b) =>
    inAisle(a, b) &&
    avoids(a, b, p, gap) &&
    (!other || avoids(a, b, other, 1.4))
  if (clear(a, stops[0])) return [stops[0]]
  const nodes = [...stops, ...around(p)]
  if (other) nodes.push(...around(other, 1.46))
  for (const x of [-6.75, -2.88, 2.88, 6.75]) {
    for (const z of [-4.15, -1.15, 1.15, 4.15]) nodes.push({ x, z })
  }
  for (const z of [-4.15, -1.15, 1.15, 4.15]) nodes.push({ x: 0, z })
  // Dijkstra on this small set of visible points, only when a trip changes.
  let current = { x: a.x, z: a.z, cost: 0, path: [] }
  while (current) {
    if (stops.includes(current)) return current.path
    current.visited = true
    let next
    for (const node of nodes) {
      if (node.visited) continue
      const cost =
        current.cost + Math.hypot(node.x - current.x, node.z - current.z)
      if (cost < (node.cost ?? Infinity) && clear(current, node)) {
        node.cost = cost
        node.path = [...current.path, { x: node.x, z: node.z }]
      }
      if (node.cost < (next?.cost ?? Infinity)) next = node
    }
    current = next
  }
  return []
}

export function approach(g, r, station, dt, go) {
  const p = g.player,
    other = g.bears.find((b) => b !== r)
  const dx = Math.max(
    0,
    Math.abs(r.x - station.x) - (station.id === 'hatch' ? 1.1 : 0),
  )
  if (
    Math.hypot(dx, r.z - station.z) < 1.98 &&
    (station.id !== 'player' || inAisle(r, station))
  ) {
    r.trip = null
    r.a = Math.atan2(station.x - r.x, station.z - r.z)
    return true
  }
  // Give an approaching teammate a moment to finish the detour. Otherwise
  // two chefs can keep replanning around the same side of each other.
  if (r.yieldTime > 0) {
    r.yieldTime -= dt
    return false
  }
  const trip = r.trip
  if (
    trip?.id === station.id &&
    trip.path.length &&
    !avoids(r, trip.path[0], other, 1.4) &&
    other.moving &&
    Math.hypot(other.x - r.x, other.z - r.z) < 2
  ) {
    r.yieldTime = 0.65
    r.trip = null
    return false
  }
  if (
    trip?.id !== station.id ||
    (station.id === 'player' &&
      Math.hypot(station.x - trip.x, station.z - trip.z) > 0.55) ||
    !trip.path.length ||
    !avoids(r, trip.path[0], p, gap) ||
    !avoids(r, trip.path[0], other, 1.4)
  ) {
    r.trip = {
      id: station.id,
      x: station.x,
      z: station.z,
      path: route(r, p, station, other),
    }
  }
  const next = r.trip.path[0]
  if (next && go(r, next.x, next.z, dt, 0.001)) {
    r.x = next.x
    r.z = next.z
    r.trip.path.shift()
  }
  return false
}
