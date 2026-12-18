import { names, nearest } from './logic.js'
import { objective } from './levels.js'
import {
  closestBear,
  assignDelivery,
  cancel,
  exchange,
  owner,
  waitHere,
  resumeWork,
  setJob,
  changeRole,
  shareShift,
  statusOf,
  nextPrep,
  mealJob,
  suitable,
  priorities,
  say,
} from './team.js'
import {
  normalize,
  ingredient,
  explicitCode,
  delegate,
  standStill,
} from './language.js'

// Basic mode works without model weights. It requires a name and a short,
// explicit request. Both teammates use exactly the same executor.
export function voiceCommand(g, text) {
  const words = normalize(text)
  if (
    !/^(布布|一二)/.test(words) ||
    (!standStill(words) && /别|不|了吗|还没|没送|算了/.test(words)) ||
    /[?？]/.test(text) ||
    g.mode === 'over'
  )
    return
  const code = explicitCode(words)
  if (!code) return
  return instruction(g, words).apply(code, true)
}

function suggest(g) {
  const { level } = g
  const goal = objective(level, g)
  const left = goal.target - g.served
  const missing = level.tasting
    ? [...level.menu].filter((k) => !g.counts[k]).map((k) => names[k])
    : []
  const progress = missing.length
    ? '还缺' + missing.join('、')
    : goal.stars === 3
      ? '三星已经到手啦！'
      : !goal.done
        ? goal.condition
        : left > 0
          ? '下一颗星还差 ' + left + ' 碗'
          : level.stars
            ? '还要三人都参与'
            : goal.text
  const ready = [g.stations.pot1, g.stations.pot2].find(
    (s) => s.item && !s.timer,
  )
  if (ready) return progress + '，先送' + names[ready.item]
  return progress + '，建议做' + names['s' + priorities(g)[0]]
}

function bowlsLeft(g, words) {
  const { level, served } = g
  if (!level.stars) return '自由营业，已送出 ' + served + ' 碗，试试刷新纪录！'
  const goal = objective(level, g)
  const star = /三星|三颗/.test(words)
    ? 3
    : /两星|二星|两颗/.test(words)
      ? 2
      : /过关|一星/.test(words)
        ? 1
        : Math.min(3, goal.stars + 1)
  const target = level.stars[star - 1]
  if (goal.stars >= star) return star + ' 星已到手，送出 ' + served + ' 碗啦！'
  const details = []
  if (served < target) details.push('差 ' + (target - served) + ' 碗')
  if (level.tasting && !goal.done)
    details.push(
      '还缺' +
        [...level.menu]
          .filter((k) => !g.counts[k])
          .map((k) => names[k])
          .join('、'),
    )
  else if (!goal.done) details.push(goal.condition)
  if (star === 3 && !goal.trio)
    details.push(
      Object.keys(g.contributed)
        .filter((k) => !g.contributed[k])
        .map((k) => g[k].name || '你')
        .join('、') + '还要参与',
    )
  return (
    '已送 ' +
    served +
    ' 碗 · 拿 ' +
    star +
    ' 星' +
    (details.length ? ' ' + details.join('，') : '')
  )
}

function deliveryStatus(g, words, b, speak) {
  const kind = ingredient(words)
  const dish = kind ? names['s' + kind] : '汤'
  if (kind && !g.level.menu.includes(kind)) return '今天没有' + dish
  const match = (s) => s.startsWith('s') && (!kind || s === 's' + kind)
  const runner = (b ? [b] : [g.player, ...g.bears]).find((a) => match(a.hand))
  if (runner) {
    if (runner !== g.player) speak(runner, 'sending')
    return (runner.name || '你') + '正端着' + names[runner.hand] + '去出餐'
  }
  const pot = [g.stations.pot1, g.stations.pot2].find(
    (p) => match(p.item) && (!b || owner(g, p.id) === b),
  )
  if (pot) {
    speak(b || owner(g, pot.id) || g.bears, pot.timer ? 'simmer' : 'ready')
    return (
      names[pot.item] +
      (pot.timer
        ? '还要 ' + Math.ceil(pot.timer) + ' 秒煮好'
        : '已煮好，等人来盛')
    )
  }
  const last = g.lastServed
  if (last && (!kind || last.kind === kind) && (!b || last.chef === b.id)) {
    if (last.chef !== 'player' && last.left - g.left < 9)
      speak(g[last.chef], 'done')
    return (
      (g[last.chef].name || '你') +
      '在 ' +
      Math.floor(last.left - g.left) +
      ' 秒前送出了' +
      names['s' + last.kind]
    )
  }
  if (b && kind) return b.name + '现在没有在送' + dish
  const count = b ? g.byChef[b.id] : kind ? g.counts[kind] : g.served
  return (
    (b?.name || '我们') +
    (count ? '已经送出 ' + count + ' 碗' + dish : '还没送出' + dish)
  )
}

