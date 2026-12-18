import { outfits } from './levels.js'
import { savePhoto } from './postcard.js'

export const coin =
  '<svg class="coin" viewBox="0 0 40 40" aria-label="金币"><circle cx="20" cy="21" r="17" stroke="#874519" fill="#eb8520" stroke-width="3"/><circle cx="20" cy="18.5" r="15.6" stroke="#ffea90" stroke-width="2" fill="#ffca3b"/><g fill="#d56e13"><ellipse cx="20" cy="22" rx="7.1" ry="5.6"/><circle cx="12.2" cy="14.3" r="3"/><circle cx="20" cy="11.6" r="3.2"/><circle cx="27.8" cy="14.3" r="3"/></g><path d="M6 10Q7 5 12 5" fill="none" stroke="white" stroke-width="2.6" stroke-linecap="round"/></svg>'
const tags = {
  noel: '<rect x="13" y="28" width="46" height="31" rx="5" fill="var(--b)"/><path d="M34 20C10 24 12 3 23 5Q31 5 35 20ZM38 20C62 24 60 3 49 5Q41 5 37 20Z" fill="var(--a)"/><rect x="9" y="19" width="54" height="14" rx="4" fill="#fff3d9"/><path fill="var(--a)" d="M30 19H42V59H30Z"/><path fill="#fff7dc" stroke-width="1.8" d="M19 42L22 45L25 46L22 48L20 52L18 49L15 47L18 45Z"/>',
  apron:
    '<path d="M23 11V23H49V11H55V34L62 56Q36 65 10 56L17 34V11Z" fill="var(--a)"/><path d="M27 37H45V44Q36 54 27 44Z" fill="#ffdfa9"/><path d="M17 33H55"/>',
  classic:
    '<path d="M15 39Q17 4 36 7Q55 4 57 39" stroke-width="6" stroke="var(--b)"/><rect x="9" y="26" width="54" height="31" rx="12" fill="var(--a)"/><path d="M10 34Q36 49 62 34"/><circle cx="36" cy="40" r="4" fill="#fff5c9"/>',
  sailor:
    '<path fill="var(--a)" d="M13 44Q3 25 11 19Q35 3 61 19Q69 25 59 44Z"/><path fill="var(--b)" d="M13 36Q36 30 59 36V47Q36 43 13 47Z"/><path fill="#4f627a" d="M13 47Q36 67 59 47Q36 43 13 47Z"/><circle cx="36" cy="30" r="8" fill="#ffcb35"/>',
  berry:
    '<path fill="var(--a)" d="M36 60Q-8 22 26 17Q36 21 46 17Q80 22 36 60Z"/><path fill="#76b656" d="M19 15L31 16 38 5 41 14 55 13 42 23 33 28 31 22Z"/><path stroke="#ffeead" stroke-width="4" stroke-linecap="round" d="M24 30V32M37 33V35M48 30V32M33 43V45"/>',
  rain: '<path fill="var(--b)" d="M14 41Q11 6 36 13Q61 6 58 41Z"/><path fill="var(--a)" d="M13 35L5 46Q35 62 67 46L59 35Q36 44 13 35Z"/><g fill="#fffee8"><circle cx="24" cy="18" r="9"/><circle cx="48" cy="18" r="9"/></g><g fill="#563828"><circle cx="24" cy="18" r="2"/><circle cx="48" cy="18" r="2"/></g>',
  dream:
    '<g fill="var(--a)"><ellipse cx="24" cy="23" rx="9" ry="19" transform="rotate(-16 24 23)"/><ellipse cx="48" cy="23" rx="9" ry="19" transform="rotate(16 48 23)"/><path d="M12 55Q13 22 36 26Q59 22 60 55Z"/></g><path fill="var(--b)" d="M8 47Q36 40 64 47V57Q36 52 8 57Z"/>',
  winter:
    '<path fill="var(--a)" d="M12 49Q14 12 43 8L59 25 46 25 58 49Z"/><g fill="#fff7e8"><circle cx="58" cy="26" r="8"/><rect x="8" y="42" width="52" height="14" rx="7"/></g><path stroke="white" d="M30 23V36M24 29H36"/>',
  star: '<path fill="var(--a)" d="M13 52L8 17 24 29 36 9 48 29 64 17 59 52Q36 60 13 52Z"/><path d="M13 43H59"/><path fill="var(--b)" d="M36 26L42 34 36 43 30 34Z"/><circle fill="#ffe6ab" cx="36" cy="9" r="5"/>',
}
const whoNames = { both: '一起穿', yier: '一二', bubu: '布布' }
const $ = (id) => document.getElementById(id)

