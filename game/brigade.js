// One world, two short-lived decisions. The sampler gets facts and legal verbs,
// never object references. Rebuild the winning offer on the simulation thread.
import { names, objective } from './levels.js'
import {
  owner,
  mealJob,
  otherHalf,
  dist,
  suitable,
  statusOf,
  roles,
  setJob,
} from './team.js'

const labels = {
  board1: '左板',
  board2: '右板',
  pot1: '上锅',
  pot2: '下锅',
  hatch: '出餐口',
  bin: '回收桶',
}
const dish = (k) => names['s' + k]
const seconds = (x) => Math.ceil(x) + '秒'
const kitchen = (g) => [g.stations.pot1, g.stations.pot2]
const cutting = (g) => [g.stations.board1, g.stations.board2]
const both = (g) => [...kitchen(g), ...cutting(g)]
const other = (g, b) => g.bears.find((a) => a !== b)
const free = (b) =>
  !b.paused &&
  !b.stay &&
  !b.hand &&
  !b.cutting &&
  !b.job &&
  !b.steps &&
  !b.followUp &&
  !b.resumeJob &&
  b.wait <= 0

export function atStation(g, s) {
  const cook = owner(g, s.id)?.name || g[s.chef]?.name
  const contents = s.base
    ? '双鲜缺' + names[otherHalf(s.base)]
    : s.chef
      ? '正在切' + names[s.item]
      : s.item
        ? names[s.item] +
          (s.id.startsWith('pot')
            ? s.timer
              ? '还需' + seconds(s.timer)
              : '已熟'
            : '')
        : s.mixed
          ? '空，限双鲜'
          : '空'
  return (
    labels[s.id] +
    contents +
    (s.keep ? '留给主厨' : cook ? '(' + cook + ')' : '')
  )
}

function position(g, a) {
  let nearest,
    distance = Infinity
  for (const s of Object.values(g.stations)) {
    const d = dist(s, a)
    if (d < distance) {
      nearest = s
      distance = d
    }
  }
  return distance < 2.35
    ? (labels[nearest.id] || nearest.title + '筐') + '旁'
    : a.x < -2
      ? '左侧'
      : a.x > 2
        ? '右侧'
        : '中间'
}

export function kitchenFacts(g) {
  const goal = objective(g.level, g)
  const who = (a) =>
    (a.name || '主厨') +
    '在' +
    position(g, a) +
    (a.hand ? '拿着' + names[a.hand] : '空手') +
    (a === g.player
      ? g.playerRole
        ? roles[g.playerRole]
        : ''
      : a.paused
        ? '已叫停'
        : statusOf(a) + (a.job && !a.job.auto ? '(主厨指定)' : ''))
  return [
    g.level.name +
      (g.learning
        ? '第一碗练习'
        : g.mode === 'ready'
          ? '准备中'
          : '余' + seconds(g.left)) +
      '，已送' +
      g.served +
      '碗，' +
      goal.text +
      '，得' +
      g.score +
      '分',
    '订单' +
      g.orders
        .map(
          (k, i) =>
            dish(k) + '(已送' + g.counts[k] + '，等' + seconds(g.age[i]) + ')',
        )
        .join('、') +
      (g.express
        ? '，加急' + dish(g.express.kind) + '剩' + seconds(g.express.left)
        : '') +
      (g.streakLeft > 0
        ? '，连送' + g.combo + '还剩' + seconds(g.streakLeft)
        : ''),
    both(g)
      .map((s) => atStation(g, s))
      .join('，'),
    [g.player, ...g.bears].map(who).join('，'),
    g.playerDish && '主厨认领' + dish(g.playerDish),
    g.lastServed &&
      (g[g.lastServed.chef].name || '主厨') +
        '上次送了' +
        dish(g.lastServed.kind) +
        '，得' +
        g.lastServed.points +
        '分',
  ]
    .filter(Boolean)
    .join('\n')
}

