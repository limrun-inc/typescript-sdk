// Keeps people where they are when an edit loads the next build of the app: its state, and a picture to look at while
// it starts. Both live as long as the tab, and each is used once.
import { app, element, enter } from './app.js'
import { picture } from './gpu.js'

/** Phones next to each other share the storage of the tab. */
const key = (what) => `${what}:${window.name}`

function take(what) {
  const found = sessionStorage.getItem(key(what))
  sessionStorage.removeItem(key(what))
  return found
}

function put(what, value) {
  try {
    sessionStorage.setItem(key(what), value)
  } catch {
    // There is no room. The app then starts from the beginning.
  }
}

/** What the app answers to `ui_keep`. */
export const requests = { keep: (text) => put('kept', text) }
export const questions = { kept: () => take('kept') }

/** Call this right before the page loads again. */
export function keepPlace() {
  // An app that has not asked for its place yet has nothing better to keep.
  if (!app.exports || app.dead || sessionStorage.getItem(key('kept'))) return
  enter(() => app.exports.ui_keep())
  put('before', picture('image/webp'))
}

export function showBefore() {
  const before = take('before')
  if (before) element('before').src = before
  element('before').hidden = !before
  element('loading').hidden = !!before
}

/** The app has drawn itself. */
export function hideBefore() {
  element('before').hidden = true
  element('loading').hidden = true
}
