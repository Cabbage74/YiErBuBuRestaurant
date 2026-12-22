// Only speech that passes this boundary can interrupt a bear or enter
// a conversation. Inputs are the game's playback schedule and ASR events.
import { clean, normalize, standStill } from './language.js'
import { hearRequest } from './hearing.js'
import { hearTurn } from './mind.js'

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

// A transcript that overlaps our own output is not evidence of a new chat
// turn, however many words the decoder invents. During playback require a
// distinct call, a clear instruction or a short personal interjection.
// Once a new utterance begins after playback, conversation is unrestricted.
function interrupts(words, lines, finished) {
  const turn = hearTurn(words)
  if (turn.type === 'quiet' || standStill(words)) return true
  if (/^姑[姑公]你/.test(words) && standStill(words.slice(2))) return true
  const name = /^(一二|布布|你们|你俩)/.exec(words)?.[0]
  if (name) {
    // The partners also call one another. A distorted copy of that call
    // must not turn into a player response (including the name alone).
    return !lines.some(
      (s) =>
        s.includes(name) &&
        (words === name || s.includes(words.slice(0, 4)) || nearEcho(s, words)),
    )
  }
  if (turn.type === 'order')
    return (
      /^(?:我来|我负责|你去|你帮|帮我|请|麻烦|改|换|别|不要|不准|不许|取消)/.test(
        words,
      ) && !lines.some((s) => s.startsWith(words.slice(0, 2)))
    )
  return (
    finished &&
    /^(?:(?:我?今天|我好|我很|我有点).+|晚安|再见)/.test(words) &&
    !lines.some((s) => s.includes(words.slice(0, 2)))
  )
}

// Dictation and the phonetic decoder hear the same input. A note can
// become a whole phrase in one and just one syllable in the other. The
// phonetic decoder only covers the onset, so check only short phrases.
function weakTranscript(text, kind, elapsed, phones, evidence, music) {
  if (text.length > 3 || !/^[\u3400-\u9fff]+$/.test(text)) return false
  const { spelling, hypothesis } = evidence
  const words = phones ? hearRequest(text, { phones }).words : normalize(text)
  if (standStill(words) || (text.length > 1 && /^(一二|布布)/.test(words)))
    return false
  // Short guesses are unstable even through headphones (e.g. a key
  // click). Only the final can start a turn or stop a pending reply.
  if (kind === 'partial' || kind === 'draft') return music || elapsed != null
  if (kind !== 'utterance' || elapsed == null) return false
  if (hearTurn(words).type === 'order') return false
  if (music && elapsed > 1100 * text.length) return true
  const fold = (s) => s.normalize('NFD').replace(/\p{M}/gu, '')
  if (text.length === 1) {
    if (!music || /^[好不切拿送煮等来走]$/.test(text)) return false
    return (
      !spelling ||
      /^[我你他她它这那]$/.test(text) ||
      spelling !== phones.replaceAll(' ', '')
    )
  }
  if (!phones) {
    // A click can open VAD, start with a non-verbal sound and end as
    // two unrelated words. With no phonetic result, look for agreement
    // with the last draft, even when the music is off. The phonetic
    // model is optional, so a stable short greeting must still work.
    if (hypothesis) return ![...text].some((c) => hypothesis.includes(c))
    return music && elapsed < 480
  }
  const heard = []
  let initial = ''
  for (const part of fold(phones).split(' ')) {
    if (!/[aeiou]/.test(part)) initial = part
    else {
      heard.push(initial + part)
      initial = ''
    }
  }
  if (music && heard.length < 2) return true
  if (!spelling || !heard.length) return false
  const expected = fold(spelling).split(' ')
  // With only two syllables, sharing just a pronoun says little. Require
  // the other syllable to be close, e.g. leng/neng, in the right order.
  if (expected.length === 2 && heard.length >= 2) {
    // There can also be a stray syllable at the edge of a segment.
    for (let start = 0; start + 1 < heard.length; start++) {
      const pair = heard.slice(start, start + 2)
      if (
        expected.some((s, i) => s === pair[i]) &&
        expected.every((s, i) => s === pair[i] || nearEcho(s, pair[i]))
      )
        return false
    }
    return true
  }
  // A missing syllable is possible. Don't count the same sound twice.
  let misses = 0
  for (const syllable of expected) {
    const index = heard.indexOf(syllable)
    if (index < 0) misses++
    else heard.splice(index, 1)
  }
  return misses > 1
}