// Capture the chosen station and batch before waiting for the model.
export function instruction(g, text) {
  const { pot1, pot2, board1, board2 } = g.stations
  const near = nearest(g)?.id
  const pots = [pot1, pot2]
  const previous = pots.map((s) => ({ item: s.item, batch: s.batch }))
  const last = g[g.lastBear]
  const words = normalize(text)
  const assisting = words.match(/^(一二|布布)(?:你)?(?:去)?帮(一二|布布)/)
  const named = g.bears.filter((b) =>
    assisting ? b.name === assisting[1] : words.includes(b.name),
  )
  const item = g.player.hand
  const revision = g.handRevision
  // Only a committed plan may emit a line. Predicting an intent and
  // answering a question both leave the kitchen state alone.
  const lines = []
  function speak(actor, cue, answer) {
    const id = Array.isArray(actor)
      ? actor.length > 1
        ? 'both'
        : actor[0].id
      : actor.id
    lines.push({ id, cue })
    return answer
  }
  function roleChange(actors, role) {
    const cue =
      role === 'deliver' ? 'runner' : role === 'support' ? 'resume' : role
    return speak(
      actors,
      role === 'auto' && actors.length > 1 ? 'pair' : cue,
      changeRole(g, actors, role),
    )
  }
  function volunteer(role) {
    const cues = { prep: 'yourPrep', cook: 'yourCook', deliver: 'yourServe' }
    return speak(g.bears, cues[role], shareShift(g, role))
  }
  function apply(code, basic = false, observe = false) {
    if (g.mode === 'over') return
    if (!words || words.length > 100) return
    const both =
      named.length === 2 ||
      /你们|你俩|大家|两位|小熊们|都来|全体|一起/.test(words)
    const who = named.length && !both ? named : g.bears
    const content = words.replace(/^(一二|布布)/, '')
    // Staying put is different from cancelling a task. Release the station
    // but keep what's in the bear's paws until the player calls them back.
    if (!observe && standStill(words)) {
      for (const b of who) {
        waitHere(g, b)
        say(b, '好，我不动啦！')
      }
      if (who.length === 1) g.lastBear = who[0].id
      return speak(
        who,
        'freeze',
        (who.length === 1 ? who[0].name : '两只熊') + '在原地等你',
      )
    }
    if (
      !observe &&
      /^(一二|布布|你们俩?|你俩|大家)?(?:你|都)?(?:别停|不要停|不准停|不许停|不准偷懒|不许偷懒)(?:下来|下)?[了啊哦啦]?$/.test(
        words,
      )
    ) {
      if (/偷懒/.test(words)) return roleChange(who, 'auto')
      for (const b of who) resumeWork(g, b)
      g.planIn = 0
      return speak(who, 'resume', '好，继续忙！')
    }
    // A mangled address must not fall through to "cancel last order".
    if (
      /(?:不准|不许|不要|别)(?:再|乱|移)?动[了吧啊]?$|站住$|停在原地$/.test(
        words,
      )
    )
      return
    if (
      !named.length &&
      !both &&
      /^(?:不不|不步|步步|瀑布|第二|不布|步不|部布)/.test(words) &&
      /别|不准|不许|停|不要|休息/.test(words)
    )
      return '没听清叫谁，先照旧做'
    if (named.length || both) {
      const chat = words
        .replace(/^(?:一二(?:和?布布)?|布布(?:和?一二)?)/, '')
        .replace(/^(你们俩?|你俩|大家|你)/, '')
      if (/^(?:最)?(?:喜欢谁|爱谁|最喜欢的人是谁)[呀啊呢]?$/.test(chat))
        return speak(
          who,
          'dear',
          who
            .map((b) => (b.id === 'yier' ? '一二最喜欢布布' : '布布最喜欢一二'))
            .join('，'),
        )
      const crush = words.match(
        /^(布布|一二)你?(?:喜不喜欢|喜欢|爱|爱不爱)(一二|布布)(?:吗|呀|啊|呢)?$/,
      )
      if (crush && crush[1] !== crush[2])
        return speak(
          g.bears.find((b) => b.name === crush[1]),
          'dear',
          '最喜欢' + crush[2] + '啦！',
        )
      if (/^(?:想我了?吗|想不想我|有没有想我|我回来了)[呀啊呢]?$/.test(chat)) {
        for (const b of who) b.heartTime = 2.1
        return speak(who, 'miss', '等你好久啦！')
      }
      if (/^(?:早|早上好|早安)[啊呀]?$/.test(chat))
        return speak(who, 'morning', '早上好呀，主厨！')
      if (/^(?:晚安|我要睡了|拜拜|再见)[啊呀啦]?$/.test(chat))
        return speak(who, 'sleep', '晚安，明天见！')
      if (/^(?:今天)?(?:最)?想(?:做什么|干嘛|干什么)[呀啊呢]?$/.test(chat))
        return speak(who, 'together', '一起做饭最开心！')
      if (/^(?:好呀?|好啊|哈[啰喽]|晚上好|打个招呼|介绍一下自己)$/.test(chat))
        return speak(
          who,
          'hello',
          who.map((b) => '我是' + b.name + '！').join(' '),
        )
      if (
        /^(?:在吗|能?听(?:得到|得见|到|见|得懂|懂)我?(?:说话)?吗)$/.test(chat)
      )
        return speak(who, 'here', '听得见，随时喊我！')
      if (
        /^(?:最)?(?:喜欢吃什么|爱吃什么|喜欢喝什么汤|喜欢什么汤|喜欢吃啥)[呀啊呢]?$/.test(
          chat,
        )
      )
        return speak(
          who,
          'food',
          who
            .map((b) =>
              b.id === 'yier' ? '一二喜欢甜甜的南瓜' : '布布喜欢一二做的汤',
            )
            .join('，'),
        )
      if (/^(?:饿不饿|饿了吗|肚子饿了吗|饿了没)[呀啊]?$/.test(chat))
        return speak(who, 'hungry', '肚子咕咕叫啦！')
      if (/^圣诞快乐[呀啊！]?$/.test(chat))
        return speak(who, 'holiday', '圣诞快乐！')
      if (
        /^(?:我也?)?(?:最|好|很|真的|特别)*(?:爱|喜欢)你(?:们|俩)?[哦呀啊啦]?$/.test(
          chat,
        )
      ) {
        for (const b of who) {
          b.heartTime = 2.2
          say(b, '我也喜欢你 ♥')
        }
        return speak(who, 'love', '我们也喜欢你呀！')
      }
    }
    const shift =
      words.match(
        /^我(切菜|备菜|下锅|煮汤|送餐|出餐|上菜)(?=剩下|其他|其它|余下|你们|你俩|大家|就交给|$)/,
      )?.[1] || ''
    const serving =
      /送餐|出餐|上菜/.test(shift) ||
      /我负责送|我来送餐|我来出餐|我负责出餐|我负责上菜|我来上菜|送餐交给我/.test(
        words,
      )
    const prep =
      /切菜|备菜/.test(shift) ||
      /我(?:来|负责|专门|只管)(?:切菜|备菜|切食材)|(?:切菜|备菜)(?:交给我|我来)/.test(
        words,
      )
    const boil =
      /下锅|煮汤/.test(shift) ||
      /我(?:来|负责|专门|只管)(?:下锅|煮汤|掌勺)|(?:下锅|煮汤)(?:交给我|我来)/.test(
        words,
      )
    if (
      /^(不不|不补)(送|拿|切|做|煮|端)|^不(送|帮|拿|做|切|煮|端)/.test(content)
    )
      return '没听清称呼，请说「布布帮我」或「先别送」'
    if (
      /^(我自己|我来|我负责|我去|我帮你|我想|我正在|我要去|我准备|我打算|我刚才|我喜欢|我觉得)/.test(
        content,
      ) &&
      !serving &&
      !prep &&
      !boil &&
      !/我来送|我来做|我来煮|我负责做|我自己来|我来端|^我来$/.test(content)
    )
      return
    if (
      /还(?:得|要|需|需要|差|剩|有)(?:再)?(?:送|做|出)?(?:几|多少)(?:碗|份)|(?:差|剩)几单/.test(
        words,
      )
    )
      return bowlsLeft(g, words)
    if (
      /(?:送|端|出餐|上菜)(?:出|出去|到|完|走|上桌|给客人|好了)?(?:了[吗嘛没]|没[有啊]?|了没有|没送)$/.test(
        content,
      ) &&
      !/帮我|能不能|可不可以|麻烦/.test(content)
    )
      return deliveryStatus(
        g,
        words,
        named.length === 1 ? named[0] : null,
        speak,
      )
    if (/三星|怎么拿星/.test(words) && g.level.stars) {
      const need = Object.entries(g.contributed)
        .filter(([, v]) => !v)
        .map(([id]) => g[id].name || '你')
      return (
        '完成本关目标并送出 ' +
        g.level.stars[2] +
        ' 碗，' +
        (need.length
          ? '还差' + need.join('、') + '参与切菜、煮汤或送餐'
          : '三个人都参与了！')
      )
    }
    if (/还有多久|还剩多[少久]|还[剩有]几秒|几分钟/.test(words))
      return '还剩 ' + Math.ceil(g.left) + ' 秒，送出了 ' + g.served + ' 碗'
    if (
      /哪.*锅|汤快?好了[吗没嘛]|汤还要多久|可以送了吗|熟了没|能送了没/.test(
        words,
      )
    ) {
      const dish = ingredient(words)
      const matching = pots.filter(
        (p) => p.item && (!dish || p.item[1] === dish),
      )
      if (matching.length)
        speak(who, matching.some((p) => !p.timer) ? 'ready' : 'simmer')
      else if (!pots.some((p) => p.item || p.base)) speak(who, 'empty')
      return pots
        .map(
          (p, i) =>
            (i ? '下锅' : '上锅') +
            ' · ' +
            (p.item
              ? names[p.item] +
                (p.timer ? '还要 ' + Math.ceil(p.timer) + ' 秒' : '可以送啦')
              : p.base
                ? '还缺' + names[p.base === 'm' ? 'ct' : 'cm']
                : '空着'),
        )
        .join('，')
    }
    if (/怎么(做|切|拿|煮|送)|怎么才能|配方|做法/.test(words)) {
      const dish = ingredient(words)
      if (dish && !g.level.menu.includes(dish))
        return '今天的菜单没有' + names['s' + dish]
      if (dish && dish !== 'x')
        return (
          '拿' +
          names[dish] +
          '，在砧板切好，放入' +
          (pot1.mixed ? '下面的锅' : '空锅') +
          '煮 5 秒'
        )
      if (/双鲜/.test(words) && g.level.menu.includes('x'))
        return '上面的专锅放一份番茄丁、一份蘑菇丁，煮 5 秒'
      return g.level.tip
    }
    const openWork = delegate(words)
    if (
      (!openWork &&
        code === 'M' &&
        /吗|什么|啥|参谋|哪里|哪儿|怎|多[少久]/.test(words) &&
        !/补啥/.test(words)) ||
      /还差|还缺|做什么好|该做什么|推荐|怎么过关|进度|做哪[个道种]|做啥好/.test(
        words,
      )
    )
      return suggest(g)
    if (
      (!openWork &&
        code === 'L' &&
        /谁|忙|进展|现[状在]|到哪|几碗|如何/.test(words) &&
        !/锅|时间/.test(words)) ||
      /进展如何|忙着什么|做到哪|现在出几碗|你们?在干嘛|在做什么|干什么呢|在忙什么|干啥呢|在干什么|忙啥|在做啥|在忙啥|干嘛呢|在干啥|忙什么/.test(
        words,
      )
    ) {
      const busy = who.find(
        (b) => b.cutting || b.hand.startsWith('s') || b.job?.boiling,
      )
      if (busy)
        speak(
          busy,
          busy.cutting
            ? 'cutting'
            : busy.hand.startsWith('s')
              ? 'sending'
              : 'simmer',
        )
      else if (who.every((b) => !b.job && !b.hand)) speak(who, 'rest')
      return (
        '已出 ' +
        g.served +
        ' 碗 · ' +
        who.map((b) => b.name + ' · ' + statusOf(b)).join('，')
      )
    }
    if (/我在教|教我|听说|不是让你|没让你|根本没|没叫你/.test(content)) return
    if (
      /^(我在|我要吃|我要喝|我会|我可以|如果|假如|要是|刚才|已经|听说|昨天)|是不是|哪[个位口]|(了吗|了没|没有啊|好了没|没啊|了嘛|了没有|送没送|好没好|怎么了|切过了|送过了)$/.test(
        content,
      ) &&
      !/你帮|麻烦你/.test(words)
    )
      return
    if (
      /(吗|嘛)$/.test(words) &&
      !/(能|可不可以|可以|请|帮我|麻烦)/.test(words)
    )
      return
    // Cancelling a pose or a cosmetic change cannot cancel a kitchen job.
    if (/穿|换衣服|戴帽子/.test(words) && !/切|煮|做|送|拿/.test(words)) return
    if (
      /比(?:个|一?颗)?[心星]|笔芯/.test(words) &&
      !/切|煮|做|送|拿/.test(words)
    ) {
      if (/别|不要|不用/.test(words)) {
        for (const c of who) c.heartTime = 0
        return
      }
      if ((!named.length && !both) || /不|没有|刚才|为什么|怎么/.test(words))
        return
      for (const c of who) {
        c.heartTime = 2.2
        say(c, c.id === 'yier' ? '送你一颗心 ♥' : '接住啦 ♥')
      }
      speak(who, 'heart')
      return who.length === 2 ? '两颗心都给你！' : who[0].name + '给你比心啦！'
    }
    if (
      /(切|做|煮|送|拿)(得|的)(真|很|太|好)|真厉害|太棒了/.test(words) ||
      (/(加油|好棒|真棒|谢谢|辛苦啦|好可爱|好厉害|爱你)/.test(words) &&
        !/(切|做|煮|送|拿)/.test(words))
    ) {
      for (const c of who) {
        say(c, c.id === 'yier' ? '嘿嘿，有你真好！' : '好耶！干劲满满！')
        c.cheer = 0.75
      }
      return speak(
        who,
        /爱你|喜欢你/.test(words) ? 'love' : 'thanks',
        '收到鼓励啦！',
      )
    }
    if (
      /(刚刚|今天|已经|昨天|刚才|上次).*(切|做|煮|送|拿)|(?:切|做|煮|送|拿)了(?:一|个|好|很|几)/.test(
        content,
      ) &&
      !/再来|一样|再做/.test(content)
    )
      return
    if (observe) {
      if (code === 'L')
        return who.map((b) => b.name + ' · ' + statusOf(b)).join('，')
      return
    }
    if (
      !named.length &&
      (prep || boil || serving) &&
      !/别|不|没|还是|谁|如果|已经|刚才|吗|怎么|哪|为什么|能否/.test(words)
    ) {
      return volunteer(serving ? 'deliver' : prep ? 'prep' : 'cook')
    }
    const task = words
      .replace(/别(?:傻?站着|光看着)(?:了(?=.)|(?=[^了]))/, '')
      .replace(
        /(煮|烧|炖|下锅)(.+?)(?:先)?(?:不要|不用|别)送(?:餐|了)?$/,
        '$1$2',
      )
      .replace(/(拿|取)(.+?)(?:先)?(?:不要|不用|别)切(?:了)?$/, '$1$2')
    const request = task
      .split(/改成|改为|换成|还是|改(?=切|送|做|煮|拿)/)
      .at(-1)
    let kind = ingredient(request)
    if (
      !kind &&
      /碗饭|碗茶|萝卜|土豆|鸡[蛋肉]|牛肉|海鲜汤|鱼汤|洋葱|白菜|豆腐|玉米|奶茶|果汁|面条|炒饭|披萨/.test(
        request,
      )
    )
      return '今天的菜单是' + g.orders.map((k) => names['s' + k]).join('、')
    if (
      named.length === 1 &&
      kind &&
      /煮|做|下锅/.test(request) &&
      /我(自己)?来(送|端|出餐|上菜)/.test(request) &&
      !/别|不|取消/.test(request)
    ) {
      const order = instruction(g, named[0].name + '煮' + names['s' + kind])
      const answer = order.apply('F')
      lines.push(...order.lines)
      const job = named[0].job
      if (job?.type === 'cook' && job.kind === kind) {
        job.keep = true
        if (job.boiling) g.stations[job.pot].keep = true
        return answer + ' 这碗留给你送'
      }
      return answer
    }
    const negative =
      serving ||
      /我接管|我顶上|歇一?会|歇歇|我自己会|交还给我/.test(request) ||
      /^(?:我来|等一下|先等等|先停|停|停一停)$/.test(content) ||
      /(?:别(?!的|闲着|偷懒|发呆|愣着|站着|傻站着|光看着)|不用|不要|先不|停止|暂停|取消|不必|不许|无需|不准|甭|先停|停一下|停下|停手|歇一?会|休息|算了|放回|我自己来|我来送|我来端|留给我|我负责送|我来出餐|我负责出餐|我接手|这锅我来|那锅我来|这碗我来|送餐交给我)/.test(
        request,
      )
    if (
      !negative &&
      /(?:不|没)(?!错|问题)/.test(request) &&
      !/可不可以|能不能|改|没问题|不错|端不动/.test(request)
    )
      return
    if (
      negative &&
      both &&
      !serving &&
      /别送|不用送|不要送|先不送/.test(request)
    ) {
      for (const a of who)
        if (a.job?.type === 'deliver') cancel(g, a, g.stations[a.job.pot])
      for (const s of pots) if (s.item && !owner(g, s.id)) s.keep = true
      for (const a of who) if (a.job?.type === 'meal') a.job.type = 'cook'
      return speak(who, 'ok', '这批汤留给你，手里的会送完')
    }
    if (
      negative &&
      (both ||
        (!named.length &&
          /^(?:先)?(?:别忙了|休息一下|歇会|先歇歇|停手|都停下)/.test(
            request,
          ))) &&
      !serving
    ) {
      for (const a of who) cancel(g, a, g.stations[a.job?.pot])
      for (const a of who) if (!a.hand.startsWith('s')) a.paused = true
      return speak(who, 'ok', '大家先停手，端起的汤会送完')
    }
    if (!negative) {
      if (/^(我来做|我负责做|我来煮|我做)/.test(words) && kind) {
        if (!g.level.menu.includes(kind)) return '今天没有' + names['s' + kind]
        g.playerDish = kind
        g.invites = 1
        g.directed = true
        for (const a of g.bears)
          if (a.job?.auto && a.job.kind === kind && !a.job.boiling)
            setJob(g, a, null)
        return speak(who, 'ok', names['s' + kind] + '交给你，我们补其他单')
      }
      if (
        /^(一二|布布|你俩|你们俩?|大家|一二和?布布|布布和?一二)?(?:都)?继续(?:吧|工作|干活)?$/.test(
          words,
        )
      ) {
        const team =
          both || named.length ? who : g.bears.filter((a) => a.paused)
        if (!team.length) return '大家都在忙啦'
        for (const a of team) {
          resumeWork(g, a)
          say(a, '好，继续！')
        }
        g.planIn = 0
        return speak(
          team,
          'resume',
          team.map((a) => a.name).join('、') + '继续帮忙',
        )
      }
      if (
        /回到默认|恢复默认|正常帮忙|做回帮厨|恢复帮厨|都继续|继续工作|继续干活|继续帮忙/.test(
          words,
        )
      ) {
        g.playerRole = null
        g.playerDish = null
        return roleChange(who, 'support')
      }
      if (
        !kind &&
        delegate(request, code) &&
        !/负责|只管|先去[切拿煮送]/.test(request)
      ) {
        if (both || !named.length) {
          g.playerRole = null
          g.playerDish = null
        }
        return roleChange(who, 'auto')
      }
      if (/(负责|一直|专门|只管|专心|专职|分工|都由你|只要你)/.test(request)) {
        const role = /备|切/.test(request)
          ? 'prep'
          : /送|端|上菜|出餐/.test(request)
            ? 'deliver'
            : /煮|下锅/.test(request)
              ? 'cook'
              : /做|订单/.test(request)
                ? 'auto'
                : null
        if (role) {
          if (role === g.playerRole) g.playerRole = null
          return roleChange(who, role)
        }
      }
    }
    if (named.length > 1 && !serving) return '请分别说一二和布布的任务'
    const upper = /上面|上边|上头|上方|上那|上锅|第一锅|一号锅|1号锅/.test(
      request,
    )
    const lower = /下面|下边|下头|下方|下那|第二锅|二号锅|2号锅/.test(request)
    if (upper && lower) return '上面还是下面那锅？'
    let id = upper ? 'pot1' : lower ? 'pot2' : null
    let b =
      named[0] ||
      (/改|换|另|继续|恢复|算了|刚才|接着|再来|照旧|上一份|再做/.test(words) ||
      code === 'N'
        ? last
        : null)
    if (b?.job?.pot && /另(一|外)|换一锅/.test(request))
      id = b.job.pot === 'pot1' ? 'pot2' : 'pot1'
    const helperTarget =
      assisting && g.bears.find((c) => c.name === assisting[2])
    if (helperTarget?.job && /送|端/.test(request)) {
      kind ||= helperTarget.job.kind
      if (helperTarget.job.boiling) id ||= helperTarget.job.pot
    }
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
    if (negative) code = 'C'
    else if (
      code === 'C' &&
      explicitCode(request) &&
      explicitCode(request) !== 'C'
    )
      code = explicitCode(request)

    if (!negative && /改|换/.test(words) && code === 'C')
      code = explicitCode(request) || 'E'
    if (
      !negative &&
      code === 'C' &&
      /接一下|来接|过来接|这个交给你|我手(里|上)|递给我|拿来|给我拿/.test(
        request,
      )
    )
      code = 'G'
    if (code === 'C') {
      if (
        !negative &&
        !/(自己|我来|交给我|我送|我负责|取消|停|算|歇|慢着|等一下|放下)/.test(
          words,
        )
      )
        return
      if (serving && !/别|不|没|吗|哪/.test(words)) return volunteer('deliver')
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
      if (!b && delivery && !id && !kind && !/这锅|这碗|那锅/.test(words))
        b = last
      if (!b && delivery && pot) b = owner(g, pot.id)
      if (!b && delivery && pot && /这锅|这碗|那锅|那碗/.test(words)) {
        if (changed) return '这锅已经换了，没改派'
        return cancel(g, null, pot, speak)
      }
      b ??= last
      if (!b && !delivery)
        b = g.bears.find((a) => a.job && (!kind || a.job.kind === kind))
      if ((id || kind) && !pot && delivery && (!b?.job || kind !== b.job.kind))
        return '没有匹配的汤'
      const held = g.stations[b?.job?.pot]
      const keep = available.includes(held) ? held : delivery ? pot : null
      if (keep && changed) return '这锅已经换了，没改派'
      const reply = cancel(g, b, keep, speak)
      if (
        b &&
        /停手|暂停|先停|休息|停一下/.test(words) &&
        !b.hand.startsWith('s')
      )
        b.paused = true
      return reply
    }
    if (/继续备菜|恢复|继续干活|自由安排|自己安排|继续工作/.test(words)) {
      b ??= g.bears.find((a) => a.paused)
      if (!b) return '大家都在忙啦'
      resumeWork(g, b)
      return speak(b, 'resume', b.name + '会按订单帮忙')
    }
    if (
      (/来接|接[一下过着走]|接手|我手(上|里)|替我拿着|接住|帮我拿着|这个交给你|拿走我|接我的|接个力|帮我端着/.test(
        request,
      ) ||
        (code === 'J' && item && /我|接|过来/.test(request))) &&
      !/别|不要|不用|不必|没|接手.*锅|放我手|递到我手|给我拿/.test(request)
    ) {
      return exchange(
        g,
        b || closestBear(g, g.player),
        request,
        item,
        revision,
        speak,
      )
    }
    const toPlayer =
      ((code === 'K' && /给我|过来|送来|帮我|拿来/.test(request)) ||
        /切好.*给我|给我带|放我手|递到我手|递给我|交给我|拿来|拿过来|送过来|送来|给我拿|帮我拿|拿.*给我|给我送来|带给我|拿给我|递过来|拿.*过来|带.*过来/.test(
          request,
        )) &&
      !/客人|汤|锅/.test(request)
    if (
      toPlayer &&
      b?.hand &&
      !b.hand.startsWith('s') &&
      (!kind || kind === b.hand.at(-1)) &&
      (!/切/.test(request) || b.hand.startsWith('c'))
    ) {
      setJob(g, b, { type: 'give', kind: b.hand.at(-1) })
      speak(b, 'give')
      return b.name + '给你递' + names[b.hand]
    }
    if (
      code === 'D' &&
      !explicitCode(request) &&
      !/改成|换成|上一份|和刚才一样|这锅你来/.test(words)
    )
      return
    if (
      !named.length &&
      /^(你要|您要|你儿|你二|不不|皮尔|你啊|你也)/.test(words)
    )
      return '想叫哪位？可以说「小白」或「小布」'
    if (
      !named.length &&
      /^(他|她|他们|有人|好像|听说|刚才|已经|今天|昨天)/.test(words)
    )
      return
    if (
      !named.length &&
      code !== 'N' &&
      !/(切|拿|煮|做|送|备|端|帮|来|给|下锅|这锅|那锅|改|上菜|换|负责|麻烦|出餐|取|继续|丢|扔|照旧|上一份|处理|倒进|我点|炖|剁|搞定)/.test(
        words,
      )
    )
      return
    // Use explicit verbs to distinguish how far to carry a recipe.
    const order =
      /做|来(?:一?[碗份个])?(?:番茄|西红柿|蘑菇|南瓜|双鲜)?汤|整.*汤|来一[碗份]|搞定.*汤/.test(
        request,
      )
    const cooking =
      order ||
      (/煮|烧|熬|炖|弄熟|下锅|倒进锅|开个火/.test(request) &&
        !/送(一下)?下锅|端下锅/.test(request))
    const finish = order || /搞定|送|端|上菜|出餐|给客人/.test(request)
    let type = { A: 'prep', B: 'deliver', F: 'cook', G: 'fetch', H: 'meal' }[
      code
    ]
    if (/丢掉|扔掉|丢弃/.test(request)) {
      if (!b?.hand) return '先说要哪位队友丢掉手里的东西'
      type = 'discard'
    } else if (cooking) type = finish ? 'meal' : 'cook'
    else if (
      /切|备菜|准备(?:一下|点|下)?食材|备点|准备点菜|处理一下|弄点|改刀|剁|成丁/.test(
        request,
      )
    )
      type = 'prep'
    else if (toPlayer && kind) type = 'fetch'
    else if (/送|端|盛汤|上菜|出餐|给客人|给顾客/.test(request))
      type = 'deliver'
    else if (/拿|取/.test(request) && kind) type = 'fetch'

    const repeat =
      /再来|再做|照旧|上一份|和刚才一样|再干一次|再上一份|来双份|重复一次/.test(
        words,
      ) ||
      (code === 'N' && /刚才|再|上次|重复|同样|一样/.test(words))
    if (repeat && b?.memory) {
      kind ||= b.memory.kind
      if (!/切|拿|送|端|煮|做/.test(request))
        type = /再来一碗|再来一份/.test(request) ? 'meal' : b.memory.type
    }
    if (/改成|换成|改为/.test(words) && !explicitCode(request) && b) {
      type = b.job?.type || b.memory?.type
      if (type === 'hold') type = 'fetch'
      if (type === 'relay') type = 'deliver'
    }
    if (
      type &&
      !['fetch', 'prep', 'cook', 'meal', 'deliver', 'discard'].includes(type)
    )
      return '想让我切菜、煮汤还是送餐？'
    if (
      !kind &&
      /这锅|那锅/.test(request) &&
      !/切|做|拿|煮/.test(request) &&
      pot
    )
      type = 'deliver'
    if (
      !type &&
      named.length &&
      kind &&
      /[来弄搞整煲点要]|给我|交给你/.test(request)
    )
      type = 'meal'
    if (!type) return
    if (type === 'deliver') {
      if (b?.stay && b.hand.startsWith('s') && (!kind || kind === b.hand[1])) {
        resumeWork(g, b)
        return speak(b, 'deliver', b.name + '继续送' + names[b.hand])
      }
      if (!pot && !id && !changed) {
        const source = g.bears.find(
          (a) =>
            a !== b &&
            a.job &&
            ['cook', 'meal'].includes(a.job.type) &&
            !a.job.boiling &&
            (!kind || a.job.kind === kind),
        )
        if (source && b && !b.hand.startsWith('s')) {
          setJob(g, b, {
            type: 'relay',
            kind: source.job.kind,
            source: source.id,
            waitingFor: source.job,
          })
          say(b, '等' + source.name + '煮好，我来送！')
          speak(b, 'relay')
          return b.name + '会接力送' + names['s' + source.job.kind]
        }
      }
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
      return speak(
        b,
        pot.timer ? 'relay' : 'deliver',
        assignDelivery(g, b, pot),
      )
    }
    const cut = [board1, board2].find(
      (s) => !s.keep && s.item.startsWith('c') && !owner(g, s.id),
    )
    if (
      !kind &&
      /(?:做|煮|切|拿|取)(一碗|碗|个|一个|一份)?(?!个|一)(.{2,6})(?:汤|丁|菜|肉|饭|面|披萨|果汁|鸡蛋|土豆|萝卜)$/.test(
        request,
      ) &&
      !/做(一碗|碗)?汤$|切菜$|煮汤$/.test(request)
    )
      return '今天的菜单是' + g.orders.map((k) => names['s' + k]).join('、')
    if (!kind && repeat && /一碗(?:和刚才)?一样的|一碗相同的/.test(request)) {
      type = 'meal'
      kind = g.lastServed?.kind || priorities(g, b)[0]
    }
    if (
      !kind &&
      /做一碗|做碗|来一碗/.test(request) &&
      !/(碗汤|碗吧|碗呀|碗哦|碗啊|碗)$/.test(request)
    )
      return '没听清汤名，请再说一遍'
    const preparing = g.bears.find(
      (c) =>
        c !== b && c.job?.type === 'prep' && !c.job.toPlayer && !c.job.keep,
    )
    if (!kind && (type === 'cook' || type === 'meal'))
      kind = cut?.item[1] || preparing?.job?.kind
    kind ||= b?.hand.at(-1) || b?.job?.kind
    if (
      !kind &&
      /切菜|备菜|备点|配菜|准备点菜|煮汤|做汤|按订单|做一碗|做碗|做一份|来一碗|弄碗汤/.test(
        request,
      )
    ) {
      kind = type === 'prep' ? nextPrep(g, b) : priorities(g, b)[0]
    }
    if (kind && !g.level.menu.includes(kind))
      return (
        '今天没有' + names['s' + kind] + '，试试' + names['s' + g.orders[0]]
      )
    if (kind === 'x' && ['prep', 'fetch'].includes(type)) {
      // A prep request only needs one free hand. Choose the missing half.
      kind = pot1.base ? (pot1.base === 'm' ? 't' : 'm') : nextPrep(g, b, true)
    }
    if (!kind && type !== 'discard') {
      const specific =
        /(土豆|白菜|茶|黄瓜|鱼|牛肉|鸡肉|虾|披萨|饭|肉|水|饮料|果汁|面包|面条)/.test(
          request,
        )
      if (specific && !/做饭|开饭/.test(request))
        return '今天有' + g.orders.map((k) => names['s' + k]).join('、')
      if (
        !/(切|煮|烧|拿|取|备|处理|开火|下锅|准备|做|来一|帮忙|帮我|点菜|随便|弄)/.test(
          request,
        )
      )
        return
      kind =
        type === 'prep' || type === 'fetch'
          ? nextPrep(g, b)
          : priorities(g, b)[0]
    }
    b ??= closestBear(g, g.stations[kind] || pot1)
    if (
      repeat &&
      type === 'meal' &&
      ((b.job && !['hold', 'give', 'take'].includes(b.job.type)) ||
        b.hand.startsWith('s'))
    ) {
      if (b.followUp) return b.name + '已经记下下一碗啦'
      b.followUp = kind
      say(b, '好，下一碗' + names['s' + kind] + '！')
      speak(b, 'again')
      return b.name + '忙完再做一碗' + names['s' + kind]
    }
    if (['meal', 'cook'].includes(type)) {
      if (target && !suitable(target, kind))
        return kind === 'x' ? '请用上面的双鲜专锅' : '这口锅只能煮双鲜汤'
      if (
        kind === 'x' &&
        owner(g, 'pot1') !== b &&
        (pot1.item || owner(g, 'pot1'))
      )
        return '双鲜锅在用，先送完这锅吧'
      if (b.job?.kind === kind && b.job.boiling && !id) {
        b.job.type = type
        b.job.auto = false
        g.lastBear = b.id
        speak(b, 'ok')
        return (
          b.name +
          '已经下锅，' +
          (type === 'meal' ? '煮好就送' : '煮好等你来盛')
        )
      }
    }
    if (b.hand.startsWith('s') && type !== 'discard')
      return b.name + '正在送' + names[b.hand]
    if (
      target &&
      ['cook', 'meal'].includes(type) &&
      (target.item || (owner(g, id) && owner(g, id) !== b))
    )
      return '那口锅在用，请换一口锅'
    const job = mealJob(g, b, kind, type)
    if (['cook', 'meal'].includes(type) && id) job.pot = id
    if (toPlayer && ['fetch', 'prep'].includes(type)) job.toPlayer = true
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
    if (kind === g.playerDish && ['meal', 'cook'].includes(type))
      g.playerDish = null
    setJob(g, b, job)
    speak(b, type === 'meal' ? kind : type === 'discard' ? 'ok' : type)
    const detail = {
      fetch: '去拿' + names[kind],
      prep: '来切' + names[kind],
      cook: '来煮' + names['s' + kind],
      meal: '来做' + names['s' + kind] + '，做好就送',
      discard: '去丢掉手里的东西',
    }
    return b.name + detail[type] + (job.toPlayer ? '，递到你手上' : '') + '！'
  }
  return { apply, lines }
}
