import { names } from './levels.js'

// The kitchen can suggest a line, never paint one. A new assignment or a
// few seconds of kitchen time invalidates a suggestion nobody has voiced.
export function offerLine(g, b, text, seconds = 2.3) {
  if (g.mode !== 'play' || g.learning) return
  b.call = {
    text,
    expires: g.left - seconds,
    revision: b.jobRevision,
    job: b.job,
    blocked: b.blocked,
  }
}
export const jobs = {
  prep: '切',
  meal: '做',
  cook: '煮',
  deliver: '送',
  fetch: '拿',
  hold: '拿着',
  discard: '回收',
  relay: '接力送',
  take: '接手',
  give: '递给你',
  walk: '过去等你',
  follow: '跟着你',
}
export const roles = {
  support: '帮厨',
  auto: '自主出餐',
  prep: '负责备菜',
  deliver: '负责送餐',
  cook: '负责煮汤',
}
export const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)
export const otherHalf = (k) => (k === 't' ? 'm' : 't')
export const suitable = (s, kind) => !!s.mixed === (kind === 'x')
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
export function setJob(g, b, job, continuing = false) {
  b.jobRevision = (b.jobRevision || 0) + 1
  if (!continuing) b.steps = null
  if (
    b.cutting &&
    (!job ||
      (job.part || job.kind) !== (b.job.part || b.job.kind) ||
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
  if (b.job !== job) {
    b.followUp = null
    b.resumeJob = null
  }
  b.blocked = ''
  b.trip = null
  b.yieldTime = 0
  b.job = job
  b.wait = 0
  b.paused = false
  b.stay = false
  b.savedTask = null
  if (job && !job.auto) {
    g.lastBear = b.id
    if (
      ['meal', 'cook', 'prep', 'fetch', 'relay', 'deliver'].includes(job.type)
    )
      b.memory = {
        type: job.type === 'relay' ? 'deliver' : job.type,
        kind: job.kind,
      }
  }
}

// Release the worktop while waiting. Resume the recipe, never a route
// through old positions or a reservation on somebody else's food.
export function waitHere(g, b) {
  if (b.stay) return
  const job = b.job
  const steps = b.steps
  const pot = g.stations[job?.pot]
  setJob(g, b, null)
  if (
    job &&
    !b.hand.startsWith('s') &&
    !['relay', 'take', 'discard'].includes(job.type)
  )
    b.savedTask = { job, steps, batch: pot?.batch }
  else if (steps && b.hand.startsWith('s')) b.savedTask = { steps }
  b.stay = b.paused = true
  b.moving = false
  b.dodge = null
}

export function resumeWork(g, b) {
  const saved = b.savedTask
  b.paused = b.stay = false
  b.stoppedPrep = b.savedTask = null
  if (!saved) return
  const { job, steps, batch } = saved
  if (!job) {
    b.steps = steps
    return
  }
  const pot = g.stations[job.pot]
  if (job.boiling || job.type === 'deliver') {
    if (!pot?.item || pot.batch !== batch || owner(g, pot.id)) return
    pot.keep = !!job.keep
    setJob(g, b, { ...job, board: null })
  } else if (['walk', 'follow', 'hold', 'give'].includes(job.type)) {
    setJob(g, b, job)
  } else {
    const fresh = mealJob(g, b, job.kind, job.type, g.stations[job.fixedPot])
    if (fresh.pot && owner(g, fresh.pot)) return
    setJob(g, b, {
      ...fresh,
      auto: job.auto,
      toPlayer: job.toPlayer,
      keep: job.keep,
      notify: job.notify,
      fixedPot: job.fixedPot,
      fixedBoard: job.fixedBoard,
    })
  }
  b.steps = steps
}

const boards = (g) => [g.stations.board1, g.stations.board2]
const pots = (g) => [g.stations.pot1, g.stations.pot2]
const free = (b) =>
  !b.steps &&
  !b.followUp &&
  !b.paused &&
  !b.job &&
  !b.hand &&
  !b.cutting &&
  b.wait <= 0
const willing = (b, type) =>
  b.role === 'auto' || b.role === 'support' || b.role === type
const stocked = (g, k) =>
  boards(g).find((s) => !s.keep && s.item === 'c' + k && !owner(g, s.id))
const playerFood = (g) =>
  (g.player.hand || boards(g).find((s) => s.chef === 'player')?.item || '').at(
    -1,
  )

// Keep the actual reservations on the actors. This list is a snapshot, never
// a second queue that can get out of sync when the player takes something.
export function priorities(g, except) {
  const { level, counts } = g
  const pending = [
    ...pots(g).map((s) => s.item[1]),
    ...g.bears
      .filter((b) => b !== except)
      .map((b) =>
        b.hand.startsWith('s')
          ? b.hand[1]
          : b.job && ['meal', 'cook'].includes(b.job.type) && !b.job.boiling
            ? b.job.kind
            : null,
      ),
    // Merely holding an ingredient is a weak signal. Never let an idle
    // player make an unserved flavour invisible for the rest of a shift.
    g.handAge < 9 ? playerFood(g) : null,
  ]
  const score = (k) => {
    const n = pending.filter((v) => v === k).length
    let value = -n * 35
    if (g.express?.kind === k && !n) value += 55
    if (level.feature === k && counts[k] + n < level.quota) value += 90
    if (level.tasting && !counts[k] && !n) value += 80
    if (k === 'x' && g.stations.pot1.base) value += 65
    if (stocked(g, k)) value += 18
    if (k === g.playerDish) value -= 200
    return value
  }
  return [...g.orders].sort((a, b) => score(b) - score(a))
}
export function nextPrep(g, b, mixed = false) {
  const taken = [
    playerFood(g),
    ...boards(g).map((s) => s.item.at(-1)),
    ...g.bears
      .filter((a) => a !== b)
      .map((a) => a.job?.part || a.job?.kind || a.hand.at(-1)),
  ]
  const base = g.stations.pot1.base
  const choices = priorities(g, b).filter(
    (k) => k !== 'x' && (!mixed || k !== 'p'),
  )
  if (base) choices.unshift(otherHalf(base))
  return choices.find((k) => !taken.includes(k)) || choices[0]
}
export function mealJob(g, b, kind, type = 'meal', pot) {
  const job = { kind, type }
  if (pot) job.pot = pot.id
  if (kind === 'x' && ['cook', 'meal'].includes(type)) {
    const mixed = g.stations.pot1
    const hand = b.hand.at(-1)
    job.pot = mixed.id
    job.part = mixed.base
      ? otherHalf(mixed.base)
      : ['m', 't'].includes(hand)
        ? hand
        : stocked(g, 'm') || playerFood(g) === 't'
          ? 'm'
          : 't'
  }
  return job
}
export function statusOf(b) {
  if (b.paused) return '等你叫我'
  if (b.job?.type === 'walk') return '去' + b.job.place
  if (b.job?.type === 'follow') return '跟着你'
  if (b.hand.startsWith('s')) return '送' + names[b.hand]
  if (b.blocked) return b.blocked
  const j = b.job
  if (!j)
    return b.hand
      ? '放回' + names[b.hand]
      : b.followUp
        ? '等锅做' + names[b.followUp]
        : roles[b.role]
  if (j.type === 'relay') return '等接力送汤'
  if (j.type === 'give') return '递给你' + names[b.hand]
  if (j.type === 'take') return '来接' + names[j.item]
  if (j.boiling) return '等' + names['s' + j.kind]
  if (b.cutting) return '切' + names[j.part || j.kind]
  if (j.type === 'discard') return '去回收'
  return (
    jobs[j.type] +
    (names[j.kind] || '') +
    (['meal', 'cook', 'deliver'].includes(j.type) ? '汤' : '')
  )
}

// Short labels for the order rail, independent of voices and subtitles.
export function duty(b) {
  if (b.paused) return b.stay ? '原地等候' : '休息中'
  if (b.blocked) {
    if (b.blocked.includes('空手')) return '等你接手'
    if (b.blocked.includes('砧板')) return '等空砧板'
    if (b.blocked.includes('锅')) return '等空锅'
  }
  if (b.cutting && b.job) return '切' + names[b.job.part || b.job.kind]
  return statusOf(b)
}

export function changeRole(g, who, role) {
  g.directed = true
  g.planIn = 0
  for (const b of who) {
    b.jobRevision = (b.jobRevision || 0) + 1
    b.steps = null
    b.followUp = null
    b.resumeJob = null
    const job = b.job
    if (
      role === 'auto' &&
      !g.playerRole &&
      job &&
      ['meal', 'cook', 'prep'].includes(job.type) &&
      !job.toPlayer
    ) {
      // "去干活" during a chop means finish the soup, not put the tomato
      // back and start a different order from the other end of the room.
      job.type = 'meal'
      job.auto = true
    } else if (job?.boiling && ['auto', 'deliver', 'cook'].includes(role)) {
      job.type = role === 'cook' || g.leaveServing ? 'cook' : 'meal'
      job.auto = true
    } else if (
      job &&
      !(job.type === 'deliver' && ['auto', 'deliver'].includes(role))
    ) {
      // A new standing order supersedes old explicit work. Don't accidentally
      // reserve the pot for the player as a cancellation would.
      const pot = g.stations[job.pot]
      const kept = pot?.keep
      setJob(g, b, null)
      if (pot) pot.keep = kept
    }
    b.paused = false
    b.stay = false
    b.savedTask = null
    b.stoppedPrep = null
    b.role = role
  }
  if (who.length === 1) g.lastBear = who[0].id
  if (role === 'auto')
    return who.length === 1
      ? who[0].name + '看着订单来，做好就送！'
      : '好呀，我们自己分工！'
  return who.map((b) => b.name).join('、') + ' · ' + roles[role]
}

// The player may volunteer for one link in the chain. A standing agreement
// lets either teammate collect a chopped portion, even if the chef moves.
export function shareShift(g, role) {
  g.playerDish = null
  g.playerRole = role
  g.invites = 0
  changeRole(g, g.bears, 'auto')
  if (role === 'deliver') {
    for (const b of g.bears) if (b.job?.type === 'deliver') setJob(g, b, null)
    return '送餐交给你，我们煮好会喊你'
  }
  if (role === 'cook') return '你来下锅，我们负责切菜和送餐'
  return '你来切菜，切好后我们过来接，再煮汤送餐'
}

// If both cooks are waiting for pots, one can park the chopped food,
// serve a finished bowl, then return to the original request.
export function unblock(g) {
  if (g.leaveServing || !g.bears.some((b) => b.blocked)) return
  for (const pan of pots(g)) {
    if (
      !pan.item ||
      pan.keep ||
      pan.timer ||
      owner(g, pan.id) ||
      pan.readyAge < 1
    )
      continue
    if (!g.player.hand && dist(g.player, pan) < 2.6) continue
    const b = g.bears.find(
      (a) =>
        a.blocked &&
        a.hand.startsWith('c') &&
        !a.paused &&
        a.job?.type === 'meal' &&
        !a.job.boiling &&
        !a.resumeJob &&
        suitable(pan, a.job.kind) &&
        !a.job.pot,
    )
    if (!b || (b.hand && !boards(g).some((s) => !s.item && !owner(g, s.id))))
      continue
    const saved = b.job
    const next = b.followUp
    setJob(g, b, {
      type: 'deliver',
      auto: true,
      pot: pan.id,
      kind: pan.item[1],
    })
    b.resumeJob = saved
    b.followUp = next
    offerLine(g, b, '我先送一碗，腾个锅！')
    return
  }
}

function pick(g, station, eligible) {
  return g.bears
    .filter((b) => free(b) && eligible(b))
    .sort((a, b) => dist(a, station) - dist(b, station))[0]
}

function collectPrepared(g, pans, cutting) {
  const held = g.player.hand
  const fromChef =
    held.startsWith('c') && !g.bears.some((b) => b.job?.type === 'take')
  const portions = [
    ...(fromChef ? [{ source: g.player, part: held[1] }] : []),
    ...cutting
      .filter((s) => !s.keep && s.item.startsWith('c') && !owner(g, s.id))
      .map((s) => ({ source: s, part: s.item[1] })),
  ]
  for (const { source, part } of portions) {
    const b = pick(g, source, (a) => a.role === 'auto' || a.role === 'cook')
    if (!b) break
    const pan = priorities(g, b)
      .filter(
        (k) =>
          k !== g.playerDish && (k === part || (k === 'x' && part !== 'p')),
      )
      .map((k) =>
        pans.find(
          (s) =>
            suitable(s, k) && !s.item && !owner(g, s.id) && s.base !== part,
        ),
      )
      .find(Boolean)
    if (!pan) continue
    const kind = pan.mixed ? 'x' : part
    const next = b.role === 'cook' ? 'cook' : 'meal'
    if (source === g.player) {
      setJob(g, b, {
        type: 'take',
        item: held,
        kind: part,
        dish: kind,
        next,
        revision: g.handRevision,
        auto: true,
        pot: pan.id,
      })
      offerLine(g, b, '切好啦？我来接！')
    } else {
      setJob(g, b, {
        ...mealJob(g, b, kind, next, pan),
        auto: true,
        board: source.id,
        part,
      })
      offerLine(g, b, names['c' + part] + '交给我！')
    }
  }
}

// A standing order is a policy, not a fixed path. Re-evaluate after every
// hand-off, giving explicit jobs and anything the player claimed priority.
export function coordinate(g) {
  const { level } = g
  const pans = pots(g)
  const cutting = boards(g)
  unblock(g)
  if (!g.bears.some(free)) return
  if (!g.leaveServing)
    for (const s of pans) {
      if (!s.item || owner(g, s.id) || s.keep) continue
      const urgent = (g.streakLeft > 0 && g.streakLeft < 7) || g.left < 9
      const near = !g.player.hand && dist(g.player, s) < 2.6
      const b = pick(
        g,
        s,
        (a) =>
          willing(a, 'deliver') &&
          (a.role === 'deliver' || a.role === 'auto'
            ? s.timer <= 3
            : !s.timer && s.readyAge > (urgent && !near ? 0.25 : 6)),
      )
      if (!b) continue
      setJob(g, b, { auto: true, type: 'deliver', kind: s.item[1], pot: s.id })
      offerLine(
        g,
        b,
        urgent
          ? '连送要断啦，我来！'
          : b.id === 'yier'
            ? '这锅我来送～'
            : '热汤交给我！',
      )
    }
  if (level.time - g.left < 1.4 && !g.directed) return
  if (g.playerRole === 'prep') {
    collectPrepared(g, pans, cutting)
    return
  }
  // Already-cooked bowls and an offered hand-off above are time critical.
  // A late or unavailable planner always gives this tick back to the chefs.
  if (g.planNext?.(g)) return
  const food = playerFood(g)
  // Once the player gets moving, one helper runs an independent order.
  // Leave a board and a pot for the chef and give way to a claimed dish.
  const helping = !!level.stars && g.activeFor > 0 && !g.directed
  if (g.playerRole !== 'cook')
    for (const kind of priorities(g)) {
      if (kind === g.playerDish) continue
      const pan = pans.find(
        (s) => suitable(s, kind) && !s.item && !owner(g, s.id),
      )
      if (!pan) continue
      const src =
        stocked(g, kind) || g.stations[kind] || g.stations[otherHalf(pan.base)]
      const sideOrder =
        helping &&
        !g.bears.some((a) => a.job && ['cook', 'meal'].includes(a.job.type))
      const b = pick(
        g,
        src,
        (a) =>
          a.role === 'auto' ||
          a.role === 'cook' ||
          (a.role === 'support' &&
            (g.invites > 0 || g.leaveServing || sideOrder) &&
            (!food || food !== kind)),
      )
      if (!b) continue
      const job = mealJob(
        g,
        b,
        kind,
        g.leaveServing || b.role === 'cook' ? 'cook' : 'meal',
        pan,
      )
      const part = job.part || kind
      const ready = stocked(g, part)
      const board = ready || cutting.find((s) => !s.item && !owner(g, s.id))
      if (
        !board ||
        (food && playerNeedsPan(g, pan, food) && b.role === 'support')
      )
        continue
      if (
        b.role === 'support' &&
        food &&
        !ready &&
        cutting.some((s) => s.item || owner(g, s.id))
      )
        continue
      job.board = board.id
      setJob(g, b, { ...job, auto: true })
      if (g.invites) g.invites--
      const missing =
        (level.tasting && !g.counts[kind]) ||
        (level.feature === kind && g.counts[kind] < level.quota)
      offerLine(
        g,
        b,
        ready
          ? '菜切好啦，我接着煮！'
          : missing
            ? '还缺' + names['s' + kind] + '！'
            : g.express?.kind === kind
              ? '我去赶加急单！'
              : '我来做' + names['s' + kind] + '！',
      )
    }
  if (
    g.bears.some(
      (a) => a.blocked && (a.job?.type === 'meal' || a.job?.type === 'cook'),
    )
  )
    return
  const b1 = cutting.find((s) => !s.item && !owner(g, s.id))
  if (!b1) return
  const kind = nextPrep(g)
  const b = pick(
    g,
    g.stations[kind],
    (a) =>
      a.role === 'prep' ||
      (willing(a, 'prep') &&
        !cutting.some((s) => s.item || owner(g, s.id)) &&
        !g.bears.some((c) => c.job?.type === 'prep' || c.stoppedPrep === kind)),
  )
  if (
    !b ||
    stocked(g, kind) ||
    food === kind ||
    g.bears.some((a) => a.stoppedPrep === kind && a.paused)
  )
    return
  setJob(g, b, { type: 'prep', auto: true, kind, board: b1.id })
  offerLine(
    g,
    b,
    food ? '那我切' + names[kind] + '！' : '先备点' + names[kind] + '～',
    1.7,
  )
}

function playerNeedsPan(g, pan, food) {
  if (g.player.hand.startsWith('s')) return false
  if (pan.mixed) return pan.base && food === otherHalf(pan.base)
  return !pots(g).some(
    (s) => s !== pan && !s.mixed && !s.item && !owner(g, s.id),
  )
}

export function assignDelivery(g, b, pot) {
  const previous = owner(g, pot.id)
  if (previous && previous !== b) setJob(g, previous, null)
  setJob(g, b, { type: 'deliver', kind: pot.item[1], pot: pot.id })
  pot.keep = false
  return b.name + '来送' + names[pot.item] + '！'
}

export function cancel(g, b, pot, speak) {
  if (b?.hand.startsWith('s')) return b.name + '已经端走啦，先送完这碗'
  if (pot?.item) {
    const who = owner(g, pot.id)
    if (who && b && who !== b) return '这锅由' + who.name + '负责'
    if (who) setJob(g, who, null)
    pot.keep = true
    g.lastHold = { id: pot.id, left: g.left }
    if (speak) speak(who || b || g.bears, 'keep')
    return (who?.name || b?.name || '') + '把' + names[pot.item] + '留给你了'
  }
  if (!b) return '目前没有委托'
  b.stoppedPrep = b.job?.type === 'prep' ? b.job.kind : null
  setJob(g, b, null)
  b.paused = true
  if (speak) speak(b, 'stop')
  g.lastBear = b.id
  return b.name + '先停手，随时叫我'
}

export function exchange(g, b, request, item, revision, speak) {
  if (!b) return '叫哪位来交接？'
  if (g.handRevision !== revision || item !== g.player.hand)
    return '手里的食物变了，请再说一遍'
  if (b.hand.startsWith('s')) return b.name + '正在送' + names[b.hand]
  if (!item) return '你先拿好食材或汤，再叫我接手吧'
  const kind = item.at(-1)
  const next =
    /切/.test(request) && item.length === 1
      ? 'prep'
      : /煮|下锅|弄熟/.test(request) || g.leaveServing
        ? 'cook'
        : 'meal'
  setJob(g, b, { type: 'take', item, kind, next, revision })
  speak(b, 'take')
  return (
    b.name +
    '过来接' +
    names[item] +
    '，' +
    (item.startsWith('s')
      ? '帮你送餐'
      : next === 'prep'
        ? '切好放在砧板'
        : next === 'cook'
          ? '帮你下锅'
          : '做好就送')
  )
}