export function fittingRoom(book, play, speak = () => {}) {
  let chosen,
    stamp = 0
  const room = {
    worn: book.worn,
    get festiveShop() {
      return book.worn.yier === 'noel' && book.worn.bubu === 'noel'
    },
    preview: { ...book.worn },
    who: 'both',
    yaw: 0,
    happy: 0,
    heart: false,
    night: false,
  }
  const button = $('resume')
  const posingTip = () =>
    room.heart
      ? '再点一次小熊换回原动作，左右拖动转身。'
      : room.christmas
        ? '圣诞礼物已送到。点小熊比心，左右拖动转身。'
        : '点小熊比心，左右拖动转身。'
  function focus(offer) {
    chosen = offer
    room.happy = 0.85
    room.yaw = 0
    stamp++
    for (const key of ['yier', 'bubu'])
      room.preview[key] =
        offer && (room.who === key || room.who === 'both')
          ? offer.id
          : book.worn[key]
    room.night = Object.values(room.preview).includes('star')
    room.christmas = Object.values(room.preview).includes('noel')
    const owned = !offer || book.owned.has(offer.id)
    for (const btn of $('detail').querySelectorAll('[data-look]')) {
      const item = outfits.find((o) => o.id === btn.dataset.look)
      const wears = Object.keys(book.worn).filter(
        (key) => book.worn[key] === item.id,
      )
      btn.setAttribute('aria-pressed', String(item.id === chosen?.id))
      btn.lastElementChild.innerHTML = !book.owned.has(item.id)
        ? coin + item.price
        : wears.length === 2
          ? '都在穿'
          : wears.length
            ? whoNames[wears[0]] + '在穿'
            : '已拥有'
    }
    for (const btn of $('detail').querySelectorAll('[data-who]'))
      btn.setAttribute('aria-pressed', String(room.who === btn.dataset.who))
    const short = (offer?.price || 0) - book.coins
    const same = Object.keys(book.worn).every(
      (k) => book.worn[k] === room.preview[k],
    )
    button.disabled = same || (!owned && short > 0)
    button.innerHTML = same
      ? '已穿好'
      : owned
        ? '换上这套'
        : short > 0
          ? '还差 ' + short + ' 枚金币'
          : coin + offer.price + '　买下并穿上'
    $('balance').innerHTML = coin + book.coins
    $('shelf-note').textContent = !offer
      ? '正在混搭。选一套就能一起试穿。'
      : owned
        ? posingTip()
        : '买一套，两只熊都能穿。送汤和拿星星都能赚金币。'
    $('snapshot').disabled = !owned
    resetLabel()
  }
  function resetLabel() {
    $('snapshot').lastElementChild.textContent = $('snapshot').disabled
      ? '试穿中'
      : room.who === 'both'
        ? '保存合照'
        : '保存' + whoNames[room.who] + '头像'
  }
  function open() {
    room.who = 'both'
    room.heart = false
    spin.setAttribute('aria-pressed', 'false')
    $('detail').innerHTML =
      '<div class="tabs">' +
      Object.keys(whoNames)
        .map((k) => '<button data-who="' + k + '">' + whoNames[k] + '</button>')
        .join('') +
      '</div><div class="shelf">' +
      outfits
        .map(
          (o) =>
            '<button data-look="' +
            o.id +
            '"><svg viewBox="0 0 72 64" style="--a:' +
            o.colors[0] +
            ';--b:' +
            o.colors[1] +
            '" stroke="#673725" fill="none" stroke-linecap="round" stroke-linejoin="round" stroke-width="3" aria-hidden="true">' +
            tags[o.id] +
            '</svg><span>' +
            o.name +
            '</span><small></small></button>',
        )
        .join('') +
      '</div><p id="shelf-note"></p>'
    $('heading').innerHTML = '小熊衣橱 <span id="balance"></span>'
    showWorn()
  }
  function showWorn() {
    const mixed = room.who === 'both' && book.worn.yier !== book.worn.bubu
    focus(
      mixed
        ? null
        : outfits.find((o) => o.id === (book.worn[room.who] || book.worn.yier)),
    )
  }
  function select({ who, look }) {
    if (who) {
      room.who = who
      showWorn()
    }
    if (look) focus(outfits.find((o) => o.id === look))
    play([628])
  }
  function equip() {
    if (!chosen) return
    const receipt = book.wear(chosen.id, room.who)
    if (!receipt) return
    focus(chosen)
    room.happy = 1.6
    play(receipt.price ? [523, 659, 784, 1046] : [784, 1046])
    speak(room.who, chosen.id === 'noel' ? 'holiday' : 'change')
    $('shelf-note').textContent = receipt.stored
      ? receipt.price
        ? '收进衣橱啦！随时可以搭配。'
        : room.christmas
          ? '穿好啦，点小熊比心，左右拖动转身。'
          : '穿好啦，回厨房也穿这身。'
      : '本机存储不可用，本次游戏内有效。'
  }
  const spin = $('spin')
  let x, startX, startY, dragged
  function pose() {
    room.heart = !room.heart
    room.yaw = 0
    room.happy = 0.9
    spin.setAttribute('aria-pressed', String(room.heart))
    $('shelf-note').textContent = posingTip()
    resetLabel()
    play(room.heart ? [784, 988, 1175] : [784, 659])
    if (room.heart)
      speak(room.who, room.christmas && room.who === 'both' ? 'wish' : 'heart')
  }
  spin.onkeydown = (e) => {
    if (!['Space', 'Enter'].includes(e.code) || e.repeat) return
    e.preventDefault()
    pose()
  }
  spin.onpointerdown = (e) => {
    if (!e.isPrimary || e.button !== 0) return
    spin.setPointerCapture(e.pointerId)
    x = startX = e.clientX
    startY = e.clientY
    dragged = false
  }
  spin.onpointermove = (e) => {
    if (!spin.hasPointerCapture(e.pointerId)) return
    if (Math.hypot(e.clientX - startX, e.clientY - startY) > 7) dragged = true
    if (!dragged) return
    room.yaw += ((e.clientX - x) * 6) / spin.clientWidth
    x = e.clientX
  }
  spin.onpointerup = (e) => {
    if (!spin.hasPointerCapture(e.pointerId)) return
    if (!dragged) pose()
    else resetLabel()
  }
  for (const [index, id] of ['rotateLeft', 'rotateRight'].entries())
    $(id).onclick = () => {
      room.yaw += (index ? 1 : -1) * Math.PI * 0.5
      resetLabel()
    }
  async function photograph(draw) {
    const n = stamp,
      who = room.who
    const btn = $('snapshot')
    btn.disabled = true
    try {
      const status = await savePhoto(
        draw(),
        window.__TAURI__?.core,
        who === 'both' ? '海湾合影' : whoNames[who] + '头像',
      )
      if (n === stamp) btn.lastElementChild.textContent = status
    } catch {
      if (n === stamp) btn.lastElementChild.textContent = '保存失败，重试'
    } finally {
      if (n === stamp) btn.disabled = false
    }
  }
  return Object.assign(room, { open, select, equip, photograph })
}

