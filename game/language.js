// Correct likely dictation errors in a kitchen context. Never promote lone
// 不 to a name. In particular, "不送" and "布布送" are different commands.
export const clean = (text) =>
  text.normalize('NFKC').replace(/[，、。？！：；\s,.!?:;~～“”"『』「」]/gu, '')
const aliases =
  /第一二|一二|一儿|一耳|鱼儿|你儿|你二|皮尔|第尔|第儿|比尔|迪尔|小白熊|小白|白熊|燕儿|一呀|伊尔|依儿|依依|一一|一而|伊二|壹贰|第二|12|幺二|一尔|布布|补补|步步|部部|部布|瀑布|布卜|布不|步布|步不|瀑步|小棕熊|小棕|棕熊|小步|小布|补布|布补|补步|步补|补不|不布|瀑不|布步|卜卜|户部|户布|户步|互步|互户|户户|腹户|不不|不步|不补|布|二/g
const bubu = /布|补|步|部|棕|瀑|卜|户|互|不不/
// Only accept complete requests. “别动这锅汤” is a different job, and
// “别停” means the opposite. Requests addressed to both bears work too.
export function standStill(words) {
  return /^(?:(?:请|麻烦|让|叫)?(?:一二(?:和?布布)?|布布(?:和?一二)?|你们(?:两[个只]?小熊|两[个只]?|俩)?|你俩|大家|两位|两只(?:小)?熊|小熊们|全体))?(?:你|我叫你|我让你|我要你|都|给我|先|请|快|马上|暂时|原地|在原地|现在|立刻|一下)*(?:(?:不准|不许|不要|不用|不可以|别)(?:乱|再|走|移)?动|(?:别|不准|不要|不许)(?:再)?走|站住|站着别动|保持不动|原地不动|待在原地|原地待命|停在原地|停一下|停一停|停下(?:来)?|停)(?:了|吧|啦|啊|呀|哦|哈|一下|一会儿?)?$/.test(
    words,
  )
}
const address = new RegExp('^(?:' + aliases.source + ')')
// Only correct homophones within a short, addressed phrase. A separate
// mention of either bear, a question or a different verb ends the match.
function kitchenSpeech(text) {
  const name = address.exec(text)?.[0]
  if (!name) return text
  const who = bubu.test(name) ? '布布' : '一二'
  const tail = text.slice(name.length)
  if (who === '布布' && /^(准|许)(?:动|送|走|切|干|做)/.test(tail))
    return who + '不' + tail
  if (
    /^(你|先|你先)?[不部](?:[准尊][动重用冻]|端[动重]|识动)(?:画|户)?$/.test(
      tail,
    ) &&
    !(name === who && tail === '不尊重')
  )
    return who + '不准动'
  if (name !== who) {
    if (/^(?:赞住|赞助)$/.test(tail)) return who + '站住'
    if (/^名不准[动重用]户?$/.test(tail) && name === '第二') return '一二不准动'
    if (
      /^不尊重(?=(?:一二|布布|第二|步步)(?:继续|你|去|做|切|煮|送|帮|先|干活))/.test(
        tail,
      )
    )
      return who + '不准动' + tail.slice(3)
    if (/^不协作$/.test(tail) && name === '不不') return '布布不许动'
  }
  return (
    name +
    tail
      .replace(/^既续/, '继续')
      .replace(/^你陪我停下$/, '你给我停下')
      .replace(/^(你?去?)[胜顺]汤$/, '$1盛汤')
      .replace(/^九(?=番茄汤|蘑菇汤|南瓜汤)/, '煮')
      .replace(/^(你?帮我|你?去|负责|不准|不许|别)[先鲜些]菜$/, '$1切菜')
  )
}
// Never dispatch a partial. Only use an earlier reading of the same name
// and prohibition to disambiguate the last syllables of a short final.
export function confirmSpeech(text, preview) {
  const words = normalize(text)
  if (!preview || standStill(words)) return words
  const name = address.exec(words)?.[0]
  if (!name || !/^(?:不稳重|不专用|不尊重)$/.test(words.slice(name.length)))
    return words
  const who = bubu.test(name) ? '布布' : '一二'
  return normalize(preview) === who + '不准' ? who + '不准动' : words
}
const verb =
  /^(早|晚上好|晚安|饿|好呀|喜欢|想我|最喜欢|圣诞|比|笔芯|厨房|订单|剩下|接下来|忙不过来|来做主|穿|披上|戴|背上|帮忙|干|赶|开|快|动|忙|工作|多|快点|搞|随|别闲|冲|抓紧|整|帮|请|麻烦|辛苦|把|你|给|来|去|做|包我|再|搞定|交给|煮|烧|熬|拿|取|切|送|端|出餐|改|先|别|不要|不用|停|等|休息|看|负责|继续|自由|随便|自己|自动|自主|换|上菜|下锅|备|处理|整|丢|扔|这|那|我|留|还|能|可以|在|番茄|西红柿|蘑菇|南瓜|双鲜|加油|谢|真棒|好棒|干嘛|准备|和|跟|都|一起|全|听|什么|接|坐|作|搞|过来|递|上面|下面|$)/
export function normalize(text) {
  return kitchenSpeech(clean(text))
    .replace(
      /(?:棕色|咖啡色|褐色)(?:的)?(?:那只|那个|小熊|熊熊?)(?:小?熊)?/g,
      '布布',
    )
    .replace(/白色(?:的)?(?:那只|那个|小熊|熊熊?)(?:小?熊)?/g, '一二')
    .replace(
      /^(一二|第二|一而|一儿)且[菜才](?=不不|布布|步步|补不)/,
      '一二切菜',
    )
    .replace(
      /(切菜|备菜|送餐|煮汤|下锅)(?:补不|步步|不不|补步|布布)(?=切菜|煮汤|下锅|送餐|备菜|住汤)/,
      '$1布布',
    )
    .replace(/(一二|布布|步步|第二)住汤$/, '$1煮汤')
    .replace(/(一二|布布|步步|第二)负的(?=切菜|煮汤|送餐|备菜)/, '$1负责')
    .replace(/^(布布|不不|步步|一二|第二)把我拿/, '$1帮我拿')
    .replace(/^我七[彩菜](?=一二|第二|布布|步步|你俩|你们|$)/, '我切菜')
    .replace(/^(?:你|明)[俩两]比[个克特][心星]$/, '你俩比个心')
    .replace(/(还差|还有|还要|还剩)(几|多少)晚/g, '$1$2碗')
    .replace(
      /(一二|第二|布布|小白|小布|帮我)千个(?=番茄|蘑菇|南瓜|双鲜)/g,
      '$1切个',
    )
    .replace(
      /^(喂|哎|诶|嗯|哈喽|好啦|那个)(?=一二|布布|第二|步步|瀑布|你们|你俩)/,
      '',
    )
    .replace(/(去|继续|先|负责|帮我|来|你)[被备][踩菜]/g, '$1备菜')
    .replace(/(我来|帮我)怂/g, '$1送')
    .replace(/(这|那)晚我/g, '$1碗我')
    .replace(/(布布|瀑布|步步|布不|不不|一二|第二)包我/g, '$1帮我')
    .replace(
      /(去|帮我|负责|来|你|给我|一二|布布|步步|瀑布|先|开始)(?:七菜|七彩|切彩|切才|切采|切材)/g,
      '$1切菜',
    )
    .replace(/(?:干[活货火]|赶活|干点儿?活)(?:儿)?/g, '干活')
    .replace(/双[仙鲜先]/g, '双鲜')
    .replace(/三茄(?=汤)/g, '番茄')
    .replace(/西红[市事式]|西虹市|蕃茄|番[切且茄]|翻茄/g, '番茄')
    .replace(/蘑[孤姑菇]|磨[菇姑]|模菇|菌菇|香菇/g, '蘑菇')
    .replace(/(?:唐宋|汤宋|糖送)(?=了[吗嘛没]|出去了[吗嘛没]|没送)/g, '汤送')
    .replace(/(?:肠|糖|塘)(?=快?好了[吗没嘛]|还要多久)/g, '汤')
    .replace(/送衣下/g, '送一下')
    .replace(/(茄|西红柿|菇|南瓜|双鲜)[糖烫塘]/g, '$1汤')
    .replace(/(上面|下面)(?:那|这|一)?个(?=送|端|交|$)/g, '$1那锅')
    .replace(/该(?=切|做|煮|送|拿)(?![切做煮送拿](?:什么|啥|哪))/g, '改')
    .replace(
      /[座坐作错]一?[晚碗]|做一?晚|昨晚(?=番茄|西红柿|蘑菇|南瓜|双鲜)/g,
      '做一碗',
    )
    .replace(
      /(一二|第二|布布|步步|瀑布|小白|小布)(?:帮我)?[借接]一下/g,
      '$1接一下',
    )
    .replace(/(一二|第二|布布|步步|瀑布|小白|小布)被[踩菜]/g, '$1备菜')
    .replace(aliases, (name, index, s) => {
      const tail = s.slice(index + name.length)
      if (
        !verb.test(tail) &&
        !standStill(tail) &&
        !/^(布布|步步|布步|一二|第二|不准|不许|不可以|站住|保持不动|原地|待在原地|马上|立刻|现在|暂停|盛汤)/.test(
          tail,
        )
      )
        return name
      if ((name === '二' || name === '布') && index !== 0) return name
      if (
        /^(不不|不补)$/.test(name) &&
        !/^(剩下的|厨房|订单|我有点忙|帮|请|把|你|先别|先不要|不要|别|麻烦|去|给我|赶紧|能不能|过来|快点|不准|不许|不可以|站住|原地|停|先停|暂停|先不|休息|继续|和一二|我来送|负责|拿一|自己看着办|干活|等一下)/.test(
          tail,
        ) &&
        !standStill(tail)
      )
        return name
      if (
        index > 0 &&
        !/(?:一二|第二|布布|步步|布步|好|嘿|让|叫|请|麻烦|辛苦|和|跟|再|然后|还有|汤|菜|蘑菇|番茄|西红柿|南瓜|双鲜|锅|吧|了|下|送|餐|切|工|停|动|站住|来|你|干活|看着办|帮忙)$/.test(
          s.slice(0, index),
        )
      )
        return name
      return bubu.test(name) ? '布布' : '一二'
    })
}
// Recognizers can finalize two requests together or split a name into its
// own segment. Split only if the second name starts a new instruction.
export function splitOrders(text) {
  const words = normalize(text)
  // A compact roll call may name the player last. Establish their role
  // before assigning the two partners so it does not overwrite either.
  const shifts = [
    ...words.matchAll(
      /(一二|布布|我)(?:你)?(?:来|负责|去)?(切菜|备菜|下锅|煮汤|送餐|上菜|出餐)(?:吧|然后|接着)?/g,
    ),
  ]
  if (
    shifts.length >= 2 &&
    (words.includes('我') || !/去|你|来/.test(words)) &&
    shifts.map((m) => m[0]).join('') === words &&
    new Set(shifts.map((m) => m[1])).size === shifts.length
  ) {
    return shifts
      .sort((a, b) => Number(b[1] === '我') - Number(a[1] === '我'))
      .map(([, who, role]) => who + '负责' + role)
  }
  const each = words.match(
    /^(?:一二和?布布|布布和?一二|(?:一二|布布)?你们(?:两个?|俩)?|你俩|大家|两位)?(?:各|一人)(?:做|来|准备|弄|整)?一(?:份|碗)(.*)$/,
  )
  if (each)
    return ['一二', '布布'].map((name) => name + '做一碗' + (each[1] || '汤'))
  const parts = words.split(/(?=一二|布布)/)
  if (
    parts.length < 2 ||
    !/^(一二|布布)/.test(parts[0]) ||
    !/(穿|戴|换上|切|备|做|煮|拿|送|端|负责|出餐|下锅|自由|自主|停|不准动|不要动|不许动|站住|继续|休息|别|准备|来.*汤|搞定|交给|干活|看着办|帮忙|开工|忙你的)/.test(
      parts[0],
    )
  )
    return [words]
  if (parts.length > 2) return [words]
  return parts.map((p) =>
    p.replace(/(然后|再让|还有|接着|再叫|再由|接下来|另一个让|交给|再请)$/, ''),
  )
}
export function ingredient(words) {
  if (
    /双鲜|双拼|(番茄|西红柿)(和|加)?蘑菇|蘑菇(和|加)?(番茄|西红柿)/.test(words)
  )
    return 'x'
  const item = words.match(/番茄|西红柿|蘑菇|南瓜/g)?.at(-1)
  return { 番茄: 't', 西红柿: 't', 蘑菇: 'm', 南瓜: 'p' }[item] || ''
}
// Open-ended requests entrust the teammate with a goal. A missing dish
// is permission to look at the tickets, never a reason to stop and quiz.
export function delegate(words, code) {
  if (
    /别让|昨天|不是|不想|为什么|没有|能不能别|有没有|干活了吗|在干活|干活了没|干活吗|怎么样|怎么|不干/.test(
      words,
    )
  )
    return false
  if (
    /看着订单|订单做起来|按单来|看单做|把能做的都做|去看看有什么能做|我有点忙.*帮我|(?:今天|剩下的|厨房|订单|这里|接下来|这边)(?:全|都|就|先|暂时)*交给你|你来就行|接下来你来|剩下的你来/.test(
      words,
    )
  )
    return true
  if (
    /(?:去忙|先忙|自己做主|你决定|你做主|自己选|忙你的|忙去吧|别站着|别光看着|别傻站着)(?:吧|了|啊|呀|哦|嘛|啦|好不好)?$/.test(
      words,
    )
  )
    return true
  if (
    /干活|干点事|做点事|干点啥|上工|开工|开动|开干|开张|干起来|忙起来|快动起来|快工作|去工作|开始工作|动手吧|看着办|看着来|看着弄|自[己主]的节奏|指挥权|能做啥就做啥|缺啥就补啥|缺什么做什么|缺什么补什么|拜托你们|自由发挥|自动做|自主|自动出餐|自己看|自己做|自己安排|自由安排|自己分工|各自分工|冲.*连送|一起做饭|按订单做|随便做|分头做|自己决定|自己干|帮我通关|包了|全交给|搞定订单|全力|别闲着|别偷懒|别发呆|别愣着|交给你们|你们来做饭|接管厨房|包揽|开饭|自由行动/.test(
      words,
    )
  )
    return true
  if (
    /(?:过来帮我|来帮我|来帮忙|去帮忙|帮个忙|搭把手|快帮我|帮帮我|做饭|上班|忙你的|该你了|靠你了|交给你啦|动起来|活动起来|做点吃的)(?:一下)?(?:吧|了|啊|呀|哦|嘛|啦|好不好)?$/.test(
      words,
    )
  )
    return true
  return (
    code === 'I' &&
    !/负责|再来|继续|刚才|照旧|上一份|[切送做煮拿锅递接]|这碗|这个/.test(
      words,
    ) &&
    /你俩|你们|大家|分工|决定|自由|看着|自己|随意|全权|安排|想办法|分配|随你|去忙|发挥|干|冲|交给你/.test(
      words,
    )
  )
}
export function explicitCode(words) {
  if (standStill(words)) return 'C'
  if (delegate(words)) return 'I'
  if (
    /继续备菜|恢复|继续干活|自由安排|自己安排|继续工作|看着办|自主|自由发挥|自动|负责|你们|你俩|大家|分工|加油|真棒|谢谢|情况|在干嘛|还缺|还差|冲.*连送|再来|照旧|上一份/.test(
      words,
    )
  )
    return 'I'
  if (/不要|不用|别|停手|取消|算了|休息|自己来|我来送|留给我|放回/.test(words))
    return 'C'
  if (
    /做|来(?:一?[碗份个])?(?:番茄|西红柿|蘑菇|南瓜|双鲜)?汤|整.*汤|搞定|来一碗/.test(
      words,
    )
  )
    return 'H'
  if (/煮|烧|下锅|熬|弄熟/.test(words)) return 'F'
  if (/切|备菜|准备(?:一下|点|下)?食材|准备点菜|备点|处理一下|弄点/.test(words))
    return 'A'
  if (/送|端|盛汤|上菜|出餐|交给客人/.test(words)) return 'B'
  if (/拿|取|扔掉|丢掉|丢弃|递|接一下|接手/.test(words)) return 'G'
  return ''
}
