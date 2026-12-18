// The model composes short goals. Only this module translates them into
// kitchen jobs. It never treats a transcript or a model string as code.
import { names } from './levels.js'
import {
  assignDelivery,
  cancel,
  changeRole,
  closestBear,
  dist,
  exchange,
  mealJob,
  nextPrep,
  owner,
  priorities,
  resumeWork,
  say,
  setJob,
  shareShift,
  suitable,
  waitHere,
} from './team.js'

const items = { 番茄: 't', 蘑菇: 'm', 南瓜: 'p', 双鲜: 'x' }
const spots = {
  上锅: 'pot1',
  下锅: 'pot2',
  左板: 'board1',
  右板: 'board2',
  番茄筐: 't',
  蘑菇筐: 'm',
  南瓜筐: 'p',
  出餐口: 'hatch',
  我身边: 'player',
  一二旁: 'yier',
  布布旁: 'bubu',
}
const roles = {
  负责切菜: 'prep',
  负责煮汤: 'cook',
  负责送餐: 'deliver',
  自主: 'auto',
  帮厨: 'support',
}
const jobs = { 拿: 'fetch', 切: 'prep', 煮: 'cook', 做: 'meal' }
const pots = (g) => [g.stations.pot1, g.stations.pot2]
const boards = (g) => [g.stations.board1, g.stations.board2]
const pose = (a) => a.type === '比心' || a.type === '打招呼'
const nearest = (a, stations) =>
  stations.slice().sort((s, t) => dist(a, s) - dist(a, t))[0]

function step(body) {
  if (
    /^(负责切菜|负责煮汤|负责送餐|自主|帮厨|停住|继续|取消|重复|比心|打招呼|跟我|给我)$/.test(
      body,
    )
  )
    return { type: body }
  let m =
    /^(拿|切|煮|做)(番茄|蘑菇|南瓜|双鲜|按单)(上锅|下锅|左板|右板)?(留给我|给我)?(叫我)?$/.exec(
      body,
    )
  if (m) {
    const [, type, food, spot, to, call] = m
    if ((food === '双鲜' || spot?.endsWith('锅')) && !/煮|做/.test(type)) return
    if (spot?.endsWith('板') && type !== '切') return
    if (to === '给我' && !/拿|切/.test(type)) return
    if (type === '拿' && (call || to === '留给我')) return
    return {
      type: type === '做' && (to || call) ? '煮' : type,
      kind: items[food],
      spot: spots[spot],
      keep: to === '留给我',
      toPlayer: to === '给我',
      notify: !!call,
    }
  }
  if ((m = /^接手(切|煮|送|做完)?$/.exec(body)))
    return { type: '接手', next: m[1] }
  if (
    (m =
      /^到(左板|右板|上锅|下锅|番茄筐|蘑菇筐|南瓜筐|出餐口|我身边|一二旁|布布旁|砧板|锅旁)$/.exec(
        body,
      ))
  )
    return { type: '到', spot: spots[m[1]], place: m[1] }
  if (
    (m = /^(送|别送)(上锅|下锅|番茄|蘑菇|南瓜|双鲜|按单|这锅)?$/.exec(body))
  ) {
    if (m[1] === '送' && !m[2]) return
    return {
      type: m[1],
      spot: spots[m[2]],
      kind: items[m[2]],
      near: m[2] === '这锅',
    }
  }
}

export function decodePlan(output) {
  if (typeof output !== 'string' || output.length > 100) return
  const clauses = output.split('；')
  if (clauses.length > 4) return
  const plan = []
  for (const clause of clauses) {
    const part = /^(一二|布布|两只|就近|刚才|另一只|我)(.+)$/.exec(clause)
    if (!part) return
    const goal = step(part[2])
    if (!goal || (part[1] === '我' && !part[2].startsWith('负责'))) return
    plan.push({ actor: part[1], ...goal })
  }
  return plan
}

