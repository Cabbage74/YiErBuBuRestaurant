// Decode one mono track, with silence on either side of each line for MP3
// padding. Keep it at the recorded rate instead of upsampling the entire bank.
function bytesOf(encoded) {
  if (Uint8Array.fromBase64) return Uint8Array.fromBase64(encoded)
  const raw = atob(encoded)
  const bytes = new Uint8Array(raw.length)
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i)
  return bytes
}

export function voiceTrack(soundtrack, encoded, script, remember, onError) {
  let buffer,
    loading,
    live,
    ticket = 0,
    waiting = false,
    muted = false,
    quiet = false
  let offline = typeof OfflineAudioContext !== 'undefined'
  function prepare() {
    if (loading || muted) return loading
    let decoder = soundtrack.context
    if (offline) {
      offline = false
      try {
        // This context has no speakers. A gesture is still required to play.
        decoder = new OfflineAudioContext(1, 1, 24000)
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
    if (!live) return
    const { source, level } = live
    live = null
    const t = source.context.currentTime
    level.gain.cancelScheduledValues(t)
    level.gain.setTargetAtTime(0, t, 0.007)
    source.stop(t + 0.035)
  }
  function settings(mute, mic) {
    if (muted !== mute && mute) stop()
    muted = mute
    if (mic !== quiet && live) {
      const t = live.source.context.currentTime
      live.level.gain.setTargetAtTime(mic ? 0.42 : 0.9, t, 0.025)
    }
    quiet = mic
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
      const { start, duration, text, heard } = line
      const source = context.createBufferSource()
      source.buffer = buffer
      const level = context.createGain()
      level.gain.value = quiet ? 0.42 : 0.9
      source.connect(level)
      level.connect(context.destination)
      const gap = i ? 0.095 : 0
      const at = context.currentTime + gap
      live = { id, cue, text, at, start, duration, source, level }
      source.onended = () => {
        level.disconnect()
        if (request !== ticket) return
        live = null
        next(i + 1)
      }
      remember(text, duration + gap, heard, i > 0)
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
    if (!live) return null
    const elapsed = live.source.context.currentTime - live.at
    if (elapsed < 0 || elapsed >= live.duration) return null
    const sample = buffer.getChannelData(0)
    const offset = Math.floor((live.start + elapsed) * buffer.sampleRate)
    const end = Math.min(
      offset + Math.ceil(buffer.sampleRate * 0.042),
      sample.length,
    )
    let power = 0
    for (let i = offset; i < end; i += 6) power += sample[i] * sample[i]
    const amplitude = Math.sqrt((power * 6) / Math.max(1, end - offset))
    const jaw = Math.min(1, Math.max(0, (amplitude - 0.009) * 9))
    face.jaw = face.id === live.id ? 0.44 * face.jaw + 0.56 * jaw : jaw
    face.id = live.id
    face.text = live.text
    return face
  }
  return {
    play,
    prepare,
    stop,
    settings,
    speaking,
    get busy() {
      return !!live || waiting
    },
  }
}