// Spoken changes are limited to looks bought in the fitting room. They do
// not interrupt an active order, consume coins or start the shift timer.
const lookNames = [
  /围裙|厨师服|厨师帽|初见|原来那套/,
  /挎包|[包背]包|小包|散步|经典/,
  /水手|海军|海盐|船长/,
  /莓果|草莓|蓝莓|野餐/,
  /雨后|鸭子|小黄鸭|小鸭|青蛙|雨衣|雨帽|新芽/,
  /兔子|兔耳|兔兔|睡衣|晚安/,
  /麋鹿|驯鹿|初雪|冬装|冬天/,
  /王冠|皇冠|星海|舞会|公主|王子|星星/,
  /圣诞|[圣胜剩]蛋|平安夜|糖杖|拐杖糖|礼物袋/,
]
export function dressByVoice(g, words, book, lines = []) {
  if (
    !/穿|戴|披上|换|背上/.test(words) ||
    /不要|不许|不用|别|没有|上次|以前|刚才|怎么|为什么|我想穿|我穿|买|价格|多少|你穿的|你戴的/.test(
      words,
    )
  )
    return
  let offer = outfits[lookNames.findIndex((pattern) => pattern.test(words))]
  const either = /随便|自己选|你选|换套|换一套|换件|换个造型|换衣服/.test(words)
  if (!offer && (!either || !/衣服|穿|戴|造型|一套|换套|装扮/.test(words)))
    return
  if (
    /拿|切|备菜|送[汤餐]|下锅|改做|换[成为]?(番茄|蘑菇|南瓜|双鲜)/.test(words)
  )
    return
  const named = g.bears.filter((b) => words.includes(b.name))
  const pair =
    named.length > 1 || /你们|你俩|一起|大家|两位|两只|都换/.test(words)
  if (!named.length && !pair) return
  const targets = pair ? g.bears : named
  if (!offer) {
    const choices = outfits.filter((o) => book.owned.has(o.id))
    offer =
      choices[
        (choices.findIndex((o) => o.id === book.worn[targets[0].id]) + 1) %
          choices.length
      ]
  }
  if (!book.owned.has(offer.id))
    return '还没有「' + offer.name + '」，衣橱里 ' + offer.price + ' 枚金币一套'
  const who = pair ? 'both' : targets[0].id
  if (targets.every((b) => book.worn[b.id] === offer.id))
    return '已经穿着「' + offer.name + '」啦！'
  const result = book.wear(offer.id, who)
  if (!result) return
  lines.push({ id: who, cue: offer.id === 'noel' ? 'holiday' : 'change' })
  for (const b of targets) {
    b.look = offer.id
    b.showOff = 0.84
    b.bubble = b.id === 'yier' ? '好看吗？' : '嘿！变身！'
    b.bubbleTime = 1.88
  }
  return (pair ? '一起' : targets[0].name) + '换上了「' + offer.name + '」'
}
