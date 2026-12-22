// Three notes, two partners. Timing belongs to the local scene clock. Pausing,
// window blur and leaving the pier cannot leave timers playing in the kitchen.
const melody = [
  [0, 1, 2],
  [2, 1, 0, 1],
  [0, 2, 1, 0, 2],
]
const tones = [523.25, 659.25, 784]

export function starlight(g, play, complete) {
  const bay = (g.bay = {
    phase: 'rest',
    meteor: 0,
    time: 0,
    lights: [],
    celebration: 0,
    flash: 0,
    note: -1,
    actor: '',
    step: 0,
    round: 0,
    error: 0,
    duet: 0,
    songs: 0,
    playIn: 0,
    lit: 0,
  })
  function launch() {
    if (bay.lights.length && bay.time - bay.lights.at(-1).start < 0.52)
      return false
    bay.lights.push({ start: bay.time, side: bay.lit % 2 ? 1 : -1 })
    bay.lit++
    for (const b of g.bears) b.heartTime = 2.15
    bay.celebration = 5.85
    play([523, 659, 784, 1046, 1318], 0.041)
    return true
  }
  function replay() {
    bay.phase = 'watch'
    bay.playIn = 0.56
    bay.step = bay.error = bay.flash = 0
    bay.actor = ''
  }
  function start() {
    for (const b of g.bears) b.heartTime = 0
    bay.round = bay.duet = 0
    replay()
  }
  function end() {
    bay.phase = 'rest'
    bay.error = bay.flash = 0
    bay.actor = ''
  }
  function strike(note, artist) {
    bay.flash = 0.43
    bay.note = note
    bay.actor = artist
    play([tones[note]], 0.11)
  }
  function key(n) {
    if (bay.phase !== 'echo' || n < 0 || n > 2 || bay.error > 0) return false
    strike(n, 'player')
    const bar = melody[bay.round]
    if (bar[bay.step] !== n) {
      bay.error = 0.7
      return false
    }
    bay.step++
    if (bay.step === bar.length) {
      bay.phase = 'done'
      bay.playIn = 1.12
      bay.duet++
      for (const b of g.bears) b.cheer = 0.75
    }
    return true
  }
  function tick(dt) {
    bay.time += dt
    for (const k of ['flash', 'error', 'playIn', 'celebration', 'meteor'])
      bay[k] = Math.max(0, bay[k] - dt)
    if (bay.lights.length && bay.time - bay.lights[0].start > 11)
      bay.lights.shift()
    for (const b of g.bears) {
      for (const k of ['heartTime', 'cheer', 'greeting', 'showOff'])
        b[k] = Math.max(0, (b[k] || 0) - dt)
    }
    if (bay.playIn > 0) return
    if (bay.phase === 'watch') {
      const bar = melody[bay.round]
      if (bay.step === bar.length) {
        bay.phase = 'echo'
        bay.step = 0
        bay.actor = ''
      } else {
        strike(bar[bay.step], (bay.step + bay.round) % 2 ? 'bubu' : 'yier')
        bay.playIn = 0.71
        bay.step++
      }
    } else if (bay.phase === 'done') {
      if (bay.round === melody.length - 1) {
        end()
        bay.songs++
        launch()
        complete()
      } else {
        bay.round++
        replay()
      }
    }
  }
  return {
    tick,
    key,
    end,
    launch,
    start,
    replay,
    get bar() {
      return melody[bay.round]
    },
  }
}
