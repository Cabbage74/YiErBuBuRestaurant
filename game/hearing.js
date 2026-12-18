import { clean, confirmSpeech, normalize, standStill } from './language.js'

// Independent pinyin and dictation are observations of ONE utterance. The
// auxiliary decoder favors the names, so its output alone is never a command.
const known = /^(一二|布布)/
const group = /^(你俩|你们|大家|两位|两只|全体|小熊们|都)/
const ordinal = /^第?二(?:号|锅|碗|份|个|次|道|关|星|十)/
const protectedStart =
  /^(我|我们|咱|别|没|不要|不用|不想|不是|不去|不送|不切|不做|不拿|不能|不了|不让|不需要|不负责|不喜欢|不不不我)/
const command =
  /^(你|帮|麻烦|给|先|过来|去|来|请|把|负责|接|继续|休息|别|不要|不准|不许|站住|停|等|现在|快|自己|做|拿|送|切|煮|换|下锅|干活|在干|喜欢|还差|最喜|和一二|和布布)/
const weakCall =
  /^(?:[一伊依医幺燕婴也亦易][二儿尔而耳药要呀]|[波伯补布步部卜][波伯补布步部卜]|你要|负不|不步|不布|不补|不不)/

function sounds(phones) {
  const syllables = phones.normalize('NFD').replace(/[^a-z]/g, '')
  if (/^(?:di)?y[ie]er/.test(syllables)) return '一二'
  if (/^(?:ta)?bubu/.test(syllables)) return '布布'
  return ''
}

// Only align the address. Never copy a speculative verb, change a dish,
// consume a negation, or borrow an earlier turn's transcript.
function align(raw, name, evidence, sound) {
  if (
    raw.length <= 2 &&
    sound &&
    !command.test(raw) &&
    !/^(?:好|嗯|哦|啊|谢谢|不|收到)$/.test(raw)
  )
    return name
  if (
    standStill(raw) ||
    /^(你去|你帮|你来|你先|你负责|帮我|麻烦|负责|去|做|切|煮|拿|送|继续|休息)/.test(
      raw,
    )
  ) {
    if (
      sound ||
      evidence.some((s) => s.length >= 2 && raw.startsWith(s)) ||
      (evidence.includes('') && evidence.some((s) => s && raw.startsWith(s)))
    )
      return name + raw
    return ''
  }
  for (const n of [2, 1, 3]) {
    const left = raw.slice(0, n)
    const rest = raw.slice(n)
    if (!command.test(rest) && !standStill(rest)) continue
    if (
      left.includes('不') &&
      !/^(?:不不|不步|不补|不布|不波|不顾|姑不|不过|不如|不把|负不|布不|步不|夫不)$/.test(
        left,
      )
    ) {
      // A clipped repeated syllable may precede 你/帮, never a bare verb.
      if (!(left === '不' && /^(你|帮|先别|先不|不准|不许)/.test(rest)))
        continue
    }
    if (/^(?:不不|不补)$/.test(left) && /^(切|煮|拿|送|做)/.test(rest)) continue
    const match = evidence.some(
      (s) => s.length >= 2 && (s.startsWith(rest) || rest.startsWith(s)),
    )
    if (match || (sound && (n === 2 || weakCall.test(left) || left === '不')))
      return name + rest
  }
  return ''
}

export function hearRequest(
  text,
  { phones = '', readings = [], prohibition = '' } = {},
) {
  const raw = clean(text)
  const words = confirmSpeech(raw, prohibition)
  if (
    /^(一二|布布)不准[抖重冻多的]$/.test(words) &&
    readings.some((s) => normalize(s) === words.slice(0, 2) + '不准动')
  )
    return { words: words.slice(0, 2) + '不准动', basis: '同句复核' }
  if (
    /^(一二|布布).*把[它他]签了$/.test(words) &&
    readings.some((s) => normalize(s) === words.replace('签了', '切了'))
  )
    return { words: words.replace('签了', '切了'), basis: '同句复核' }
  if (
    /^(?:一二|布布)?(?:不要|别|不用)怂$/.test(words) &&
    readings.some((s) => normalize(s) === words.slice(0, -1) + '送')
  )
    return { words: words.slice(0, -1) + '送', basis: '同句复核' }
  const unchanged = { words, basis: raw === words ? '' : '同音纠正' }
  if (
    !raw ||
    group.test(words) ||
    ordinal.test(raw) ||
    protectedStart.test(raw)
  )
    return unchanged
  if (known.test(words)) return unchanged

  const sound = sounds(phones)
  if (/^姑姑(?:你|先|帮|请|去)/.test(raw) && /^b [ùúūǔ] /.test(phones))
    return { words: '布布' + words.slice(2), basis: '句首读音' }
  const candidates = new Map()
  for (const reading of readings) {
    const earlier = normalize(reading)
    const name = known.exec(earlier)?.[0]
    if (!name || ordinal.test(clean(reading))) continue
    if (!candidates.has(name)) candidates.set(name, [])
    candidates.get(name).push(earlier.slice(2))
  }
  const name = sound || (candidates.size === 1 ? [...candidates.keys()][0] : '')
  if (!name) return unchanged
  const fixed = align(raw, name, candidates.get(name) || [], sound)
  if (!fixed) return unchanged
  return {
    words: confirmSpeech(fixed, prohibition),
    basis: sound ? '句首读音' : '同句复核',
  }
}

export function needsName(words) {
  return (
    standStill(words) &&
    !/一二|布布|你俩|你们|大家|两位|两只|都|全体|小熊们/.test(words)
  )
}
