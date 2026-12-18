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

// A loudspeaker or a room reflection can change one syllable. Never
// discard a new name, a negation or an interruption on a fuzzy match.
function nearEcho(line, words) {
  if (
    Math.min(line.length, words.length) < 3 ||
    Math.abs(line.length - words.length) > 1
  )
    return false
  let i = 0
  while (i < line.length && line[i] === words[i]) i++
  return (
    line.slice(i + Number(line.length >= words.length)) ===
    words.slice(i + Number(words.length >= line.length))
  )
}

// The mic stays open. Ignore just the short stretch of dialogue currently
// coming from the speakers. ASR may group it with the next real request.
export function echoGuard(now = () => performance.now()) {
  let recent = []
  function remember(text, duration, variants = [], continuation = false) {
    const start = now()
    recent = recent.filter((x) => x.until > start).slice(-2)
    // The gap between partners is shorter than the recognizer's silence
    // window. Keep both halves until the combined transcript can arrive.
    const end = start + duration * 1000
    const until = end + (continuation ? 1600 : 1100)
    if (continuation && recent.length) recent.at(-1).until = until
    recent.push({
      end,
      until,
      words: [...new Set([text, ...variants].map(clean).filter(Boolean))],
    })
  }
  function filter(raw, kind) {
    const time = now()
    recent = recent.filter((x) => x.until > time)
    if (!recent.length) return raw
    let text = clean(raw)
    const normalized = normalize(text)
    if (/^(布布|一二)$/.test(normalized)) return raw
    // While the actor is speaking, weak fragments tend to be mangled
    // previews of the actor. They may never hide a player's final words.
    if (
      (kind === 'partial' || kind === 'draft') &&
      time < recent.at(-1).end + 490 &&
      !/^(?:一二|布布|我负责|我来|你们|你俩|你去|你帮|停|别|不要|先别)/.test(
        normalized,
      )
    )
      return ''
    const candidates = recent
      .flatMap((line) => line.words)
      .sort((a, b) => b.length - a.length)
    for (let i = 0; i < recent.length && text; i++) {
      if (i && /^(布布|一二)$/.test(normalize(text))) return text
      if (candidates.includes(text)) return ''
      // A shorter, explicit player role can interrupt "我来切菜吧".
      if (/^我(来|负责)?(切菜|煮汤|下锅|送餐)$/.test(text)) return text
      if (
        (text.length >= 2 || /^[嗯哇嘿呀]$/.test(text)) &&
        candidates.some((line) => line.includes(text))
      )
        return ''
      if (
        !/布布|一二|你俩|你们|别|不|没|休息|取消|停|算了|改|换|我负责|^(?:我来?)?(?:切菜|送餐|煮汤|下锅)$/.test(
          normalize(text),
        ) &&
        candidates.some(
          (line) =>
            nearEcho(line, text) ||
            (line.length > text.length &&
              nearEcho(line.slice(-text.length), text)),
        )
      )
        return ''
      const edge = candidates.find(
        (line) =>
          line.length >= 2 &&
          (text.startsWith(line) ||
            (text.endsWith(line) && !/^(?:一二|布布)/.test(normalize(text)))),
      )
      if (!edge) break
      text = text.startsWith(edge)
        ? text.slice(edge.length)
        : text.slice(0, -edge.length)
    }
    return text
  }
  return { remember, filter }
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
  let current = null
  function display(label, active) {
    button.lastElementChild.textContent = label
    button.setAttribute('aria-pressed', String(active))
    button.title = active ? '关闭麦克风 (F)' : '本机语音指挥 (F) · 不保存录音'
  }
  function stop() {
    if (!current) return
    current.finishFocus?.(false)
    clearTimeout(current.timer)
    clearTimeout(current.call)
    current = null
    caption('')
    notify('', 0)
    display('开启语音', false)
    dialogue.mic?.('off')
    core.invoke('stop_listening').catch(() => notify('请退出游戏以关闭麦克风'))
  }
  stop.requesting = () => !!current?.requesting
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
      dialogue.mic?.('listening')
      const source =
        session.engine === 'Paraformer' ? 'Paraformer 中文' : '系统普通话听写'
      const model = session.model
        ? 'Qwen3.5-2B · 餐厅微调'
        : session.loading
          ? '模型预热中'
          : '常用口令'
      button.title = '本机识别 · ' + source + ' · ' + model + ' · 按 F 关麦'
      if (!session.heard)
        caption(dialogue.readyHint?.() ?? '直接说「布布，你去干活」')
    }
    // The recognizer and language model warm up independently. Clear,
    // short commands still work offline without the model or during loading.
    const warm = core
      .invoke('classify', { input: '玩家：你好' })
      .then(() => {
        session.model = true
      })
      .catch(() => {})
      .finally(() => {
        session.loading = false
        showState()
      })
    const events = new core.Channel()
    const live = (g) =>
      session === current && getGame() === g && g.mode !== 'over'
    // A draft can warm up the exact same scene and sentence. Only final
    // speech is allowed to change the game, including while Qwen loads.
    function predict(text) {
      const g = getGame()
      if (!session.model || !g || !live(g)) return
      const { words } = hearRequest(text, session)
      if (words.length < 3 || standStill(words) || words.length > 100) return
      const { input } = listenAt(g, words)
      if (session.draft?.input === input) return
      const result = core.invoke('classify', { input }).catch(() => null)
      session.draft = { input, result }
    }
    async function execute(g, text, draft, trace, at) {
      if (!live(g)) return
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
      if (!quiet && !dress && session.model && !stopNow && text.length <= 100) {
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
      if (!live(g)) return
      let reply = dress
      const observed = quiet || ['闲聊', '问答', '换装'].includes(prediction)
      const plan = groundedPlan(g, text, prediction, at)
      if (observed) {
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
        commands.length &&
        (g.mode === 'ready' || g.learning) &&
        g.bears.some((b) => !b.paused && (b.job || b.role !== 'support'))
      )
        onWork(text)
      trace.reply = reply
      dialogue.trace?.(trace, commands)
      caption(text, reply)
      if (lines.length) dialogue.respond?.(lines)
    }
    function clearReadings() {
      session.raw = session.parts = session.phones = session.prohibition = ''
      session.readings = []
      session.draft = null
    }
    function finish() {
      const heard = hearRequest(session.parts, session)
      let words = heard.words
      const trace = {
        engine: session.engine || '系统听写',
        raw: session.raw || session.parts,
        basis: heard.basis,
        steps: [],
      }
      const draft = session.draft
      clearReadings()
      if (!words || current !== session) return
      const now = performance.now()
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
        now < session.until &&
        !/^(布布|一二|不不|不步|你们|你俩|大家|两只熊|两只小熊|我负责)/.test(
          words,
        )
      ) {
        words = normalize(session.prefix + words)
        trace.raw = session.prefixRaw + ' / ' + trace.raw
        trace.basis = '分句点名'
      }
      session.until = 0
      if (needsName(words)) {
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
            if (!g || !live(g)) return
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
      // Preserve both orders when two people are called in quick succession.
      session.chain = session.chain
        .then(() => execute(g, words, draft, trace, at))
        .catch(() => {
          if (live(g)) caption(words, '请再说一次')
        })
    }
    events.onmessage = ([kind, text]) => {
      if (session !== current) return
      if (kind === 'phonetics') {
        session.phones = text
        return
      }
      if (kind === 'empty') {
        clearReadings()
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
          text = dialogue.filter(text, kind)
          if (!text) {
            if (kind === 'utterance') clearReadings()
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
          // If the player started answering in time, keep the name through the end of their sentence.
          if (kind === 'partial' || kind === 'draft') {
            const now = performance.now()
            if (session.until > now)
              session.until = Math.max(session.until, now + 2300)
          }
          dialogue.heard?.(kind)
        }
      }
      if (kind === 'error') {
        stop()
        notify(text, 5)
      } else if (kind === 'ready') {
        session.ready = true
        session.engine = text
        showState()
      } else if (kind === 'retry') {
        clearTimeout(session.call)
        clearReadings()
        session.pending = null
        session.until = 0
        caption(text)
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
    core.invoke('listen', { events }).catch(() => {
      if (session === current) {
        stop()
        notify('语音暂不可用，小熊会自己帮忙')
      }
    })
    await warm
  }
  return stop
}
