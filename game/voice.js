import { listenAt, groundedPlan, executePlan } from './plans.js'
import { instruction } from './commands.js'
import { hearRequest, needsName } from './hearing.js'
import {
  clean,
  normalize,
  explicitCode,
  splitOrders,
  standStill,
} from './language.js'
export { echoGuard } from './echo.js'

// Use only close alternatives. A single 不 may be a real negation.
function fragment(choices) {
  const first = choices[0] || ''
  if (/^(不不|步步|瀑布)/.test(first)) {
    return (
      choices.find(
        (s) =>
          s.startsWith('布布') && clean(s.slice(2)) === clean(first.slice(2)),
      ) || first
    )
  }
  const corrected = clean(first).replace(/糖$/, '汤').replace(/该切/, '改切')
  return choices.find((s) => clean(s) === corrected) || first
}
// A partial may end in half a word. Keep an unstable syllable out of
// the caption only. A draft can never start or change an assignment.
function preview(raw) {
  const stable = clean(raw)
    .replace(/^(瀑布|布布|步布|步步)(里|吧)$/, '布布')
    .replace(/(把|切个|切|拿个|拿)翻$/, '$1')
    .replace(/切好地$/, '切好')
  const words = normalize(stable)
  return words === clean(raw) ? raw : words
}

