// A spoken turn can contain a feeling and a request. Only the request may
// cross into the kitchen. A model reply never goes back through this gate.
import { standStill, clean, splitOrders, delegate } from './language.js'
import { kitchenFacts, atStation } from './brigade.js'
import { statusOf } from './team.js'
import { names, contribution } from './levels.js'
import { instruction } from './commands.js'

const call = /^(一二和?布布|布布和?一二|你们俩?|你俩|大家|两只小熊|一二|布布)/
const ranking =
  /^(?:刚才|刚刚|今天|上一班|上一局|这班|我们|咱们|你们|三个人|到底|现在|目前|到现在|为止){0,5}谁(?:送|出餐|切|备菜|下锅).{0,7}(?:最多|更?多)(?:的|了|啊|呀|呢|嘛|吧)?$/

// Keep punctuation, proper names and numbers in conversation. An address
// already confirmed by the recognizer isn't part of the player's question.
export function chatWords(turn, raw) {
  if (!raw || raw.includes(' / ')) return turn.words
  const original = raw.trim()
  if (turn.text === turn.words) return original
  const said = call.exec(original)?.[0]
  if (said)
    return (
      original.slice(said.length).replace(/^[,，、。\s]+/, '') || turn.words
    )
  // A phonetic correction might have inserted or replaced a whole name.
  // Align to the body instead of maintaining another list of homophones.
  for (let i = 0; i <= Math.min(6, original.length); i++) {
    const body = original.slice(i).replace(/^[,，、。\s]+/, '')
    if (clean(body) === turn.words) return body
  }
  return turn.words
}
// Single verbs such as 去、做、送 are common in everyday speech. Require
// a kitchen object, a self-contained skill, or a direct hand-off.
const kitchen =
  /厨房|餐厅|订单|加急|食材|番茄|蘑菇|双鲜|南瓜|西红柿|出餐口|砧板|菜板|窗口|锅|筐|碗|切菜|备菜|配菜|做饭|送餐|上菜|出餐|传菜|跑堂|汤|掌勺|菜丁|客人|柜台/
const task =
  /拿|取|递|切|煮|烧|做|备|弄|搞定|下锅|盛|端|送|给|传|留|收拾|接|帮|看|负责|放|照顾|照看|扔|丢|守|去|来|换|走到|站|等|接管|拜托|分工|干活|打理|准备|替|交接|通知|处理/
const skill =
  /分工|干活|开工|上工|开动|继续|复工|换岗|岗位|休息|歇|厨房.*你们|暂停|取消|别动|别忙|别停|别送|不准|不许|站住|停[下住一手]|等一下|等我|站[到好在着]|原地|乱跑|过来|让开|我身边|我旁边|我这儿|跟[我着随]|比个?心|笔芯|打个?招呼|看着办|搭把手|帮个忙|交给你|接手|递[给我]|帮忙|照旧|再来一|再给我做|换.*[衣帽装套身]|[穿戴脱].*[衣服帽装]|负责[切煮送]|跑堂|掌勺|我来送|不要送|别再[切煮做送]|[切煮拿做递送]好?了?$/
function candidate(words) {
  return (
    skill.test(words) ||
    (kitchen.test(words) && task.test(words)) ||
    delegate(words)
  )
}
const report =
  /手[里中上]|还剩|还要做|几碗|还差|多少分|几分|剩几|送了|送出|还要多久|煮好|熟了|送到|在忙|在干|在做|在切|在煮|待命|进展|干嘛|干啥|菜谱|配方|做法|还缺|出几|哪口|谁.*(?:煮|切|送)|切了|备了|锅上|这锅|那锅|锅里|没送|进度|过关|三星|订单|菜单|加急|现在.*(谁|哪|什么)|谁在|有什么汤|什么菜|菜板|砧板|我该|下一步|怎么做|哪一关|工作是什么/
const mention =
  /这[个几两三四]个?字|怎么读|举个例子|造句|翻译|复述|什么意思|是什么意思|这句话|说的是|学我说|我没(有)?(让|说|叫|要|喊)|我(并)?不是(在)?(让|叫|要)|又没(说|让|叫)|没叫你|没让你|别当真|假[设如]|如果|要是|比如说|梦见|梦到|讲个|故事|开玩笑|以为|昨天|上次|我在想|问一下|说过|记得|教我|告诉我|可不可以教|怎么才能|有一天/
const ordered =
  /^(?:你|我|请|去|来|先|麻烦|快|都|一起|自己|接下来|两个?|赶紧|再|改|别|不许|不准|不用|不要|让|站|停|到|等|走|跟|帮|把|给|拿|取|切|煮|做|送|烧|端|递|换|戴|穿|脱|比|负责|干活|休息|过来|厨房|工作|上工|开工|继续|取消|下锅|出餐|上菜|交给|这边交给|分工|备菜|照旧|恢复|留|带|歇|掌勺)/
const request =
  /(?:帮我|麻烦你|帮忙|替我|请你|给我|你去|你来|能不能|可以帮|要不你|你负责|帮着|帮主厨|你们去|你俩去|你俩自己|交给你|拜托你)/
const affection =
  /好难|失眠|想家|辛苦|难过|开心|崩溃|心情|生气|考试|考砸|累|疲惫|伤心|烦|孤单|孤独|寂寞|陪我|不舒服|压力|委屈|郁闷|哭|失恋|生病|沮丧|害怕|想念|谢谢|不高兴|饿|紧张|面试/
const query =
  /[吗嘛么呢呀]$|怎么样|为啥|怎么|有没有|什么|多少|哪[里儿只个份]|谁|几岁|多久|是不是|好不好|咋|可不可以告诉|能告诉/
const factual =
  /为什么|为何|是怎么|什么意思|等于|几加几|能解释|解释一下|谁发明|什么是|是什么|有什么区别|怎么回事|天气|气温|下雨|几度|哪一年|多大|多高|在哪个|多少公里|算一算|帮我算|算一下|[0-9]+[+*/-][0-9]+/
