// Two variations of a short original theme. Each column is an eighth note.
// A little swing on the off-beats keeps the mallets and bass conversational.
const daylight = [
  [48, 52, 55, 59],
  [47, 50, 55, 59],
  [45, 48, 52, 55],
  [43, 47, 50, 55],
  [41, 45, 48, 52],
  [40, 43, 48, 52],
  [38, 41, 45, 48],
  [43, 47, 50, 53],
]
const evening = [
  [45, 48, 52, 55],
  [40, 43, 47, 52],
  [41, 45, 48, 52],
  [48, 52, 55, 59],
  [38, 41, 45, 48],
  [40, 44, 47, 50],
  [45, 48, 52, 57],
  [43, 47, 50, 53],
]
const melody = [
  [76, 0, 79, 0, 83, 81, 79, 0],
  [0, 74, 76, 79, 0, 0, 74, 0],
  [72, 0, 69, 0, 72, 76, 79, 0],
  [74, 0, 0, 0, 0, 67, 69, 71],
  [72, 0, 77, 0, 76, 0, 72, 0],
  [0, 71, 72, 74, 76, 0, 79, 0],
  [77, 0, 76, 74, 0, 72, 69, 0],
  [71, 0, 74, 0, 0, 0, 0, 0],
  [0, 76, 79, 83, 84, 0, 79, 0],
  [83, 0, 79, 0, 74, 0, 71, 0],
  [0, 72, 76, 81, 0, 79, 76, 0],
  [74, 0, 67, 0, 0, 69, 71, 0],
  [72, 0, 76, 0, 81, 0, 0, 79],
  [0, 76, 72, 0, 67, 0, 69, 71],
  [72, 0, 69, 0, 74, 0, 71, 0],
  [72, 0, 0, 0, 0, 0, 0, 0],
]
const moon = [
  [69, 0, 72, 0, 0, 76, 0, 79],
  [71, 0, 67, 0, 0, 0, 0, 0],
  [69, 0, 72, 0, 76, 0, 0, 74],
  [72, 0, 0, 0, 67, 0, 64, 0],
  [65, 0, 69, 0, 0, 72, 74, 0],
  [71, 0, 68, 0, 64, 0, 0, 0],
  [69, 0, 0, 0, 0, 64, 69, 0],
  [67, 0, 0, 74, 0, 0, 0, 0],
]
export const pace = (night) => (night ? 0.32 : 0.276)
export function measure(step, night = false) {
  const bar = Math.floor(step / 8)
  const beat = step % 8
  const chord = (night ? evening : daylight)[bar % 8]
  const notes = []
  function add(instrument, midi, volume, delay = 0) {
    const hz = 440 * 2 ** ((midi - 69 + (bar % 32 >= 16 ? 5 : 0)) / 12)
    notes.push([instrument, hz, volume, delay])
  }
  const score = night ? moon : melody
  const n = score[bar % score.length][beat]
  if (n) add(night ? 'bell' : 'marimba', n, 0.038, beat % 2 ? 0.025 : 0)
  if (beat === 0 || beat === 4) add('bass', !beat ? chord[0] : chord[2], 0.061)
  if (beat === 2 || beat === 6 || (beat === 7 && bar % 4 === 1)) {
    for (let i = 0; i < 3; i++)
      add('pluck', chord[1 + i] + 12, 0.014, i * 0.014)
  }
  if (!night && bar % 4 !== 3) {
    if (beat === 0 || beat === 4) add('drum', 130, 0.031)
    if (beat % 2) add('brush', 440, 0.014, beat === 3 ? 0.021 : 0.009)
  }
  return notes
}

const durations = {
  bass: 0.67,
  marimba: 0.55,
  bell: 1.12,
  pluck: 0.32,
  drum: 0.18,
  brush: 0.081,
  wood: 0.11,
  pop: 0.156,
  coin: 0.42,
}
export const sampleRate = 24000
// Tiny mono instrument samples. Generate each pitch just once, then reuse it.
export function sample(type, f) {
  const seconds = durations[type]
  const data = new Float32Array(Math.round(seconds * sampleRate))
  let seed = 2341,
    previous = 0
  for (let i = 0; i < data.length; i++) {
    const t = i / sampleRate,
      u = t / seconds
    const a = 2 * Math.PI * t * f
    const sin = Math.sin
    let s
    switch (type) {
      case 'bell':
        s =
          sin(a) +
          0.32 * sin(a * 2.011) * Math.exp(-7 * t) +
          0.08 * sin(a * 3.91)
        break
      case 'coin':
        s = sin(a) + 0.24 * sin(1.51 * a) + 0.1 * sin(a * 2.02)
        break
      case 'marimba':
        s =
          sin(a) +
          (0.49 * sin(4.01 * a) + 0.117 * sin(7.34 * a)) * Math.exp(-24 * t)
        break
      case 'pluck':
        s = 0.83 * sin(a) + 0.24 * sin(a * 2.003) + 0.11 * sin(a * 3)
        break
      case 'bass':
        s = 0.75 * sin(a) + 0.235 * sin(a * 2) + 0.056 * sin(a * 3)
        break
      case 'pop':
        s = sin(a * (0.55 + u * 0.75))
        break
      case 'drum':
        s = sin(a * (1.07 - 0.434 * u))
        break
      case 'brush':
      case 'wood': {
        seed = (seed * 16807) % 2147483647
        const value = seed / 1073741824 - 1
        if (type === 'wood')
          s = 0.53 * sin(a) + 0.37 * sin(2.71 * a) + 0.35 * value
        else s = value - previous
        previous = value
        break
      }
    }
    const attack =
      type === 'wood' || type === 'brush'
        ? 0.0008
        : type === 'bass'
          ? 0.011
          : 0.0031
    data[i] =
      s *
      Math.min(1, t / attack) *
      Math.exp(-5.1 * u) *
      Math.min(1, (1 - u) * 35)
  }
  return data
}
const actions = {
  pick: [['pop', 624, 0.064]],
  tap: [
    ['wood', 312, 0.098],
    ['wood', 516, 0.025, 0.022],
  ],
  simmer: [
    ['pop', 286, 0.05],
    ['pop', 410, 0.047, 0.073],
    ['pop', 622, 0.032, 0.168],
  ],
  cut: [
    ['wood', 347, 0.082],
    ['marimba', 784, 0.043, 0.061],
  ],
  serve: [
    ['bell', 659, 0.05],
    ['coin', 988, 0.042, 0.09],
    ['bell', 1319, 0.04, 0.169],
  ],
  express: [
    ['marimba', 988, 0.068],
    ['marimba', 1175, 0.064, 0.096],
    ['marimba', 1568, 0.051, 0.17],
  ],
  ding: [
    ['bell', 932, 0.057],
    ['bell', 1175, 0.05, 0.08],
  ],
  hint: [['pop', 285, 0.035]],
}

