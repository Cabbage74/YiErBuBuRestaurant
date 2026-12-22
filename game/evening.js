import { starlight } from './starlight.js'

const $ = (id) => document.getElementById(id)
const topics = [
  [
    'yier',
    '讲一个和今晚的星星有关、结尾意想不到的小故事吧。',
    '有颗星星掉进茶杯，喊着想回家。我吹了口气，它就跟着热气飞上天了。',
  ],
  [
    'bubu',
    '你小时候在海边遇到过什么好玩的事？',
    '我给小螃蟹画了一条直线。它偏要横着走，还让我给它鼓掌。',
  ],
  [
    'yier',
    '想象一下，一百年后的星灯湾是什么样子？',
    '船都能飞啦。只有我们的小茶桌，还在老地方等你。',
  ],
  [
    'bubu',
    '要是月亮今晚来做客，你会准备什么礼物？',
    '我会把那块缺了角的饼干送给它。它一定以为照到了镜子。',
  ],
]
export function evening({ crew, play, unlock, closeMic, openHome }) {
  let game,
    jam,
    number = 0
  const notes = [...document.querySelectorAll('[data-note]')]
  function refresh() {
    const { phase, step, error, round, flash, note } = game.bay
    const active = phase !== 'rest'
    $('chimes').hidden = !active
    $('teaMenu').hidden = active
    if (!active) return
    const tip =
      phase === 'watch'
        ? '听两只熊弹一遍'
        : phase === 'done'
          ? '合上啦！'
          : error
            ? '差一点，试试亮起的音'
            : '轮到你了'
    const guide = phase === 'echo' && error > 0
    const text =
      '第 ' +
      (round + 1) +
      ' 段　·　' +
      tip +
      '　' +
      '●'.repeat(step) +
      '○'.repeat(jam.bar.length - step)
    if ($('rhythm').textContent !== text) $('rhythm').textContent = text
    for (const [i, button] of notes.entries()) {
      button.classList.toggle(
        'lit',
        guide ? jam.bar[step] === i : flash > 0 && note === i,
      )
      button.classList.toggle('wrong', guide && note === i)
    }
  }
  function enter(g) {
    game = g
    jam = starlight(g, play, () => {
      crew.prompt(
        'bubu',
        '刚才我们三个人弹完了一整首曲子，还一起放了盏灯，给这首曲子起个名字吧！',
        '叫它《三颗星星》吧！你，一二，还有我。',
      )
    })
    refresh()
    g.bay.meteor = 2.4
    crew.welcome()
  }
  function action(type, turn) {
    if (!game || !document.body.classList.contains('pier')) return
    unlock()
    crew.interrupt()
    if (type === 'music') jam.start()
    else if (type === 'meteor') {
      jam.end()
      game.bay.meteor = 2.4
      crew.prompt(
        turn?.id || 'yier',
        '一颗流星刚刚飞过去了。你觉得它落到哪里了？',
        '说不定藏在海螺里，等潮水送它回家呢。',
      )
    } else if (type === 'lantern') {
      jam.end()
      if (jam.launch()) {
        const id = turn?.id || (game.bay.lit % 2 ? 'bubu' : 'yier')
        if (turn?.wish)
          crew.prompt(
            id,
            '我们一起点亮了星灯。我的愿望是“' +
              turn.wish +
              '”，送我一句祝福吧。',
            '愿你心里的小愿望，跟这盏灯一起亮起来。',
          )
        else
          crew.prompt(
            id,
            '我们刚放飞一盏星灯。你许了什么小小的愿望？说一句就好。',
            '希望下次抬头的时候，我们三个还在一起。',
          )
      }
    }
    refresh()
  }
  function story() {
    unlock()
    const [id, question, line] = topics[number++ % topics.length]
    game[id].greeting = 1.2
    crew.prompt(id, question, line)
  }
  for (const b of document.querySelectorAll('[data-tea]'))
    b.onclick = () => {
      if (game.bay.phase !== 'rest') return
      unlock()
      const id = b.dataset.tea
      game[id].greeting = 1.4
      if (id === 'yier')
        crew.prompt(
          id,
          '一二，告诉我一个只有你注意到的小细节吧。',
          '第三个茶杯的把手正对着你。好拿吧？',
        )
      else
        crew.prompt(
          id,
          '布布，要是你和一二明天放假，你们想去哪里玩？',
          '去沙滩捡贝壳，带回来给你的杯子铺个小垫子。',
          true,
          '那我来挑最好看的那一枚！',
        )
    }
  function notebook() {
    const book = $('journal')
    closeMic()
    crew.pause()
    function fill() {
      $('recap').textContent =
        crew.lastShift || '还没一起出过餐呢，明天开店见！'
      for (const actor of game.bears) {
        const { id } = actor
        const notes = crew.memory.books[id].notes
        const list = $(id + 'Notes')
        list.replaceChildren()
        if (!notes.length) {
          const empty = document.createElement('li')
          empty.textContent = '还没有小秘密'
          list.append(empty)
        }
        notes.forEach((line, i) => {
          const item = document.createElement('li')
          const forget = document.createElement('button')
          forget.textContent = '忘掉'
          forget.setAttribute(
            'aria-label',
            '让' + actor.name + '忘掉第' + (i + 1) + '条',
          )
          forget.onclick = () => {
            const durable = crew.remove(id, i)
            fill()
            if (!durable)
              $('recap').textContent =
                '本机存储暂不可用，本次移除可能不会保存。'
          }
          item.append(document.createTextNode(line), forget)
          list.append(item)
        })
      }
    }
    fill()
    book.showModal()
  }
  $('closeBook').onclick = () => $('journal').close()
  $('journal').onclose = () => {
    if (document.hasFocus()) crew.pause(false)
  }
  $('pierExit').onclick = openHome
  $('diary').onclick = notebook
  $('story').onclick = story
  $('wish').onclick = () => action('lantern')
  $('musicGame').onclick = () => action('music')
  $('again').onclick = () => {
    jam.replay()
    refresh()
  }
  $('quitMusic').onclick = () => {
    jam.end()
    refresh()
  }
  notes.forEach(
    (button, i) =>
      (button.onclick = () => {
        jam.key(i)
        refresh()
      }),
  )
  function key(k) {
    if (k === 'Escape') {
      if (game.bay.phase !== 'rest') $('quitMusic').click()
      else openHome()
    } else if (k === 'KeyR' && game.bay.phase !== 'rest') $('again').click()
    else if (game.bay.phase === 'echo') {
      const i = ['KeyA', 'KeyS', 'KeyD'].indexOf(k)
      if (i >= 0) notes[i].click()
    }
  }
  function update(dt, heard) {
    jam.tick(dt)
    const active = game.bay.phase !== 'rest'
    if (active || !$('chimes').hidden) refresh()
    crew.tick(game, heard || active)
  }
  return { enter, key, action, update }
}
