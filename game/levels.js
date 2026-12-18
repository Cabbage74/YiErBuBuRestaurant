// One source of truth for the voyage, the kitchen layout and the scorecard.
export const names = {
  t: '番茄',
  m: '蘑菇',
  p: '南瓜',
  x: '双鲜',
  ct: '番茄丁',
  cm: '蘑菇丁',
  cp: '南瓜丁',
  st: '番茄汤',
  sm: '蘑菇汤',
  sp: '南瓜汤',
  sx: '双鲜汤',
}
export const ingredients = ['t', 'm', 'p']
export const dishes = [...ingredients, 'x']
export const levels = [
  {
    name: '晴风小湾',
    time: 90,
    menu: 'tm',
    stars: [2, 4, 6],
    story: '第一班渡轮靠岸了。跟两只小熊一起，把第一碗热汤送到条纹棚吧！',
    tip: '左边拿菜，中间切好，右边下锅。也可以直接拿队友切好的菜。',
    sea: ['#07aaba', '#69e8d7'],
    color: '#148c87',
  },
  {
    name: '南瓜码头',
    time: 100,
    menu: 'pm',
    stars: [4, 6, 8],
    feature: 'p',
    quota: 2,
    mirror: true,
    canopy: 0xf38c1b,
    story: '渔船带回了甜南瓜。今天食材搬到了右边，左边两口锅都能煮南瓜汤。',
    tip: '右边拿菜，左边煮汤。先做两碗南瓜汤，别让客人久等。',
    sea: ['#168cb4', '#a8e6b7'],
    color: '#bf6226',
  },
  {
    name: '落樱集市',
    time: 110,
    menu: 'tmp',
    stars: [5, 8, 10],
    tasting: true,
    canopy: 0xef638c,
    story: '花瓣飘进了集市，客人们想尝遍三种口味。让队友分头做，自己来补缺。',
    tip: '左边从上到下是番茄、蘑菇、南瓜。每种汤至少送一碗。',
    sea: ['#5f9dd2', '#f4c3cd'],
    color: '#c95776',
  },
  {
    name: '日落渔港',
    time: 125,
    menu: 'xtm',
    stars: [5, 7, 10],
    feature: 'x',
    quota: 2,
    canopy: 0xd7382a,
    story: '夕阳下的招牌是双鲜汤。上锅各放一份番茄丁和蘑菇丁，放齐后才开始煮。',
    tip: '双鲜专锅只在上面，投料顺序不限。下面那锅照常煮单品。',
    sea: ['#de7568', '#ffce84'],
    color: '#c45032',
  },
  {
    name: '灯笼夜市',
    time: 130,
    menu: 'ptm',
    stars: [7, 10, 13],
    chain: 3,
    mirror: true,
    night: true,
    comboSeconds: 16,
    canopy: 0x8655cc,
    story:
      '夜市开张，客人挤满了码头。连续三碗，每次间隔不超过 16 秒，就能拿下连送挑战。',
    tip: '把两锅错开几秒下菜。一二和布布送出的汤也算连送。',
    sea: ['#353275', '#377fa1'],
    color: '#7253ae',
  },
  {
    name: '星海盛宴',
    time: 150,
    menu: 'xptm',
    stars: [8, 11, 14],
    tasting: true,
    night: true,
    canopy: 0x187bbd,
    story: '最后一班船缓缓驶来。集齐四种口味，和小熊们一起点亮整片星海。',
    tip: '上锅煮双鲜，下锅煮单品。让一位队友做双鲜，另一位接力备菜。',
    sea: ['#142c62', '#0c8795'],
    color: '#235daa',
  },
]
export const classic = {
  name: '自由营业',
  time: 180,
  menu: 'tm',
  sea: levels[0].sea,
  color: levels[0].color,
  story: '三分钟，两个老味道。没有通关要求，试试你们的最高分。',
  tip: levels[0].tip,
}
export const allLevels = [...levels, classic]
export function objective(level, g) {
  const served = g?.served || 0
  if (!level.stars)
    return { text: g ? '出餐 ' + served + ' 碗' : '自由冲分', stars: 0 }
  let done = true,
    condition = ''
  if (level.feature) {
    const n = g?.counts[level.feature] || 0
    done = n >= level.quota
    condition =
      names['s' + level.feature] +
      ' ' +
      (g ? Math.min(n, level.quota) + '/' : '') +
      level.quota +
      ' 碗'
  } else if (level.tasting) {
    const types = [...level.menu].filter((k) => g?.counts[k]).length
    done = types === level.menu.length
    condition = g
      ? '口味 ' + types + '/' + level.menu.length
      : level.menu.length + ' 种口味各 1 碗'
  } else if (level.chain) {
    done = (g?.bestCombo || 0) >= level.chain
    condition = g
      ? '连送 ' + Math.min(g.bestCombo, level.chain) + '/' + level.chain
      : '达成 ' + level.chain + ' 连送'
  }
  const trio = g && Object.values(g.contributed).every(Boolean)
  const stars = done
    ? Math.min(trio ? 3 : 2, level.stars.filter((n) => served >= n).length)
    : 0
  const target = level.stars[Math.min(2, stars)]
  const text =
    stars === 3
      ? '已出餐 ' + served + ' 碗 · 三星达成'
      : '出餐 ' +
        (g ? served + (served < target ? '/' + target : '') : target) +
        ' 碗' +
        (condition ? ' · ' + condition : '')
  return { text, stars, done, condition, target, trio }
}
// A cook who always hands off the soup still gets credit in the group photo.
export function contribution(g, id, player = '你') {
  const who = g[id].name || player
  const served = g.byChef[id],
    cuts = g.cuts[id],
    pours = g.pours[id]
  if (cuts > Math.max(served, pours)) return who + '切了 ' + cuts + ' 份'
  if (pours > served) return who + '下锅 ' + pours + ' 次'
  return who + '送了 ' + served + ' 碗'
}
export const comboWindow = (g) => g.level.comboSeconds || 18
export function valueOfOrder(g, i) {
  const kind = g.orders[i]
  return (
    (kind === 'x' ? 160 : 100) +
    (g.express?.kind === kind ? 60 : 0) +
    (g.age[i] < 36 ? 20 : 0)
  )
}
export const recordKey = 'lagoon-kitchen.voyage.1'
// A purchase unlocks the coordinated pair. Either bear can also wear its
// piece independently. No prices, file names or HTML come from storage.
export const outfits = [
  { id: 'apron', name: '汤屋初见', price: 0, colors: ['#ee6e53', '#279b98'] },
  { id: 'classic', name: '散步日和', price: 0, colors: ['#ffc553', '#82caeb'] },
  { id: 'sailor', name: '海盐水手', price: 12, colors: ['#eff4ff', '#23609d'] },
  { id: 'berry', name: '莓果野餐', price: 28, colors: ['#f84360', '#796fd4'] },
  { id: 'rain', name: '雨后新芽', price: 45, colors: ['#ffc424', '#6cb949'] },
  { id: 'dream', name: '晚安兔兔', price: 60, colors: ['#ffa6bf', '#9f98ec'] },
  { id: 'winter', name: '初雪来信', price: 75, colors: ['#db4042', '#3e8564'] },
  { id: 'star', name: '星海舞会', price: 100, colors: ['#ffcb50', '#344ba1'] },
  { id: 'noel', name: '圣诞送礼', price: 0, colors: ['#fc5c57', '#a6d761'] },
]
export const tipsFor = (g) =>
  g.served * 3 + g.passes + g.triples * 2 + g.expressCount * 2
