// Both the prepared lines and live Qwen3-TTS speech use 24 kHz mono.
// A cached line belongs to its actor, even when the other bear says the same words.
const voiceRate = 24000
// Keep 10 ms of real samples beyond each stop for WebKit's output
// resampler. This is an integral number of frames at both 44.1 and 48 kHz.
const lookAhead = voiceRate / 100

// Measure each take once, in 10 ms windows. The face and the bubble share
// the same audible span, including breaths between words but not the padding.
function envelope(clip, start, duration) {
  const samples = clip.getChannelData(0)
  const rate = clip.sampleRate
  const offset = Math.round(start * rate)
  const end = Math.min(samples.length, offset + Math.round(duration * rate))
  const power = new Float32Array(Math.ceil(duration * 100))
  let first = Infinity,
    last = 0
  for (let j = 0; j < power.length; j++) {
    const a = offset + Math.round((j * rate) / 100)
    const b = Math.min(end, offset + Math.round(((j + 1) * rate) / 100))
    let sum = 0
    for (let i = a; i < b; i += 4) sum += samples[i] * samples[i]
    power[j] = Math.sqrt(sum / Math.max(1, Math.ceil((b - a) / 4)))
    if (power[j] > 0.005) {
      first = Math.min(first, j / 100)
      last = (j + 1) / 100
    }
  }
  return { power, first, last }
}

function bytesOf(encoded) {
  if (Uint8Array.fromBase64) return Uint8Array.fromBase64(encoded)
  const raw = atob(encoded)
  const bytes = new Uint8Array(raw.length)
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i)
  return bytes
}