const refusal =
  /我没|我不想|我不需要|不需要你|我不负责|我不是|没叫|没让|并不想|不想让|你不用帮我做|不必让|我才没有|不是喊/
const imperative =
  /^(?:你|去|请|帮我|给我|来|再|先|快|替我|一起|都|能不能|可不可以){0,5}(?:拿|做|煮|切|送|端|递|接手|下锅|出餐|停住|打招呼|歇|备菜)(?:一?[个份碗]|点|一下)?(?:番茄|蘑菇|双鲜|南瓜|西红柿|汤|菜|食材)?(?:丁|汤|给我|过来|过去)?(?:吧|呀|啊|嘛|吗|可以吗|行吗)?$/
const instructionStart =
  /^(?:去|请|来|你去|你来|给我|把|帮|做|拿|切|煮|端|别|不要|先)/
const personal =
  /^(?:我(?!来|切|送|负责|下锅|煮|备菜|帮|自己|出餐|上菜)|今天|刚刚|昨晚|有点|最近|好累|其实|现在心情|累了)/
const questionAboutKitchen =
  /几碗|多少分|几分|还差|还剩|在干|在做|忙啥|忙什么|在忙|干嘛|在切|在煮|手[上里中]|进度|谁在|谁来|哪.*锅|刚才做了什么|熟了没|什么菜|有什么汤|菜谱|菜单|还要多久|配方|加急.*什么|怎么过关|现在谁|我该|送出多少|收到几单|过关还要/
const lantern =
  /^(?:我们|咱们|一起|来|想|我想|再|给我|帮我|能不能|可以|放|点|许|吹|让|把|一个|一盏|个|盏|亮){0,8}(?:星灯|新灯|心灯|灯|花灯|心愿灯|河灯|愿|愿望|灯笼)(?:升起来|飞起来|吧|吗|呀|啦)?$/

// When only the ingredient changes in the same breath, keep the verb
// from this sentence. An isolated “改成蘑菇” still refers to the previous job.
function revisedOrder(text) {
  return text.replace(
    /((?:拿|取|切|做|煮|烧|递|端)(?:一下|点|一?[个碗份])?)(?:番茄|西红柿|蘑菇|南瓜|双鲜)(汤|丁)?(?:等等|等一等|不对|算了)?(?:还是)?(?:换成|改成|改为)(番茄|西红柿|蘑菇|南瓜|双鲜)(汤|丁)?([吧呀啦啊]?)$/,
    (_, verb, previous, kind, suffix, end) =>
      verb + kind + (suffix || previous || '') + end,
  )
}

