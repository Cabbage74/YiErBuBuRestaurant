import {
  allLevels,
  levels,
  classic,
  names,
  objective,
  contribution,
} from './levels.js'
export function soup(id) {
  const tomato = id === 't' || id === 'x'
  return `<svg viewBox="0 0 80 72" stroke="#593121" stroke-width="3" stroke-linejoin="round">
 <ellipse fill="#c7a67d" stroke="none" cx="41" cy="59" rx="31" ry="7"/>
 <path d="M6 33 Q10 64 40 64 T74 33" fill="#8acbd3"/>
 <path d="M10 35 Q15 57 40 57 T70 35" fill="#fff" stroke="none"/>
 <ellipse cx="40" cy="32" rx="34" ry="16" fill="#fff9e7"/>
 <ellipse cx="40" cy="34" rx="29" ry="12" stroke="none" fill="${id === 'p' ? '#ffb21e' : tomato ? '#ff502b' : '#dc9041'}"/>
 <path d="M20 35 q12 -5 22 1 t17 -1" fill="none" stroke="#ffdf98" stroke-linecap="round"/>
 ${id === 'p' ? '<ellipse fill="#ff9506" cx="40" cy="21" rx="21" ry="14"/><ellipse fill="#ffbf17" cx="40" cy="21" rx="10" ry="14"/><path d="M39 9L41 2L46 3L43 9Z" fill="#3b8e51"/>' : tomato ? '<circle cx="39" cy="23" r="15" fill="#f43929"/><path d="M33 12L26 5L38 8L45 3L44 10L52 15L40 14L35 19Z" fill="#6cb943" stroke-width="2"/><circle cx="33" cy="22" r="3" fill="#ffb889" stroke="none"/>' : '<path fill="#fff0c9" d="M35 19L29 34Q40 41 49 34L44 19Z"/><path fill="#b96837" d="M21 23C21 1 53 -2 58 22Q47 29 21 23Z"/><circle cx="33" cy="13" r="3.5" fill="#ffe2b0" stroke="none"/>'}
 ${id === 'x' ? '<path fill="#fff2ce" d="M51 23L45 37 Q52 43 62 37 L58 24Z"/><path stroke-width="2.7" fill="#ba6d38" d="M40 26C42 9 64 7 68 25Q55 31 40 26Z"/><circle cx="52" cy="20" r="2.3" fill="white" stroke="none"/>' : ''}
 </svg>`
}
// Small enamel badges on the first recipe page. Their colours match the
// produce, pans and awning in the actual room.
export function recipe(kind, team) {
  const icons = [
    kind === 't'
      ? '<ellipse fill="#fa5334" cx="16" cy="18" rx="12" ry="11"/><path fill="#84b94a" d="M12 8 7 4l8 1 5-3-1 5 6 3-8 1-4 4 1-5-6 1z"/><circle fill="#ffb581" stroke="none" cx="10" cy="16" r="2.5"/>'
      : '<path fill="#fff6d9" d="m13 14-4 12q7 5 14 0l-4-12"/><path fill="#bd693b" d="M3 18C3 0 28-2 29 18Q15 23 3 18Z"/><circle fill="#ffdfaa" stroke="none" cx="12" cy="11" r="3"/>',
    '<rect x="2" y="20" width="28" height="8" rx="2" fill="#eda353"/><path fill="#f5ffff" d="M4 18 18 7l5 6q-7 9-19 5"/><path fill="#5b9288" d="m17 7 9-5q5 2 2 5l-7 5Z"/>',
    '<path fill="none" d="M11 8Q8 7 11 3M18 8Q15 6 19 2M3 20H1v-4h5m23 4h2v-4h-5"/><path fill="#ec5930" d="M5 14h22v11q0 5-22 1z"/><ellipse fill="#ffedb5" cx="16" cy="14" rx="12" ry="3.7"/><path stroke="#ffc250" d="M8 22h16"/>',
    '<path fill="#b0dfdf" d="M3 17q1 12 13 12t13-12"/><ellipse fill="#fff6d7" cx="16" cy="17" rx="13" ry="5"/><ellipse fill="#f89937" stroke="none" cx="16" cy="18" rx="10" ry="2.6"/><path fill="#fffcf0" d="M9 10q6 1 10-2l7-6q4-1 3 3l-9 7q-6 7-11-2Z"/>',
    '<path fill="#ffce77" d="M4 22h24v6H4ZM6 13h3v9H6zm17 0h3v9h-3z"/><path fill="#fff9e0" d="M3 13 6 4h20l3 9q-2 5-7 1-3 5-6 0-4 5-7 0-4 4-6-1Z"/><path fill="#f45334" stroke="none" d="M4 13l3-8h5l-2 8q-3 4-6 0M16 5v8q3 4 6 0l-1-8Z"/>',
  ]
  return (
    team
      ? [
          team.prep + '拿菜',
          team.prep + '切菜',
          team.cook + '下锅',
          '你盛汤',
          '你送餐',
        ]
      : ['拿' + names[kind], '切菜', '下锅煮', '盛汤', '送餐']
  )
    .map(
      (label, i) =>
        '<li><i>' +
        (i + 1) +
        '</i><svg aria-hidden="true" viewBox="0 0 32 32" stroke="#63371e" stroke-width="2" stroke-linejoin="round" stroke-linecap="round">' +
        icons[i] +
        '</svg>' +
        label +
        '</li>',
    )
    .join('')
}
export const star = '<img src="assets/icons/star.svg" alt="">'
export function stars(n) {
  return (
    '<span class="stars" aria-label="' +
    n +
    ' 星">' +
    [1, 2, 3]
      .map(
        (i) => '<i class="' + (i > n ? 'empty' : 'lit') + '">' + star + '</i>',
      )
      .join('') +
    '</span>'
  )
}
export const clockText = (seconds) =>
  String(Math.floor(seconds / 60)).padStart(2, '0') +
  ':' +
  String(Math.ceil(seconds) % 60).padStart(2, '0')
