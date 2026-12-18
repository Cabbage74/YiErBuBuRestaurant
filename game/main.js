import { newGame, nearest, motion, interact, action, names } from './logic.js'
import { firstBowl, relayActive, startRelay, voicePractice } from './lesson.js'
import { soundtrack } from './sound.js'
import { conversations } from './dialogue.js'
import { voiceTrack } from './dubbing.js'
import cast from './assets/cast.mp3'
import script from './assets/lines.json' with { type: 'json' }
import { postcard } from './postcard.js'
import { coin, fittingRoom, dressByVoice } from './wardrobe.js'
import { echoGuard, setupVoice } from './voice.js'
import { setup } from './view.js'
import { setupSettings } from './settings.js'
import {
  allLevels,
  levels,
  journal,
  objective,
  valueOfOrder,
  comboWindow,
} from './levels.js'
import {
  soup,
  recipe,
  star,
  stars,
  route,
  result,
  guide,
  goals,
  clockText,
  levelLabel,
} from './cards.js'
const $ = (id) => document.getElementById(id)
const keys = new Set()
function label(element, text) {
  if (element.textContent !== String(text)) element.textContent = text
}
const settings = setupSettings()
let storage
try {
  storage = window.localStorage
} catch {}
const sounds = soundtrack()
const { play, update: music, effects } = sounds
const echo = echoGuard()
const track = voiceTrack(sounds, cast, script, echo.remember, () =>
  notify('配音暂时没能播放，小熊会用气泡回应'),
)
const talk = conversations(track)
function unlock() {
  sounds.unlock()
  track.prepare()
}
const book = journal(storage)
const wardrobe = fittingRoom(book, play, talk.say)
const read = (key, fallback) => {
  try {
    return storage?.getItem('bay.' + key) ?? fallback
  } catch {
    return fallback
  }
}
const write = (key, value) => {
  try {
    storage?.setItem('bay.' + key, value)
  } catch {}
}
let invite = true
let learned = read('firstBowl', '') === 'done'
let triedVoice = read('voiceLesson', '') === 'done'
let micState = '',
  practice,
  lastSpeech
let lastStep = ''
let home = true,
  selected = book.next,
  record,
  currentStars = 0,
  previousBest = 0,
  lastPaid = 0,
  rewardTime = 0
function release() {
  keys.clear()
}

$('settings').onclick = () => {
  release()
  stopVoice()
  track.stop()
  settings.open()
}
$('preferences').addEventListener('close', track.stop)
let g = newGame(),
  advance = motion(g),
  sound = read('sound', 'on') === 'on',
  toastTime = 0,
  modal = '',
  lastTicket = '',
  clock = 0
