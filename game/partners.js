// The simulation owns work. This conductor owns only the current conversation,
// so interrupting a voice never cancels a soup or a promised hand-off.
import { brigade } from './brigade.js'
import {
  chatPrompt,
  chatWords,
  hearTurn,
  notebooks,
  plainLine,
  questionFacts,
  shiftReceipt,
  localAnswer,
  eveningFacts,
  recallName,
  recallNote,
  resolveTurn,
} from './mind.js'
import { names } from './levels.js'
import { offerLine, statusOf } from './team.js'

const other = (id) => (id === 'yier' ? 'bubu' : 'yier')
function fallback(turn, state) {
  if (state.fact) return state.fact
  if (state.line) return state.line
  if (/故事|童话/.test(turn.text))
    return '一只小海鸥捡到一颗星星。它飞不动了，就把星星轻轻放回海里。'
  if (/累|难过|砸了|伤心|烦/.test(turn.text))
    return '辛苦啦。坐一会儿吧，我陪你。'
  if (/你好|早安|晚安|晚上好/.test(turn.text)) return '你来啦，给你留了个位置。'
  return '这句我还接不上呢。'
}

// One utterance at a time, with a bounded trail for each character. This has
// no dependency on the microphone and also serves the clickable pier topics.
export function partners({
  core,
  storage,
  track,
  view,
  voice = () => true,
  activity = () => {},
  now = () => performance.now(),
}) {
  const memory = notebooks(storage)
  let world,
    director,
    receipt,
    lastId = '',
    turnNumber = 0,
    playing = false
  let ready = false,
    warming,
    voices,
    paused = true,
    until = 0,
    next = 0,
    scene = 0,
    count = 0
  let seen = 0,
    waitForPair,
    nextCall = 0,
    lastCall = '',
    quiet = false
  const info = {
    llm: '',
    speech: false,
    enabled: false,
    live: false,
    ready: false,
  }
  let releasing
  const models = core
    ? core
        .invoke('local_models')
        .then((v) => {
          Object.assign(info, v)
          let saved
          try {
            saved = storage?.getItem('bay.dubbing')
          } catch {}
          info.enabled =
            info.speech &&
            (saved ? saved === 'on' : info.speechDefault !== false)
          view.status?.(info)
        })
        .catch(() => {})
    : Promise.resolve()
  function think({
    system,
    input,
    choices = [],
    background = false,
    history = [],
    preview,
  }) {
    return core.invoke('think', {
      system,
      input,
      choices,
      background,
      history,
      preview,
    })
  }
  function warmVoices() {
    if (!info.speech || !info.enabled || !voice() || voices) return
    const pending = (voices = Promise.resolve(releasing)
      .then(() => {
        if (pending === voices)
          return core.invoke('synthesize', {
            id: 'yier',
            text: '',
            audio: new core.Channel(),
          })
      })
      .then((ok) => {
        if (pending === voices) info.live = !!ok
      })
      .catch(() => {
        if (pending === voices) info.live = false
      })
      .finally(() => {
        if (pending === voices) {
          info.failed = !info.live
          view.status?.(info)
        }
      }))
  }
  async function voiceReady(timeout) {
    if (!info.enabled || !voice() || info.failed) return false
    warmVoices()
    const pending = voices
    let timer
    try {
      if (!info.live) {
        if (!timeout) await pending
        else
          await Promise.race([
            pending,
            new Promise((finish) => (timer = setTimeout(finish, timeout))),
          ])
      }
      return pending === voices && info.live && voice()
    } finally {
      clearTimeout(timer)
    }
  }
  function dubbing(enabled) {
    if (!info.speech || enabled === info.enabled) return
    info.enabled = enabled
    info.failed = false
    try {
      storage?.setItem('bay.dubbing', enabled ? 'on' : 'off')
    } catch {}
    if (enabled) warmVoices()
    else {
      interrupt()
      info.live = false
      voices = null
      releasing = core.invoke('unload_speech').catch(() => {})
    }
    view.status?.(info)
  }
  async function warm() {
    await models
    warmVoices()
    view.status?.(info)
    if (info.llm && !warming) {
      warming = think({ system: '', input: '' })
        .then((size) => {
          info.ready = ready = !!size
        })
        .catch(() => {
          info.llm = ''
        })
        .finally(() => view.status?.(info))
    }
    await warming
    if (ready && world && !world.atPier && !paused)
      world.planNext = director.step
    view.status?.(info)
  }
  function clear() {
    until = 0
    view.show(null)
  }
  function interrupt() {
    turnNumber++
    next = Math.max(next, now() + 10500)
    playing = false
    discardCalls()
    nextCall = now() + 3500
    clear()
    track.stop()
  }
  function pause(hold = true) {
    if (paused === hold) return
    paused = hold
    if (hold) {
      interrupt()
      director?.cancel()
      if (world) delete world.planNext
    } else if (world) {
      next = now() + (world.atPier ? 18000 : 12000)
      warm()
    }
  }
  function attach(g) {
    pause()
    world = g
    quiet = false
    lastCall = ''
    nextCall = 0
    discardCalls()
    scene++
    seen = count = 0
    director = brigade(think, report)
    for (const book of Object.values(memory.books)) book.decisions = []
    pause(false)
  }
  function finish(g) {
    receipt = shiftReceipt(g)
    pause()
  }
  function current(token) {
    return token === turnNumber && !paused && world?.mode !== 'over'
  }
  function display(id, text, thinking = false, heard = '') {
    view.show({ id, name: world[id].name, text, thinking, heard })
    until = thinking
      ? now() + 22000
      : now() + Math.min(18000, Math.max(3100, text.length * 216))
  }
  function pick(turn) {
    const called = turn.id || lastId || world.lastBear
    if (turn.both) return other(lastId || 'bubu')
    return called || (world.yier.paused ? 'bubu' : 'yier')
  }
  // Always paint text first. The first PCM block may still be in flight.
  async function speak(token, id, line, save = true, head) {
    if (!current(token) || !line) return
    const g = world
    const visibleSince = now()
    display(id, line)
    const actor = g[id]
    if (/抱抱|喜欢你|爱你|比心|陪你|想你|加油|辛苦|别怕/.test(line))
      actor.heartTime = 2.6
    if (/耶|太棒|嘿嘿|成功|好耶|好啦|哈哈/.test(line)) actor.cheer = 0.72
    if (save) memory.add(id, actor.name, line)
    // A first reply can just beat the voice warm-up. Give it a little of
    // the caption's reading time, without replaying a stale line later.
    if (!head && info.enabled && !info.live) await voiceReady(2400)
    if (!current(token)) return
    const spoken = head
      ? await head.playing
      : info.live &&
        voice() &&
        (await track.speak(core, id, line, {
          started() {
            if (current(token)) display(id, line)
          },
        }))
    if (!current(token)) return
    if (!spoken) {
      const reading = Math.min(6000, Math.max(1800, line.length * 140))
      await new Promise((resolve) =>
        setTimeout(resolve, Math.max(0, reading - (now() - visibleSince))),
      )
    }
    if (!current(token)) return
    until = Math.max(until, now() + 900)
    return true
  }
  // Only an open-ended reply can start before the final model result.
  // The two pieces share one audio timeline and one entry in memory.
  async function generate(turn, state, p) {
    let complete = false,
      line = ''
    if (turn.type === 'chat' && !state.task && info.live && voice()) {
      p.preview = new core.Channel()
      p.preview.onmessage = (raw) => {
        if (
          complete ||
          state.head ||
          !current(turn.token) ||
          !info.live ||
          !voice()
        )
          return
        const text = plainLine(raw)
        if (
          text.length < 7 ||
          text.length > 60 ||
          !/[。！？]$/.test(text) ||
          p.history?.some(
            ([role, s]) => role === 'assistant' && s.startsWith(text),
          )
        )
          return
        const head = (state.head = { text })
        const rest = new Promise((resolve) => (head.complete = resolve))
        display(turn.id, text + '…')
        head.playing = track.speak(core, turn.id, text, { continuation: rest })
      }
    }
    try {
      line = plainLine(await think(p))
    } catch (error) {
      if (!state.head) throw error
    } finally {
      complete = true
      if (state.head) {
        const { text } = state.head
        if (!line.startsWith(text)) line = text
        state.head.complete(
          current(turn.token) ? line.slice(text.length).trim() : '',
        )
      }
    }
    return line
  }
  async function answerText(turn, state) {
    if (turn.clarification) return '听明白了，你是在解释。手上的事我会照旧做。'
    if (state.fact && turn.type !== 'mixed') return state.fact
    const text = turn.words || turn.text
    const book = memory.books[turn.id]
    const exact =
      !state.task &&
      (recallName(book, turn) ||
        recallNote(book, turn) ||
        localAnswer(text) ||
        (world.atPier &&
          (eveningFacts(world.bay, text) || receipt?.answer(turn))))
    if (exact) return exact
    if (!state.task && !ready && info.llm && warming) await warming
    if (!current(turn.token)) return
    if (ready) {
      try {
        const p = chatPrompt(world, turn, book, state)
        let line = await generate(turn, state, p)
        if (
          line &&
          !state.head &&
          p.history?.some(
            ([role, text]) => role === 'assistant' && text === line,
          ) &&
          !/再说|重复|再讲/.test(turn.text)
        ) {
          line = plainLine(
            await think({ ...p, preview: undefined, history: [] }),
          )
        }
        if (line) return line
      } catch {}
    }
    return fallback(turn, turn.type === 'mixed' ? {} : state)
  }
  async function converse(turn, state = {}) {
    const { id, token } = turn
    if (!current(token)) return
    const g = world
    playing = true
    if (!state.task) display(id, '…', true, turn.heard)
    const direct = turn.type === 'save' || turn.type === 'forget'
    const friend = other(id)
    let line = direct
      ? memory.edit({ ...turn, id: turn.addressed })
      : turn.relay
        ? g[friend].name + '，' + turn.relay + '？'
        : await answerText(turn, state)
    if (!current(token)) return
    // The model responds to the feeling. A separate acknowledgement names
    // only work that is still assigned after generating the reply.
    if (turn.type === 'mixed') {
      if (!turn.topic && /汤|菜|喝下|做好|端来|出锅|上桌|送到/.test(line))
        line = '我在听呢。'
      const job = g[id].job
      const work =
        state.job && job === state.job && !g[id].paused
          ? '我来' + statusOf(g[id]) + '。'
          : state.auto && g[id].role === 'auto' && !g[id].paused
            ? '厨房交给我吧。'
            : state.refused
              ? state.refused + '。'
              : ''
      line = turn.topic ? work + line : line + work
    }
    if (!state.task) {
      lastId = id
      if (!direct && !turn.automatic)
        memory.add(id, '主厨', turn.words || turn.text)
    }
    if (!(await speak(token, id, line, !direct, state.head))) return
    const duet =
      turn.relay || state.duet || (turn.both && !direct && turn.type === 'chat')
    if (
      duet &&
      (turn.relay || (!g[friend].paused && (g.atPier || g.left > 7)))
    ) {
      const subject = state.task ? state.task : '主厨说：' + turn.text
      memory.add(friend, g[id].name, line)
      const second = {
        ...turn,
        id: friend,
        words: '',
        text:
          turn.relay ||
          '接住' + g[id].name + '刚说的那句话，补一句自己的看法。别重复。',
      }
      const task = turn.relay
        ? g[id].name + '替主厨提问。只说你自己的回答。'
        : subject + '。' + g[id].name + '刚说：“' + line + '”'
      const part = await answerText(second, {
        task,
        line: state.follow || '嗯，我也在。',
      })
      if (!current(token)) return
      if (part && part !== line) {
        memory.add(id, g[friend].name, part)
        await speak(token, friend, part)
      }
    }
    if (current(token)) {
      playing = false
      next = now() + (g.atPier ? 34000 : 16000)
    }
  }
  function begin(turn, state) {
    converse(turn, state).catch(() => {
      if (!current(turn.token)) return
      playing = false
      display(turn.id, '刚才走神了，你再说一次好吗？')
    })
  }
  function request(g, text, raw, microphone = false) {
    quiet = false
    interrupt()
    const token = turnNumber
    const turn = hearTurn(text, !!g.atPier, raw)
    // Show which accepted utterance led to the thinking indicator. It
    // belongs only to this view, not the next prompt or a saved note.
    if (microphone)
      turn.heard = text.length > 24 ? text.slice(0, 23) + '…' : text
    if (turn.type === 'chat') turn.words = chatWords(turn, raw)
    turn.token = token
    turn.addressed = turn.id
    turn.idle = scene
    return turn.type === 'check'
      ? resolveTurn(turn, ready ? think : null)
      : turn
  }
  function answer(g, turn, reply = '', lines = []) {
    if (turn.idle !== scene || !current(turn.token)) return true
    if (turn.type === 'quiet') {
      quiet = true
      view.quiet?.()
      return true
    }
    const assigned =
      turn.type === 'mixed' && lines.find((l) => g[l.id]?.job)?.id
    const id = assigned || pick(turn)
    if (
      turn.type === 'music' ||
      turn.type === 'lantern' ||
      turn.type === 'meteor'
    ) {
      activity(turn.type, turn)
      return true
    }
    if (turn.type === 'order' || turn.type === 'pose') {
      if (turn.id) lastId = turn.id
      if (lines.length) {
        for (const actor of g.bears)
          if (lines.some((l) => l.id === actor.id || l.id === 'both'))
            memory.books[actor.id].decisions = memory.books[actor.id].decisions
              .slice(-3)
              .concat(statusOf(actor))
        return false
      }
      if (reply) {
        begin({ ...turn, id }, { fact: reply })
        return false
      }
    }
    if (turn.type === 'mixed') {
      begin(
        { ...turn, id },
        {
          job: assigned && g[assigned].job,
          auto: lines.length && g[id].role === 'auto',
          refused: !lines.length && reply,
        },
      )
      return true
    }
    const fact = turn.type === 'query' ? questionFacts(g, turn) : ''
    begin({ ...turn, id }, { fact })
    return true
  }
  function prompt(id, text, line, duet = false, follow) {
    if (paused || !world) return
    quiet = false
    interrupt()
    lastId = id
    const turn = { type: 'chat', id, token: turnNumber, text }
    begin(turn, { line, duet, follow })
  }
  function welcome() {
    if (paused || !world?.atPier) return
    if (receipt) {
      interrupt()
      begin(
        {
          type: 'chat',
          id: 'yier',
          token: turnNumber,
          text: '收摊以后',
          automatic: true,
        },
        { fact: receipt.greeting },
      )
    } else if (!info.live && voice() && track.play) {
      track.play([
        { id: 'yier', cue: 'night' },
        { id: 'bubu', cue: 'night' },
      ])
    } else
      prompt(
        'yier',
        '刚坐下喝茶，你想和我说什么？用一句话就好。',
        '给你留了杯热茶。看，月亮也来啦！',
      )
  }
  function initiate(id, task, line, duet = false, follow) {
    if (paused || playing || track.busy || world[id].paused) return
    const turn = {
      type: 'chat',
      id,
      token: ++turnNumber,
      text: duet
        ? '围绕刚发生的事，跟' +
          world[other(id)].name +
          '说一句短话，等对方接话。'
        : '用一句短话和主厨分享这个瞬间。',
    }
    begin(turn, { task, line, duet, follow })
  }
  function report(g, choice) {
    if (g !== world || paused) return
    const book = memory.books[choice.id]
    book.decisions = book.decisions
      .slice(-3)
      .concat(choice.verb + (choice.reason ? '（' + choice.reason + '）' : ''))
    view.decision?.(choice)
    if (quiet) return
    const b = g[choice.id]
    if (choice.need)
      waitForPair = { ...choice, job: b.job, revision: b.jobRevision }
    else if (
      waitForPair &&
      choice.reason.startsWith('帮') &&
      waitForPair.id !== choice.id &&
      b.job?.kind === waitForPair.need &&
      stillAssigned(g[waitForPair.id], waitForPair) &&
      waitForPair.at - g.left < 3
    ) {
      const leader = g[waitForPair.id]
      offerLine(g, leader, waitForPair.line, 2.7)
      if (leader.call)
        leader.call.reply = {
          id: b.id,
          text: choice.line,
          job: b.job,
          revision: b.jobRevision,
        }
      waitForPair = null
    } else offerLine(g, b, choice.line)
  }
  function discardCalls() {
    waitForPair = null
    for (const b of world?.bears || []) b.call = null
  }
  function stillAssigned(b, call) {
    return b.job === call.job && b.jobRevision === call.revision
  }
  // Dispatch the work that actually happened, independently of planning.
  // A short call goes straight to the voice track. Its playback clock drives
  // the mouth and bubble together, with no speculative text or chat history.
  function kitchenCall(g) {
    if (until || g.left < 5 || now() < nextCall || !voice()) return false
    const available = (id, text) => info.live || track.hasLine?.(id, text)
    const valid = (c) => !g[c.id].paused && stillAssigned(g[c.id], c)
    let actor
    for (const b of g.bears) {
      const c = b.call
      if (
        !c ||
        (b.paused && !b.stay) ||
        c.expires >= g.left ||
        !stillAssigned(b, c) ||
        (c.blocked && c.blocked !== b.blocked) ||
        !available(b.id, c.text)
      )
        continue
      if (c.reply) {
        if (
          !valid(c.reply) ||
          g.left < 7 ||
          !available(c.reply.id, c.reply.text)
        )
          continue
        actor = b
        break
      }
      if (!actor || actor.id === lastCall) actor = b
    }
    if (!actor) return false
    const { id, call } = actor
    const { text, reply } = call
    discardCalls()
    clear()
    const token = ++turnNumber
    playing = true
    lastCall = id
    const engine = info.live ? core : null
    track
      .speak(engine, id, text)
      .then((heard) => {
        if (
          !heard ||
          !reply ||
          !current(token) ||
          !voice() ||
          !stillAssigned(actor, call) ||
          !valid(reply)
        )
          return
        lastCall = reply.id
        return track.speak(engine, reply.id, reply.text, { reply: true })
      })
      .catch(() => {})
      .finally(() => {
        if (!current(token)) return
        playing = false
        nextCall = now() + (reply ? 8000 : 5800)
        next = Math.max(next, now() + 3600)
      })
    return true
  }
  function tick(g, busy = false) {
    if (paused || g !== world) return false
    if (until && !playing && now() >= until) clear()
    if (quiet || busy || g.learning || !voice()) discardCalls()
    if (quiet || busy || g.learning || playing || track.busy) return true
    if (!g.atPier && g.mode === 'play') {
      if (g.events.some((event) => event[2])) return false
      if (kitchenCall(g)) return true
    }
    if (now() < next) return !g.atPier && ready
    if (g.atPier) {
      const starlight = [
        [
          '刚刚有一颗流星掠过海面',
          '布布，你看见那颗星了吗？',
          '我把愿望留给下一颗。',
        ],
        [
          '桌上的茶还冒着热气',
          '海风凉了，捧着杯子暖暖手吧。',
          '我还留了一块小饼干。',
        ],
        ['灯下的海浪好像在打拍子', '海浪把节拍都数好了！', '咱们也弹一段吧。'],
      ]
      next = now() + 48500
      if (count >= starlight.length) return true
      if (!count && g.bay) g.bay.meteor = 2.4
      const [event, line, follow] = starlight[count++]
      initiate(count % 2 ? 'yier' : 'bubu', event, line, true, follow)
      return true
    }
    if (!ready || g.mode !== 'play' || g.left < 6) return false
    const id = g.yier.paused
      ? 'bubu'
      : g.bubu.paused
        ? 'yier'
        : other(g.lastServed?.chef || 'bubu')
    const last = g.lastServed
    if (g.express && g.express.left > 22) {
      const dish = names['s' + g.express.kind]
      initiate(id, '新来的加急订单是' + dish, '小海鸥在等' + dish + '！')
    } else if (last && last.left - g.left < 1.2 && g.served > seen) {
      const event =
        (g[last.chef].name || '主厨') +
        '刚送出了' +
        names['s' + last.kind] +
        '，这是大家的第' +
        g.served +
        '碗'
      initiate(
        id,
        event,
        '这一碗配合得真好！',
        !count++ && !g.express && g.left > 24,
        '嘿嘿，下一碗也一起！',
      )
      seen = g.served
    } else return false
    next = now() + 18000
    return true
  }
  function remove(id, i) {
    interrupt()
    return memory.remove(id, i)
  }
  return {
    attach,
    pause,
    finish,
    tick,
    interrupt,
    prompt,
    request,
    answer,
    warm,
    voiceReady,
    dubbing,
    welcome,
    memory,
    remove,
    info,
    predict: (g, text) => !g.atPier && hearTurn(text).type === 'order',
    get lastShift() {
      return receipt?.summary || ''
    },
    get busy() {
      return playing
    },
    get ready() {
      return ready
    },
  }
}
