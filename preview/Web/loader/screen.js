// What is on the screen, by role, name and place: read from the invisible page that screen readers use.
import { app, element, enter } from './app.js'
import { size } from './device.js'

export const all = (selector) => [...element('root').querySelectorAll(selector)]
export const nameOf = (e) => e.ariaLabel ?? e.placeholder ?? e.textContent
export const frameOf = (e) => ['left', 'top', 'width', 'height'].map((side) => parseFloat(e.style[side]))

/** Its own identifier, or else that of its content, which follows it and is hidden. */
function identifierOf(e) {
  if (e.dataset.id) return e.dataset.id
  for (let part = e.nextSibling; part?.ariaHidden === 'true'; part = part.nextSibling) {
    if (part.dataset.id) return part.dataset.id
  }
}

/** What a program should know about an element. What does not apply is left out. */
export function itemFor(e) {
  const [x, y, width, height] = frameOf(e)
  const role = e.role ?? { P: 'text', BUTTON: 'button', INPUT: 'field', TEXTAREA: 'field' }[e.tagName]
  const isTrue = (text) => (text ? text === 'true' : undefined)
  return {
    role,
    name: nameOf(e),
    identifier: identifierOf(e),
    value: e.value || (e.ariaValueNow && String(+(+e.ariaValueNow).toFixed(3))) || undefined,
    isOn: isTrue(e.ariaChecked),
    isSelected: e.ariaSelected === 'true' || e.ariaPressed === 'true' || undefined,
    isDisabled: e.disabled || e.ariaDisabled === 'true' || undefined,
    isOutside: x + width <= 0 || y + height <= 0 || x >= size().width || y >= size().height || undefined,
    frame: [x, y, width, height],
  }
}

export function lineFor(item) {
  const { role, name, identifier, value, isOn, isSelected, isDisabled, isOutside, isCovered, frame } = item
  const [x, y, width, height] = frame
  const parts = [
    role,
    JSON.stringify(name),
    identifier && `#${identifier}`,
    value && (role === 'field' ? JSON.stringify(value) : `at ${value}`),
    isOn !== undefined && (isOn ? 'on' : 'off'),
    isSelected && 'selected',
    isDisabled && 'disabled',
    isOutside && 'outside the screen',
    isCovered && 'covered',
    `at ${Math.round(x + width / 2)},${Math.round(y + height / 2)}`,
  ]
  return parts.filter(Boolean).join(' ')
}

/** Everything with a meaning, in reading order. The text of a button is hidden, as the button says it. */
export function items() {
  return all('*')
    .filter((e) => e.ariaHidden !== 'true' && nameOf(e))
    .map((e) => {
      const item = itemFor(e)
      // Nobody taps a text, so only what can be used is worth asking about.
      const isUsed = !['text', 'heading', 'img', 'progressbar'].includes(item.role)
      return { ...item, isCovered: (isUsed && !item.isOutside && !reachedPlace(e)) || undefined }
    })
    .filter((item) => item.role)
}
export const describe = () => items().map(lineFor).join('\n') || 'Nothing with a name is on the screen.'

/** The elements with this name or #identifier. If there are none, those that have it in their name. */
export function matches(name) {
  if (name.startsWith('#')) {
    const identified = all('*').filter((e) => `#${identifierOf(e)}` === name)
    if (identified.length) return identified
  }
  const named = all('*').filter((e) => nameOf(e) === name)
  if (named.length) return named
  const part = name.toLowerCase()
  return all('*').filter((e) => e.ariaHidden !== 'true' && nameOf(e)?.toLowerCase().includes(part))
}

/** Where a finger reaches an element: its middle, or else a part of it, as a row may have gaps. */
export function reachedPlace(e) {
  const [x, y, width, height] = frameOf(e)
  const shares = [0.5, 0.05, 0.95, 0.25, 0.75]
  for (const down of shares) {
    for (const across of shares) {
      const place = [x + width * across, y + height * down]
      enter(() => app.exports.ui_inspect(2, ...place))
      if (app.inspected.split(' ').includes(e.id.slice(1))) return place
    }
  }
}

/** Where a finger reaches the frontmost element with this name. It comes last. */
function find(name) {
  const found = matches(name)
  if (!found.length) throw new Error(`There is no “${name}” on the screen. This is what there is:\n\n${describe()}`)
  const names = [...new Set(found.map(nameOf))]
  if (names.length > 1) {
    throw new Error(`“${name}” could be ${names.map((each) => `“${each}”`).join(', ')}. Say which.`)
  }
  for (const e of found.reverse()) {
    const place = reachedPlace(e)
    if (place) return place
  }
  throw new Error(`“${name}” is covered or outside the screen. Scroll to it, or close what is in front.`)
}
export const placeOf = (name) => (/^\d+,\d+$/.test(name) ? name.split(',').map(Number) : find(name))
