// What only the preview server's page has: it follows builds, and does what `swiftui-web tap` and its like ask for.
import { element, showError } from './app.js'
import { keepPlace } from './place.js'

const texts = { building: 'Building…', live: 'Live', failed: 'Build failed', away: 'Server stopped' }

function showState(state) {
  element('state').dataset.state = state
  element('state').textContent = texts[state]
}

/** What the app uses and the preview does not carry out. */
function showNotes(warnings) {
  const lines = warnings.map((warning) => Object.assign(document.createElement('li'), { textContent: warning }))
  element('notes').hidden = !lines.length
  element('notes').firstElementChild.textContent =
    lines.length === 1 ? '1 difference from iOS' : `${lines.length} differences from iOS`
  element('notes').lastElementChild.replaceChildren(...lines)
}

function load() {
  for (const phone of document.querySelectorAll('#phones iframe')) phone.contentWindow.dispatchEvent(new Event('keep'))
  keepPlace()
  location.reload()
}

async function answer({ id, words }) {
  const { carryOut } = await import('./agent.js')
  // Browsers stop pages that nobody can see, so the server then opens one without a window. What a person pointed at
  // is known here all the same.
  const isCovered = document.hidden && `${words}` !== 'inspect'
  const reply = isCovered ? 'covered' : await carryOut(words).catch((error) => ({ error: error.message }))
  await fetch(`/__answer?${id}`, { method: 'POST', body: JSON.stringify(reply) })
}

export function followServer() {
  const isOpened = performance.getEntriesByType('navigation')[0]?.type === 'navigate'
  const kind = location.search === '?hidden' ? '?hidden' : isOpened ? '?opened' : ''
  const events = new EventSource(`/__events${kind}`)
  events.onmessage = (event) => {
    const message = JSON.parse(event.data)
    if (message.ask) return answer(message.ask)
    if (message.reload) return load()
    if (message.restart) return location.reload()
    if (message.building) return showState('building')
    showNotes(message.warnings ?? [])
    showError(message.error ?? '')
    showState(message.error ? 'failed' : 'live')
  }
  events.onerror = () => showState('away')
}