// A short state sketch goes to Qwen. Exact batch IDs and hand revisions
// stay here, captured at end of speech, even if a draft was precomputed.
export function listenAt(g, words) {
  const held = g.player.hand
  const hand = held.startsWith('c')
    ? '切好' + names[held[1]]
    : names[held] || '空'
  const pans = pots(g).map((s) => ({
    id: s.id,
    item: s.item,
    batch: s.batch,
    timer: s.timer,
    readyAge: s.readyAge,
    distance: dist(g.player, s),
    chef: owner(g, s.id)?.id,
  }))
  const pan = (s) =>
    s.item ? names[s.item[1]] + (s.timer ? '煮' : '好') : '空'
  function bear(b) {
    if (b.paused) return '停'
    if (b.hand.startsWith('s')) return '在送'
    if (b.job)
      return (
        {
          prep: '在切',
          fetch: '在拿',
          deliver: '在送',
          relay: '在送',
          cook: '在煮',
          follow: '跟随',
        }[b.job.type] || '在做'
      )
    return (
      { prep: '切菜', cook: '煮汤', deliver: '送餐', auto: '自主' }[b.role] ||
      '闲'
    )
  }
  const scene = [
    '菜单' + [...g.level.menu].map((k) => names[k]).join(''),
    '我' + hand,
    '上' + pan(pans[0]),
    '下' + pan(pans[1]),
    '一二' + bear(g.yier),
    '布布' + bear(g.bubu),
    '刚才' + (g[g.lastBear]?.name || '无'),
  ].join('|')
  return {
    input: scene + '\n玩家：' + words,
    held,
    revision: g.handRevision,
    pans,
    last: g.lastBear,
  }
}

function recipient(g, goal, at) {
  const { actor, type, spot, kind } = goal
  if (actor === '一二') return [g.yier]
  if (actor === '布布') return [g.bubu]
  if (actor === '两只') return g.bears
  const last = g[at.last]
  if (actor === '刚才') return last ? [last] : []
  if (actor === '另一只') return last ? g.bears.filter((b) => b !== last) : []
  if (type === '继续') {
    const waiting = g.bears.filter((b) => b.paused)
    if (waiting.length === 1) return waiting
  }
  if (['继续', '取消', '重复', '别送', '停住'].includes(type) && last)
    return [last]
  return [closestBear(g, g.stations[spot] || g.stations[kind] || g.player)]
}

function dishFor(g, b, goal) {
  if (goal.kind) return goal.kind
  const held = b.hand.at(-1)
  if (held && !b.hand.startsWith('s')) return held
  if (['拿', '切'].includes(goal.type)) return nextPrep(g, b)
  const cut = boards(g).find(
    (s) => !s.keep && s.item.startsWith('c') && !owner(g, s.id),
  )
  const prep = g.bears.find(
    (c) => c !== b && c.job?.type === 'prep' && !c.job.toPlayer && !c.job.keep,
  )
  const pan = g.stations[goal.spot]
  return [cut?.item[1], prep?.job.kind, ...priorities(g, b)].find(
    (k) => k && (!pan || suitable(pan, k)),
  )
}

