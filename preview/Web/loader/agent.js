// Lets a program use the app through the command line: read what is on the screen, tap, type, scroll, look.
import { app, element, encode, enter, pass, sendEvent } from './app.js'
import { choosable, choose, information, size, view } from './device.js'
import { picture } from './gpu.js'
import { inspect } from './inspect.js'
import { mark, sendPair } from './pointer.js'
import { describe, frameOf, itemFor, items, matches, placeOf, reachedPlace } from './screen.js'

const pause = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds))

/** Waits until nothing moves any more, but not for what moves forever. */
async function settle() {
  await pause(60)
  for (let quiet = 0, tries = 0; quiet < 3 && tries < 100; tries++) {
    quiet = app.awaited === 2 ? 0 : quiet + 1
    await pause(30)
  }
}

/** Puts a finger down at the first place, takes it to the others, and lifts it. */
async function touch(places, holds = 50, step = 16) {
  const dot = element('touch')
  const go = (kind, place) => {
    dot.style.left = place[0] + 'px'
    dot.style.top = place[1] + 'px'
    enter(() => app.exports.ui_pointer(kind, ...place))
  }
  dot.hidden = false
  go(0, places[0])
  await pause(holds)
  for (const place of places.slice(1)) {
    go(1, place)
    await pause(step)
  }
  go(2, places.at(-1))
  // Long enough for people to see it.
  setTimeout(() => (dot.hidden = true), 250)
  await settle()
}

/** Two fingers around a place that move apart to `scale` times their distance and turn by some degrees. */
async function pinch(at, scale, degrees) {
  const nearest = 40
  const start = nearest * Math.max(1, 1 / scale)
  const fingers = (part) => {
    const distance = start * (1 + (scale - 1) * part)
    const angle = (degrees * part * Math.PI) / 180
    const [x, y] = [(Math.cos(angle) * distance) / 2, (Math.sin(angle) * distance) / 2]
    return [
      [at[0] - x, at[1] - y],
      [at[0] + x, at[1] + y],
    ]
  }
  for (let step = 0; step <= 12; step++) {
    mark(fingers(step / 12))
    sendPair(step ? 1 : 0, ...fingers(step / 12))
    await pause(16)
  }
  sendPair(2, ...fingers(1))
  setTimeout(() => mark(null), 250)
  await settle()
}

const between = (from, to) =>
  Array.from({ length: 13 }, (_, i) => from.map((start, axis) => start + ((to[axis] - start) * i) / 12))

const commands = {
  describe: () => {},
  tap(name, seconds) {
    const place = placeOf(name)
    // The label of a button is a text with the same name.
    const controls = matches(name).map(itemFor).filter((item) => item.role !== 'text')
    if (controls.length && controls.every((item) => item.isDisabled)) throw new Error(`“${name}” is disabled.`)
    return touch([place], Math.max(50, seconds * 1000))
  },
  pinch(name, scale, degrees) {
    if (!(scale > 0)) throw new Error('A pinch needs a number above 0, such as 2 to make something twice as large.')
    return pinch(placeOf(name), +scale, +degrees)
  },
  async swipe(name, to, milliseconds) {
    const from = placeOf(name)
    const { width, height } = size()
    // The name of a row is at its edge, where a finger would have no way to go.
    if (to === 'left') from[0] = Math.max(from[0], width * 0.4)
    if (to === 'right') from[0] = Math.min(from[0], width * 0.6)
    const far = { up: [0, -height * 0.4], down: [0, height * 0.4], left: [-width * 0.6, 0], right: [width * 0.6, 0] }[to]
    const inside = (value, end) => Math.min(end - 1, Math.max(1, value))
    const end = far ? [inside(from[0] + far[0], width), inside(from[1] + far[1], height)] : placeOf(to)
    await touch(between(from, end), 50, +milliseconds / 12 || 16)
  },
  async type(text, into, replaces, isEntered) {
    if (into) await commands.tap(into, 0)
    const field = document.activeElement
    if (!element('root').contains(field) || !('value' in field)) {
      throw new Error('No text field is active. Say which one with --into.')
    }
    field.value = replaces ? text : field.value + text
    const id = +field.id.slice(1)
    sendEvent(id, 'input', field.value)
    if (isEntered) sendEvent(id, 'enter')
    await settle()
  },
  async set(name, value) {
    const slider = matches(name).find((e) => e.role === 'slider')
    if (!slider) throw new Error(`There is no slider “${name}”. This is what there is:\n\n${describe()}`)
    if (!(value >= 0 && value <= 1)) throw new Error('A slider goes from 0 to 1.')
    if (!reachedPlace(slider)) throw new Error(`“${name}” is covered or outside the screen.`)
    const [x, y, width, height] = frameOf(slider)
    // The knob is 37 points wide, and its middle is the value.
    const place = (part) => [x + 18.5 + (width - 37) * part, y + height / 2]
    await touch(between(place(+slider.ariaValueNow), place(+value)))
  },
  async scroll(direction, amount, at) {
    const { width, height } = size()
    const [across, down] = [+amount || width * 0.8, +amount || height * 0.6]
    const far = { down: [0, down], up: [0, -down], right: [across, 0], left: [-across, 0] }
    if (!far[direction]) throw new Error('Scroll up, down, left or right.')
    const place = at ? placeOf(at) : [width / 2, height / 2]
    enter(() => app.exports.ui_wheel(...place, ...far[direction]))
    await pause(200)
    await settle()
  },
  async 'open-url'(url) {
    let isTaken = false
    enter(() => {
      const [text, length] = pass(encode(url))
      isTaken = app.exports.ui_open(text, length)
      app.exports.ui_free(text)
    })
    if (!isTaken) throw new Error(`Nothing took “${url}”. It is not a link, or no view on the screen has onOpenURL.`)
    await settle()
  },
  async show(name) {
    if (!choose(name)) throw new Error(`There is no “${name}”. There are: ${choosable().join(', ')}.`)
    await settle()
  },
}