function notify(text, duration = 3) {
  $('toast').textContent = text
  toastTime = duration
}
let captionTimer
let lastHeard = -Infinity
function caption(text, reply = '') {
  const line = $('speech')
  clearTimeout(captionTimer)
  line.hidden = !text
  line.firstElementChild.textContent = text
  line.lastElementChild.textContent = reply
  if (text)
    captionTimer = setTimeout(
      () => {
        line.hidden = true
      },
      reply ? (reply.length > 19 ? 4500 : 2600) : 3400,
    )
}
function updateCoach() {
  const panel = $('voiceLesson')
  panel.hidden = !practice || !micState || home
  if (panel.hidden) return
  const [title, example] = practice.prompt(micState)
  panel.dataset.state = micState
  const active = micState === 'listening'
  const mic = $('tryVoice')
  mic.title = active ? '关闭麦克风 (F)' : '开启麦克风 (F)'
  label(mic.querySelector('b'), title)
  label(mic.querySelector('kbd'), active ? '♪' : 'F')
  label($('example'), example)
}
function finishCoach() {
  practice = null
  triedVoice = true
  write('voiceLesson', 'done')
  updateCoach()
}
$('hideTip').onclick = finishCoach
$('tryVoice').onclick = () => {
  $('tryVoice').blur()
  if (micState === 'off' || micState === 'listening') $('voice').click()
}
const stopVoice = setupVoice(
  window.__TAURI__?.core,
  $('voice'),
  notify,
  () => (!home && !modal && !settings.active ? g : null),
  caption,
  (words) => {
    if (g.learning && !startRelay(g, words)) graduate()
    start()
  },
  (game, words, lines) => dressByVoice(game, words, book, lines),
  {
    respond: talk.respond,
    filter: echo.filter,
    readyHint: () => (practice ? '' : undefined),
    mic(state) {
      if (state === 'asking') track.stop()
      micState = state
      updateCoach()
    },
    trace(trace, lines) {
      lastSpeech = trace
      if (!practice) return
      if (practice.accept(lines)) finishCoach()
      else updateCoach()
    },
    heard: () => {
      lastHeard = performance.now()
    },
  },
)
function hint() {
  const h = g.player.hand
  const side = g.level.mirror ? '左' : '右'
  if (g.mode === 'ready') {
    if (g.level !== levels[0]) return g.level.tip
    return $('voice').hidden || practice
      ? '先去左边拿番茄'
      : listening()
        ? '试试说「布布，去干活」'
        : '按 F 开麦，说「布布，去干活」'
  }
  if (g.player.cutting) return '切好会自动拿起'
  if (h.length === 1) return names[h] + ' → 空砧板'
  if (h.startsWith('c')) {
    if (g.playerRole === 'prep') {
      const runner = g.bears.find((b) => b.job?.type === 'take')
      return runner
        ? runner.name + '来接' + names[h]
        : '可放在空砧板，队友会来取'
    }
    if (g.stations.pot1.mixed)
      return h === 'cp' ? '南瓜丁 → 下锅' : names[h] + ' → 上锅双鲜 / 下锅单品'
    return names[h] + ' → ' + side + '侧空锅'
  }
  if (h.startsWith('s')) return names[h] + ' → 上方条纹棚'
  const { board1, board2, pot1, pot2 } = g.stations
  if (g.playerRole === 'prep')
    return pot1.base
      ? '双鲜还缺' + (pot1.base === 't' ? '蘑菇丁' : '番茄丁')
      : '你负责切菜 · 切好队友来接'
  if ([pot1, pot2].some((p) => p.item && !p.timer))
    return side + '侧盛汤 → 上方出餐'
  if (g.leaveServing) return '你负责送餐 · 等汤煮好去盛'
  if (pot1.base) return '双鲜还差' + (pot1.base === 't' ? '蘑菇丁' : '番茄丁')
  for (const s of [board1, board2]) {
    if (s.item && !s.chef)
      return (
        (s === board1 ? '左' : '右') + '砧板有' + names[s.item] + '，直接拿'
      )
  }
  if (pot1.item && pot2.item) return '两锅都在煮，先去备菜'
  return (
    (side === '左' ? '右' : '左') + '边拿菜 → 中间切菜 → ' + side + '边煮汤'
  )
}
function celebrate() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
  if (modal !== 'over' && document.querySelectorAll('.confetti').length >= 20)
    return
  for (let n = 0; n < 15; n++) {
    const el = document.createElement('i')
    el.className = 'confetti'
    const origin = modal === 'over' ? 72 : 50
    el.style.left = origin + Math.random() * 12 - 6 + '%'
    el.style.top =
      (modal === 'over' ? 9 + Math.random() * 7 : 28 + Math.random() * 3) + '%'
    if (!modal) el.classList.add('sprinkle')
    el.style.background = ['#ffea52', '#fe5f39', '#15b99f', '#ff97ba'][n % 4]
    document.body.append(el)
    const x = (Math.random() - 0.5) * 310
    el.animate(
      [
        { transform: 'scale(.5)' },
        {
          transform: 'translate(' + x * 0.62 + 'px, -70px) rotate(240deg)',
          opacity: 1,
          offset: 0.42,
        },
        {
          transform: 'translate(' + x + 'px, 65px) rotate(560deg)',
          opacity: 0,
        },
      ],
      { duration: 760 + Math.random() * 380 },
    ).onfinish = () => el.remove()
  }
}
function graduate() {
  learned = true
  write('firstBowl', 'done')
  g.learning = false
  g.relay = null
  $('lesson').hidden = $('lessonStep').hidden = true
  document.body.classList.remove('learning')
}
$('skip').onclick = () => {
  $('skip').blur()
  track.stop()
  graduate()
  start()
}
function teach(step) {
  const { index, kind, cue, ready, waiting, task, key, area } = step
  const page = $('recipe')
  const keyOfRecipe = kind + (g.relay?.prep || '') + (g.relay?.cook || '')
  if (keyOfRecipe !== page.dataset.kind) {
    label(
      $('recipeTitle'),
      g.relay
        ? g.relay.cook === 'player'
          ? '一起做汤'
          : '三人接力'
        : '第一碗汤',
    )
    page.classList.toggle('together', !!g.relay)
    page.innerHTML = recipe(
      kind,
      g.relay && {
        prep: g[g.relay.prep].name,
        cook: g[g.relay.cook].name || '你',
      },
    )
    page.dataset.kind = keyOfRecipe
    page.dataset.row = ''
  }
  if (String(index) !== page.dataset.row) {
    page.dataset.row = index
    for (const [i, row] of [...page.children].entries()) {
      row.classList.toggle('passed', i < index)
      row.setAttribute('aria-current', i === index ? 'step' : 'false')
      row.firstElementChild.textContent = i < index ? '✓' : i + 1
    }
  }
  if (cue !== lastStep) {
    lastStep = cue
    if (cue && performance.now() - lastHeard > 1100) {
      const speaker = ['chopIt', 'bubbles', 'counter'].includes(cue)
        ? 'yier'
        : 'bubu'
      if (!g[speaker].paused) talk.say(speaker, cue)
    }
  }
  const footer = $('lessonStep')
  const direction = { W: '上', S: '下', A: '左', D: '右' }
  const message = waiting
    ? '<b>' + task + '</b>' + area
    : ready
      ? '按一下 <kbd>空格</kbd> <b>' + task + '</b>'
      : '按住 <kbd>' +
        key +
        '</kbd> 往' +
        direction[key] +
        '走　靠近' +
        area +
        '，按 <kbd>空格</kbd> ' +
        task
  if (footer.dataset.line !== message) {
    footer.dataset.line = message
    footer.innerHTML = message
  }
}
function hud(dt, target) {
  const completed = g.learning && g.byChef.player > 0
  if (completed || (g.relay && !relayActive(g))) graduate()
  const step = g.learning ? firstBowl(g, target) : null
  const n = Math.ceil(g.left)
  if (n <= 10 && n > 0 && $('timer').textContent !== clockText(n))
    play([n <= 3 ? 880 : 660])
  label($('timer'), step ? '不计时' : clockText(n))
  $('time').classList.toggle('low', n <= 20)
  label($('score'), g.score)
  const ticket =
    (g.express ? g.express.kind : '') +
    g.orders.join('') +
    g.age.map((a, i) => (a < 36 ? '1' : '0') + g.counts[g.orders[i]]).join('')
  if (ticket !== lastTicket) {
    $('orders').classList.toggle('many', g.orders.length > 2)
    $('orders').innerHTML = g.orders
      .map(
        (k, i) =>
          `<div class="ticket ${g.express?.kind === k ? 'rush' : ''} ${g.level.feature === k ? 'special' : ''}">${g.express?.kind === k ? '<small>加急 ' + Math.ceil(g.express.left) + 's</small>' : ''}${soup(k)}<div>${names['s' + k]}<div class="price">${star}+${valueOfOrder(g, i)}</div></div>${g.level.tasting && g.counts[k] ? '<i>✓</i>' : ''}</div>`,
      )
      .join('')
    lastTicket = ticket
  }
  if (g.express)
    label(
      $('orders').querySelector('.rush small'),
      '加急 ' + Math.ceil(g.express.left) + 's',
    )
  const { stars: earned, text, trio } = objective(g.level, g)
  if (g.served > lastPaid || earned > currentStars) {
    const before = book.coins
    book.save(g)
    lastPaid = g.served
    if (book.coins > before) {
      rewardTime = 1.85
      $('reward').innerHTML = coin + '+' + (book.coins - before)
      $('reward').hidden = false
    }
  }
  rewardTime -= dt
  if (rewardTime <= 0) $('reward').hidden = true
  if (earned > currentStars) {
    notify(earned === 3 ? '三星达成！' : '拿到第 ' + earned + ' 颗星！', 2.3)
    play([659, 784, 988, 1319])
    celebrate()
  }
  currentStars = earned
  const goalText = step
    ? g.relay
      ? g.relay.cook === 'player'
        ? '小熊切菜 · 你来下锅'
        : '小熊做汤 · 你来送餐'
      : '送 2 碗过关 · 先做' + step.dish
    : earned === 2 && g.served >= g.level.stars[2] && !trio
      ? '三星还需三人都参与'
      : text
  const mission = levelLabel(g.level) + ' ' + earned + goalText
  if ($('objective').dataset.goal !== mission) {
    $('objective').dataset.goal = mission
    $('objective').innerHTML =
      '<div>' +
      levelLabel(g.level) +
      (g.level.stars ? stars(earned) : '') +
      '</div><small>' +
      goalText +
      '</small>'
  }
  $('combo').hidden = !g.combo
  if (g.combo) {
    label($('combo'), g.combo + ' 连送  ·  ' + Math.ceil(g.streakLeft) + 's')
    $('combo').style.setProperty(
      '--chain',
      (g.streakLeft / comboWindow(g)) * 100 + '%',
    )
  }
  const ready = g.mode === 'ready'
  const learning = !g.byChef.player && g.level === levels[0]
  const instruct =
    ready || learning || g.player.hand || g.player.cutting || g.playerRole
  $('move').hidden = !ready
  $('action').hidden = !!step || (!ready && !target)
  $('guide').hidden = !!step || !instruct
  $('prompt').hidden = !step && !instruct && !target
  if (step) teach(step)
  else if (instruct) label($('guide'), hint())
  const use = action(g, target) || '互动'
  label($('action').lastElementChild, use)
  $('action').classList.toggle('near', !!target)
  toastTime -= dt
  for (const [event, text] of g.events) {
    if (event === 'serve') celebrate()
    play(event)
    if (text && !step) notify(text, event === 'serve' ? 1.72 : 1.4)
  }
  g.events.length = 0
  if (completed) {
    for (const bear of g.bears) bear.cheer = 0.88
    talk.say('bubu', 'oneMore')
    notify('送到啦！再送一碗就过关', 3)
  }
  $('toast').hidden = toastTime <= 0
  return step
}
function lastCommand(details) {
  if (!lastSpeech) return
  const { raw, basis, engine, steps, reply } = lastSpeech
  const box = document.createElement('details')
  box.id = 'heard'
  const summary = document.createElement('summary')
  summary.textContent = '刚才听到了什么？'
  box.append(summary)
  // Even a string spoken as HTML is just a transcript.
  const row = (text) => {
    const line = document.createElement('div')
    line.textContent = text
    box.append(line)
  }
  row(engine + ' 听到「' + raw + '」')
  for (const { words, via, plan } of steps) {
    row([basis, words].filter(Boolean).join(' · '))
    row(plan ? via + '　' + plan.replaceAll('；', ' → ') : via)
  }
  row(reply || '没有派新任务')
  details.append(box)
}
function panel(kind) {
  release()
  track.stop()
  modal = kind
  $('modal').hidden = !kind
  for (const area of document.querySelectorAll(
    '#welcome, #friends, header, #mission, #lesson',
  ))
    area.inert = !!kind
  $('modal').querySelector('section').scrollTop = 0
  $('modal').dataset.page = kind
  document.body.classList.toggle('photo', kind === 'over')
  document.body.classList.toggle('dressing', kind === 'wardrobe')
  $('resume').disabled = false
  if (!kind) {
    document.activeElement?.blur()
    return
  }
  // Panels freeze the shift and close the microphone.
  stopVoice()
  const won = objective(g.level, g).stars
  const canAdvance = won && selected < levels.length - 1
  const finalStop = won && selected === levels.length - 1
  $('heading').textContent = {
    help: '第一次当主厨？',
    pause: '营业暂停',
    over: !g.level.stars
      ? '今天辛苦啦！'
      : finalStop
        ? '星海全线通关！'
        : won
          ? g.level.name + ' · 达成'
          : '再试一次吧！',
    route: '海湾航线',
    objective: levelLabel(g.level),
    wardrobe: '小熊衣橱',
  }[kind]
  const details = $('detail')
  if (kind === 'help')
    details.innerHTML = guide(home ? newGame(levels[0]) : g, !$('voice').hidden)
  if (kind === 'pause')
    details.innerHTML =
      '<p class="note">' +
      levelLabel(g.level) +
      ' · 已送出 ' +
      g.served +
      ' 碗 · ' +
      g.score +
      ' 分</p>' +
      goals(g.level, g) +
      '<p>' +
      g.level.tip +
      '</p>'
  if (kind === 'pause')
    details.innerHTML +=
      '<div class="options"><button data-guide>玩法</button><button data-pref>设置</button><button data-mute>' +
      (sound ? '全部静音' : '开启声音') +
      '</button></div>'
  if (!home && !$('voice').hidden && (kind === 'pause' || kind === 'help'))
    details.insertAdjacentHTML(
      'beforeend',
      '<div class="options"><button data-practice>练习语音指挥</button></div>',
    )
  if ((kind === 'pause' || kind === 'help') && (home || selected === 0))
    details.innerHTML +=
      '<div class="options"><button data-lesson>' +
      (home ? '跟小熊学做第一碗汤' : '重开第一关 · 跟小熊学做汤') +
      '</button></div>'
  if (kind === 'pause') lastCommand(details)
  if (kind === 'objective')
    details.innerHTML =
      goals(g.level, g) +
      '<p>' +
      g.level.story +
      '</p><p>' +
      g.level.tip +
      '</p>'
  if (kind === 'over') details.innerHTML = result(g, book, record)
  if (kind === 'route') details.innerHTML = route(book)
  $('closeShift').hidden = kind !== 'pause' || !won
  if (won && kind === 'pause')
    $('closeShift').textContent = '提前收摊 · 结算 ' + won + ' 星'
  $('souvenir').hidden = kind !== 'over'
  $('souvenir').textContent = '保存明信片'
  $('prize').hidden = kind !== 'over'
  $('prize').innerHTML = coin + '+' + book.earned(g) + '　逛衣橱'
  $('freePlay').hidden = kind !== 'route'
  $('reset').hidden = !['pause', 'over'].includes(kind)
  $('reset').textContent = kind === 'over' ? '再来一局' : '重开本关'
  $('home').hidden = !['over', 'pause'].includes(kind)
  $('home').textContent = '回首页'
  $('back').hidden = kind === 'over'
  $('resume').textContent = {
    pause: '继续营业',
    over: canAdvance
      ? '下一关'
      : finalStop
        ? '回首页'
        : won
          ? '回首页'
          : '再来一局',
    help: home ? '知道了' : '返回厨房',
    objective: '返回厨房',
    route: '返回首页',
  }[kind]
  if (kind === 'over' && !won) $('reset').hidden = true
  if (kind === 'wardrobe') wardrobe.open()
  else $('resume').focus({ preventScroll: true })
}
function showHome() {
  home = true
  selected = book.next
  stopVoice()
  practice = lastSpeech = null
  updateCoach()
  release()
  panel('')
  for (const bear of g.bears) {
    bear.greeting = 0
    $('meet-' + bear.id).dataset.hat = book.worn[bear.id]
  }
  toastTime = 0
  $('toast').hidden = true
  $('reward').hidden = true
  $('lesson').hidden = $('lessonStep').hidden = true
  document.body.classList.remove('learning')
  document.body.classList.add('home')
  document.body.classList.toggle('festival', book.total === 18)
  $('wallet').innerHTML = coin + '<b>' + book.coins + '</b>'
  label($('tagline'), book.total === 18 ? '星海亮了，今晚也一起开店吧！' : '')
  $('start').lastElementChild.textContent =
    book.total === 18 ? '再度出航' : book.total ? '继续航行' : '开始营业'
  $('progress').innerHTML =
    star + book.total + ' / 18　·　' + levels[selected].name
}
function choose(i) {
  selected = i
  unlock()
  enter()
}
function enter(replayLesson = false) {
  stopVoice()
  invite = false
  home = false
  g = newGame(allLevels[selected])
  g.learning = selected === 0 && (!learned || replayLesson)
  lastSpeech = null
  practice = !triedVoice || replayLesson ? voicePractice() : null
  updateCoach()
  lastStep = 'pickUp'
  $('lesson').hidden = $('lessonStep').hidden = !g.learning
  document.body.classList.toggle('learning', g.learning)
  advance = motion(g)
  previousBest = book.best[selected].score
  currentStars = 0
  lastPaid = rewardTime = 0
  toastTime = 0
  lastTicket = ''
  panel('')
  document.body.classList.remove('home')
  play([523, 659, 784])
  hud(0, null)
  talk.begin(g, !!practice && !!micState)
}
function start() {
  if (g.mode !== 'ready') return
  g.mode = 'play'
  play([523, 784])
}
function finish() {
  g.mode = 'over'
  record = book.save(g)
  record.improved = g.score > previousBest
  toastTime = 0
  $('toast').hidden = true
  for (const el of document.querySelectorAll('.confetti')) el.remove()
  panel('over')
  if (currentStars) {
    celebrate()
    play([523, 659, 784, 1046, 1319, 1568])
  } else play([784, 659, 523])
  if (currentStars && selected === levels.length - 1) talk.say('both', 'finish')
  else if (!g.level.stars) talk.say('bubu', 'win')
  else
    talk.say(
      'both',
      currentStars === 3 ? 'star' : currentStars ? 'win' : 'reset',
    )
}
$('detail').onclick = (e) => {
  const item = e.target.closest('button')?.dataset
  if (!item) return
  if ('practice' in item) {
    practice = voicePractice()
    updateCoach()
    panel('')
    return
  }
  if ('lesson' in item) {
    selected = 0
    unlock()
    return enter(true)
  }
  if (modal === 'wardrobe') return wardrobe.select(item)
  if (modal === 'pause') {
    if ('guide' in item) panel('help')
    if ('pref' in item) settings.open()
    if ('mute' in item) {
      $('sound').click()
      e.target.textContent = sound ? '全部静音' : '开启声音'
    }
    return
  }
  const level = item.level
  if (level !== undefined) choose(+level)
}
$('back').onclick = () =>
  modal === 'wardrobe' && !home
    ? panel('over')
    : modal === 'route' || modal === 'wardrobe'
      ? showHome()
      : panel('')