function prepOrCook(g, b, goal, speak) {
  const type = jobs[goal.type],
    kind = dishFor(g, b, goal)
  const food =
    type === 'prep' || type === 'fetch' ? names[kind] : names['s' + kind]
  const pot = g.stations[goal.spot]
  if (pot && type === 'prep') {
    const busy = owner(g, pot.id)
    if ((pot.item && pot.chef !== b.id) || (busy && busy !== b))
      return '这块砧板有人在用，先腾一下吧'
  }
  if (type === 'cook' || type === 'meal') {
    if (pot && !suitable(pot, kind))
      return kind === 'x' ? '双鲜只能用上面的锅' : '上面只能煮双鲜汤'
    if (
      b.job?.boiling &&
      b.job.kind === kind &&
      (!pot || b.job.pot === pot.id)
    ) {
      Object.assign(b.job, {
        type,
        auto: false,
        keep: goal.keep,
        notify: goal.notify,
      })
      g.stations[b.job.pot].keep = goal.keep
      b.steps = null
      return speak(
        b,
        'ok',
        b.name + '已经下锅，' + (type === 'meal' ? '煮好就送' : '煮好等你来盛'),
      )
    }
    const pan = pot || (kind === 'x' && g.stations.pot1)
    if (pan && (pan.item || (owner(g, pan.id) && owner(g, pan.id) !== b)))
      return '那口锅还在用，先腾出来吧'
  }
  if (b.hand.startsWith('s')) return b.name + '正在送' + names[b.hand]
  const job = mealJob(g, b, kind, type)
  if (goal.spot) {
    if (type === 'prep') job.fixedBoard = job.board = goal.spot
    else job.fixedPot = job.pot = goal.spot
  }
  if (goal.toPlayer) job.toPlayer = true
  if (goal.keep) job.keep = true
  if (goal.notify) job.notify = true
  if (type === 'prep' && boards(g).every((s) => s.item && s.chef !== b.id))
    return '两块砧板都在用，先腾一块吧'
  if (
    type === 'prep' &&
    b.cutting &&
    job.fixedBoard &&
    job.fixedBoard !== b.job.board
  )
    setJob(g, b, null)
  if (kind === g.playerDish && (type === 'cook' || type === 'meal'))
    g.playerDish = null
  setJob(g, b, job)
  const end = goal.toPlayer
    ? '，交给你'
    : goal.keep
      ? '，给你留好'
      : type === 'meal'
        ? '，做好就送'
        : type === 'cook'
          ? '，等你盛汤'
          : ''
  return speak(
    b,
    type === 'meal' ? kind : type,
    b.name + goal.type + food + end + (goal.notify ? '，好了叫你' : ''),
  )
}

function deliver(g, b, goal, at, speak) {
  const stop = goal.type === '别送'
  if (b.hand.startsWith('s')) {
    if (stop || goal.spot || (goal.kind && b.hand[1] !== goal.kind))
      return b.name + '已经端起' + names[b.hand] + '了'
    setJob(g, b, null)
    return speak(b, 'deliver', b.name + '接着送' + names[b.hand])
  }
  const batch = at.pans
    .filter(
      (s) =>
        s.item &&
        (!goal.spot || s.id === goal.spot) &&
        (!goal.kind || s.item[1] === goal.kind),
    )
    .sort((a, c) =>
      goal.near
        ? a.distance - c.distance
        : Number(c.chef === b.id) - Number(a.chef === b.id) ||
          Number(c.distance < 1.98) - Number(a.distance < 1.98) ||
          a.timer - c.timer ||
          c.readyAge - a.readyAge,
    )[0]
  if (batch) {
    const pan = g.stations[batch.id]
    if (pan.batch !== batch.batch || pan.item !== batch.item)
      return '刚才那锅已经换了，没改派'
    if (stop) return cancel(g, b, pan, speak)
    if (at.claimed?.has(batch.id)) return
    const answer = assignDelivery(g, b, pan)
    at.claimed?.add(batch.id)
    return speak(b, pan.timer ? 'relay' : 'deliver', answer)
  }
  const matching = (c) =>
    ['meal', 'cook'].includes(c.job?.type) &&
    (!goal.kind || c.job.kind === goal.kind) &&
    (!goal.spot || c.job.pot === goal.spot)
  if (matching(b)) {
    b.job.type = stop ? 'cook' : 'meal'
    b.job.keep = stop
    b.job.auto = false
    b.steps = null
    return speak(
      b,
      stop ? 'keep' : 'deliver',
      b.name + (stop ? '煮好留给你' : '煮好就送'),
    )
  }
  const cook = g.bears.find(
    (c) => c !== b && matching(c) && !c.job.keep && !c.job.boiling,
  )
  if (!stop && cook && !goal.near) {
    setJob(g, b, {
      type: 'relay',
      source: cook.id,
      kind: cook.job.kind,
      waitingFor: cook.job,
    })
    return speak(b, 'relay', b.name + '等' + cook.name + '下锅，再接着送')
  }
  return stop
    ? '还没有要送的汤'
    : '锅里还没有' + (goal.kind ? names['s' + goal.kind] : '这份汤')
}