export function soundtrack() {
  const buffers = new Map()
  let audio, sfx, band, output, samples
  let unlocked = false
  let nextBeat = 0,
    step = 0,
    night = false,
    playing,
    ducking = false,
    enabled = true
  function gain(bus, v) {
    bus.gain.cancelScheduledValues(audio.currentTime)
    bus.gain.setTargetAtTime(v, audio.currentTime, 0.023)
  }
  // Allocate the output graph before the first animated frame. Keep it
  // silent and suspended until the player actually interacts with the game.
  function prepare() {
    if (!audio && window.AudioContext) {
      try {
        audio = new window.AudioContext()
        sfx = audio.createGain()
        band = audio.createGain()
        band.gain.value = 0
        // A transparent copy of the game's own mix for local echo rejection.
        output = audio.createAnalyser()
        output.fftSize = audio.sampleRate > 54000 ? 32768 : 16384
        output.connect(audio.destination)
        sfx.connect(output)
        band.connect(output)
        if (!unlocked && audio.state === 'running')
          audio.suspend().catch(() => {})
      } catch {
        audio = null
      }
    }
  }
  function unlock() {
    const first = !unlocked
    unlocked = true
    prepare()
    if (audio && (first || audio.state === 'suspended'))
      audio.resume().catch(() => {})
  }
  function playTo(bus, notes, when) {
    for (const [type, hz, volume, offset = 0] of notes) {
      const key = type + hz
      if (!buffers.has(key)) {
        const data = sample(type, hz)
        const clip = audio.createBuffer(1, data.length, sampleRate)
        clip.copyToChannel(data, 0)
        buffers.set(key, clip)
      }
      const source = audio.createBufferSource()
      source.buffer = buffers.get(key)
      const level = audio.createGain()
      level.gain.value = volume
      source.connect(level)
      level.connect(bus)
      source.start(when + offset)
    }
  }
  function play(chime, volume = 0.056) {
    if (!enabled || !unlocked || !audio || !chime) return
    const notes =
      typeof chime === 'string'
        ? actions[chime]
        : chime.map((n, i) => ['marimba', n, volume, i * 0.081])
    if (notes) playTo(sfx, notes, audio.currentTime)
  }
  function effects(sound) {
    enabled = sound
    if (audio) gain(sfx, enabled ? 1 : 0)
  }
  function reference(token) {
    // Only the native listener requests a snapshot. No system/other-app audio.
    const count =
      enabled && output && audio.state === 'running'
        ? Math.min(
            4800,
            Math.floor((output.fftSize * 16000) / audio.sampleRate),
          )
        : 0
    const packet = new Float32Array(count + 1)
    new Uint32Array(packet.buffer)[0] = token
    if (count) {
      samples ||= new Float32Array(output.fftSize)
      output.getFloatTimeDomainData(samples)
      const stride = audio.sampleRate / 16000
      for (let i = 0; i < count; i++) {
        const at = samples.length - 1 - i * stride
        const j = Math.floor(at)
        packet[count - i] =
          samples[j] + ((samples[j + 1] ?? samples[j]) - samples[j]) * (at - j)
      }
    }
    return new Uint8Array(packet.buffer)
  }
  function update(sound, music, afterDark, speaking = false) {
    if (!unlocked || !audio) return
    const active = !!(sound && music && !document.hidden && document.hasFocus())
    if (enabled !== sound) effects(sound)
    if (playing !== active || ducking !== speaking) {
      playing = active
      ducking = speaking
      gain(band, active ? (ducking ? 0.3 : 0.77) : 0)
    }
    if (!active) return
    if (night !== !!afterDark) {
      night = !!afterDark
      step = nextBeat = 0
    }
    if (audio.currentTime + 0.061 < nextBeat) return
    nextBeat = Math.max(nextBeat, audio.currentTime)
    playTo(band, measure(step++, night), nextBeat)
    nextBeat += pace(night)
  }
  return {
    prepare,
    unlock,
    update,
    play,
    effects,
    reference,
    get output() {
      return output
    },
    get musicPlaying() {
      return !!playing
    },
    get context() {
      return unlocked ? audio : null
    },
  }
}
