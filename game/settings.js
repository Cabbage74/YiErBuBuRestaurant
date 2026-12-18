import { setupPreview } from './view.js'

const storageKey = 'lagoon-kitchen.poseDegrees'
const defaultAngle = 20
const maxAngle = 46 // The original body and head pivots add up to 0.8 radians.
function readAngle() {
  try {
    const value = localStorage.getItem(storageKey)
    if (
      value !== null &&
      value.trim() !== '' &&
      Number.isInteger(+value) &&
      +value >= 0 &&
      +value <= maxAngle
    )
      return +value
  } catch {
    /* Storage can be disabled for local files. */
  }
  return defaultAngle
}
export function setupSettings() {
  const dialog = document.getElementById('preferences')
  const slider = document.getElementById('angle')
  const output = document.getElementById('degrees')
  const pose = document.getElementById('pose')
  let preferred = readAngle(),
    current = preferred,
    drawPreview
  let previewTime = 0
  function display(angle) {
    current = angle
    pose.textContent = angle + '°'
    slider.value = angle
    output.value = angle + '°'
    slider.setAttribute('aria-valuetext', angle + ' 度')
    slider.style.setProperty('--fill', (100 * angle) / maxAngle + '%')
  }
  function save(angle) {
    display(angle)
    preferred = angle
    try {
      localStorage.setItem(storageKey, String(angle))
    } catch {
      /* Keep it for this session. */
    }
  }
  display(current)
  slider.oninput = () => save(slider.valueAsNumber)
  document.getElementById('defaults').onclick = () => save(defaultAngle)
  document.getElementById('done').onclick = () => dialog.close()
  dialog.onclose = () => document.getElementById('settings').blur()
  return {
    get active() {
      return dialog.open
    },
    get tilt() {
      return current / maxAngle
    },
    open() {
      drawPreview ??= setupPreview(document.getElementById('preview'))
      dialog.showModal()
      this.preview(0)
    },
    preview(dt, speaker) {
      previewTime += dt
      drawPreview(previewTime, this.tilt, speaker)
    },
    compare() {
      // Temporary comparisons don't overwrite the user's preferred angle.
      const choices = [...new Set([preferred, maxAngle, 0])]
      display(choices[(choices.indexOf(current) + 1) % choices.length])
    },
  }
}