export function voiceTrack(soundtrack, encoded, script, remember, onError) {
  const catalog = new Map()
  const meters = new WeakMap()
  for (const [id, lines] of Object.entries(script))
    for (const line of Object.values(lines))
      catalog.set(id + '\n' + line.text, line)
  let buffer,
    loading,
    live,
    stream,
    ticket = 0,
    waiting = false,
    muted = false
  let offline = typeof OfflineAudioContext !== 'undefined'
  const volume = 0.9
  const hasLine = (id, text) => catalog.has(id + '\n' + text)
  function meter(line) {
    if (!meters.has(line))
      meters.set(line, envelope(buffer, line.start, line.duration))
    return meters.get(line)
  }
  function prepare() {
    if (loading || muted) return loading
    let decoder = soundtrack.context
    if (offline) {
      offline = false
      try {
        // This context has no speakers. A gesture is still required to play.
        decoder = new OfflineAudioContext(1, 1, voiceRate)
      } catch {
        // A regular context can decode on the first gesture instead.
      }
    }
    if (!decoder) return
    loading = decoder
      .decodeAudioData(bytesOf(encoded).buffer)
      .then((audio) => (buffer = audio))
      .catch(() => {
        loading = null
        if (decoder !== soundtrack.context) return prepare()
        onError()
      })
    return loading
  }
  function stop() {
    ticket++
    waiting = false
    stream?.abort()
    if (!live) return
    const { source, level } = live
    live.heard?.(0)
    live = null
    const t = source.context.currentTime
    level.gain.cancelScheduledValues(t)
    level.gain.setTargetAtTime(0, t, 0.005)
    source.stop(t + 0.025)
  }
  function settings(mute) {
    if (muted !== mute && mute) stop()
    muted = mute
  }
  // One gain node per utterance, one source per PCM block. Schedule on the
  // hardware clock: a late UI frame must never insert a gap between blocks.
  function speak(
    core,
    id,
    text,
    { started, continuation, reply = false } = {},
  ) {
    const context = soundtrack.context
    if (muted || !context || !text || (!core?.Channel && !hasLine(id, text)))
      return Promise.resolve(false)
    stop()
    const request = ticket
    const level = context.createGain()
    level.gain.value = volume
    level.connect(soundtrack.output || context.destination)
    return new Promise((resolve) => {
      let end = 0,
        done = false,
        timer,
        generating = false,
        heard
      const parts = []
      const cancel = () => core.invoke('interrupt_speech').catch(() => {})
      function finish(abort = false) {
        if (stream !== playback) return
        if (!abort && (!done || parts.length)) return
        clearTimeout(timer)
        stream = null
        if (abort) {
          const now = context.currentTime
          level.gain.setTargetAtTime(0, now, 0.005)
          for (const part of parts)
            part.source.stop(Math.min(part.at + part.duration, now + 0.025))
          if (typeof heard === 'function') heard(0)
          if (generating) cancel()
          setTimeout(() => level.disconnect(), 45)
        } else level.disconnect()
        resolve(!abort && !!end)
      }
      const playback = (stream = { parts, abort: () => finish(true) })
      // Allow long answers to play through. Only a stalled producer times out.
      function expectAudio() {
        clearTimeout(timer)
        timer = setTimeout(() => {
          if (stream === playback) stop()
        }, 20000)
      }
      function run(text, more) {
        const span = { from: Infinity, to: 0 }
        let first = true,
          closed = false
        const active = () => request === ticket && stream === playback && !done
        function complete() {
          closed = true
          generating = false
          if (more) {
            expectAudio()
            more.then(
              (rest) => {
                if (!active()) return
                if (rest) return run(rest)
                clearTimeout(timer)
                done = true
                finish()
              },
              () => finish(true),
            )
            return
          }
          clearTimeout(timer)
          done = true
          finish()
        }
        function schedule(samples, line, length) {
          const start = line?.start ?? 0
          const duration = line?.duration ?? length / voiceRate
          const source = context.createBufferSource()
          source.buffer = samples
          source.connect(level)
          const now = context.currentTime
          const rate = context.sampleRate || voiceRate
          const frame = (t) => Math.round(t * rate) / rate
          const at = end > now ? end : frame(now + (end ? 0.012 : 0.05))
          const shape = line ? meter(line) : envelope(samples, start, duration)
          if (shape.last) {
            span.from = Math.min(span.from, at + shape.first)
            span.to = at + shape.last
          }
          if (first) {
            first = false
            if (!end) started?.()
            heard = remember(
              text,
              duration + at - now,
              line?.heard || [],
              reply || !!end,
            )
          }
          end = frame(at + duration)
          if (typeof heard === 'function') heard(end - now)
          const part = {
            id,
            text,
            power: shape.power,
            span,
            duration,
            at,
            source,
          }
          parts.push(part)
          source.onended = () => {
            source.disconnect()
            const index = parts.indexOf(part)
            if (index !== -1) parts.splice(index, 1)
            finish()
          }
          if (line) source.start(at, start, duration)
          else {
            source.start(at)
            // An explicit stop keeps the last interpolated frame. Using a
            // duration or the end of a buffer here can truncate it instead.
            if (length < samples.length) source.stop(end)
          }
        }
        expectAudio()
        const known = catalog.get(id + '\n' + text)
        if (known && (buffer || encoded)) {
          const reuse = () => {
            if (!active()) return
            if (!buffer || !meter(known).last) return generate()
            schedule(buffer, known)
            complete()
          }
          if (buffer) reuse()
          else prepare().then(reuse)
          return
        }
        generate()
        function generate() {
          if (!core?.Channel) return finish(true)
          generating = true
          const audio = new core.Channel()
          let tail = new Float32Array(0)
          audio.onmessage = (data) => {
            if (!active() || closed) return
            const pcm = new Int16Array(data)
            expectAudio()
            const size = tail.length + pcm.length
            if (size) {
              const samples = context.createBuffer(1, size, voiceRate)
              const channel = samples.getChannelData(0)
              channel.set(tail)
              for (let i = 0; i < pcm.length; i++)
                channel[tail.length + i] = pcm[i] / 32768
              // The suffix starts the next buffer. It is only audible once.
              const n = pcm.length ? Math.max(0, size - lookAhead) : size
              tail = channel.slice(n)
              if (n) schedule(samples, null, n)
            }
            if (!pcm.length) complete()
          }
          core
            .invoke('synthesize', { id, text, audio })
            .then((ok) => {
              if (!ok && !closed) finish(true)
            })
            .catch(() => finish(true))
        }
      }
      run(text, continuation)
    })
  }
  function play(turns) {
    if (muted || !soundtrack.context || !turns.length) return
    stop()
    const context = soundtrack.context
    const request = ticket
    function next(i) {
      if (ticket !== request) return
      waiting = false
      if (!buffer || !turns[i] || muted || context.state === 'closed') return
      const { id, cue } = turns[i]
      const line = script[id]?.[cue]
      if (!line) return
      const { power, first, last } = meter(line)
      if (!last) return onError()
      const { start, duration, text, heard } = line
      const source = context.createBufferSource()
      source.buffer = buffer
      const level = context.createGain()
      level.gain.value = volume
      source.connect(level)
      level.connect(soundtrack.output || context.destination)
      const gap = i ? 0.095 : 0
      const at = context.currentTime + gap
      const span = { from: at + first, to: at + last }
      live = { id, text, at, power, span, duration, source, level }
      source.onended = () => {
        level.disconnect()
        if (request !== ticket) return
        live = null
        next(i + 1)
      }
      const update = remember(text, duration + gap, heard, i > 0)
      if (typeof update === 'function') live.heard = update
      source.start(at, start, duration)
    }
    if (buffer) next(0)
    else {
      waiting = true
      prepare().then(() => next(0))
    }
  }
  const face = { id: '', text: '', jaw: 0 }
  function speaking() {
    const active =
      live ||
      stream?.parts.find(
        (part) => part.source.context.currentTime < part.at + part.duration,
      )
    if (!active || muted) return null
    const state = active.source.context.state
    if (state && state !== 'running') return null
    const time = active.source.context.currentTime
    if (time < active.span.from || time >= active.span.to) return null
    const elapsed = time - active.at
    if (elapsed < 0 || elapsed >= active.duration) return null
    const index = Math.floor(elapsed * 100)
    const count = Math.min(4, active.power.length - index)
    let sum = 0
    for (let i = 0; i < count; i++) sum += active.power[index + i] ** 2
    const amplitude = Math.sqrt(sum / Math.max(1, count))
    const jaw = Math.min(1, Math.max(0, (amplitude - 0.009) * 9))
    face.jaw = face.id === active.id ? 0.44 * face.jaw + 0.56 * jaw : jaw
    face.id = active.id
    face.text = active.text
    return face
  }
  return {
    play,
    hasLine,
    speak,
    prepare,
    stop,
    settings,
    speaking,
    get busy() {
      return !!live || !!stream || waiting
    },
  }
}
