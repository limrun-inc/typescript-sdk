// Tells which of the app's views draw something, to people who point at it and programs that name it.
import { app, element, enter } from './app.js'
import { all, frameOf, itemFor, lineFor, matches } from './screen.js'

const places = await fetch('sources.json').then((response) => (response.ok ? response.json() : {}))
const screen = element('screen')
const outline = element('outline')

/** Where something is, and the app's own views around it with the places in the code, the innermost first. */
function origin(...question) {
  enter(() => app.exports.ui_inspect(...question))
  if (!app.inspected) return
  const [x, y, width, height, ...names] = app.inspected.split('\x1f')
  const views = names.filter((name) => Object.hasOwn(places, name)).reverse()
  return {
    frame: [x, y, width, height].map(Number),
    views: views.map((name) => `${name} (${places[name].join(' or ')})`),
  }
}
const drawnAt = (x, y) => origin(4, x, y)
const originOf = (e) => origin(3, +e.id.slice(1), 0)

/** The text or control that fills the same place, if there is one. */
function elementIn(frame) {
  return all('*').findLast((e) => frameOf(e).every((side, i) => Math.abs(side - frame[i]) < 1) && itemFor(e).role)
}

function explain({ frame, views }, e = elementIn(frame)) {
  const [x, y, width, height] = frame.map(Math.round)
  const what = e ? lineFor(itemFor(e)) : `a shape or picture at ${Math.round(x + width / 2)},${Math.round(y + height / 2)}`
  const lines = views.map((view, i) => `  ${i ? 'in' : 'drawn by'} ${view}`)
  return [`${what}, ${width} by ${height}`, ...(lines.length ? lines : ['  not drawn by a view of the app'])].join('\n')
}

/** Explains what has a name or is at a place, or else what a person pointed at last. */
export function inspect(name) {
  if (!name) {
    if (sessionStorage.pointedAt) return sessionStorage.pointedAt
    throw new Error('Name an element, or press Inspect in the page and click one.')
  }
  if (/^\d+,\d+$/.test(name)) {
    const found = drawnAt(...name.split(',').map(Number))
    if (!found) throw new Error(`Nothing is drawn at ${name}.`)
    return explain(found)
  }
  const found = matches(name)
  if (!found.length) throw new Error(`There is no “${name}” on the screen.`)
  return found.map((e) => explain(originOf(e), e)).join('\n')
}

function show(found) {
  outline.hidden = !found
  if (!found) return
  const [left, top, width, height] = found.frame
  Object.assign(outline.style, { left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px` })
  outline.toggleAttribute('data-low', top < 90)
  outline.toggleAttribute('data-inside', top < 90 && top + height > screen.clientHeight - 90)
  outline.firstElementChild.textContent = found.views[0] ?? 'Not a view of the app'
}

let isOn = false

/** While it is on, the mouse points at things instead of using the app. */
export function toggleInspecting() {
  isOn = !isOn
  element('inspect').setAttribute('aria-pressed', isOn)
  if (!isOn) show()
}

function point(event) {
  if (!isOn) return
  event.stopImmediatePropagation()
  event.preventDefault()
  if (!app.exports || !['pointermove', 'pointerdown'].includes(event.type)) return
  const area = screen.getBoundingClientRect()
  const found = drawnAt((event.clientX - area.left) / app.scale, (event.clientY - area.top) / app.scale)
  show(found)
  if (event.type !== 'pointerdown' || !found) return
  sessionStorage.pointedAt = explain(found)
  navigator.clipboard?.writeText(sessionStorage.pointedAt).then(
    () => (outline.firstElementChild.textContent = 'Copied'),
    () => {},
  )
}
for (const type of ['pointerdown', 'pointermove', 'pointerup', 'contextmenu']) screen.addEventListener(type, point, true)
addEventListener('keydown', (event) => event.key === 'Escape' && isOn && toggleInspecting())