export function levelLabel(level) {
  return level === classic
    ? '自由营业'
    : '0' + (levels.indexOf(level) + 1) + '  ' + level.name
}
function port(i) {
  const sky = [
    '#94eee9',
    '#ffcf76',
    '#ffdaf0',
    '#ffae75',
    '#9188db',
    '#4958a1',
  ][i]
  const tree =
    '<path fill="#bc733b" d="M32 50Q43 33 37 14L44 13Q51 31 41 50Z"/><path fill="#6bc947" d="M39 15Q22 0 9 21Q23 16 31 20Q18 21 18 37Q29 27 40 22Q56 23 60 36Q66 22 51 18Q63 14 70 20Q60 1 45 13Q42 1 30 3Z"/>'
  const scene = [
    tree,
    '<path d="M42 18l4-10" stroke="#5c7c24" stroke-width="5"/><ellipse cx="41" cy="31" rx="27" ry="19" fill="#ff9b20"/><ellipse cx="41" cy="31" rx="13" ry="19" fill="#ffc62b"/>',
    '<path d="M45 51L41 20M41 38l-15-6 15 14 14-20" stroke="#82472c" stroke-width="6"/><g fill="#ff8cb5"><circle cx="40" cy="17" r="15"/><circle cx="26" cy="26" r="13"/><circle cx="55" cy="24" r="13"/></g>',
    '<circle cx="41" cy="21" r="15" fill="#ffef90"/><path d="M36 8V36H13Z" fill="#fff"/><path d="M39 16V36H60Z" fill="#ff624a"/><path d="M10 39L69 39L60 49H21Z" fill="#a25832"/>',
    '<path d="M10 16Q40 6 71 16" fill="none"/><g fill="#ff7045"><ellipse cx="26" cy="26" rx="10" ry="14"/><ellipse cx="54" cy="26" rx="10" ry="14"/></g><path d="M26 40v7m28-7v7" stroke="#ffc451" stroke-width="4"/>',
    '<path d="M40 3L48 18L65 20L53 33L55 50L40 42L25 50L27 33L15 20L32 18Z" fill="#ffd454"/><path d="M9 10h6m-3-3v6m49 22h9m-5-5v10" stroke="#fff"/>',
  ][i]
  return `<svg class="islet" viewBox="0 0 80 64" stroke="#613925" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><ellipse cx="40" cy="34" rx="38" ry="29" fill="${sky}" stroke="none"/><ellipse cx="40" cy="50" rx="36" ry="11" fill="#5fcfd8"/><ellipse cx="40" cy="47" rx="30" ry="9" fill="#ffe29b"/>${scene}</svg>`
}
function chart(unlocked) {
  const legs = [
    'M126 77Q217 142 272 85T400 76',
    'M400 76Q466 97 515 64T674 82',
    'M674 82C818 113 806 237 674 248',
    'M674 248C573 184 538 312 400 248',
    'M400 248C307 192 255 298 126 248',
  ]
  const wave =
    '<path d="M-18 0Q-9 8 0 0Q9 8 18 0" fill="none" stroke="white" stroke-width="3.5" stroke-linecap="round"/>'
  return `<svg class="sea-chart" viewBox="0 0 800 352" preserveAspectRatio="none" aria-hidden="true">
  <defs>
   <linearGradient id="tide" x2="0" y2="1"><stop stop-color="#6bd6da"/><stop offset=".58" stop-color="#8ce4d0"/><stop offset="1" stop-color="#59c5cc"/></linearGradient>
   <pattern id="waves" width="108" height="80" patternUnits="userSpaceOnUse"><g opacity=".45" transform="translate(21,17) scale(.64)">${wave}</g><g opacity=".35" transform="translate(75,54)">${wave}</g></pattern>
  </defs>
  <path d="M0 0H800V352H0Z" fill="url(#tide)"/>
  <path d="M0 0H800V352H0Z" fill="url(#waves)"/>
  <path fill="#fff4a5" opacity=".27" d="M0 0H181Q178 20 100 19T0 190ZM800 352H579Q610 337 692 329T800 202Z"/>
  <path d="M0 0H61Q52 15 35 21T0 101ZM800 352H732Q742 330 768 326T800 292Z" fill="#ffde8b" stroke="#ffefc5" stroke-width="8"/>
  ${legs.map((d, i) => '<path d="' + d + '" stroke="' + (i < unlocked ? '#0e756d' : '#faffed') + '" fill="none" stroke-dasharray="7 11" stroke-width="5.5" stroke-linecap="round"/>').join('')}
  <g transform="translate(258 193) rotate(-12)" stroke="#64462d" stroke-width="2.4" stroke-linejoin="round">
    <path d="M-27 5H27L18 16H-18Z" fill="#ff9a4f"/><path fill="#fff4c5" d="M-21 0L1 -25V0Z"/><path fill="#ff6951" d="M6 -19L22 0H6Z"/>
    <g transform="translate(0,20)">${wave}</g>
  </g>
  <g transform="translate(530 171) rotate(15)" stroke="#247e83" stroke-width="2.9" fill="none" opacity=".87">
   <circle r="23"/><path d="M0-35V35M-35 0H35"/><path d="M0 -31L7 0L0 31L-7 0Z" fill="#fff9d6" stroke-linejoin="round"/>
   <path d="M0 -31L7 0H-7Z" fill="#f36446"/>
  </g>
  ${[
    [66, 190],
    [31, 154],
    [742, 24],
    [318, 166],
    [187, 57],
    [738, 308],
  ]
    .map(
      ([x, y]) =>
        '<path d="M0-10Q0 0 7 0Q0 0 0 10Q0 0-7 0Q0 0 0-10Z" transform="translate(' +
        x +
        ' ' +
        y +
        ')" fill="#fffddc" stroke="#fffddc" stroke-width="2"/>',
    )
    .join('')}
  </svg>`
}
export function route(book) {
  return (
    '<div class="route">' +
    chart(book.next) +
    levels
      .map((l, i) => {
        const r = book.best[i]
        const locked = i > book.next
        const tip =
          levelLabel(l) +
          ' · ' +
          (locked ? '上一关达到一星解锁' : l.time + ' 秒，' + objective(l).text)
        const current = i === book.next && book.total !== 18
        return `<button class="port ${current ? 'next' : ''}" data-level="${i}" style="--port:${l.color};--col:${i < 3 ? i + 1 : 6 - i};--row:${i < 3 ? 1 : 2}" title="${tip}" ${locked ? 'disabled' : ''}>
      ${port(i)}
      <strong><small>0${i + 1}</small> ${l.name}</strong>
      <div>${locked ? '<svg class="lock" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><rect x="4" y="10" width="16" height="12" rx="3"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg> 待解锁' : stars(r.stars) + (r.score ? r.score + ' 分' : l.time + ' 秒')}</div>
    </button>`
      })
      .join('') +
    '</div><p class="note">' +
    (book.total === 18 ? '航线圆满，星海已点亮！' : '每关一星就能继续航行') +
    '　·　' +
    book.total +
    ' / 18 颗星</p>'
  )
}
export function goals(level, g) {
  if (level === classic) return '<p>' + level.story + '</p>'
  const { text } = objective(level)
  const crew = g
    ? Object.entries(g.contributed)
        .filter(([, v]) => !v)
        .map(([k]) => g[k].name || '你')
        .join('、')
    : ''
  return `<div class="goals"><div>${stars(1)}${text}</div><div>${stars(2)}完成目标，共送 ${level.stars[1]} 碗</div><div>${stars(3)}共送 ${level.stars[2]} 碗，三人都参与</div></div>
  <small>${g ? (crew ? '还差' + crew + '参与。' : '三人都参与了！') : ''}切菜、下锅或送餐都算参与。</small>`
}
export function result(g, book, record) {
  const { level } = g
  const { stars: n, condition, done, trio } = objective(level, g)
  const missing =
    g.served < level.stars?.[0]
      ? '再送 ' + (level.stars[0] - g.served) + ' 碗就能达标'
      : !done
        ? condition
        : ''
  const note =
    level === classic
      ? '自由营业'
      : !n
        ? missing + ' · ' + level.tip
        : n === 2 && g.served >= level.stars[2] && !trio
          ? '下次三人各切菜、下锅或送餐一次，就有第三颗星！'
          : n === 3
            ? '三个人，一条心。今天三颗星都到手啦！'
            : n === 2
              ? '离三星还差 ' +
                (level.stars[2] - g.served) +
                ' 碗，记得三个人都参与哦。'
              : '下次试试 ' + level.stars[1] + ' 碗，拿下第二颗星。'
  const best = book.best[allLevels.indexOf(level)]
  return `<div class="awards">${level.stars ? stars(n) : ''}</div>
    <div class="total">${g.score} <small>分</small>${record.improved ? '<em>新纪录！</em>' : ''}</div>
    <div class="bill"><div><span>出餐 ${g.served} 碗</span>${g.level.stars ? '<span>接力 ' + g.passes + ' 碗</span><span>加急 ' + g.expressCount + ' 单</span>' : ''}<span>${level.stars ? '最高 ' + g.bestCombo + ' 连送' : '最佳 ' + best.score + ' 分'}</span></div>
      <div>${[...level.menu].map((k) => '<span>' + names[k] + ' × ' + g.counts[k] + '</span>').join('')}</div>
      <div>${['yier', 'player', 'bubu'].map((k) => '<span>' + contribution(g, k) + '</span>').join('')}</div></div>
    <p class="note">${note}</p>${record.stored ? '' : '<small>存储不可用，记录仅本次有效</small>'}`
}
export function guide(g, voice) {
  const side = g.level.mirror ? '右' : '左'
  const goal = g.level === levels[0] ? '第一关送两碗汤就过关。' : ''
  return `<p>${goal}<kbd>WASD</kbd> 移动，靠近工位按 <kbd>空格</kbd>。</p>
    <div class="recipe"><span>① ${side}边拿菜</span><span>② 中间切菜</span><span>③ ${side === '左' ? '右' : '左'}边下锅</span><span>④ 盛汤</span><span>⑤ 上方送餐</span></div>
    <p>切菜按一次空格就好，切好自动拿起。下锅后煮 5 秒，空手去盛汤，送到条纹棚。</p>
    <p>小熊会看着订单帮忙。试试一二切菜，你下锅，布布送餐。${g.level.stars ? '一碗汤三个人接力，多拿 80 分！' : ''}</p>
    ${voice ? '<p><b>语音指挥两只熊</b>　按 <kbd>F</kbd> 开麦，说「一二切菜，布布煮汤」，你来盛汤、送餐。也可以先喊「布布」，听到回应再说「你去干活」。想让它原地等你，说「布布不准动」，再说「布布继续」。按 F 关麦，暂停或离开窗口也会关麦。</p>' : ''}`
}