function run(g, b, goal, at, speak) {
  const { type, place, spot } = goal
  const role = roles[type]
  if (role) {
    if (role === g.playerRole) g.playerRole = null
    return speak(
      b,
      role === 'deliver' ? 'runner' : role === 'support' ? 'resume' : role,
      changeRole(g, [b], role),
    )
  }
  if (jobs[type]) return prepOrCook(g, b, goal, speak)
  switch (type) {
    case '到':
    case '跟我': {
      const follow = type === '跟我'
      const target = follow
        ? 'player'
        : spot || nearest(b, place === '砧板' ? boards(g) : pots(g)).id
      if (target === b.id) return '我就在这儿呀'
      setJob(g, b, { type: follow ? 'follow' : 'walk', target, place })
      const text = follow
        ? '跟着你'
        : place === '我身边'
          ? '来你身边'
          : '去' + place + '等你'
      say(b, '好，我' + text + '！')
      return speak(b, 'onit', b.name + text)
    }
    case '比心':
    case '打招呼': {
      const heart = type === '比心'
      if (heart) b.heartTime = 2.2
      else b.cheer = 0.9
      say(b, heart ? '送你一颗心 ♥' : '你好呀！')
      return speak(
        b,
        heart ? 'heart' : 'hello',
        b.name + (heart ? '给你比心啦！' : '向你打招呼！'),
      )
    }
    case '停住':
      waitHere(g, b)
      say(b, '好，我不动啦！')
      return speak(b, 'freeze', b.name + '在原地等你')
    case '继续':
      resumeWork(g, b)
      g.planIn = 0
      return speak(b, 'resume', b.name + '接着干活')
    case '取消':
      return cancel(g, b, null, speak)
    case '别送':
    case '送':
      return deliver(g, b, goal, at, speak)
    case '接手':
      return exchange(g, b, goal.next || '', at.held, at.revision, speak)
    case '给我':
      if (!b.hand) return b.name + '手里还没有东西'
      setJob(g, b, { type: 'give', kind: b.hand.at(-1) })
      return speak(b, 'give', b.name + '把' + names[b.hand] + '递给你')
    case '重复': {
      const memory = b.memory
      const kind = memory?.kind || g.lastServed?.kind
      if (!kind) return '还没有上一份，先叫我做一碗吧'
      const action =
        { prep: '切', fetch: '拿', cook: '煮', deliver: '送' }[memory?.type] ||
        '做'
      if (action === '做' && (b.job || b.hand.startsWith('s'))) {
        b.followUp = kind
        return speak(b, 'again', b.name + '记下下一碗' + names['s' + kind])
      }
      return run(g, b, { type: action, kind }, at, speak)
    }
  }
}

function startSteps(g, b, goals, at, lines, arrived = false) {
  const [first, ...next] = goals
  const speak = (who, cue, text) => {
    lines.push({ id: Array.isArray(who) ? 'both' : who.id, cue })
    return text
  }
  const answer = run(g, b, first, at, speak)
  if (!lines.length) return answer
  if (!pose(first)) g.lastBear = b.id
  if (next.length) {
    b.steps = next
    if (pose(first)) {
      b.wait = 1
      b.stay = b.paused = false
    }
  } else if (arrived && pose(first)) {
    b.paused = b.stay = true
    b.a = 0
  }
  return answer
}

// Subsequent goals start only when their predecessor finishes. Each checks
// the current stations anew. Player interruptions discard the pending tail.
export function advancePlan(g, b, arrived = false) {
  if (!b.steps?.length) return
  const steps = b.steps
  b.steps = null
  const lines = []
  const answer = startSteps(g, b, steps, listenAt(g, ''), lines, arrived)
  if (answer) g.events.push(['hint', answer, lines[0]])
}