const firstStarBonus = 8
export function journal(storage) {
  const best = allLevels.map(() => ({ stars: 0, score: 0, served: 0 }))
  const owned = new Set(outfits.filter((item) => !item.price).map((o) => o.id))
  const worn = { yier: 'apron', bubu: 'apron' }
  let coins = 0
  const paid = new WeakMap()
  const valid = (n) => Number.isSafeInteger(n) && n >= 0 && n <= 9999999
  try {
    const saved = JSON.parse(storage.getItem(recordKey))
    // Earlier builds only stored an array of level records.
    const levels = Array.isArray(saved) ? saved : saved?.best
    for (const [i, entry] of best.entries()) {
      for (const key in entry) {
        const v = levels?.[i]?.[key]
        if (valid(v) && (key !== 'stars' || (v <= 3 && allLevels[i].stars)))
          entry[key] = v
      }
    }
    // Credit the first-star rewards of shifts completed before the shop
    // existed. On the next save the wallet replaces this legacy array.
    if (Array.isArray(saved))
      coins = best.reduce((n, r) => n + r.stars * firstStarBonus, 0)
    if (valid(saved?.coins)) coins = saved.coins
    if (Array.isArray(saved?.owned))
      for (const o of outfits) if (saved.owned.includes(o.id)) owned.add(o.id)
    for (const actor of Object.keys(worn)) {
      const id = saved?.worn?.[actor]
      if (owned.has(id)) worn[actor] = id
    }
  } catch {
    /* Private browsing and disabled file storage are playable too. */
  }
  function persist() {
    try {
      storage.setItem(
        recordKey,
        JSON.stringify({ best, coins, owned: [...owned], worn }),
      )
      return true
    } catch {
      return false
    }
  }
  return {
    best,
    worn,
    owned,
    get coins() {
      return coins
    },
    get next() {
      const i = levels.findIndex((_, i) => !best[i].stars)
      return i === -1 ? levels.length - 1 : i
    },
    get total() {
      return best.reduce((sum, b) => sum + b.stars, 0)
    },
    wear(id, who = 'both') {
      const offer = outfits.find((o) => o.id === id)
      if (!offer || !['yier', 'bubu', 'both'].includes(who)) return null
      const price = owned.has(id) ? 0 : offer.price
      if (price > coins) return null
      coins -= price
      owned.add(id)
      for (const key in worn) if (who === 'both' || who === key) worn[key] = id
      return { price, stored: persist() }
    },
    earned(g) {
      return paid.get(g)?.total || 0
    },
    save(g) {
      const index = allLevels.indexOf(g.level)
      const record = best[index]
      const improved = record.score < g.score
      const stars = objective(g.level, g).stars
      // Settle just the difference on each delivery. Saving on a star,
      // pausing and finishing the same shift must never pay three times.
      const bill = paid.get(g) || { base: 0, total: 0 }
      const base = Math.max(bill.base, tipsFor(g))
      const gain =
        base - bill.base + firstStarBonus * Math.max(0, stars - record.stars)
      coins = Math.min(9999999, coins + gain)
      paid.set(g, { base, total: bill.total + gain })
      record.score = Math.max(g.score, record.score)
      record.stars = Math.max(stars, record.stars)
      record.served = Math.max(g.served, record.served)
      return { improved, stored: persist() }
    },
  }
}