// Only record actual jobs. The next bear can see a request and choose whether
// to help. The cook continues alone if their partner cannot take it on.
function request(g, b) {
  const j = b.job
  if (
    !j ||
    b.paused ||
    j.boiling ||
    j.kind !== 'x' ||
    !j.part ||
    g.stations.pot1.base
  )
    return
  const k = otherHalf(j.part)
  if (!cutting(g).some((s) => !s.keep && s.item === 'c' + k)) return k
}
function available(g, s) {
  return !s.keep && !s.chef && !owner(g, s.id)
}
function choices(g, b) {
  if (
    !free(b) ||
    b.role === 'deliver' ||
    g.learning ||
    g.mode !== 'play' ||
    g.playerRole === 'prep'
  )
    return []
  const teammate = other(g, b)
  const offer = []
  const player =
    g.handAge < 9
      ? (
          g.player.hand ||
          cutting(g).find((s) => s.chef === 'player')?.item ||
          ''
        ).at(-1)
      : ''
  const boards = cutting(g).filter((s) => available(g, s))
  const empty = boards.find((s) => !s.item)
  const pots = kitchen(g).filter((s) => !s.item && available(g, s))
  const active = g.bears.some((a) => ['cook', 'meal'].includes(a.job?.type))
  const support = b.role === 'support'
  const assisting = !g.directed
  const watching = !g.activeFor && !g.player.hand && !g.player.cutting
  const ask = request(g, teammate)
  const canCook =
    b.role !== 'prep' &&
    g.playerRole !== 'cook' &&
    (!support ||
      g.leaveServing ||
      g.invites > 0 ||
      (assisting && (!active || watching)))
  const reserved = (k) => g.playerDish === k || (support && player === k)
  const skipped = (k) => teammate.paused && teammate.stoppedPrep === k
  function add(verb, job, reason) {
    const s = g.stations[job.board],
      p = g.stations[job.pot]
    const key = [
      verb,
      job.type,
      job.part,
      s?.id,
      s?.item,
      s?.batch,
      p?.id,
      p?.base,
      p?.batch,
      g.express?.kind,
      reason,
    ].join('/')
    offer.push({ verb, job, key, reason })
  }
  if (canCook) {
    for (const k of g.orders) {
      if (reserved(k)) continue
      const pot = pots.find((s) => suitable(s, k))
      if (!pot) continue
      const job = mealJob(
        g,
        b,
        k,
        g.leaveServing || b.role === 'cook' ? 'cook' : 'meal',
        pot,
      )
      const part = job.part || k
      if (
        support &&
        player &&
        !g.player.hand.startsWith('s') &&
        (part === player ||
          (!pot.mixed && !pots.some((s) => !s.mixed && s !== pot)))
      )
        continue
      const ready = boards.find((s) => s.item === 'c' + part)
      if (
        !ready &&
        (!empty ||
          skipped(part) ||
          (teammate.job?.type === 'prep' && teammate.job.kind === part) ||
          (support && player && boards.length < 2))
      )
        continue
      job.board = (ready || empty).id
      const reason = pot.base
        ? '双鲜还差' + names[part]
        : g.express?.kind === k
          ? '海鸥在等'
          : ready
            ? labels[ready.id] + '有' + names[ready.item]
            : (g.level.tasting && !g.counts[k]) ||
                (g.level.feature === k && g.counts[k] < g.level.quota)
              ? '过关还缺' + dish(k)
              : ''
      add((job.type === 'cook' ? '煮' : '做') + dish(k), job, reason)
    }
  }
  const canPrep =
    b.role === 'prep' ||
    ((!offer.length || ask) &&
      b.role !== 'cook' &&
      (ask ||
        (!g.player.hand && !cutting(g).some((s) => s.item || owner(g, s.id))) ||
        g.playerRole === 'cook'))
  if (empty && canPrep && !g.bears.some((a) => a.job?.type === 'prep')) {
    for (const k of g.orders) {
      if (
        k === 'x' ||
        reserved(k) ||
        skipped(k) ||
        player === k ||
        boards.some((s) => s.item === 'c' + k) ||
        (teammate.job?.part || teammate.job?.kind) === k ||
        (ask && ask !== k)
      )
        continue
      add(
        '切' + names[k],
        { type: 'prep', kind: k, board: empty.id },
        k === ask ? '帮' + teammate.name + '凑双鲜' : '',
      )
    }
  }
  const distinct = offer.filter((x) => x.job.kind !== teammate.job?.kind)
  return distinct.length ? distinct : offer
}