export function executePlan(g, plan, at) {
  if (g.mode === 'over' || !plan?.length) return
  const lines = [],
    replies = [],
    queues = new Map()
  const fail = (reply) => ({ reply, lines: [] })
  let player
  for (const goal of plan) {
    if (goal.actor === '我') {
      player = roles[goal.type]
      continue
    }
    const actors = recipient(g, goal, at)
    if (!actors.length) return fail('刚才没听清叫谁，喊一二或布布吧')
    if (
      (goal.kind && !g.level.menu.includes(goal.kind)) ||
      (goal.spot?.length === 1 && !g.stations[goal.spot])
    )
      return fail(
        '今天的菜单是' + g.orders.map((k) => names['s' + k]).join('、'),
      )
    for (const b of actors) {
      if (!queues.has(b)) queues.set(b, [])
      queues.get(b).push(goal)
    }
  }
  if (player) {
    replies.push(shareShift(g, player))
    lines.push({
      id: 'both',
      cue: { prep: 'yourPrep', cook: 'yourCook', deliver: 'yourServe' }[player],
    })
  }
  if (plan.length === 1 && plan[0].actor === '两只' && roles[plan[0].type]) {
    const role = roles[plan[0].type]
    if (role === g.playerRole) g.playerRole = null
    lines.push({
      id: 'both',
      cue: { auto: 'pair', support: 'resume', deliver: 'runner' }[role] || role,
    })
    return { lines, reply: changeRole(g, g.bears, role) }
  }
  at.claimed = new Set()
  for (const [b, goals] of queues) {
    const cues = []
    const response = startSteps(g, b, goals, at, cues)
    if (response) replies.push(response)
    lines.push(...cues)
  }
  let reply = replies.join('　')
  if (
    player &&
    g.bears.every((b) => ['prep', 'cook', 'deliver'].includes(b.role))
  ) {
    const role = { prep: '切菜', cook: '下锅', deliver: '送餐' }
    reply = [
      '你' + role[player],
      ...g.bears.map((b) => b.name + role[b.role]),
    ].join(' · ')
  }
  return { lines, reply }
}