export function hearTurn(text, pier = false, raw = '') {
  text = text
    .replace(/^(?:小白熊|小白|白熊)(?![菜兔])/, '一二')
    .replace(/^(?:小棕熊|小棕|小布|棕熊)/, '布布')
  const address = call.exec(text)?.[0]
  const words = text.slice(address?.length || 0)
  const id = address === '一二' ? 'yier' : address === '布布' ? 'bubu' : null
  const turn = { text, words, id, both: !!address && !id, type: 'chat' }
  const save =
    /^(?:请|麻烦|你|帮我|要|一定要|给我|请你|帮忙){0,5}(?:记住|记一下|记下来|记到小本子上)(.{2,})$/.exec(
      words,
    )
  if (
    save &&
    !/^(?:了|没有|没|吗|什么|的话)|[吗呢嘛]$|不是让|这句话|这几个字/.test(
      save[1],
    )
  ) {
    // Kitchen homophones must not rename a pet (e.g. 香菇 -> 蘑菇).
    const original = raw
      .replaceAll(' / ', '')
      .match(/(?:记住|记一下|记下来|记到小本子上)[,，、：:\s]*(.+)/u)?.[1]
    const fact = original?.replace(/[。！!，,\s]+$/u, '') || save[1]
    return { ...turn, type: 'save', fact }
  }
  if (
    /^(?:请|麻烦|你|帮我){0,5}(?:忘掉|忘记|删掉|删除|清空)(?:刚才|上一条|最后一条|全部|所有|这些|那条|这条|所有的)?(?:的)?(?:记忆|记录|小本子|那件事|那句话|那一条)?[吧啦了]?$/.test(
      words,
    )
  )
    return { ...turn, type: 'forget', all: /全部|所有|清空/.test(words) }
  if (/说的是|[这那]几个字|没让你|不是让你/.test(words) && candidate(words))
    return { ...turn, clarification: true }
  if (
    /^(?:我(?:在|正|正在)?(?:和|跟).{1,9}(?:说话|聊天|打电话)呢?)?(?:请|麻烦|先|暂时|都|你们){0,4}(?:不用理我|别理我|不用回应|不要搭话|别搭话|安静一会儿?|别说话|关麦|关掉麦克风)(?:了|吧|啦|啊)?$/.test(
      words,
    )
  )
    return { ...turn, type: 'quiet' }
  const relay =
    /^(?:你|请|能|能不能|可以|麻烦|帮我|帮忙|替我|去){0,6}问(?:问|一下)?(布布|一二)(.{2,65})$/.exec(
      words,
    )
  if (relay && !turn.both && relay[1] !== address) {
    const speaker = relay[1] === '布布' ? 'yier' : 'bubu'
    const question = relay[2].replace(/^(?:他|她|它)/, '你')
    return {
      ...turn,
      id: speaker,
      relay: /什么|怎么|要不要|想不想|哪|是不是|几/.test(question)
        ? question.replace(/吗$/, '')
        : question,
    }
  }
  // A complete positive order may precede a separate conversation. Keep
  // both inputs independent so a story's characters never join the roster.
  const split = words.search(
    /(?:然后|顺便|再)?(?:我想听|给我讲|帮我讲|说个笑话|讲个故事|我今天|我好累|我有点)/,
  )
  if (!pier && split > 0) {
    const task = words.slice(0, split)
    const topic = words.slice(split)
    if (
      (imperative.test(task) ||
        /^(?:厨房|订单|这边|剩下的)(?:就|先|全|暂时|都)*交给你们?(?:吧|了)?$/.test(
          task,
        )) &&
      !/别|不用|不想|没让|不是|取消|如果|举例|造句|说的是|假如|这句话/.test(
        topic,
      )
    ) {
      const order = (address || '') + task
      if (/想听|故事|讲个|笑话|首诗/.test(topic))
        return { ...turn, type: 'mixed', order, topic }
      if (affection.test(topic))
        return { ...turn, type: 'mixed', order, feeling: topic }
    }
  }
  if (
    mention.test(words) ||
    refusal.test(words) ||
    /帮我(?:想想|算|解释|写|翻译|讲|分析|猜|编)|我有个问题|切菜的(?:要点|方法)|你做过|工作日|上班|下班|动物|你会做|生活中|人生|国际|历史|介绍一下/.test(
      words,
    )
  )
    return turn
  if (pier) {
    if (
      /^(?:我们|咱们|一起|去|来|再|想|我想|快|看看?|能不能|一场|一颗){0,6}流星雨?(?:吧|呀|啊|吗|啦)?$/.test(
        words,
      )
    )
      return { ...turn, type: 'meteor' }
    const wish = words.match(/(?:我希望|希望|祝|愿)(?=.{2,64}$)/)
    if (lantern.test(words)) return { ...turn, type: 'lantern' }
    if (wish && lantern.test(words.slice(0, wish.index)))
      return { ...turn, type: 'lantern', wish: words.slice(wish.index) }
    if (
      /^(?:给我|跟我|和我|咱们|我们|一起|来|再|想|我想|能不能|玩){0,6}(?:合奏|弹琴|弹一首|弹首歌|弹个曲子|玩音乐|星星合奏|星星合作|进行合作)(?:吧|吗|呀|啦)?$/.test(
        words,
      )
    )
      return { ...turn, type: 'music' }
    if (
      !/^(?:一起|来|你|给我|帮我|快|请|都){0,6}(?:比个?心|笔芯|换.*(?:衣|帽|装|套)|穿上.+|戴上.+|打个?招呼)[呀啊吧啦]?$/.test(
        words,
      )
    )
      return turn
    return { ...turn, type: 'pose', order: text }
  }
  const ask = { ...turn, type: 'query' }
  if (ranking.test(words)) return ask
  const order = { ...turn, type: 'order', order: revisedOrder(text) }
  if (standStill(text)) return order
  // “我去歇一会儿” refers to the player. Never let the cancellation
  // grammar reinterpret the player's break as a request to stop both cooks.
  const onBreak =
    /我(?:想|要|去|想去|先|先去|自己|准备){0,3}(?:休息|歇|喝水|接电话|接个电话|离开)(?:一下|一?会儿?|一阵子)?(?:吧|啦|了)?/
  const help = words.replace(onBreak, '')
  if (
    /^(?:你们?|你俩|先|请|麻烦|帮我|帮忙|替我|来|去){0,5}(?:照看|照顾|看着|看好|接管|打理|看|守)(?:一下|下|好)?(?:这家|这个|咱们的)?(?:店里?|厨房|小店|餐厅|汤屋|订单)(?:吧|啦|啊)?$/.test(
      help,
    )
  )
    return { ...order, order: id ? address + '你去干活' : '你们自己分工' }
  if (help !== words) {
    if (delegate(help) || imperative.test(help))
      return { ...order, order: (address || '') + help }
    return turn
  }
  if (
    /^(?:我来|让我|我自己来)(?:拿|端|送)(?:这碗|这锅)?汤(?:不用|别让|不需要)你们?帮(?:我|忙)了?$/.test(
      words,
    )
  )
    return { ...order, order: '我负责送餐' }
  if (
    /(?:还[有剩]|再过|离收摊).*(?:几秒|几分钟|多久|多少秒)|怎么分工|如何分工|分工是|分工情况|分别负责什么|谁负责什么|怎样分工/.test(
      words,
    )
  )
    return ask
  const body = kitchen.test(words)
  const question =
    questionAboutKitchen.test(words) ||
    (report.test(words) && (query.test(words) || /正在|剩几|多少/.test(words)))
  if (
    (/为什么|怎么回事|[谁哪]在|怎么[做煮切送拿]|有几口锅|有几[块个张]|多少[份个碗]/.test(
      words,
    ) &&
      body) ||
    (question &&
      !request.test(words) &&
      !instructionStart.test(words) &&
      !/接[手过]|通知我|给我|交给|递我|你把|你[来去]|送到.*手/.test(words))
  )
    return ask
  if (
    factual.test(words) ||
    /你做过|你去过|你会|你想|你是不是|你爱|想不想|喜不喜欢|去过|在想|聊天|做梦|你的工作|买了|明天|以后|感觉|想吃|想喝|送给|送的|我喜欢|你喜欢|我准备|我打算|我想|我觉得|还不干活|你做的|刚才.*说|听说/.test(
      words,
    )
  )
    return turn
  const cut = words.search(request)
  if (
    cut > 0 &&
    affection.test(words.slice(0, cut)) &&
    candidate(words.slice(cut)) &&
    !/不想|不要|不用|没|不能|不让|别|为什么|怎么/.test(words.slice(0, cut))
  )
    return {
      ...turn,
      type: 'mixed',
      feeling: words.slice(0, cut),
      order: revisedOrder((address || '') + words.slice(cut)),
    }
  if (
    personal.test(words) &&
    cut < 0 &&
    !/(交给|剩下|拜托|厨房|你们|你俩|改成|来帮|能帮|帮个|忙不过来)/.test(words)
  )
    return report.test(words) ? ask : turn
  if (!candidate(words)) return report.test(words) ? ask : turn
  if (
    imperative.test(words) ||
    /厨房.*你们.*的了$|通知我一声$|跟我走一下$/.test(words)
  )
    return order
  if (!query.test(words) && !affection.test(words)) {
    if (
      splitOrders(text).length > 1 ||
      (ordered.test(words) && words.length <= 24)
    )
      return order
  }
  // Only ambiguous kitchen-related speech consumes a separate model turn.
  return { ...turn, type: 'check' }
}