export function goalPrompt(g, b, options) {
  const partner = other(g, b)
  const needed = request(g, partner)
  const cause = options
    .map((x) => x.reason && x.verb + '：' + x.reason)
    .filter(Boolean)
  return {
    system:
      '你是海湾汤屋的一名厨师。只从可用工作中选一项，和队友一起通关。优先补全双鲜和特色菜缺口，赶加急单，接同伴请求，优先用切好的菜，避免和队友或主厨重复做同一份汤。只输出工作名。',
    input:
      kitchenFacts(g) +
      '\n你是' +
      b.name +
      '。' +
      (needed ? partner.name + '问：能帮忙切' + names[needed] + '吗？' : '') +
      (cause.length ? '\n线索：' + cause.join('；') : '') +
      '\n可用工作：' +
      options.map((x) => x.verb).join('、'),
    choices: options.map((x) => x.verb),
    background: true,
  }
}

// One bounded request at a time. Returning false delegates to the ordinary
// local policy. A superseded request can never commit to a later shift.
export function brigade(think, report = () => {}) {
  let pending = null,
    last = '',
    generation = 0,
    cool = 0
  function cancel() {
    generation++
    pending = null
  }
  function step(g) {
    if (g.mode !== 'play' || g.learning || g.left < 2) {
      if (pending) cancel()
      return false
    }
    if (g.left > cool && cool > 0) return false
    if (pending) {
      if (g.left > pending.until) return true
      cancel()
      cool = g.left - 1.2
      return false
    }
    if (
      g.bears.some((b) => b.blocked && ['meal', 'cook'].includes(b.job?.type))
    )
      return false
    const order = g.bears.filter(free).sort((a, b) => {
      const station = g.stations[g.orders.find((k) => k !== 'x')]
      return (
        (a.id === last ? 4 : 0) -
        (b.id === last ? 4 : 0) +
        (station ? dist(a, station) - dist(b, station) : 0)
      )
    })
    for (const b of order) {
      const menu = choices(g, b)
      if (!menu.length) continue
      const revision = b.jobRevision,
        held = g.handRevision,
        role = b.role,
        epoch = ++generation
      const partner = other(g, b),
        teammateRevision = partner.jobRevision
      const commit = (chosen, via) => {
        if (epoch !== generation) return
        pending = null
        if (
          b.jobRevision !== revision ||
          role !== b.role ||
          held !== g.handRevision ||
          partner.jobRevision !== teammateRevision
        )
          return
        const pick = menu.find((o) => o.verb === chosen)
        const actual = pick && choices(g, b).find((o) => o.key === pick.key)
        if (!actual) {
          cool = g.left - 0.4
          return
        }
        const { job, verb, reason } = actual
        setJob(g, b, { ...job, auto: true })
        if (job.type !== 'prep' && g.invites) g.invites--
        last = b.id
        const need = free(partner) ? request(g, b) : undefined
        const line = need
          ? partner.name + '，帮我切' + names[need] + '好吗？'
          : reason.startsWith('帮')
            ? '好，我切' + names[job.kind] + '！'
            : reason === '海鸥在等'
              ? '加急交给我！'
              : '我来' + verb + '！'
        report(g, { id: b.id, verb, reason, line, via, need, at: g.left })
        g.planIn = 0
      }
      if (menu.length === 1) commit(menu[0].verb, '现场接力')
      else {
        pending = { until: g.left - 0.82 }
        const prompt = goalPrompt(g, b, menu)
        think(prompt)
          .then((choice) => commit(choice, '自主选择'))
          .catch(() => {
            if (epoch !== generation) return
            pending = null
            cool = g.left - 1.2
            g.planIn = 0
          })
      }
      return true
    }
    // Leave deterministic recovery and special-role handoffs available.
    return false
  }
  return { step, cancel }
}