export function setupVoice(
  core,
  button,
  notify,
  getGame,
  caption = () => {},
  onWork = () => {},
  onLook = () => {},
  dialogue = {},
) {
  let current = null,
    writing = null,
    prepared = false
  function display(label, active) {
    button.lastElementChild.textContent = label
    button.setAttribute('data-level', '')
    button.setAttribute('aria-pressed', String(active))
    button.title = active ? '关闭麦克风 (F)' : '本机语音指挥 (F) · 不保存录音'
  }
  function stop() {
    writing = null
    if (!current) return
    current.finishFocus?.(false)
    clearTimeout(current.timer)
    clearTimeout(current.call)
    clearTimeout(current.hold)
    clearTimeout(current.tooltip)
    current = null
    caption('')
    notify('', 0)
    display('开启语音', false)
    dialogue.mic?.('off')
    core.invoke('stop_listening').catch(() => notify('请退出游戏以关闭麦克风'))
  }
  const live = (session, g) =>
    (session === current || session === writing) &&
    getGame() === g &&
    g.mode !== 'over'
  async function execute(
    session,
    g,
    text,
    draft,
    trace,
    at,
    requested,
    valid = () => true,
  ) {
    if (!live(session, g) || !valid()) return
    const turn = requested?.then ? await requested : requested
    if (!live(session, g) || !valid()) return
    if (turn) {
      if (!turn.order) {
        trace.steps.push({
          words: text,
          via: turn.type === 'query' ? '看厨房回答' : '听你说',
        })
        dialogue.trace?.(trace, [])
        dialogue.answer(g, turn)
        return
      }
      if (turn.order !== text) {
        text = turn.order
        at.input = at.input.split('\n玩家：')[0] + '\n玩家：' + text
      }
    }
    const lines = []
    const quiet =
      /^(?:说)?我来$/.test(text) ||
      /^(?:一二|布布|你俩|你们)?(?:我没(?:有)?(?:叫|让|说|要)|我不是让|我又没|不是让|没让|没叫|我不(?:负责|要|想|让|需要|是|定)|我才不|不需要你去|一会儿再说|不是不要|不不不我|不要怂|我没说|我不喜欢|我在|我刚才|我准备|我打算|我想吃|我想喝|不不(?:切|做|拿|煮|送|端)|不(?:切|做|拿|煮|送|端))/.test(
        text,
      )
    const stopNow = standStill(text)
    const dress = quiet ? null : onLook(g, text, lines)
    // Snapshot the offline fallback as well. It may only operate on the
    // same serving the player was looking at when they finished speaking.
    const quick = splitOrders(text).map((words) => ({
      words,
      local: instruction(g, words),
    }))
    let prediction
    let via = stopNow
      ? '直接停住'
      : dress
        ? '换装'
        : quiet
          ? '不派新任务'
          : '常用口令'
    if (
      !quiet &&
      !dress &&
      session.model &&
      !stopNow &&
      text.length <= 100 &&
      !g.atPier
    ) {
      let timer
      try {
        const result =
          draft?.input === at.input
            ? draft.result
            : core.invoke('classify', { input: at.input })
        const complex =
          text.length >= 10 ||
          /然后|接着|再去|再帮|一二.*布布|布布.*一二/.test(text)
        prediction = await Promise.race([
          result,
          new Promise((resolve) => {
            timer = setTimeout(resolve, complex ? 630 : 260)
          }),
        ])
        via = prediction ? '本地模型' : '超时，用常用口令'
      } catch {
        via = '常用口令'
      } finally {
        clearTimeout(timer)
      }
    }
    if (!live(session, g) || !valid()) return
    let reply = dress
    const observed = quiet || ['闲聊', '问答', '换装'].includes(prediction)
    const plan = groundedPlan(g, text, prediction, at)
    if (g.atPier && !dress) {
      const local = instruction(g, text)
      if (/比个?心|笔芯|打个?招呼/.test(text)) {
        reply = local.apply(explicitCode(text) || 'D')
        lines.push(...local.lines)
      }
    } else if (observed) {
      const local = instruction(g, text)
      reply = local.apply(prediction === '问答' ? 'L' : 'D', false, true)
      if (reply) lines.push(...local.lines)
    } else if (plan) {
      const result = executePlan(g, plan, at)
      if (result) {
        lines.push(...result.lines)
        reply = result.reply
      }
    } else if (!dress) {
      const replies = []
      for (const { words, local } of quick) {
        const answer = local.apply(explicitCode(words) || 'D')
        if (answer) {
          replies.push(answer)
          lines.push(...local.lines)
        }
      }
      if (prediction) via = '核对后用常用口令'
      reply = replies.join('　')
      if (
        replies.length === 3 &&
        g.playerRole &&
        quick.every((o) => /^(我|一二|布布)负责/.test(o.words))
      ) {
        const roles = { prep: '切菜', cook: '下锅', deliver: '送餐' }
        reply = [
          '你' + roles[g.playerRole],
          ...g.bears.map((b) => b.name + roles[b.role]),
        ].join(' · ')
      }
    }
    trace.steps.push({ words: text, via, plan: prediction })
    const commands = observed || dress ? [] : lines
    if (
      !g.atPier &&
      commands.length &&
      (g.mode === 'ready' || g.learning) &&
      g.bears.some((b) => !b.paused && (b.job || b.role !== 'support'))
    )
      onWork(text)
    trace.reply = reply
    dialogue.trace?.(trace, commands)
    if (session === current && !g.atPier && commands.length === 1) {
      const bear = g[commands[0].id]
      if (bear?.job && text.startsWith(bear.name))
        session.assignment = {
          bear,
          job: bear.job,
          expires: performance.now() + 6000,
        }
    }
    if (turn && dialogue.answer(g, turn, reply, lines)) return
    caption(turn?.text || text, reply)
    if (lines.length) dialogue.respond?.(lines)
  }
  // A private note uses the identical final-utterance path, without creating a
  // microphone session or generating partial recognition hypotheses.
  stop.send = async (raw) => {
    const g = getGame()
    if (!g || !raw.trim() || g.mode === 'over') return
    const text = clean(raw)
    const trace = { engine: '纸条', raw, steps: [] }
    const at = listenAt(g, text)
    const session = (writing = { model: !!core && !g.atPier })
    caption(raw)
    const requested = dialogue.request?.(g, text, raw)
    try {
      await execute(session, g, text, null, trace, at, requested)
    } catch {
      if (live(session, g)) caption(raw, '再说一次好吗？')
    } finally {
      if (session === writing) writing = null
    }
  }
  stop.requesting = () => !!current?.requesting
  stop.inConversation = (now) => !!current && now < current.followUpUntil
  stop.prepare = () => {
    const g = getGame()
    if (!prepared && core && g && !g.atPier) {
      prepared = true
      core.invoke('classify', { input: '玩家：你好' }).catch(() => {
        prepared = false
      })
    }
  }
  if (!core) return stop
  core
    .invoke('voice_available')
    .then((available) => {
      button.hidden = !available
      if (available && !current) dialogue.mic?.('off')
    })
    .catch(() => {})
  display('开启语音', false)
  button.onclick = async () => {
    button.blur()
    if (current) {
      stop()
      notify('语音已关闭')
      return
    }
    const initialGame = getGame()
    if (!initialGame) return
    const session = {
      requesting: true,
      model: false,
      ready: false,
      loading: true,
      parts: '',
      raw: '',
      readings: [],
      prefix: '',
      until: 0,
      followUpUntil: 0,
      stops: { yier: 0, bubu: 0 },
      chain: Promise.resolve(),
    }
    current = session
    display('等待授权', true)
    dialogue.mic?.('asking')
    caption('请允许餐厅使用麦克风')
    const granted = await core.invoke('request_microphone').catch(() => false)
    if (session !== current) return
    if (!granted) {
      stop()
      notify('请在系统设置 → 隐私与安全性 → 麦克风中允许餐厅使用', 6)
      return
    }
    // The permission callback can precede the window gaining focus.
    // Never start recording in the background or revive a cancelled click.
    if (globalThis.document && !document.hasFocus()) {
      const returned = await new Promise((resolve) => {
        const focus = () => session.finishFocus(true)
        const timer = setTimeout(() => session.finishFocus(false), 5000)
        session.finishFocus = (ok) => {
          window.removeEventListener('focus', focus)
          clearTimeout(timer)
          session.finishFocus = null
          resolve(ok)
        }
        window.addEventListener('focus', focus)
      })
      if (current !== session) return
      if (!returned || !document.hasFocus()) return stop()
    }
    if (getGame() !== initialGame) return stop()
    session.requesting = false
    display('正在开启', true)
    dialogue.mic?.('loading')
    caption('正在打开麦克风…')
    function showState() {
      if (session !== current || !session.ready) return
      display('正在听', true)
      button.setAttribute('data-level', session.level ?? '0')
      dialogue.mic?.('listening')
      const source =
        session.engine === 'Paraformer' ? 'Paraformer 中文' : '系统普通话听写'
      const model = initialGame.atPier
        ? '星灯湾夜话'
        : session.model
          ? 'Qwen3.5-2B · 餐厅微调'
          : session.loading
            ? '模型预热中'
            : '常用口令'
      button.title =
        '音量条随麦克风输入变化 · ' + source + ' · ' + model + ' · 按 F 关麦'
      session.title = button.title
      if (!session.heard)
        caption(dialogue.readyHint?.() ?? '直接说「布布，你去干活」')
    }
    // The recognizer and language model warm up independently. Clear,
    // short commands still work offline without the model or during loading.
    const warm = initialGame.atPier
      ? Promise.resolve().then(() => {
          session.loading = false
          showState()
        })
      : core
          .invoke('classify', { input: '玩家：你好' })
          .then(() => {
            prepared = true
            session.model = true
          })
          .catch(() => {})
          .finally(() => {
            session.loading = false
            showState()
          })
    // A draft can warm up the exact same scene and sentence. Only final
    // speech is allowed to change the game, including while Qwen loads.
    function predict(text) {
      const g = getGame()
      if (!session.model || !g || !live(session, g)) return
      const { words } = hearRequest(text, session)
      if (words.length < 3 || standStill(words) || words.length > 100) return
      if (dialogue.predict && !dialogue.predict(g, words)) return
      const { input } = listenAt(g, words)
      if (session.draft?.input === input) return
      const result = core.invoke('classify', { input }).catch(() => null)
      session.draft = { input, result }
    }
    function clearReadings() {
      session.onset = undefined
      session.spelling = session.hypothesis = ''
      session.raw = session.parts = session.phones = session.prohibition = ''
      session.readings = []
      session.draft = null
    }
    function releasePhrase() {
      clearTimeout(session.hold)
      const held = session.held
      session.held = null
      if (held && live(session, held.g)) dispatch(held)
    }
    function dispatch({ g, words, draft, trace, at }) {
      // Raw dictation belongs in the pause diagnostics. Once we stripped
      // an echo, never reintroduce it as the original wording for chat.
      const spoken = trace.filtered
        ? trace.raw.includes(' / ')
          ? words
          : trace.filtered
        : trace.raw
      const requested = dialogue.request?.(g, words, spoken, true)
      // A firm "stop" wins over any earlier inference for that bear. Do
      // not delay a stop behind the kitchen queue or cancel the other chef.
      const halt = !g.atPier && standStill(words)
      const named = g.bears.filter((b) => words.includes(b.name))
      const targets =
        named.length && !/你们|你俩|大家|我负责|两只|全体/.test(words)
          ? named
          : g.bears
      if (halt) for (const b of targets) session.stops[b.id]++
      const stops = { ...session.stops }
      const valid = () =>
        targets.every((b) => stops[b.id] === session.stops[b.id])
      const run = () =>
        execute(session, g, words, draft, trace, at, requested, valid).catch(
          () => {
            if (live(session, g) && valid()) caption(words, '请再说一次')
          },
        )
      if (halt || (requested && !requested.then && !requested.order)) run()
      else session.chain = session.chain.then(run)
    }
    function finish() {
      // The player can start their follow-up before the name expires,
      // even if every early draft was too uncertain to display.
      const started = session.onset ?? performance.now()
      const heard = hearRequest(session.parts, session)
      let words = heard.words
      const trace = {
        engine: session.engine || '系统听写',
        raw: session.raw || session.parts,
        filtered:
          session.raw && clean(session.raw) !== clean(session.parts)
            ? session.parts
            : undefined,
        basis: heard.basis,
        steps: [],
      }
      const draft = session.draft
      clearReadings()
      if (!words || current !== session) return
      const held = session.held
      if (held) {
        clearTimeout(session.hold)
        session.held = null
        if (
          /^(一二|布布|你们|你俩|大家)/.test(words) ||
          standStill(words) ||
          held.words.length + words.length > 240
        ) {
          dispatch(held)
        } else {
          trace.raw = held.trace.raw + ' / ' + trace.raw
          words = held.words + words
          trace.basis = '接上前半句'
        }
      }
      const now = performance.now()
      // With two voices overlapping, the same short call can arrive as
      // 姑姑/姑公. Never turn those words into global aliases or borrow
      // the last job for a bare stop. Only the next, complete stop for
      // the same explicitly assigned task can use this confirmation.
      const previous = session.assignment
      session.assignment = null
      if (
        previous?.bear.name === '布布' &&
        previous.bear.job === previous.job &&
        now < previous.expires &&
        /^姑[姑公]你/.test(words) &&
        standStill(words.slice(2))
      ) {
        words = previous.bear.name + words.slice(2)
        trace.basis = '复核刚才的点名和任务'
      }
      if (
        session.negationUntil > now &&
        /^(?:说)?(?:我来|过来|我自己来)$/.test(words)
      ) {
        trace.steps.push({ words, via: '沿用上一句撤销' })
        trace.reply = '好，交给你'
        dialogue.trace?.(trace, [])
        caption(words, trace.reply)
        return
      }
      session.negationUntil =
        /(?:不要|别|不许|不用|先不)(?:再)?(?:送|怂|端|拿)(?:了|啦)?$/.test(
          words,
        )
          ? now + 1600
          : 0
      const pending = session.pending
      session.pending = null
      if (
        pending &&
        now < pending.until &&
        /^(一二|布布|不不|不步|你们|你俩|大家)$/.test(words)
      ) {
        trace.raw = pending.raw + ' / ' + trace.raw
        trace.basis = '补充点名'
        words = normalize(words + pending.words)
      }
      if (
        started < session.until &&
        !/^(布布|一二|不不|不步|你们|你俩|大家|两只熊|两只小熊|我负责)/.test(
          words,
        )
      ) {
        words = normalize(session.prefix + words)
        trace.raw = session.prefixRaw + ' / ' + trace.raw
        trace.basis = '分句点名'
      }
      session.until = 0
      // VAD can split a roll call after its second name. Only complete a
      // missing third role, never reinterpret a later concrete delivery.
      const roll = session.roll
      session.roll = null
      const single = /^(一二|布布)(切菜|备菜|下锅|煮汤|送餐|上菜|出餐)$/.exec(
        words,
      )
      if (roll && now < roll.until && single && !roll.people.has(single[1])) {
        words = single[1] + '负责' + single[2]
        trace.basis = '接上分工'
      }
      const roles = splitOrders(words)
      if (
        roles.length === 2 &&
        roles.every((s) => /^(我|一二|布布)负责/.test(s))
      )
        session.roll = {
          people: new Set(roles.map((s) => s.split('负责')[0])),
          until: now + 2800,
        }
      if (!getGame()?.atPier && needsName(words)) {
        session.pending = { words, raw: trace.raw, until: now + 5000 }
        trace.reply = '喊「一二」「布布」或「你俩」就好'
        trace.steps.push({ via: '等你点名', words })
        dialogue.trace?.(trace, [])
        caption(words, trace.reply)
        return
      }
      if (
        /^(布布|一二|不不|不步)?(帮|帮我|请|帮我把|帮忙|麻烦你|去|把|先|别|不要|先别|来|做一碗|不|不准|不许)?$/.test(
          words,
        )
      ) {
        session.prefix = words
        session.prefixRaw = trace.raw
        // Keep an ambiguous prefix verbatim until the verb arrives.
        const nameOnly = /^(布布|一二|不不|不步)$/.test(words)
        // A player who waits to hear the whole reply still gets a turn.
        session.until = now + (nameOnly ? 4500 : 2300)
        const call = nameOnly && words !== '一二' ? '布布' : words
        caption(call + '…')
        trace.steps.push({
          via: nameOnly ? '听到名字' : '等你说完',
          words: call,
        })
        dialogue.trace?.(trace, [])
        if (dialogue.respond && nameOnly) {
          const g = getGame()
          session.call = setTimeout(() => {
            if (!g || !live(session, g)) return
            const id = call === '布布' ? 'bubu' : 'yier'
            dialogue.respond([{ id, cue: 'here' }])
            caption(call, id === 'bubu' ? '我在呢！' : '在呢，在呢！')
          }, 340)
        }
        return
      }
      const g = getGame()
      if (!g || g.mode === 'over') return
      caption(words)
      const at = listenAt(g, words)
      const phrase = { g, words, draft, trace, at }
      if (dialogue.openPhrase?.(g, words)) {
        session.held = phrase
        session.hold = setTimeout(releasePhrase, 265)
      } else dispatch(phrase)
    }
    function onmessage([kind, text]) {
      if (session !== current) return
      if (kind === 'closed') return stop()
      if (kind === 'reference') {
        if (dialogue.reference)
          core
            .invoke('playback_reference', dialogue.reference(+text))
            .catch(() => {})
        return
      }
      if (kind === 'level') {
        if (session.ready && session.level !== text) {
          session.level = text
          button.setAttribute('data-level', text)
        }
        return
      }
      if (kind === 'recovering' || kind === 'silent') {
        const silent = kind === 'silent'
        if (silent && session.silent) return
        clearTimeout(session.timer)
        clearTimeout(session.call)
        clearTimeout(session.hold)
        clearTimeout(session.tooltip)
        clearReadings()
        session.held = session.pending = null
        session.roll = session.assignment = null
        session.negationUntil = session.until = session.followUpUntil = 0
        session.ready = session.heard = false
        session.silent = silent
        session.level = '0'
        display(silent ? '无输入' : '重连中', true)
        dialogue.mic?.(silent ? 'silent' : 'loading')
        const hint = silent
          ? '没有收到声音，请检查「系统设置 → 声音 → 输入」和麦克风静音键'
          : '麦克风已断开，正在重新连接…'
        caption(hint)
        button.title = hint + ' · 按 F 关麦'
        return
      }
      if (kind === 'onset') {
        session.onset = performance.now()
        clearTimeout(session.call)
        if (session.held) clearTimeout(session.hold)
        session.followUpUntil = Math.max(
          session.followUpUntil,
          session.onset + 1150,
        )
        return
      }
      if (kind === 'phonetics') {
        session.phones = text
        return
      }
      if (kind === 'spelling') {
        session.spelling = text
        return
      }
      if (kind === 'empty') {
        clearReadings()
        releasePhrase()
        return
      }
      const choices = kind === 'segment' ? JSON.parse(text) : null
      if (choices) text = fragment(choices)
      const raw = text
      if (
        kind === 'partial' ||
        kind === 'draft' ||
        kind === 'utterance' ||
        kind === 'segment'
      ) {
        if (text && dialogue.filter) {
          // Some engines have no explicit VAD event. Anchor a late
          // transcript to the first draft without using it to infer a name.
          if (kind === 'partial' || kind === 'draft') {
            session.onset ??= performance.now()
            session.hypothesis = clean(text).slice(0, 3)
          }
          text = dialogue.filter(text, kind, session.onset, session.phones, {
            spelling: session.spelling,
            hypothesis: session.hypothesis,
          })
          // A bare acknowledgement makes sense after a question or a
          // name, but should never open its own conversation. In particular
          // music plus room noise can produce plausible "好的" transcripts.
          if (
            text &&
            !session.held &&
            session.until <= (session.onset ?? performance.now()) &&
            /^(?:嗯|哦|啊|好[的啊呀哦]?|可以|对|是的|收到|呵呵)+$/.test(
              clean(text),
            ) &&
            !dialogue.asked?.()
          )
            text = ''
          if (!text) {
            if (
              kind === 'utterance' ||
              (kind === 'segment' && !session.parts)
            ) {
              clearReadings()
              releasePhrase()
            }
            return
          }
          // When the first sounds belong to a speaking bear, the independent
          // onset and earlier hypotheses cannot be used for a player's name.
          if (clean(text) !== clean(raw)) {
            session.phones = session.prohibition = ''
            session.readings = []
          }
        }
        if (text) {
          clearTimeout(session.call)
          // Leave room for a follow-up before an unrelated kitchen
          // announcement. Direct answers and new commands stay immediate.
          const final = kind === 'utterance' || kind === 'segment'
          session.followUpUntil = Math.max(
            session.followUpUntil,
            performance.now() + (final ? 4500 : 1150),
          )
          dialogue.heard?.(kind)
        }
      }
      if (kind === 'error') {
        stop()
        notify(text, 5)
      } else if (kind === 'ready') {
        session.silent = false
        session.ready = true
        session.engine = text
        showState()
      } else if (kind === 'retry') {
        // A sustained background sound can also hit the VAD time cap.
        // Only ask the player to repeat words we actually displayed.
        const hadWords = session.readings.length || session.held
        clearTimeout(session.call)
        clearReadings()
        clearTimeout(session.hold)
        session.held = null
        session.pending = null
        session.assignment = null
        session.until = 0
        if (hadWords) caption(text)
      } else if (kind === 'partial' || kind === 'draft') {
        session.heard = true
        if (text) {
          caption(preview(session.parts + text))
          if (session.readings.length < 8) session.readings.push(text)
          if (/不准$/.test(text)) session.prohibition = text
        }
        if (kind === 'draft') predict(text)
      } else if (kind === 'segment' || kind === 'utterance') {
        session.heard = true
        // Make a short transcript available even when the bear's answer is
        // covering the player's caption. No history beyond this tooltip.
        if (session.ready && text) {
          clearTimeout(session.tooltip)
          button.title = '刚才听到「' + text.slice(0, 42) + '」 · 按 F 关麦'
          session.tooltip = setTimeout(() => {
            if (session === current && session.ready)
              button.title = session.title
          }, 3500)
        }
        clearTimeout(session.timer)
        if (kind === 'utterance') {
          session.raw = raw
          session.parts = text
          finish()
        } else {
          if (!session.parts && clean(raw) === clean(text))
            session.readings.push(...choices.slice(1, 4))
          session.raw += choices[0] || ''
          session.parts += text
          session.timer = setTimeout(finish, 48)
        }
      }
    }
    async function connect() {
      // After granting permission, native focus can lag behind WebKit.
      // Each rejected call has already released its channel. Retry only
      // while this same page, game and opt-in session are still active.
      const deadline = performance.now() + 1500
      while (session === current) {
        if (
          getGame() !== initialGame ||
          (globalThis.document && !document.hasFocus())
        )
          return stop()
        const events = new core.Channel()
        events.onmessage = onmessage
        try {
          await core.invoke('listen', { events })
          return
        } catch (error) {
          if (session !== current) return
          if (error === 'window_unfocused' && performance.now() < deadline) {
            await new Promise((resolve) => setTimeout(resolve, 80))
            continue
          }
          stop()
          notify(
            error === 'window_unfocused'
              ? '请回到餐厅后再开麦'
              : typeof error === 'string'
                ? error
                : '语音暂不可用，请按 F 重试',
          )
        }
      }
    }
    connect()
    await warm
  }
  return stop
}