// Only conversational pauses and unfinished corrections get an extra window.
// In particular a short, complete action never incurs this wait.
export function openPhrase(g, words) {
  if (
    /(?:等一等|等等|然后|不对|算了还是|改成|接着|记住|先别|帮我把)$/.test(words)
  )
    return true
  if (
    g.atPier &&
    /灯|愿/.test(words) &&
    hearTurn(words, true).type === 'lantern'
  )
    return true
  if (
    /^(?:一二|布布|你们)?我.{0,3}(?:累|难过|紧张|开心|孤单|烦|委屈|沮丧)了?$/.test(
      words,
    )
  )
    return true
  if (words.length < 7 || query.test(words) || factual.test(words)) return false
  const type = hearTurn(words, g.atPier).type
  return type === 'chat' || type === 'save'
}

export async function resolveTurn(turn, think) {
  if (turn.type !== 'check') return turn
  const choices = ['闲聊', '询问厨房', '现在派活', '倾诉并派活']
  let kind
  if (think) {
    try {
      kind = await think({
        system:
          '判断主厨说话的目的。现在派活是明确要求游戏中的厨师现在干活、改变岗位、做动作或换装。倾诉并派活需要既分享心情又明确要求现在干活。问自己该怎么做、询问进度属于询问厨房。提到食物、陈述、举例、反问、讨论将来、否认指令和不确定的都选闲聊。只选一项。',
        input: turn.text,
        choices,
      })
    } catch {}
  }
  if (
    !kind &&
    (request.test(turn.words) ||
      ordered.test(turn.words) ||
      /厨房.*你们|通知我|跟我走/.test(turn.words)) &&
    candidate(turn.words) &&
    !mention.test(turn.words) &&
    !/不想|你会|喜欢|聊天|动物|工作日|明天|想吃|想喝|昨天|上班|想去|为什么/.test(
      turn.words,
    )
  )
    kind = '现在派活'
  if (kind === '现在派活' || kind === '倾诉并派活')
    return {
      ...turn,
      type: kind === '现在派活' ? 'order' : 'mixed',
      order: revisedOrder(turn.text),
    }
  return { ...turn, type: kind === '询问厨房' ? 'query' : 'chat' }
}

// Each partner has a separate notebook. Only explicitly dictated keepsakes
// are persisted. Turns, audio, private facts and shift events never go to logs.
export function notebooks(storage) {
  const key = 'bay.keepsakes.v1'
  const ids = ['yier', 'bubu']
  let saved = {}
  try {
    saved = JSON.parse(storage?.getItem(key))
  } catch {}
  const books = Object.fromEntries(
    ids.map((id) => [
      id,
      {
        notes: Array.isArray(saved?.[id])
          ? saved[id]
              .filter((x) => typeof x === 'string' && x && x.length <= 80)
              .slice(-12)
          : [],
        recent: [],
        decisions: [],
      },
    ]),
  )
  function persist() {
    if (!storage) return false
    try {
      storage.setItem(
        key,
        JSON.stringify({ yier: books.yier.notes, bubu: books.bubu.notes }),
      )
      return true
    } catch {
      return false
    }
  }
  function remove(id, index) {
    const book = books[id]
    if (!book || !book.notes[index]) return false
    book.notes.splice(index, 1)
    // Replies may paraphrase a forgotten line. Drop the whole short thread.
    for (const book of Object.values(books)) book.recent = []
    return persist()
  }
  function edit(turn) {
    const targets = turn.id ? [turn.id] : ids
    if (
      turn.type === 'save' &&
      (turn.fact.length > 80 || turn.fact.includes('<|'))
    )
      return '小本子一页写不下，换短一点的说法吧。'
    let changed = false
    for (const id of targets) {
      const b = books[id]
      if (turn.type === 'save') {
        b.notes = b.notes
          .filter((x) => x !== turn.fact)
          .slice(-11)
          .concat(turn.fact)
        changed = true
      } else if (b.notes.length) {
        b.notes.splice(turn.all ? 0 : -1)
        changed = true
      }
    }
    if (turn.type === 'forget')
      for (const b of Object.values(books)) b.recent = []
    if (!changed) return '这页已经是空的啦。'
    const durable = persist()
    if (turn.type === 'forget')
      return durable ? '已经擦掉啦。' : '这次先忘掉了，没能改动本机的小本子。'
    if (!durable) return '我这次会记得，本机的小本子暂时写不了。'
    return (
      (turn.id ? '我记住啦，' : '我们都记住啦，') +
      turn.fact.replace(/^我/, '你') +
      '。'
    )
  }
  function add(id, speaker, text) {
    const b = books[id]
    if (text.includes('<|')) return
    b.recent = b.recent.slice(-9).concat({ speaker, text: text.slice(0, 125) })
  }
  return { books, add, edit, remove }
}

// Scores from a single bowl don't tell us who did the most work. Count
// completed actions and preserve ties, even after leaving the kitchen.
function leaders(q, totals) {
  if (!ranking.test(q)) return ''
  const [counts, work, unit] = /切|备菜/.test(q)
    ? [totals.cuts, '切了', '份菜']
    : /下锅/.test(q)
      ? [totals.pours, '下锅', '次']
      : [totals.byChef, '送了', '碗汤']
  const top = Math.max(...Object.values(counts))
  if (!top) return '这项工作还没有人完成呢。'
  const names = { player: '主厨', yier: '一二', bubu: '布布' }
  const best = Object.keys(names)
    .filter((id) => counts[id] === top)
    .map((id) => names[id])
  return (
    best.join('和') +
    (best.length === 1 ? '最多，' : '并列第一，各') +
    work +
    top +
    unit +
    '。'
  )
}