// Ground the generated plan in the caller's actual words. A mistaken name
// must never silently hand a job to whoever happens to stand closer.
export function groundedPlan(g, words, output, at) {
  if (
    output === '对调' &&
    /对调|互换|换.*(?:工作|岗位|分工|任务|工位)|分工.*反过来/.test(words)
  ) {
    const swap = {
      cook: '负责煮汤',
      deliver: '负责送餐',
      prep: '负责切菜',
      support: '帮厨',
      auto: '自主',
    }
    return [
      { actor: '一二', type: swap[g.bubu.role] },
      { actor: '布布', type: swap[g.yier.role] },
    ]
  }
  const plan = decodePlan(output)
  if (!plan) return
  const names = g.bears.filter((b) => words.includes(b.name)).map((b) => b.name)
  const pair =
    /你俩|你们|大家|两只|两位|全体|小熊们|你们俩|一二和布布|布布和一二/.test(
      words,
    )
  const other = /另一|另外|换个人|另个|剩下那/.test(words)
  const volunteers = plan.filter((goal) => goal.actor === '我')
  if (
    volunteers.length &&
    (!/我(?:来|只|去|专|负责|切|煮|备|送|端|出餐|管|就|下锅|上菜|今天)|(?:交给|由)我/.test(
      words,
    ) ||
      /我不|我没|不要我|不让我/.test(words) ||
      !/送|端|出餐|跑堂|切|备|下锅|煮|料理|锅|食材|帮厨|配菜|上菜|传菜/.test(
        words,
      ))
  )
    return
  const helper = words.match(
    /^(一二|布布)(?:你|去|你去)?(?:帮|替|去找|去|到)(一二|布布)/,
  )
  if (helper && !/然后|接着|再让/.test(words)) {
    const first = plan.find((goal) => goal.actor === helper[1]) || plan[0]
    if (first.actor === '我') return
    first.actor = helper[1]
    return [first]
  }
  // If asked to fetch something for the player, deliver it by default.
  // "拿着" and "拿去..." are explicit instructions to keep carrying it.
  const last = plan.at(-1)
  if (
    last.type === '拿' &&
    /(?:帮我|给我|麻烦你|替我)(?:再|去|先|过来|顺便)*(?:拿|取|找)/.test(
      words,
    ) &&
    !/拿着|拿好等|拿在手|先别给|别给我|拿去|拿到.+(?:板|锅|口)/.test(words)
  )
    last.toPlayer = true
  if (names.length === 1 && !pair && !other) {
    for (const goal of plan) if (goal.actor !== '我') goal.actor = names[0]
  }
  if (
    names.length === 2 &&
    !pair &&
    !plan.some((goal) => pose(goal) && goal.actor === '两只')
  ) {
    // "布布帮一二送餐" and "去布布身边" only have one performer.
    if (names.some((name) => !plan.some((goal) => goal.actor === name))) return
  }
  if (!names.length && !pair) {
    // Ambient speech has no implied recipient. A free-form action requires
    // a direct request, a kitchen reference, or an explicit addressee.
    if (
      !volunteers.length &&
      !/帮|麻烦|给我|请|谁|可以|能不能|你|来个|去|切|备菜|送|端|锅|拿|菜|汤|番茄|蘑菇|南瓜|双鲜|碗|做|煮|跟我|过来|那只|白|棕|另一|上一|再来|刚才|继续|快|停|取消|别|不要|换人|先|收回|开工|干活|休息|站住|原地|等我/.test(
        words,
      )
    )
      return

    for (const goal of plan) {
      if (goal.actor === '我') continue
      if (goal.actor === '两只') return
      if (goal.actor === '一二' || goal.actor === '布布') {
        if (/空闲|闲着|没事|没工作|没在忙|没活|手上没活/.test(words))
          goal.actor = '就近'
        else if (/白|棕|褐|咖啡/.test(words))
          goal.actor = words.includes('白') ? '一二' : '布布'
        else return
      }
    }
  }
  if (
    pair &&
    !names.length &&
    plan.some((goal) => ['一二', '布布'].includes(goal.actor)) &&
    plan.length === 1
  )
    return
  // "我手里这碗" can never refer to a pot. Keep the same hand revision
  // until the helper arrives, even if the player moves away in the meantime.
  if (
    plan.length === 1 &&
    plan[0].actor !== '我' &&
    at?.held &&
    !/别|不要|不用|不许|我自己|为什么|了吗|刚才|没让/.test(words) &&
    /我(?:的|把|将)?手[里上]|我切好[了的]|接走|接手|从我这|接过去/.test(words)
  ) {
    const next = at.held.startsWith('s')
      ? '送'
      : /做完|送客|送出/.test(words)
        ? '做完'
        : /锅|煮|熬/.test(words)
          ? '煮'
          : /切/.test(words)
            ? '切'
            : ''
    if (/接|交给你|帮我|替我|你来/.test(words))
      return [{ actor: plan[0].actor, type: '接手', next }]
  }
  const goals = plan.filter((step) => step.actor !== '我')
  if (
    goals.length === 1 &&
    goals[0].type === '到' &&
    goals[0].spot === 'player' &&
    /(?:来|过来)帮(?:个忙|我一下|帮我|忙)/.test(words)
  )
    return
  if (
    plan.some((goal) => goal.type === '送') &&
    /别送|不用送|不要送|不许送|先不送|别端|我自己送/.test(words) &&
    !/改|换成|让.+送/.test(words)
  )
    return

  if (
    goals.some(
      (a, i) =>
        i > 0 &&
        a.actor === goals[i - 1].actor &&
        a.type === goals[i - 1].type &&
        a.kind === goals[i - 1].kind &&
        a.spot === goals[i - 1].spot,
    )
  )
    return
  // A single positive command may not come from a prohibition or a story.
  if (
    plan.length === 1 &&
    !['停住', '取消', '别送', '继续'].includes(plan[0].type) &&
    /(?:不要|不准|不许|别再?|不用|(?<!能)不能|不想|不需要)(?:你|去|再|帮我|给我|负责)*(?:干活|做|切|拿|煮|送|端|去|跟|比心|过来|工作|帮)/.test(
      words,
    ) &&
    !/改|换成|不对|别.*了.*(?:还是|现在|来|去)|留|我来|自己端/.test(words) &&
    !(
      plan[0].keep ||
      (plan[0].type === '拿' && /别切|不用切|不要切/.test(words))
    )
  )
    return
  return plan
}