$('closet').onclick =
  $('wallet').onclick =
  $('prize').onclick =
    () => {
      unlock()
      panel('wardrobe')
    }
$('start').onclick = () => choose(book.next)
$('freePlay').onclick = () => choose(levels.length)
$('voyage').onclick = () => {
  unlock()
  panel('route')
}
$('objective').onclick = () => panel('objective')
$('resume').onclick = () => {
  if (modal === 'wardrobe') return wardrobe.equip()
  if (modal === 'route') return showHome()
  if (modal === 'over') {
    if (!currentStars) return enter()
    if (selected < levels.length - 1) return choose(selected + 1)
    return showHome()
  }
  panel('')
}
$('home').onclick = showHome
$('reset').onclick = () => enter()
$('pause').onclick = () => panel('pause')
$('closeShift').onclick = () => {
  if (modal === 'pause' && currentStars) finish()
}
$('help').onclick = () => panel('help')
const listening = () => $('voice').getAttribute('aria-pressed') === 'true'
function updateSpeech() {
  const enabled = sound && $('talk').checked
  track.settings(!enabled, listening())
  for (const button of document.querySelectorAll('[data-sample]'))
    button.disabled = !enabled
}
// Previews have their own rotation so trying a voice never changes the
// next greeting or either partner's reply in the kitchen.
const samples = ['hello', 'here', 'auto', 'food', 'dear']
const auditions = { yier: 0, bubu: 0 }
$('preferences').addEventListener('close', () => {
  auditions.yier = auditions.bubu = 0
})
for (const button of document.querySelectorAll('[data-sample]')) {
  button.onclick = () => {
    unlock()
    const id = button.dataset.sample
    const cue = samples[auditions[id]++ % samples.length]
    track.play([{ id, cue }])
  }
}
function previewVoice(speaker) {
  const id = speaker?.id || ''
  if ($('listen').dataset.speaker !== id) $('listen').dataset.speaker = id
  const tip = auditions.yier || auditions.bubu ? '再点换一句' : '点名字试听'
  label(
    $('sampleCaption'),
    !sound
      ? '全部已静音'
      : !$('talk').checked
        ? '小熊说话已关'
        : speaker?.text || tip,
  )
}
const greetings = { yier: 0, bubu: 0 }
for (const button of document.querySelectorAll('[data-friend]')) {
  const id = button.dataset.friend
  button.onclick = () => {
    if (!home || modal || settings.active) return
    unlock()
    const b = g[id]
    invite = false
    const sequence = ['hello', 'food', 'heart', 'dear', 'love']
    const cue = sequence[greetings[id]++ % sequence.length]
    b.offerHeart = cue === 'heart' || cue === 'love' || cue === 'dear'
    b.greeting = b.offerHeart ? 2 : 1.7
    play(id === 'yier' ? [784, 988] : [523, 659], 0.031)
    talk.say(id, cue)
    button.blur()
  }
}
function displaySound() {
  effects(sound)
  updateSpeech()
  $('sound').firstElementChild.src = sound
    ? 'assets/icons/volume-2.svg'
    : 'assets/icons/volume-x.svg'
  $('sound').title = sound ? '全部静音 (M)' : '开启声音 (M)'
}
$('sound').onclick = () => {
  unlock()
  sound = !sound
  write('sound', sound ? 'on' : 'off')
  displaySound()
  $('sound').blur()
  if (sound) play([660])
}
for (const k of ['music', 'chat', 'talk']) {
  const control = $(k)
  control.checked = read(k, 'on') === 'on'
  control.onchange = () => {
    write(k, control.checked ? 'on' : 'off')
    document.body.classList.toggle('quiet', !$('chat').checked)
    updateSpeech()
    unlock()
  }
}
displaySound()
document.body.classList.toggle('quiet', !$('chat').checked)
const controls = [
  'KeyW',
  'KeyA',
  'KeyS',
  'KeyD',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'Space',
]
window.addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey || settings.active) return
  const k = e.code
  if (e.repeat) {
    if (controls.includes(k) || k === 'Enter') e.preventDefault()
    return
  }
  if (k === 'KeyM') return $('sound').click()
  if (k === 'Escape') {
    if (modal === 'over') return showHome()
    if (modal) return $('back').click()
    if (!home) panel('pause')
    return
  }
  if (k === 'KeyH' && (!modal || modal === 'help'))
    return panel(modal ? '' : 'help')
  if (modal) return
  if (
    (k === 'Enter' || (home && k === 'Space')) &&
    document.activeElement.tagName === 'BUTTON'
  )
    return
  if (home) {
    if (k === 'Enter' || k === 'Space') {
      e.preventDefault()
      $('start').click()
    }
    return
  }
  if (k === 'KeyV') {
    settings.compare()
    return
  }
  if (k === 'KeyF' && !$('voice').hidden) return $('voice').click()
  if (!controls.includes(k) && k !== 'Enter') return
  e.preventDefault()
  keys.add(k)
  unlock()
  const wasReady = g.mode === 'ready'
  start()
  if (k === 'Space' && !wasReady) interact(g)
})
window.addEventListener('keyup', (e) => keys.delete(e.code))
window.addEventListener('blur', () => {
  release()
  track.stop()
  if (stopVoice.requesting()) return
  stopVoice()
  if (!home && g.mode === 'play' && !modal && !settings.active) panel('pause')
})
window.addEventListener('pagehide', () => {
  stopVoice()
  track.stop()
})
const pressed = (a, b) => +(keys.has(a) || keys.has(b))
function launch() {
  const draw = setup(wardrobe)
  $('snapshot').onclick = () =>
    wardrobe.photograph(() =>
      draw(g, clock, 0.2, null, settings.tilt, 'avatar'),
    )
  $('souvenir').onclick = async () => {
    const button = $('souvenir')
    button.disabled = true
    try {
      const photo = draw(g, clock, 0.2, null, settings.tilt, 'photo')
      button.textContent = await postcard(g, photo, window.__TAURI__?.core)
    } catch {
      button.textContent = '保存失败，点此重试'
    } finally {
      button.disabled = false
    }
  }
  let last = performance.now()
  function frame(now) {
    const elapsed = Math.max(0, Math.min(0.5, (now - last) / 1000))
    last = now
    const mic = listening()
    track.settings(!sound || !$('talk').checked, mic)
    const speaker = track.speaking()
    for (const b of g.bears) {
      b.jaw = !speaker ? null : speaker.id === b.id ? speaker.jaw : 0
      b.spoken = speaker?.id === b.id ? speaker.text : ''
    }
    music(
      sound,
      $('music').checked,
      mic,
      modal === 'wardrobe'
        ? wardrobe.night || wardrobe.christmas
        : home
          ? wardrobe.festiveShop || book.total === 18
          : g.level.night,
      track.busy,
    )
    if (settings.active) {
      settings.preview(elapsed, speaker)
      previewVoice(speaker)
    } else if (modal === 'wardrobe') {
      clock += elapsed
      const dialogue = $('mirrorVoice')
      dialogue.hidden = !speaker
      if (speaker) {
        dialogue.classList.toggle('brown', speaker.id === 'bubu')
        label(dialogue, g[speaker.id].name + '　' + speaker.text)
      }
      wardrobe.happy = Math.max(0, wardrobe.happy - elapsed)
      draw(g, clock, elapsed, null, settings.tilt, 'wardrobe')
    } else if (home || modal === 'over') {
      clock += elapsed
      if (home && !modal) {
        for (const b of g.bears) {
          if (b.greeting > 0) b.greeting = Math.max(0, b.greeting - elapsed)
          const bubble = $('meet-' + b.id)
          const line =
            b.spoken ||
            (invite && b.id === 'yier' && clock > 1.5 && clock < 5.9
              ? '戳戳我呀 ♪'
              : '')
          if (bubble.hidden === !!line) bubble.hidden = !line
          if (line) label(bubble, line)
        }
      }
      draw(
        g,
        clock,
        elapsed,
        null,
        settings.tilt,
        home ? (book.total === 18 ? 'festival' : 'home') : 'over',
      )
    } else if (!modal && !stopVoice.requesting()) {
      clock += elapsed
      const x = pressed('KeyD', 'ArrowRight') - pressed('KeyA', 'ArrowLeft')
      const z = pressed('KeyS', 'ArrowDown') - pressed('KeyW', 'ArrowUp')
      const poses = advance(elapsed, x, z)
      const target = nearest(g)
      if (!g.learning) talk.update(g, now - lastHeard < 1150, mic)
      const step = hud(elapsed, target)
      draw(g, clock, elapsed, target, settings.tilt, false, poses, step)
      if (g.mode === 'over') finish()
    }
    requestAnimationFrame(frame)
  }
  requestAnimationFrame(frame)
  if (window.requestIdleCallback)
    window.requestIdleCallback(() => track.prepare(), { timeout: 800 })
  else setTimeout(() => track.prepare(), 120)
}
showHome()
try {
  launch()
} catch (error) {
  $('welcomeTip').hidden = false
  throw error
}