// High-precision answers are phrased directly from the snapshot. Avoid
// asking a language model to reproduce counters, ownership or countdowns.
export function questionFacts(g, turn) {
  if (g.atPier) return ''
  const words = turn.text
  const actor = turn.id && g[turn.id]
  const first = leaders(turn.words, g)
  if (first) return first
  if (
    /(?:还[有剩]|再过|离收摊).*(?:几秒|几分钟|多久|多少秒)/.test(words) &&
    !/锅|汤|煮|加急|切菜/.test(words)
  )
    return g.mode === 'ready' || g.learning
      ? '还没开始计时呢。'
      : '离收摊还剩' + Math.ceil(g.left) + '秒。'
  if (/分工|分别负责什么|谁负责什么/.test(words)) {
    return (
      g.bears
        .map(
          (b) =>
            b.name +
            (b.paused
              ? '在等你叫它'
              : b.job
                ? '在' + statusOf(b)
                : b.role === 'support'
                  ? '看哪里需要帮忙'
                  : b.role === 'auto'
                    ? '自己看单出餐'
                    : statusOf(b)),
        )
        .join('，') + '。'
    )
  }
  if (
    actor &&
    /为什么|为啥/.test(words) &&
    /要|先|选择|决定/.test(words) &&
    /做|煮|切|送/.test(words) &&
    !actor.job &&
    !actor.lastDelivery &&
    !actor.hand
  )
    return '我还没有接单呢，正在看哪里需要帮忙。'
  if (
    /刚才|刚刚|上(?:一|个)|那碗|最后一碗/.test(words) &&
    /几分|多少分|卖了多少|谁送|送的什么|送了什么|什么汤/.test(words)
  ) {
    const order = actor && !/谁/.test(words) ? actor.lastDelivery : g.lastServed
    if (!order) return actor ? '我还没送出第一碗呢。' : '咱们还没送出第一碗呢。'
    const who = order.chef === turn.id ? '我' : g[order.chef].name || '你'
    return (
      who +
      '刚送的' +
      names['s' + order.kind] +
      '，拿了' +
      order.points +
      '分。'
    )
  }
  if (/多少分|几分/.test(words) && !/几分钟|还差/.test(words))
    return '已经拿到' + g.score + '分啦。'
  if (/几口锅|多少口锅/.test(words))
    return g.stations.pot1.mixed
      ? '有两口锅，上面那口专门做双鲜。'
      : '有两口锅，上下各一口。'
  if (/几[块个张].?[砧菜]板/.test(words)) return '有左右两块板。'
  if (
    /切了|备了|下锅了|送了|送出/.test(words) &&
    /几[份次碗个单]|多少/.test(words) &&
    !/(还差|还要|还需)/.test(words)
  ) {
    const [count, verb, unit] = /切了|备了/.test(words)
      ? [g.cuts, '切了', '份菜']
      : /下锅/.test(words)
        ? [g.pours, '下锅', '次']
        : [g.byChef, '送了', '碗汤']
    const who = actor
      ? [actor]
      : /我(?!们)/.test(words)
        ? [g.player]
        : [g.player, ...g.bears]
    return (
      who
        .map(
          (a) =>
            (a === actor ? '我' : a.name || '你') +
            verb +
            count[a.id || 'player'] +
            unit,
        )
        .join('，') + '。'
    )
  }
  if (/加急/.test(words))
    return g.express
      ? '加急要' +
          names['s' + g.express.kind] +
          '，还有' +
          Math.ceil(g.express.left) +
          '秒。'
      : '还没有加急单。'
  if (/菜单|有什么汤|哪些汤|卖什么/.test(words))
    return '今天有' + g.orders.map((k) => names['s' + k]).join('、') + '。'
  if (/拿着|手[里上中]/.test(words) && !/主厨|我/.test(words)) {
    const partner = turn.id && g[turn.id]
    if (partner)
      return partner.hand
        ? '我拿着' + names[partner.hand] + '。'
        : '我现在空着手呢。'
  }
  if (/主厨|我/.test(words) && /拿着|手上|手里|手中/.test(words))
    return g.player.hand
      ? '你拿着' + names[g.player.hand] + '。'
      : '你现在空着手呢。'
  if (
    /砧板|菜板|锅里|锅上|哪口锅|上锅|下锅/.test(words) &&
    !/怎么|为什么|该|配方/.test(words)
  ) {
    const ids = /板/.test(words) ? ['board1', 'board2'] : ['pot1', 'pot2']
    return ids.map((id) => atStation(g, g.stations[id])).join('，') + '。'
  }
  if (
    /在干|干嘛|干什么|在做|忙什么|忙啥|在忙|做啥|在切|在煮|谁.*(?:煮|切|送)|分工|什么工作/.test(
      words,
    ) &&
    !/为什么|怎么|还没|想|以前/.test(words)
  ) {
    const subject = g.bears.find((b) => turn.words.includes(b.name))
    const team = subject
      ? [subject]
      : turn.id && !turn.both && !/谁/.test(words)
        ? [g[turn.id]]
        : g.bears
    return (
      team
        .map(
          (b) =>
            (turn.id === b.id ? '我' : b.name) +
            (b.paused
              ? '在原地等你'
              : !b.job && !b.hand
                ? '现在空着手，随时能帮忙'
                : '在' + statusOf(b)),
        )
        .join('，') + '。'
    )
  }
  if (
    !/几碗|还差|还剩|还缺|三星|过关|进度|做法|配方|怎么做|怎么切|怎么煮|怎么送|怎么拿|在哪|哪.*锅|还要多久|还有多久|几分钟|几秒|送到|送了|煮好|汤.*好|做好了|可以送|熟了|我该|推荐|几单/.test(
      words,
    )
  )
    return ''
  const backup = instruction(g, words).apply('L', false, true)
  return backup && !/听到了|没听清|^(?:一二|布布) · /.test(backup)
    ? backup.replaceAll(' · ', '，').replaceAll(' ', '')
    : ''
}