export function echoGuard(now = () => performance.now(), music = () => false) {
  let history = []
  function remember(text, duration, variants = [], continuation = false) {
    const start = now()
    // A single VAD segment can last 24 seconds, span both bears and arrive
    // late. Store only their scheduled words and times, never mic audio.
    history = history.filter((line) => start - line.end < 27000)
    // The gap between partners is shorter than the recognizer's silence
    // window. Keep both halves until the combined transcript can arrive.
    const end = start + duration * 1000
    const grace = continuation ? 1600 : 1100
    const until = end + grace
    const previous = continuation && history.at(-1)
    if (previous) previous.until = until
    const line = {
      start,
      end,
      until,
      question: /[？?]\s*$/.test(text),
      words: [...new Set([text, ...variants].map(clean).filter(Boolean))],
    }
    history.push(line)
    // A streamed line has no known duration until its last PCM block arrives.
    return (remaining) => {
      line.end = now() + remaining * 1000
      if (!remaining) line.question = false
      line.until = line.end + (remaining ? grace : 1100)
      if (previous) previous.until = line.until
    }
  }
  function filter(raw, kind, onset, phones = '', evidence = {}) {
    const time = now()
    const preview = kind === 'partial' || kind === 'draft'
    // A music note can open VAD before the actor starts. Include every
    // line crossed by that segment. System dictation may omit the onset.
    const during = (line) =>
      onset != null
        ? onset <= line.end + 220 && time >= line.start
        : kind === 'segment' && time <= line.end + 700
    const recent = history.filter((line) => line.until > time || during(line))
    const overlapping = new Set(recent.filter(during))
    // An unstable name or verb must not stop the actor, shorten the
    // reference window or contaminate the following final's name.
    if (preview && overlapping.size) return ''
    // Marimba and bass notes occasionally decode as a standalone hum.
    // Don't interrupt a reply for that sound. Keep the rest of a sentence.
    let text = clean(raw)
    if (/^[啧咳唔哼呃]+$/.test(text)) return ''
    if ((preview || recent.length || music()) && /^[嗯唔哼呃哦啊]+$/.test(text))
      return ''
    if (
      weakTranscript(
        text,
        kind,
        onset == null ? null : time - onset,
        phones,
        evidence,
        music(),
      )
    )
      return ''
    // Under reverberation the music sometimes decodes as "好的". Wait
    // for the final before interrupting and check its independent reading
    // when available. Never gate a longer request starting with 好.
    if (music() && /^好[的啊呀]?$/.test(text)) {
      if (preview) return ''
      if (phones && !/(?:^| )h [aāáǎà]o(?: |$)/.test(phones)) return ''
    }
    if (!recent.length) return raw
    const candidates = recent
      .flatMap((line) => line.words)
      .sort((a, b) => b.length - a.length)
    // When a player calls the other bear, ASR may prefix the new name
    // with just the middle of a streamed sentence. Only cut a verified
    // speaker fragment, never a player's correction or a quoted example.
    if (!/^(?:一二|布布)/.test(normalize(text))) {
      for (const { index } of text.matchAll(
        /一二|布布|步步|步布|瀑布|第二|不不|你俩|你们/g,
      )) {
        if (index < 3 || index > 60) continue
        const prefix = text.slice(0, index)
        const next = text.slice(index)
        if (
          /^(?:一二|布布|你俩|你们)(?:你|我|能|先|别|帮|请|等|停|不准|今天|听|比|自己)/.test(
            normalize(next),
          ) &&
          [...overlapping].some((line) =>
            line.words.some(
              (s) =>
                (s.includes(prefix) ||
                  (prefix.length >= 4 && s.endsWith(prefix.slice(-4)))) &&
                !s.includes(next.slice(0, 2)),
            ),
          )
        ) {
          text = next
          break
        }
      }
    }
    const normalized = normalize(text)
    // A preliminary guess must not cut the actor off mid-word.
    if (preview && time < recent.at(-1).end + 490) {
      const lead = /^(一二|布布|我负责|我来|你们|你俩|你去|你帮)/.exec(
        normalized,
      )
      if (
        !/停|别|不准|不许|改|换|取消|站住/.test(normalized) &&
        (!lead || candidates.some((line) => line.startsWith(lead[0])))
      )
        return ''
    }
    if (/^(布布|一二)$/.test(normalized))
      return overlapping.size && !interrupts(normalized, candidates) ? '' : raw
    for (let i = 0; i < recent.length && text; i++) {
      if (i && /^(布布|一二)$/.test(normalize(text))) return text
      // Match a misheard name only with the same complete spoken line.
      // Leave any following player words untouched, including negations.
      const addressed = text
        .replace(/^(第二|一儿|燕儿)/, '一二')
        .replace(/^(瀑布|步步|步布|不不)/, '布布')
      if (
        addressed !== text &&
        candidates.some((line) => line.length > 2 && addressed.startsWith(line))
      )
        text = addressed
      if (candidates.includes(text)) return ''
      // "看我切菜" can come back as "我切菜" and reassign the job to
      // the player. Match the role against its own speaker's time window.
      if (/^我(来|负责)?(切菜|煮汤|下锅|送餐)$/.test(text)) {
        const clipped = recent.some(
          (line) =>
            (during(line) ||
              (onset == null &&
                time <= line.end + 700 &&
                (kind === 'segment' || !/^我(来|负责)/.test(text)))) &&
            line.words.some(
              (s) =>
                s.includes(text) ||
                s.replace(/我(?:来|负责)/, '我').includes(text),
            ),
        )
        return clipped && text === clean(raw) ? '' : text
      }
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
      // Stripping one bear's sentence doesn't vouch for the next one.
      // A single segment can contain several consecutive kitchen calls.
      const source = [...overlapping].find((line) => line.words.includes(edge))
      if (source) overlapping.delete(source)
      text = text.startsWith(edge)
        ? text.slice(edge.length)
        : text.slice(0, -edge.length)
    }
    // An identified prefix may have been joined to a genuine follow-up.
    // Otherwise guard even long and completely unrelated mistranscriptions.
    if (overlapping.size) {
      const finished = [...overlapping].every((line) => time > line.end + 250)
      // A clipped name can still be supported by the independent onset.
      // Never use that onset after removing a speaker prefix.
      const words =
        text === clean(raw) && phones
          ? hearRequest(text, { phones }).words
          : normalize(text)
      if (!interrupts(words, candidates, finished)) return ''
    }
    return text
  }
  function asked() {
    const line = history.at(-1)
    return line?.question && now() >= line.end && now() < line.end + 7000
  }
  return { remember, filter, asked }
}
