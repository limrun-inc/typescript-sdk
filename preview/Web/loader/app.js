// The running WebAssembly instance and the ways into it. Every other module shares this one object.
export const app = {
  exports: null,
  /** How much the page shrinks the phone to fit the window. */
  scale: 1,
  /** The end of what the app wrote to its error output, shown when it crashes. */
  lastError: '',
  /** The last lines that the app printed. */
  log: [],
  /** How many lines it printed in all. */
  logged: 0,
  dead: false,
  /** Ends when the message about a crash is complete. */
  explained: null,
  /** What the next frame is for: 0 there is none, 1 something that moves forever, 2 something that ends. */
  awaited: 0,
  /** What the app answered to `ui_inspect`. */
  inspected: '',
}

const encoder = new TextEncoder()
const decoder = new TextDecoder()
let running = false
// Between an error and the app's own code there are often many functions of the runtime.
Error.stackTraceLimit = 50

export const element = (id) => document.getElementById(id)
export const view = () => new DataView(app.exports.memory.buffer)
export const bytes = (pointer, length) => new Uint8Array(app.exports.memory.buffer, pointer, length)
export const readText = (pointer, length) => decoder.decode(bytes(pointer, length))
export const encode = (text) => encoder.encode(text)

export function showError(text) {
  element('error').textContent = text
  element('error').hidden = !text
}

/** Adds the lines of the app that led to an error, which the server of a live preview knows. */
async function explain(error, reason) {
  const addresses = [...String(error.stack).matchAll(/wasm-function\[\d+\]:0x([0-9a-f]+)/g)].map((m) => parseInt(m[1], 16))
  const answer = await fetch('/__lines', { method: 'POST', body: JSON.stringify(addresses) }).catch(() => null)
  const lines = answer?.ok ? (await answer.json()).slice(0, 5).map((line) => `\n  at ${line}`) : []
  showError(`${reason}${lines.join('')}\n\nSave a fix, or restart the app.`)
}

/** Runs a call into the app. Events raised while the app is running wait their turn. */
export function enter(call) {
  if (app.dead) return
  if (running) return queueMicrotask(() => enter(call))
  running = true
  try {
    call()
  } catch (error) {
    app.dead = true
    const said = app.lastError.trim()
    // Optimized code stops without a word where a check of Swift fails.
    const isSilent = !said && error instanceof WebAssembly.RuntimeError
    const isTooLarge = isSilent || said.includes('Not enough bits to represent')
    const reason = `The app stopped.\n\n${isSilent ? 'A check of Swift failed, such as a number that is too large or an index that is not there.' : said || error}${isTooLarge ? '\nInt has 32 bits in the preview and 64 on iOS.' : ''}`
    showError(reason)
    if (document.documentElement.dataset.live) app.explained = explain(error, reason)
    console.error(error)
  } finally {
    running = false
  }
}

/** Copies bytes into the app's memory. The caller frees them with `ui_free`. */
export function pass(data) {
  const pointer = app.exports.ui_alloc(data.length)
  bytes(pointer, data.length).set(data)
  return [pointer, data.length]
}

export function sendEvent(id, name, value = '') {
  enter(() => {
    const [n, nameLength] = pass(encode(name))
    const [v, valueLength] = pass(encode(value))
    app.exports.ui_event(id, n, nameLength, v, valueLength)
    app.exports.ui_free(n)
    app.exports.ui_free(v)
  })
}