const subjectOf = (s) =>
  s
    .replace(/^我(?:家的|家|的)?/, '')
    .replace(/^(?:有|养了?|有养)(?:一|两)?(?:只|条|个)/, '')
    .replace(/的$/, '')
    .replace(/^小?猫(?:猫|咪)?$/, '猫')
    .replace(/^小?狗狗?$/, '狗')

// Only read the player's own declarations. A bear's answer and a fictional
// character can never teach the other bear the name of the player's pet.
function* namedSubjects(book) {
  const recent = book.recent
    .filter((x) => x.speaker === '主厨')
    .map((x) => x.text)
  for (const entry of [...book.notes, ...recent].reverse()) {
    const said =
      /^(?:你可以叫我|(?:你知道吗|告诉你|其实|对了)?(.{1,12}?)(?:的)?(?:名字是|名字叫|叫做|叫))([一-龥a-zA-Z0-9·]{1,14})$/.exec(
        clean(entry).replace(/^(?:一二|布布)/, ''),
      )
    if (!said || /什么|啥|吗|是谁|怎么|什么名字|你|我|去|叫/.test(said[2]))
      continue
    yield { subject: subjectOf(said[1] || '我'), name: said[2] }
  }
}

export function recallName(book, turn) {
  if (turn.type !== 'chat' || turn.both) return ''
  const text = clean(turn.words || turn.text)
    .replace(/^(?:那|那么|所以)(?=我|你还)/, '')
    .replace(/^(?:你还|你|还)?(?:记得|记不记得|知道|能想起)/, '')
    .replace(/^(?:上次|之前|刚才)?(?:我(?:刚才|刚)?说(?:过|的))?/, '')
  const ask =
    /^(.{1,12}?)(?:的)?(?:叫什么(?:名字)?|名字(?:叫什么|是什么|是啥)?|叫啥(?:名|名字)?)(?:来着)?(?:吗|呀|啊|呢|嘛)?$/.exec(
      text,
    )
  if (!ask || /^(?:你|谁|他|她|这|它|一二|布布|小熊|我们|咱们)/.test(ask[1]))
    return ''
  const topic = subjectOf(ask[1])
  for (const { subject, name } of namedSubjects(book))
    if (subject === topic)
      return (subject ? '你家' + subject : '你') + '叫' + name + '。'
  return ask[1].startsWith('我') ? '这个名字我还不知道呢，要告诉我吗？' : ''
}

// A notebook is private by default, even when both bears are invited to talk.
// Exact, recent declarations take priority over a model's guess.
export function recallNote(book, turn) {
  if (turn.type !== 'chat' || turn.both) return ''
  const text = clean(turn.words || turn.text)
  if (
    /^(?:那|你|你还|还|刚才|都|帮我|到底){0,4}(?:记住了什么|记下了什么|小本子上有(?:些什么|什么)|记得我什么|记得哪些)(?:呢|呀|啊)?$/.test(
      text,
    )
  ) {
    const last = book.notes.at(-1)
    return last
      ? '我最近记下的是，' + last.replace(/^我/, '你') + '。'
      : '你还没让我在小本子上记过什么呢。'
  }
  const ask =
    /^(?:你|你还|还|知道|记得|记不记得|说说|那){0,4}我(?:的)?(.{1,12}?)(?:是|在)?(?:是什么|什么|几号|几月几号|哪天|什么时候|哪一种|哪个)(?:来着)?(?:吗|呢|呀|啊)?$/.exec(
      text,
    )
  if (!ask) return ''
  const topic = ask[1].replace(/的$/, '')
  if (topic.length < 2) return ''
  const recent = book.recent
    .filter((x) => x.speaker === '主厨')
    .map((x) => x.text.replace(/^(一二|布布)/, ''))
  for (const entry of [...book.notes, ...recent].reverse()) {
    const fact = clean(entry).replace(/^我的/, '我')
    if (
      !fact.startsWith('我' + topic) ||
      /什么|吗|哪个|几号|哪天|为什么|问你|到底|想知道/.test(fact)
    )
      continue
    if (fact.length > topic.length + 1)
      return entry.replace(/^我/, '你').replace(/[。！!]+$/, '') + '。'
  }
  return ''
}

function keepsakes(book, words) {
  const recall =
    /记得|还记|记住|忘了|我(?:的|家|叫|爱|最|喜欢|名字|养|跟你|刚才|以前)|说过|叫什么|上次|小本子|生日|知道我/.test(
      words,
    )
  // A general knowledge question never needs the owner's private notes.
  const relevant = book.notes
    .filter(
      (fact) =>
        recall ||
        [...words].some((c, i) => i > 0 && fact.includes(words[i - 1] + c)),
    )
    .slice(-5)
  return relevant.length
    ? '我曾告诉过你（仅供回忆）：' + relevant.join('；') + '。'
    : ''
}

// Live facts outside this offline game must not come from model guesses.
export function localAnswer(text) {
  text = clean(text)
  if (
    /(?:今天|明天|后天|现在|周末|这周|今晚|最近|下周|这里|当地).*(?:(?:天气|气温)(?:如何|怎么样|预报|咋样|多少度|多少|呢)?$|几度|多少度|下不下雨|会不会.*(?:下雨|下雪|刮风)|(?:下雨|下雪|刮风)(?:吗|么|了没|没有|嘛))|天气预报|天气怎么样/.test(
      text,
    ) &&
    !/故事|假如|如果|要是|喜欢|给.*写|为什么/.test(text)
  )
    return '我看不到实时天气，出门前记得看看预报呀。'
  if (
    /^(?:你知道|请问|告诉我)?(?:现在|这会儿)几点(?:钟)?(?:了|啦|啊|呀|吗)?$/.test(
      text,
    )
  ) {
    const d = new Date()
    return (
      '这台电脑上是' +
      d.getHours() +
      '点' +
      (d.getMinutes() ? d.getMinutes() + '分' : '整') +
      '。'
    )
  }
  return ''
}

