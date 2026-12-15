import { instruction, voiceCommand } from './commands.js'

// A single utterance can arrive as several final fragments. Only accept a
// homophone correction if the recognizer also proposed the kitchen term.
function fragment(choices) {
  const first = choices[0] || ''
  if (/^(不不|步步|瀑布)/.test(first)) {
    return (
      choices.find(
        (s) => s.startsWith('布布') && s.slice(2) === first.slice(2),
      ) || first
    )
  }
  return (
    choices.find((s) => s.endsWith('汤') && s === first.replace(/糖$/, '汤')) ||
    first
  )
}

export function setupVoice(core, button, notify, getGame, caption = () => {}) {
  let current = null
  function display(label, active) {
    button.lastElementChild.textContent = label
    button.setAttribute('aria-pressed', String(active))
    button.title = active ? '关闭麦克风' : '本机语音指挥 · 两只熊都会做菜、送餐'
  }
  function stop() {
    if (!current) return
    clearTimeout(current.timer)
    current = null
    caption('')
    notify('', 0)
    display('开启语音', false)
    core.invoke('stop_listening').catch(() => notify('请退出游戏以关闭麦克风'))
  }
  if (!core) return stop
  core
    .invoke('voice_available')
    .then((available) => {
      button.hidden = !available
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
    const session = { model: false, parts: '', name: '', until: 0, sequence: 0 }
    current = session
    display('加载模型', true)
    caption('正在准备本机 Qwen · 再点一次可关闭')
    // Warm the weights and fixed prefix before asking the player to speak.
    try {
      await core.invoke('classify', { input: '玩家：你好' })
      session.model = true
    } catch {
      session.model = false
    }
    if (session !== current) return
    const events = new core.Channel()
    display('正在开启', true)
    const listening = session.model ? '正在听' : '基础语音'
    async function finish() {
      let text = session.parts.trim()
      session.parts = ''
      if (!text || current !== session) return
      const now = performance.now()
      const onlyName = text.match(
        /^(布布|步步|瀑布|一二|12|第二|一儿|二)[，。！？、,.!?\s]*$/,
      )
      if (onlyName) {
        session.name = ['一二', '12', '第二', '一儿', '二'].includes(
          onlyName[1],
        )
          ? '一二'
          : '布布'
        session.until = now + 2200
        caption(session.name + '在听…')
        return
      }
      if (
        now < session.until &&
        !/^(布布|一二|步步|瀑布|第二|12|一儿)/.test(text)
      )
        text = session.name + '，' + text
      session.until = 0
      const g = getGame()
      if (!g || g.mode === 'over') return
      if (!session.model) {
        caption(text, voiceCommand(g, text) || '请点名，例如「布布，切蘑菇」')
        return
      }
      const plan = instruction(g, text)
      const order = ++session.sequence
      caption(text, '正在理解…')
      try {
        const code = await core.invoke('classify', { input: plan.input })
        if (
          session !== current ||
          getGame() !== g ||
          order !== session.sequence
        )
          return
        const reply = plan.apply(code)
        caption(text, reply || '未派单')
      } catch {
        if (session === current && order === session.sequence)
          caption(text, '模型暂时没响应，请重新开启语音')
      }
    }
    events.onmessage = ([kind, text]) => {
      if (session !== current) return
      if (kind === 'error') {
        stop()
        notify(text)
      } else if (kind === 'ready') {
        display(listening, true)
        caption(
          session.model
            ? '本机 Qwen 已就绪 · 试试「布布，做碗蘑菇汤」'
            : '模型未就绪 · 点名后说切菜、煮汤或送汤',
        )
      } else if (kind === 'partial') {
        if (text) caption(session.parts + text)
      } else if (kind === 'segment') {
        session.parts += fragment(JSON.parse(text))
        clearTimeout(session.timer)
        session.timer = setTimeout(finish, 65)
      }
    }
    core.invoke('listen', { events }).catch(() => {
      if (session !== current) return
      stop()
      notify('语音暂不可用，可以继续手动出餐')
    })
  }
  return stop
}
