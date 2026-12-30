// Starts the compiled app and carries out what it asks for. A browser cannot start WebAssembly or touch the page
// without some script. These files are that part, and they are the same for every app.
import { app, element, enter, showError } from './app.js'
import { configure, isFramed, update, view } from './device.js'
import { describe } from './elements.js'
import { draw, isSupported, loadSymbols } from './gpu.js'
import { loadOwnFonts } from './own-fonts.js'
import { hideBefore, keepPlace, showBefore } from './place.js'
import { followPointer } from './pointer.js'
import { ask, call, fetchForApp, take } from './services.js'
import { textWidth } from './text.js'
import { takeSlept, wake, wasi } from './wasi.js'

function render() {
  if (!app.awaited) return
  app.awaited = 0
  enter(() => app.exports.ui_frame())
}

/** Asks for a frame. Browsers never call back for one in a hidden page, so there a timer does. */
function frame(ends) {
  const isRequested = app.awaited > 0
  app.awaited = Math.max(app.awaited, ends ? 2 : 1)
  if (isRequested) return
  if (document.hidden) setTimeout(render, 120)
  else requestAnimationFrame(render)
}
document.addEventListener('visibilitychange', render)

/** The functions declared in Runtime/CHost/chost.h. */
const host = {
  ...{ draw, describe, frame, wake, call, ask, take },
  text_width: textWidth,
  now: () => performance.now(),
  slept: takeSlept,
  fetch: fetchForApp,
}

/** Downloads the app and shows how much of it has arrived. */
async function download() {
  const response = await fetch('app.wasm')
  const total = +response.headers.get('Content-Length')
  if (!response.ok || !total || response.headers.get('Content-Encoding')) return response
  let arrived = 0
  const counted = new TransformStream({
    transform(chunk, stream) {
      arrived += chunk.length
      element('loading').firstElementChild.value = arrived / total
      stream.enqueue(chunk)
    },
  })
  return new Response(response.body.pipeThrough(counted), { headers: { 'Content-Type': 'application/wasm' } })
}

async function start() {
  configure()
  if (document.documentElement.dataset.live && !isFramed) (await import('./live.js')).followServer()
  if (view() !== 'one') return update()
  addEventListener('keep', keepPlace)
  showBefore()
  if (!isSupported) {
    return showError(
      'This browser has no WebGPU, which the preview draws with. Current versions of Chrome, Edge and Safari have it.',
    )
  }
  followPointer()
  const fonts = [...document.fonts].map((font) => font.load().catch(console.warn))
  const [response] = await Promise.all([download(), loadSymbols(), loadOwnFonts(), ...fonts])
  if (!response.ok) {
    return showError(element('error').textContent || 'app.wasm is missing. The last build did not finish.')
  }
  const { instance } = await WebAssembly.instantiateStreaming(response, { host, wasi_snapshot_preview1: wasi })
  app.exports = instance.exports
  enter(() => app.exports._initialize())
  configure()
  const main = app.exports.__main_argc_argv ?? app.exports.main ?? app.exports.__main_void
  enter(() => main(0, 0))
  configure()
  requestAnimationFrame(() => requestAnimationFrame(hideBefore))
}

await start()
