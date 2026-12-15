import { newGame, nearest, tick, interact, action, names } from './logic.js'
import { setupVoice } from './voice.js'
import { setup } from './view.js'
import { setupSettings } from './settings.js'
const $ = (id) => document.getElementById(id)
const keys = new Set()
const settings = setupSettings()
$('settings').onclick = () => {
  keys.clear()
  stopVoice()
  settings.open()
}
let g = newGame(),
  sound = true,
  audio,
  toastTime = 0,
  modal = '',
  lastTicket = '',
  clock = 0
function notify(text, duration = 3) {
  $('toast').textContent = text
  toastTime = duration
}
let captionTimer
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
      reply ? 4500 : 3400,
    )
}
const stopVoice = setupVoice(
  window.__TAURI__?.core,
  $('voice'),
  notify,
  () => (!modal && !settings.active ? g : null),
  caption,
)
function play(notes) {
  if (!sound || !audio) return
  notes.forEach((note, i) => {
    const osc = audio.createOscillator(),
      v = audio.createGain(),
      start = audio.currentTime + i * 0.09
    osc.type = 'sine'
    osc.frequency.value = note
    osc.connect(v)
    v.connect(audio.destination)
    v.gain.setValueAtTime(0.065, start)
    v.gain.exponentialRampToValueAtTime(0.0001, start + 0.21)
    osc.start(start)
    osc.stop(start + 0.22)
  })
}
function unlock() {
  if (!audio && window.AudioContext) audio = new AudioContext()
  if (audio?.state === 'suspended') audio.resume()
}
function soup(id) {
  const tomato = id === 't'
  return `<svg viewBox="0 0 80 72" stroke="#593121" stroke-width="3" stroke-linejoin="round">
 <ellipse fill="#c7a67d" stroke="none" cx="41" cy="59" rx="31" ry="7"/>
 <path d="M6 33 Q10 64 40 64 T74 33" fill="#8acbd3"/>
 <path d="M10 35 Q15 57 40 57 T70 35" fill="#fff" stroke="none"/>
 <ellipse cx="40" cy="32" rx="34" ry="16" fill="#fff9e7"/>
 <ellipse cx="40" cy="34" rx="29" ry="12" stroke="none" fill="${tomato ? '#ff502b' : '#dc9041'}"/>
 <path d="M20 35 q12 -5 22 1 t17 -1" fill="none" stroke="#ffdf98" stroke-linecap="round"/>
 ${tomato ? '<circle cx="39" cy="23" r="15" fill="#f43929"/><path d="M33 12L26 5L38 8L45 3L44 10L52 15L40 14L35 19Z" fill="#6cb943" stroke-width="2"/><circle cx="33" cy="22" r="3" fill="#ffb889" stroke="none"/>' : '<path fill="#fff0c9" d="M35 19L29 34Q40 41 49 34L44 19Z"/><path fill="#b96837" d="M21 23C21 1 53 -2 58 22Q47 29 21 23Z"/><circle cx="33" cy="13" r="3.5" fill="#ffe2b0" stroke="none"/>'}
 </svg>`
}
function hint() {
  const h = g.player.hand
  if (g.mode === 'ready') return '移动开始营业'
  if (g.player.cutting) return '正在切菜，切好后自动拿起'
  if (h.length === 1) return names[h] + ' → 中间砧板切菜'
  if (h.startsWith('c')) return names[h] + ' → 右侧空锅'
  if (h.startsWith('s')) return names[h] + ' → 上方出餐口'
  const pots = [g.stations.pot1, g.stations.pot2]
  const busy = g.bears
    .map((b) => {
      if (b.hand.startsWith('s')) return b.name + '送' + names[b.hand]
      const job = b.job
      if (!job || job.auto) return ''
      const task = {
        prep: '切',
        fetch: '拿',
        hold: '拿着',
        cook: '煮',
        meal: '做',
        deliver: '送',
        discard: '丢弃',
      }[job.type]
      return b.name + task + (names[job.kind] || '')
    })
    .filter(Boolean)
  if (busy.length) return busy.join(' · ')
  if (pots.some((p) => p.item && !p.timer)) return '右侧盛汤 → 上方出餐'
  if (pots.every((p) => p.item)) return '正在煮汤，稍等片刻'
  for (const s of [g.stations.board1, g.stations.board2]) {
    if (s.item && !s.chef)
      return (
        (s.id === 'board1' ? '左' : '右') +
        '砧板有' +
        names[s.item] +
        '，可以直接拿'
      )
  }
  return '左边拿菜 → 中间切菜 → 右边煮汤'
}
function celebrate() {
  for (let n = 0; n < 18; n++) {
    const el = document.createElement('i')
    el.className = 'confetti'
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
function hud(dt, s) {
  const n = Math.ceil(g.left)
  $('timer').textContent =
    '0' + Math.floor(n / 60) + ':' + String(n % 60).padStart(2, '0')
  $('time').classList.toggle('low', n <= 20)
  $('score').textContent = g.score
  const ticket = g.orders.join('') + g.age.map((a) => Number(a < 36)).join('')
  if (ticket !== lastTicket) {
    $('orders').innerHTML = g.orders
      .map(
        (k, i) =>
          `<div class="ticket">${soup(k)}<div>${names['s' + k]}<div class="price"><img src="assets/icons/star.svg" alt="">+${g.age[i] < 36 ? 120 : 100}</div></div></div>`,
      )
      .join('')
    lastTicket = ticket
  }
  $('guide').textContent = hint()
  $('action').lastElementChild.textContent = action(g, s) || '互动'
  toastTime -= dt
  for (const [event, text] of g.events) {
    if (event === 'serve') celebrate()
    play(
      {
        pick: [495],
        serve: [523, 659, 784, 1046],
        ding: [932, 1175],
        cut: [380, 440],
        tap: [234],
        hint: [264],
      }[event],
    )
    if (text) notify(text, 1.62)
  }
  g.events.length = 0
  $('toast').hidden = toastTime <= 0
}
function panel(kind) {
  keys.clear()
  modal = kind
  $('modal').hidden = !kind
  if (kind) stopVoice()
  if (!kind) {
    $('resume').blur()
    return
  }
  document.querySelector('h1').textContent = {
    help: '今天做什么？',
    pause: '营业暂停',
    over: '打烊啦！',
  }[kind]
  $('detail').innerHTML =
    kind === 'help'
      ? '<p>用 WASD 或方向键移动，按住 Shift 加速。靠近亮起的工作台，按一次空格操作。点击齿轮调整抬头角度，V 键快速对比。</p><p>① 左边拿番茄或蘑菇，在中间空砧板按一次空格，切菜 1.6 秒后自动拿起。<br>② 右侧下锅，5 秒后空手盛汤。<br>③ 送到上方条纹棚。每碗 100 分，新订单前 36 秒额外加 20 分。</p><p>一二和布布都能取菜、切菜、煮汤和送餐。熟汤放了 6 秒，空闲队友会帮忙送。拿错了可以去右下角丢弃。</p>' +
        ($('voice').hidden
          ? ''
          : '<p><strong>语音指挥</strong>　点「开启语音」，等到「正在听」。试试「布布，切蘑菇」「一二，煮番茄汤」「一二，送上面那锅」。说「布布，做碗蘑菇汤」会一直做到送餐。仅本机识别，暂停、切走或设置时关麦。</p>')
      : kind === 'pause'
        ? '已交付 ' + g.served + ' 碗汤 · ' + g.score + ' 分'
        : '本局送出 ' + g.served + ' 碗汤，收获 ' + g.score + ' 分！'
  $('reset').hidden = kind === 'over'
  $('resume').textContent =
    kind === 'over' ? '再来一局' : g.mode === 'ready' ? '返回厨房' : '继续游戏'
  $('resume').focus({ preventScroll: true })
}
function reset() {
  g = newGame()
  toastTime = 0
  panel('')
}
$('resume').onclick = () => (modal === 'over' ? reset() : panel(''))
$('reset').onclick = reset
$('pause').onclick = () => panel('pause')
$('help').onclick = () => panel('help')
$('sound').onclick = () => {
  unlock()
  sound = !sound
  $('sound').firstElementChild.src = sound
    ? 'assets/icons/volume-2.svg'
    : 'assets/icons/volume-x.svg'
  $('sound').title = sound ? '关闭音效 (M)' : '开启音效 (M)'
  $('sound').blur()
  play([660])
}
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
  if (e.metaKey || e.ctrlKey || e.altKey) return
  if (settings.active) return
  const k = e.code
  if (k === 'Escape' && !e.repeat && g.mode !== 'over') {
    panel(modal ? '' : 'pause')
    return
  }
  if (k === 'KeyH' && !e.repeat && g.mode !== 'over') {
    panel(modal ? '' : 'help')
    return
  }
  if (k === 'KeyM' && !e.repeat) {
    $('sound').click()
    return
  }
  if (modal) return
  if (k === 'KeyV') {
    if (!e.repeat) settings.compare()
    return
  }
  if (!controls.includes(k) && !k.startsWith('Shift')) return
  e.preventDefault()
  if (e.repeat) return
  keys.add(k)
  if (k.startsWith('Shift')) return
  unlock()
  if (g.mode === 'ready') {
    g.mode = 'play'
    play([523, 784])
  }
  if (k === 'Space') interact(g)
})
window.addEventListener('keyup', (e) => keys.delete(e.code))
window.addEventListener('blur', () => {
  keys.clear()
  stopVoice()
  if (g.mode === 'play' && !modal && !settings.active) panel('pause')
})
window.addEventListener('pagehide', stopVoice)
const pressed = (a, b) => +(keys.has(a) || keys.has(b))
const draw = setup()
let last = performance.now()
function frame(now) {
  let elapsed = Math.min(0.5, (now - last) / 1000)
  last = now
  if (settings.active) settings.preview(elapsed)
  else if (!modal) {
    clock += elapsed
    const x = pressed('KeyD', 'ArrowRight') - pressed('KeyA', 'ArrowLeft'),
      z = pressed('KeyS', 'ArrowDown') - pressed('KeyW', 'ArrowUp')
    for (let remain = elapsed; remain > 0; remain -= 1 / 60)
      tick(
        g,
        Math.min(remain, 1 / 60),
        x,
        z,
        pressed('ShiftLeft', 'ShiftRight'),
      )
    const target = nearest(g)
    hud(elapsed, target)
    draw(g, clock, elapsed, target, settings.tilt)
    if (g.mode === 'over') {
      play([784, 659, 523])
      panel('over')
    }
  }
  requestAnimationFrame(frame)
}
requestAnimationFrame(frame)