/** What the app stored in UserDefaults. A running app has already read it, so changes need a restart. */
function defaults(action, key, value) {
  const prefix = 'app:'
  if (action === 'write' && key && value !== undefined) {
    // `true`, 12 and "a text" are what they look like. Anything else is a text.
    let read = value
    try {
      read = JSON.parse(value)
    } catch {}
    localStorage.setItem(prefix + key, JSON.stringify([read]))
  } else if (action === 'delete' && key) {
    localStorage.removeItem(prefix + key)
  } else if (action !== 'read') {
    throw new Error('Use: defaults read [KEY], defaults write KEY VALUE or defaults delete KEY.')
  }
  const keys = Object.keys(localStorage).filter((name) => name.startsWith(prefix) && (!key || name === prefix + key))
  if (action === 'read' && key && !keys.length) throw new Error(`Nothing is stored for “${key}”.`)
  const lines = keys.sort().map((name) => {
    return `${name.slice(prefix.length)} = ${localStorage.getItem(name).replace(/^\[|\]$/g, '')}`
  })
  return lines.join('\n') || 'The app has stored nothing.'
}

let film = null
/** Films the screen. Chrome and Safari write MP4, others WebM. */
async function record(action) {
  if (action === 'start') {
    if (film) throw new Error('It is already recording.')
    const type = ['video/mp4;codecs=avc1', 'video/webm'].find((each) => MediaRecorder.isTypeSupported(each))
    const parts = []
    film = new MediaRecorder(element('canvas').captureStream(), { mimeType: type, videoBitsPerSecond: 8e6 })
    film.ondataavailable = (event) => parts.push(event.data)
    film.parts = parts
    film.start()
    // The film begins with the first frame that is drawn.
    enter(() => app.exports.ui_redraw())
    return { text: 'Recording. End it with: record stop' }
  }
  if (action !== 'stop') throw new Error('Use: record start or record stop.')
  if (!film) throw new Error('Nothing is being recorded. Begin with: record start')
  const { parts, mimeType } = film
  // The last picture stays for a moment instead of ending the film at once.
  enter(() => app.exports.ui_redraw())
  await pause(200)
  await new Promise((resolve) => {
    film.onstop = resolve
    film.stop()
  })
  film = null
  const reader = new FileReader()
  await new Promise((resolve) => {
    reader.onload = resolve
    reader.readAsDataURL(new Blob(parts, { type: mimeType }))
  })
  return { picture: reader.result, type: mimeType.includes('mp4') ? 'mp4' : 'webm' }
}

/** The page answers before the app has started, and right after an edit. */
async function started() {
  while (!app.exports && !element('error').textContent && view() === 'one') await pause(30)
  if (view() !== 'one') throw new Error('The page shows several devices. Choose “One device” in it.')
  if (app.exports) await settle()
}

/** Does one command and answers with what is on the screen afterwards. */
export async function carryOut([name, ...rest]) {
  await started()
  if (name === 'app-log') {
    return { text: app.log.join('\n') || 'The app has printed nothing.', lines: String(app.logged) }
  }
  if (name === 'defaults') return { text: defaults(...rest) }
  const check = async () => {
    await app.explained
    if (element('error').textContent) throw new Error(element('error').textContent)
  }
  // What a person pointed at is known even after a crash.
  if (name !== 'inspect' || rest[0]) await check()
  if (name === 'inspect') return { text: inspect(...rest) }
  if (name === 'info') return { text: information() }
  if (name === 'record') return record(...rest)
  if (name === 'screenshot') return { picture: picture('image/png') }
  const sees = name === 'sees' && matches(rest[0]).some((e) => !itemFor(e).isOutside)
  if (name !== 'sees') await commands[name](...rest)
  await check()
  return { text: describe(), json: JSON.stringify(items(), null, 2), sees: sees ? '1' : '' }
}
