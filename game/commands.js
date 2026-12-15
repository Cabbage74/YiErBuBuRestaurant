import { closestBear, names, nearest, owner, setJob } from './logic.js'

const tasks = {
  prep: '切菜',
  fetch: '拿菜',
  hold: '拿着食材',
  cook: '煮汤',
  meal: '做汤并送餐',
  deliver: '送汤',
  discard: '丢弃',
}
const clean = (text) => text.replace(/[，、。？！\s,.!?]/gu, '')
function normalize(text) {
  return clean(text)
    .replace(
      /^(12|一儿|一二|伊尔|依依|一一|第二|一会儿|二)(?=帮|请|把|你|切|煮|去|给|做|来|送|端|先|别|拿|改)/,
      '一二',
    )
    .replace(
      /^(不不|不补|瀑布|步步|布卜|布不)(?=把|帮|请|去|给|改|别|你|来|切|煮|做|拿|先)/,
      '布布',
    )
    .replace(/^(步步|布卜|布不|瀑布)送/, '布布送')
}

// Basic mode works without model weights. It requires a name and a short,
// explicit request. Both teammates use exactly the same executor.
export function voiceCommand(g, text) {
  const words = normalize(text)
  if (
    !/^(布布|一二)/.test(words) ||
    /别|不|了吗|还没|没送|算了/.test(words) ||
    /[?？]/.test(text) ||
    g.mode === 'over'
  )
    return
  const code = /[做煮烧]/.test(words)
    ? 'F'
    : /切|备菜/.test(words)
      ? 'A'
      : /送.*汤|端.*汤/.test(words)
        ? 'B'
        : /拿/.test(words)
          ? 'G'
          : null
  if (!code) return
  return instruction(g, words).apply(code, true)
}

function assignDelivery(g, b, pot) {
  const previous = owner(g, pot.id)
  if (previous && previous !== b) setJob(g, previous, null)
  setJob(g, b, { type: 'deliver', kind: pot.item[1], pot: pot.id })
  pot.keep = false
  return b.name + '来送' + names[pot.item] + '！'
}

function cancel(g, b, pot) {
  if (b?.hand.startsWith('s')) return b.name + '已经端走啦，先送完这碗'
  if (pot?.item) {
    const who = owner(g, pot.id)
    if (who && b && who !== b) return '这锅由' + who.name + '负责'
    if (who) setJob(g, who, null)
    pot.keep = true
    g.lastHold = { id: pot.id, left: g.left }
    return (who?.name || b?.name || '') + '把' + names[pot.item] + '留给你了'
  }
  if (!b) return '目前没有委托'
  b.stoppedPrep = b.job?.type === 'prep' ? b.job.kind : null
  setJob(g, b, null)
  b.paused = true
  g.lastBear = b.id
  return b.name + '先停手，随时叫我'
}