export function eveningFacts(bay, text) {
  if (!bay) return ''
  if (
    /(?:放|点|飞|亮|许).*(?:几盏|几次|几个|多少)|(?:几盏|多少盏).*(?:灯|愿)/.test(
      text,
    ) &&
    /灯|愿/.test(text)
  )
    return bay.lit
      ? '今晚我们一起放了' + bay.lit + '盏星灯。'
      : '今晚还没放灯呢，要一起许个愿吗？'
  if (
    /(?:合奏|曲子|弹|音乐).*(?:几首|几次|几段|多少)|(?:几次|几首).*(?:弹|曲子|合奏)/.test(
      text,
    )
  )
    return /段/.test(text)
      ? '这次已经合上了' + bay.duet + '段。'
      : bay.songs
        ? '今晚一起弹完了' + bay.songs + '首曲子！'
        : '咱们还没合完一整首，要试试吗？'
  return ''
}

// Keep the receipt, never a link to the old world, its timers or its agents.
export function shiftReceipt(g) {
  const team = ['player', 'yier', 'bubu'].filter(
    (id) => g.byChef[id] || g.cuts[id] || g.pours[id],
  )
  const highlight = g.triples
    ? '三人一起接力了' + g.triples + '碗。'
    : g.expressCount
      ? '加急单送到了' + g.expressCount + '份。'
      : g.bestCombo >= 3
        ? '最高连续送了' + g.bestCombo + '碗。'
        : ''
  const total = '大家一起送了' + g.served + '碗汤，拿了' + g.score + '分。'
  const notes = team
    .map((id) => contribution(g, id, '主厨'))
    .join('，')
    .replaceAll(' ', '')
  const summary =
    g.level.name + '，' + total + (notes ? notes + '。' : '') + highlight
  const greeting = highlight
    ? '刚才' + highlight + '来，碰个杯吧！'
    : g.served
      ? '刚才咱们送了' +
        g.served +
        '碗汤' +
        (g.lastServed ? '，最后一碗是' + names['s' + g.lastServed.kind] : '') +
        '。给你留了杯热茶！'
      : '收摊啦，先喝口热茶。下回第一碗汤，咱们一起做。'
  const deliveries = { ...g.byChef },
    cuts = { ...g.cuts },
    pours = { ...g.pours }
  const last = g.lastServed && { ...g.lastServed }
  function answer(turn) {
    const q = clean(turn.words || turn.text)
    const first = leaders(q, { byChef: deliveries, cuts, pours })
    if (first) return first
    if (
      /(?:上一班|刚才|最后|收摊前).*(?:最后一碗|那碗|一碗|那份)/.test(q) &&
      /什么汤|谁送|谁端|谁做|几分|多少分|谁.*一起|谁.*接力/.test(q)
    ) {
      if (!last) return '这班还没送出汤呢。'
      const who = (id) =>
        id === 'player'
          ? '你'
          : id === turn.id
            ? '我'
            : id === 'bubu'
              ? '布布'
              : '一二'
      const team = last.helpers?.filter((id) => id !== last.chef).map(who) || []
      return (
        '最后一碗是' +
        names['s' + last.kind] +
        '，' +
        who(last.chef) +
        '送的' +
        (team.length ? '，' + team.join('和') + '也帮了忙' : '') +
        '，拿了' +
        last.points +
        '分。'
      )
    }
    if (
      !/刚才.*(?:班|店|汤|碗|关|切|送|厨|下锅|分)|上(?:次|一局|一班).*?(?:班|店|汤|碗|关|切|厨|送|下锅|分|怎么样)|那班|今天.*店|收摊|营业|出餐|送了几碗|切了几份|下锅了?几次|送了多少|拿了几分/.test(
        q,
      )
    )
      return ''
    if (
      /几[碗份次]|多少/.test(q) &&
      !/(咱们|我们|全部|大家|一共|总共)/.test(q)
    ) {
      const actor = /一二/.test(q)
        ? 'yier'
        : /布布/.test(q)
          ? 'bubu'
          : /我/.test(q)
            ? 'player'
            : /你/.test(q)
              ? turn.id
              : null
      if (actor) {
        const who =
          actor === 'player'
            ? '你'
            : actor === turn.id
              ? '我'
              : actor === 'yier'
                ? '一二'
                : '布布'
        if (/切|备菜/.test(q)) return who + '切了' + cuts[actor] + '份菜。'
        if (/下锅/.test(q)) return who + '下锅' + pours[actor] + '次。'
        if (/送|出餐/.test(q))
          return who + '送了' + deliveries[actor] + '碗汤。'
      }
    }
    return /几碗|多少分|几分|多少碗/.test(q) ? total : summary
  }
  return { summary, greeting, answer }
}

