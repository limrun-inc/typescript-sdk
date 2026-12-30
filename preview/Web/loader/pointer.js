// Gives fingers, the mouse and the wheel to the app, which decides what they touch.
import { app, element, enter } from './app.js'

const [down, move, up, cancel, menu, leave] = [0, 1, 2, 3, 4, 5]
const screen = element('screen')
let finger = null

/** Two fingers on the screen, or null. */
let pair = null
/** The fingers that a touch screen reports, by their id. */
const touches = new Map()
/** The place halfway between the fingers that a mouse stands for while Option is held. */
let middle = null
/** What a trackpad has done to the distance of its two fingers, and when it counts as finished. */
let spread = { at: [0, 0], distance: 0, timer: 0 }

export function sendPair(kind, a, b) {
  if (app.exports) enter(() => app.exports.ui_pinch(kind, ...a, ...b))
}
function movePair(a, b) {
  sendPair(pair ? move : down, a, b)
  pair = [a, b]
}
function endPair(kind) {
  if (pair) sendPair(kind, ...pair)
  pair = null
}

/** Shows where two fingers are, or takes the marks away. */
export function mark(places) {
  for (const [i, id] of ['touch', 'touch2'].entries()) {
    const dot = element(id)
    dot.hidden = !places
    if (places) Object.assign(dot.style, { left: `${places[i][0]}px`, top: `${places[i][1]}px` })
  }
}

/** With Option held a mouse stands for two fingers around the middle of the screen. With Shift too, it moves them. */
function mirror(event) {
  if (!event.altKey || event.pointerType !== 'mouse') {
    if (middle && !pair) stopMirroring()
    return null
  }
  const at = place(event)
  middle ??= [screen.clientWidth / 2, screen.clientHeight / 2]
  if (event.shiftKey) middle = middle.map((value, axis) => value + [event.movementX, event.movementY][axis] / app.scale)
  const both = [at, middle.map((value, axis) => 2 * value - at[axis])]
  mark(both)
  return both
}
function stopMirroring() {
  middle = null
  mark(null)
}

/** A trackpad only says how far its fingers moved apart, so they are put next to the pointer. */
function pinchTrackpad(event) {
  if (!spread.timer) spread = { at: place(event), distance: 40, timer: 0 }
  const fingers = () => [-1, 1].map((side) => [spread.at[0] + (side * spread.distance) / 2, spread.at[1]])
  if (!spread.timer) movePair(...fingers())
  spread.distance = Math.max(2, spread.distance * Math.exp(-event.deltaY / 100))
  movePair(...fingers())
  clearTimeout(spread.timer)
  spread.timer = setTimeout(() => {
    spread.timer = 0
    endPair(up)
  }, 150)
}

function place(event) {
  const area = screen.getBoundingClientRect()
  return [(event.clientX - area.left) / app.scale, (event.clientY - area.top) / app.scale]
}
function send(kind, event) {
  if (app.exports) enter(() => app.exports.ui_pointer(kind, ...place(event)))
}

/** Lets the mouse through to a page in a web view where the app shows nothing over it. */
export function givePage(x, y) {
  screen.toggleAttribute('data-page', !!app.exports?.ui_page_at(x, y))
}

export function followPointer() {
  screen.addEventListener('pointerdown', (event) => {
    if (event.button || event.ctrlKey) return
    if (event.pointerType === 'touch') touches.set(event.pointerId, place(event))
    const both = touches.size === 2 ? [...touches.values()] : finger === null && mirror(event)
    if (both) {
      finger = event.pointerId
      screen.setPointerCapture(finger)
      return movePair(...both)
    }
    if (finger !== null) return
    finger = event.pointerId
    screen.setPointerCapture(finger)
    send(down, event)
  })
  screen.addEventListener('pointermove', (event) => {
    if (touches.has(event.pointerId)) touches.set(event.pointerId, place(event))
    const both = touches.size === 2 ? [...touches.values()] : mirror(event)
    if (pair && !spread.timer) return both && movePair(...both)
    if (finger === null) givePage(...place(event))
    if (finger === null ? event.pointerType === 'mouse' : event.pointerId === finger) send(move, event)
  })
  const release = (kind) => (event) => {
    const wasTouch = touches.delete(event.pointerId)
    if (pair && !spread.timer && (wasTouch || event.pointerId === finger)) {
      finger = null
      stopMirroring()
      return endPair(kind)
    }
    if (event.pointerId !== finger) return
    finger = null
    send(kind, event)
  }
  screen.addEventListener('pointerup', release(up))
  screen.addEventListener('pointercancel', release(cancel))
  screen.addEventListener('pointerleave', (event) => finger === null && send(leave, event))
  addEventListener('keyup', (event) => event.key === 'Alt' && !pair && stopMirroring())
  // Without this, a click next to a field takes the keyboard away from it, which iOS does not do.
  screen.addEventListener('mousedown', (event) => event.preventDefault())
  screen.addEventListener('contextmenu', (event) => {
    event.preventDefault()
    finger = null
    send(menu, event)
  })
  screen.addEventListener(
    'wheel',
    (event) => {
      event.preventDefault()
      // Browsers report two fingers that move apart on a trackpad like this.
      if (event.ctrlKey) return pinchTrackpad(event)
      const step = (event.deltaMode ? 16 : 1) / app.scale
      if (!app.exports) return
      enter(() => app.exports.ui_wheel(...place(event), event.deltaX * step, event.deltaY * step))
    },
    { passive: false },
  )
}