// Capture the chosen station and batch before waiting for the model.
export function instruction(g, text) {
  const { pot1, pot2, board1, board2 } = g.stations
  const near = nearest(g)?.id
  const pots = [pot1, pot2]
  const previous = pots.map((s) => ({ item: s.item, batch: s.batch }))
  const last = g[g.lastBear]
  const words = normalize(text)
  const named = g.bears.filter((b) => words.includes(b.name))
  const describe = (s) =>
    (names[s.item] || '空') + (s.id === near ? '（身边）' : '')
  const status = (b) =>
    b.name +
    '手中' +
    (names[b.hand] || '空') +
    '，' +
    (tasks[b.job?.type] || '空闲')
  const input =
    '上锅' +
    describe(pot1) +
    '，下锅' +
    describe(pot2) +
    '，左板' +
    describe(board1) +
    '，右板' +
    describe(board2) +
    '，' +
    g.bears.map(status).join('，') +
    '。\n玩家：' +
    words

  function apply(code, basic = false) {
    if (g.mode === 'over') return
    if (named.length > 1) return '请一次叫一位队友'
    if (/^(不不|不补)送/.test(words))
      return '要送还是留给你？请说「帮我送」或「我自己来」'
    if (
      /^(我去|我想吃|我要吃|我在|我正在)/.test(words) &&
      !/帮我|你|布布|一二/.test(words)
    )
      return
    if (/(了吗|了没|没有啊|好了没)$/.test(words)) return
    const request = words.split(/改成|改为|换成|还是|改(?=切|送|做|煮)/).at(-1)
    const ingredient = request
      .match(/西红柿|番茄|蕃茄|蘑菇|菌菇|香菇|磨菇|蘑孤/g)
      ?.at(-1)
    let kind = !ingredient ? '' : /茄|西红柿/.test(ingredient) ? 't' : 'm'
    const upper = /上面|上边|上头|上方|上那|上锅|第一锅|一号锅|1号锅/.test(
      request,
    )
    const lower = /下面|下边|下头|下方|下那|第二锅|二号锅|2号锅/.test(request)
    if (upper && lower) return '上面还是下面那锅？'
    let id = upper ? 'pot1' : lower ? 'pot2' : null
    let b =
      named[0] ||
      (/改|换|另|继续|恢复|算了|刚才|接着/.test(words) ? last : null)
    if (b?.job?.pot && /另(一|外)|换一锅/.test(request))
      id = b.job.pot === 'pot1' ? 'pot2' : 'pot1'
    const target = g.stations[id]
    const available = pots
      .filter(
        (p) =>
          p.item && (!id || p.id === id) && (!kind || p.item === 's' + kind),
      )
      .sort((a, c) => a.timer - c.timer || c.readyAge - a.readyAge)
    const pot = available.find((p) => p.id === near) || available[0]
    const changed = pots.some(
      (p, i) =>
        (!id || id === p.id) &&
        (p.batch !== previous[i].batch || p.item !== previous[i].item),
    )
    if (
      /(?:别|不用|不要|先不|停止|暂停|取消|不必).{0,4}(切|备菜|送|端|做|煮|拿)|我自己来|我来送|留给我|算了|停手|休息|放回|先停/.test(
        request,
      )
    )
      code = 'C'
    if (code === 'C') {
      if (
        !id &&
        !kind &&
        g.lastHold &&
        g.lastHold.left - g.left < 2.5 &&
        g.stations[g.lastHold.id].keep &&
        /^(我(自己)?来|我自己送|算了)$/.test(words)
      )
        return '好，刚才那锅留给你'
      const delivery = /送|端|锅|碗|汤/.test(words)
      if (!b && delivery && (id || kind) && pot) b = owner(g, pot.id)
      b ??= last
      const held = g.stations[b?.job?.pot]
      const keep = available.includes(held) ? held : delivery ? pot : null
      if (keep && changed) return '这锅已经换了，没改派'
      return cancel(g, b, keep)
    }
    if (/继续备菜|恢复|继续干活|自由安排|自己安排|继续工作/.test(words)) {
      b ??= g.bears.find((a) => a.paused)
      if (!b) return '大家都在忙啦'
      b.paused = false
      return b.name + '会按订单帮忙'
    }
    if (code === 'D') return
    // Use explicit verbs to distinguish how far to carry a recipe.
    const cooking = /煮|烧|下锅|熬|做.*汤|做一碗/.test(request)
    const finish = /做.*汤|做一碗|做完|做好|送|端|上菜|出餐/.test(request)
    let type = { A: 'prep', B: 'deliver', F: 'cook', G: 'fetch' }[code]
    if (cooking) type = finish ? 'meal' : 'cook'
    else if (/切|备菜/.test(request)) type = 'prep'
    else if (/送|端出去|上菜|出餐/.test(request)) type = 'deliver'
    else if (/拿|取/.test(request) && kind) type = 'fetch'
    else if (/丢掉|扔掉|丢弃/.test(request) && b?.hand) type = 'discard'
    if (!type) return '想让我切菜、煮汤还是送餐？'
    if (type === 'deliver') {
      if (g.mode === 'ready') return '听到了！先移动开始营业吧'
      if (b?.hand.startsWith('s')) return b.name + '正在送' + names[b.hand]
      if (basic && b?.job?.type === 'deliver')
        return b.name + '已经接了' + names[g.stations[b.job.pot].item]
      if (changed) return '锅里的汤变了，请再说一次'
      if (!pot) {
        if (target)
          return target.item ? '这锅是' + names[target.item] : '那口锅还是空的'
        return kind
          ? '锅里还没有' + names['s' + kind]
          : '先把切好的菜放进锅里吧'
      }
      b ??= owner(g, pot.id) || closestBear(g, pot)
      if (b.hand.startsWith('s')) return b.name + '正在送' + names[b.hand]
      return assignDelivery(g, b, pot)
    }
    const cut = [board1, board2].find(
      (s) => s.item.startsWith('c') && !owner(g, s.id),
    )
    kind ||= b?.hand.at(-1) || (type === 'cook' && cut?.item[1]) || b?.job?.kind
    if (!kind && /切菜|备菜|煮汤|做汤/.test(request)) {
      const used = [
        board1.item,
        board2.item,
        pot1.item,
        pot2.item,
        g.player.hand,
        ...g.bears.filter((a) => a !== b).map((a) => a.job?.kind || a.hand),
      ]
      kind =
        g.orders.find((k) => !used.some((item) => item.endsWith(k))) ||
        g.orders[0]
    }
    if (!kind && type !== 'discard') return '要番茄还是蘑菇？'
    b ??= closestBear(g, g.stations[kind])
    if (b.hand.startsWith('s') && type !== 'discard')
      return b.name + '正在送' + names[b.hand]
    if (
      target &&
      ['cook', 'meal'].includes(type) &&
      (target.item || (owner(g, id) && owner(g, id) !== b))
    )
      return '那口锅在用，请换一口锅'
    const job = { type, kind }
    if (['cook', 'meal'].includes(type) && id) job.pot = id
    if (
      type === 'prep' &&
      [board1, board2].every((s) => s.item && s.chef !== b.id)
    )
      return '两块砧板都占着，先腾一块吧'
    // A named request takes priority over unsolicited preparation.
    const helper = g.bears.find(
      (a) =>
        a !== b && a.job?.auto && a.job.type === 'prep' && a.job.kind === kind,
    )
    if (helper && ['prep', 'cook', 'meal'].includes(type))
      setJob(g, helper, null)
    setJob(g, b, job)
    const detail = {
      fetch: '去拿' + names[kind],
      prep: '来切' + names[kind],
      cook: '来煮' + names['s' + kind],
      meal: '来做' + names['s' + kind] + '，做好就送',
      discard: '去丢掉手里的东西',
    }
    return (
      b.name + detail[type] + '！' + (g.mode === 'ready' ? ' 移动后开工' : '')
    )
  }
  return { input, apply }
}
