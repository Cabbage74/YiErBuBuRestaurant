// Intent and order state stay in the kitchen. Here we only pick voices and
// decide when the partners have room for an unsolicited remark.
const duets = new Set([
  'hello',
  'heart',
  'holiday',
  'wish',
  'food',
  'smell',
  'taste',
  'finish',
  'dear',
  'miss',
  'sleep',
])
const alternate = {
  auto: 'busy',
  prep: 'ok',
  cook: 'ok',
  deliver: 'onit',
  give: 'onit',
  take: 'onit',
  fetch: 'onit',
}
export function conversations(player) {
  let previous = 'bubu',
    shift = 0,
    triples = 0,
    next = 0,
    chatted = false
  const recent = {}
  function respond(lines) {
    // A roll call includes an implicit "you two cover the rest". Only the
    // last actual assignment for each bear needs to be acknowledged.
    const named = lines.filter((line) => line.id !== 'both')
    let turns
    if (named.length)
      turns = [...new Map(named.map((line) => [line.id, line])).values()]
    else {
      const cue = lines.at(-1)?.cue
      if (!cue) return
      turns = duets.has(cue)
        ? [
            { id: 'yier', cue },
            { id: 'bubu', cue },
          ]
        : [{ id: previous === 'yier' ? 'bubu' : 'yier', cue }]
    }
    turns = turns.map(({ id, cue }) => {
      previous = id
      if (recent[id] === cue && alternate[cue]) cue = alternate[cue]
      recent[id] = cue
      return { id, cue }
    })
    player.play(turns)
  }
  function say(id, cue) {
    respond([{ id, cue }])
  }
  function begin(g, inviteVoice = false) {
    shift++
    triples = 0
    next = 8
    chatted = false
    if (g.learning) {
      respond([
        { id: 'yier', cue: inviteVoice ? 'callMe' : 'lesson' },
        { id: 'bubu', cue: 'pickUp' },
      ])
      return
    }
    if (inviteVoice) return say('bubu', 'callMe')
    const hour = new Date().getHours()
    say(
      'both',
      g.level.night
        ? 'night'
        : hour >= 5 && hour < 11 && shift === 1
          ? 'morning'
          : 'start',
    )
  }
  function update(g, speaking, listening) {
    if (g.mode !== 'play') return
    const elapsed = g.level.time - g.left
    const triple = g.triples > triples
    triples = g.triples
    if (speaking || player.busy) {
      next = Math.max(next, elapsed + 4)
      return
    }
    if (g.left < 3 || g.bears.every((b) => b.paused)) return
    const speaker = g.yier.paused ? 'bubu' : g.bubu.paused ? 'yier' : 'both'
    const handoff = g.events.find((e) => e[2])?.[2]
    if (triple) say(speaker, 'triple')
    else if (handoff) respond([handoff])
    else if (elapsed < next) return
    else if (g.events.some(([type]) => type === 'express')) say(speaker, 'rush')
    else if (
      g.events.some(([type]) => type === 'serve') &&
      (g.served === 1 || g.combo === 3 || g.combo === 7)
    )
      say(speaker, g.served === 1 ? 'paid' : 'combo')
    else if (
      g.events.some(([type]) => type === 'ding') &&
      (g.leaveServing || g.served === 0)
    )
      say(speaker, 'ready')
    else if (
      !chatted &&
      elapsed > 20 &&
      g.left > 20 &&
      !g.express &&
      speaker === 'both' &&
      (g.stations.pot1.timer || g.stations.pot2.timer)
    ) {
      chatted = true
      say(speaker, shift % 2 ? 'smell' : 'taste')
    } else if (g.left <= 12 && g.left >= 10) say(speaker, 'last')
    else return
    next = elapsed + (listening ? 16 : 12)
  }
  return { begin, update, respond, say }
}