export function chatPrompt(g, turn, book, state = {}) {
  const { id } = turn
  const text = turn.topic || turn.feeling || turn.words || turn.text
  const role =
    id === 'yier'
      ? '你叫一二，是爱观察、好奇又细心的小白熊。布布是你的小棕熊搭档。喜欢用生动的比喻。'
      : '你叫布布，小棕熊，温和可靠，偶尔冒出一句憨憨的玩笑。和小白熊一二是好朋友。'
  const who =
    id === 'yier'
      ? '你是一二，一只好奇细心的小白熊。'
      : '你是布布，一只温和可靠的小棕熊。'
  const knowledge =
    turn.type === 'chat' &&
    factual.test(text) &&
    !affection.test(text) &&
    !/你的|故事|愿望|笑话|童话|我家|我的|记得|我叫|你为|你会|喜欢|你觉得|我们|一二|布布/.test(
      text,
    )
  if (knowledge)
    return {
      system:
        '你是' +
        g[id].name +
        '，正在回答好朋友的提问。用简单准确的常识直接回答，不编故事，不卖萌。没有实时信息时诚实说不知道。只说两句简短中文。',
      input: text,
      choices: [],
      background: false,
    }
  const writing = /故事|编个|讲一个|诗|童话|笑话|接着讲|后来呢|续写/.test(text)
  // A pet may share its name with a food. Resolve an explicit reference
  // inside the story prompt without changing the transcript or user notes.
  let topic = text,
    protagonist = ''
  if (writing && !turn.both && !state.task && !turn.relay) {
    for (const { subject, name } of namedSubjects(book)) {
      if (
        !subject ||
        name.length < 2 ||
        !text.includes(name) ||
        text.includes(subject + name)
      )
        continue
      if (
        !/^(?:猫|狗|鹦鹉|小?兔子?|仓鼠|柯基|小?乌龟|金鱼|宠物|小鸟|小马|小熊|小鸭子?)$/.test(
          subject,
        )
      )
        continue
      topic = text.replace(name, '我家的' + subject + '「' + name + '」')
      protagonist = (/^(猫|狗)$/.test(subject) ? '小' : '') + subject + name
      break
    }
  }
  const mood = affection.test(text) && !/喜欢吃|爱吃|记得|上次/.test(text)
  const style = writing
    ? role +
      '给好朋友创作轻松可爱的睡前读物。用具体的小事讲一个有惊喜、结尾温暖的故事。只讲作品本身，最多三句，六十字以内。' +
      (protagonist
        ? '主角始终是活泼可爱的宠物。第一句以“' + protagonist + '”开头。'
        : '')
    : who +
      '正在和好朋友闲聊。只说你本人的一句话，不超过30字。不写旁白、动作或其他人的话。认真听懂朋友说的事，关心朋友。具体回应最后的话，不猜测或编造经历。'
  const lines = []
  let history = []
  if (state.task) {
    lines.push(
      '现在在' +
        (g.atPier ? '星灯湾喝茶看海' : '餐厅里一起营业') +
        '。' +
        state.task,
    )
  } else if (turn.type === 'mixed' && !turn.topic) {
    lines.push('只回应我的心情。用一句贴心的短话，不提工作和食物。')
  } else if (turn.type === 'query') {
    lines.push(
      '只依据现场回答，不确定就直说，不安排任务。此刻厨房：' + kitchenFacts(g),
    )
  } else if (
    g.atPier &&
    g.bay &&
    /刚才|刚刚|一起玩|玩了|合奏|灯|愿望|曲子|弹琴/.test(text)
  ) {
    lines.push(
      '现在在星灯湾海上茶桌。今晚一起放灯' +
        g.bay.lit +
        '盏，完整合奏' +
        g.bay.songs +
        '首。',
    )
  } else if (
    /我们在哪|你在哪|正在做什么|想做什么|今天|今晚|许愿|茶|星灯湾/.test(text)
  ) {
    lines.push(
      g.atPier
        ? '打烊后我们在星灯湾的海上茶桌赏月，刚泡好茶。'
        : '我们正在一起经营海边汤屋。',
    )
  }
  if (
    /爱吃|喜欢.*(吃|汤|食物|菜|喝)|最爱.*(吃|汤|菜)|想吃/.test(text) &&
    !/我最?喜欢/.test(text)
  )
    lines.push(
      '小白熊一二最喜欢甜南瓜，小棕熊布布最喜欢一二做的汤。只回答问到的那位。',
    )
  if (/你们|一二|布布|朋友|搭档/.test(text) && !writing)
    lines.push(
      id === 'yier'
        ? '你的搭档是温和爱开玩笑的布布。'
        : '你的搭档是细心又好奇的一二。',
    )
  if (
    book.decisions.length &&
    /为什么|刚才|刚刚|打算|选择|分工|计划/.test(text)
  )
    lines.push('你的决定：' + book.decisions.join('、'))
  if (!state.task && !mood && !turn.both && turn.type === 'chat') {
    const notes = keepsakes(book, text)
    if (notes) lines.push(notes)
    if (
      !notes &&
      /你.*记得|我.{0,5}叫什么|我的名字|我的生日|记住了什么/.test(text)
    )
      lines.push('没有记录就说还不知道，禁止猜测。')
    const follow =
      /还记得|再说|接着|后来|刚才|那个|继续|上次|然后|为什么呢|它|他|她|上一个/.test(
        text,
      )
    if (!writing || follow) {
      const recent = book.recent.slice(follow ? -6 : -4)
      const first = recent.findIndex((t) => t.speaker !== g[id].name)
      if (first >= 0)
        history = recent
          .slice(first)
          .map(({ speaker, text }) =>
            speaker === g[id].name
              ? ['assistant', text]
              : ['user', speaker === '主厨' ? text : speaker + '说：' + text],
          )
    }
  }
  return {
    system: style,
    input: (lines.length ? lines.join('\n') + '\n现在我说：' : '') + topic,
    choices: [],
    background: !!state.task,
    history,
  }
}

export function plainLine(raw) {
  const text = String(raw || '')
    .replace(/<think>[\s\S]*?<\/think>/g, '')
    .replace(/^[\s「“"'【]*(?:一二|布布|小白熊|小棕熊)[】]?[：:]\s*/, '')
    .split(/\n\s*(?:主厨|一二|布布)[：:]/)[0]
    .replace(/[(（【*][^）)】*\n]{0,60}[）)】*]/gu, '')
    .replace(/[\p{Extended_Pictographic}\uFE0F*#"“”「」<>\n]/gu, '')
    .trim()
  if (!clean(text) || text.includes('<|')) return ''
  if (text.length <= 106) return text
  const first = text.slice(0, 105)
  return (
    first.slice(
      0,
      Math.max(
        first.lastIndexOf('。'),
        first.lastIndexOf('！'),
        first.lastIndexOf('？'),
      ) + 1,
    ) || first + '…'
  )
}
