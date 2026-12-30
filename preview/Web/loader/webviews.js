// Pages that the app shows in a WKWebView. Each is a frame without an origin of its own, so it cannot reach the preview.
import { app, element, encode, enter, pass } from './app.js'
import { givePage } from './pointer.js'

const field = '\x1f'
const frames = new Map()

function tell(page, name, value = '') {
  enter(() => {
    const [n, nameLength] = pass(encode(name))
    const [v, valueLength] = pass(encode(value))
    app.exports.ui_web(page, n, nameLength, v, valueLength)
    app.exports.ui_free(n)
    app.exports.ui_free(v)
  })
}

/** The frame of a page. It stays while the app has the view, because moving it elsewhere would load it again. */
export function frameOf(page) {
  if (frames.has(page)) return frames.get(page).frame
  const frame = document.createElement('iframe')
  frame.setAttribute('sandbox', 'allow-scripts allow-forms allow-popups')
  frame.allow = 'autoplay; fullscreen; picture-in-picture'
  frame.hidden = true
  const entry = { frame, isLoaded: false, waiting: [] }
  frame.addEventListener('load', () => {
    if (!frame.srcdoc && !frame.src) return
    entry.isLoaded = true
    for (const message of entry.waiting.splice(0)) frame.contentWindow.postMessage(message, '*')
    tell(page, 'loaded')
  })
  frames.set(page, entry)
  element('webviews').append(frame)
  return frame
}

/** Runs in the frame before the page: it is touched, also where a mouse does it, and scroll bars take no room. */
function touchscreen() {
  const bare = new CSSStyleSheet()
  bare.replaceSync('* { scrollbar-width: none }')
  document.adoptedStyleSheets = [bare]
  const [always, never] = ['(min-width: 0px)', '(min-width: 1000000px)']
  const touched = (query) =>
    query
      .replace(/\(\s*(any-)?(pointer\s*:\s*coarse|hover\s*:\s*none)\s*\)/gi, always)
      .replace(/\(\s*(any-)?(pointer\s*:\s*fine|hover(\s*:\s*hover)?)\s*\)/gi, never)
  const match = window.matchMedia.bind(window)
  window.matchMedia = (query) => match(touched(String(query)))
  for (const name of ['insertRule', 'replace', 'replaceSync']) {
    const change = CSSStyleSheet.prototype[name]
    CSSStyleSheet.prototype[name] = function (text, ...rest) {
      return change.call(this, touched(String(text)), ...rest)
    }
  }
  const touch = (part) => {
    if (part.media && touched(part.media.mediaText) !== part.media.mediaText) {
      part.media.mediaText = touched(part.media.mediaText)
    }
    for (const rule of part.cssRules ?? []) touch(rule)
  }
  const touchAll = (styles) => {
    for (const style of new Set(styles)) if (style.sheet) touch(style.sheet)
  }
  // Scripts add style elements, also inside of others, and change what is in them.
  new MutationObserver((changes) => {
    const nodes = changes.flatMap((change) => [...change.addedNodes])
    const inside = nodes.flatMap((node) => [...(node.querySelectorAll?.('style') ?? [])])
    const changed = changes.map((change) => change.target)
    touchAll([...nodes, ...changed].filter((node) => node.nodeName === 'STYLE').concat(inside))
  }).observe(document, { childList: true, subtree: true })
  addEventListener('DOMContentLoaded', () => touchAll(document.querySelectorAll('style')))
}

/** Runs in the frame before anything else: `window.webkit`, and the answers to `evaluateJavaScript`. */
function bridge(end) {
  const trusted = window.trustedTypes?.createPolicy('app', { createScript: (source) => source })
  const run = (source) => (0, eval)(trusted ? trusted.createScript(source) : source)
  if (end) addEventListener('DOMContentLoaded', () => run(end))
  const send = (name, first, value) => {
    let text = 'null'
    try {
      text = JSON.stringify(value) ?? 'null'
    } catch {
      // WebKit has no way to give such a value to the app either.
    }
    parent.postMessage({ webview: name, first: String(first), text }, '*')
  }
  const handlers = new Proxy({}, { get: (_, name) => ({ postMessage: (body) => send('message', name, body) }) })
  Object.defineProperty(window, 'webkit', { value: { messageHandlers: handlers } })
  // The mouse may move on to something that the app shows over the page.
  addEventListener('pointermove', ({ buttons, clientX: x, clientY: y }) => {
    if (!buttons) parent.postMessage({ webview: 'mouse', x, y }, '*')
  })
  addEventListener('message', (event) => {
    if (event.source !== parent || !event.data?.run) return
    event.stopImmediatePropagation()
    try {
      send('result', event.data.number, run(event.data.run))
    } catch (error) {
      parent.postMessage({ webview: 'failed', first: String(event.data.number), text: String(error) }, '*')
    }
  })
}

const script = (source) => `<script>${source.replaceAll('</script', '<\\/script')}</script>`

/** `evaluateJavaScript` needs `eval`, which a page's own policy may forbid. */
const allowingEval = (html) =>
  html.replace(/<meta[^>]+content-security-policy[^>]*>/gi, (policy) =>
    policy.replace(/\b(script-src(?:-elem)?|default-src)\s/g, "$1 'unsafe-eval' "),
  )

addEventListener('message', (event) => {
  if (!event.data?.webview) return
  for (const [page, { frame }] of frames) {
    if (frame.contentWindow !== event.source) continue
    if (event.data.webview === 'mouse') return givePage(frame.offsetLeft + event.data.x, frame.offsetTop + event.data.y)
    tell(page, event.data.webview, event.data.first + field + event.data.text)
  }
})

export const requests = {
  webShow: (text) => {
    const [page, start, end, ...rest] = text.split(field)
    const html = rest.join(field)
    const frame = frameOf(+page)
    frames.get(+page).isLoaded = false
    // Scripts from the app run whatever the page's own policy says, so they go before it.
    const head = script(`(${touchscreen})()`) + script(`(${bridge})(${JSON.stringify(end)})`) + script(start)
    // A doctype has to stay first, or the page would be laid out as in very old browsers.
    const doctype = html.match(/^\s*<!doctype[^>]*>/i)?.[0] ?? ''
    frame.srcdoc = doctype + head + allowingEval(html.slice(doctype.length))
  },
  webOpen: (text) => {
    const [page, url] = text.split(field)
    const frame = frameOf(+page)
    frames.get(+page).isLoaded = false
    frame.removeAttribute('srcdoc')
    frame.src = url
  },
  webGround: (text) => {
    const [page, color] = text.split(field)
    frameOf(+page).style.background = color
  },
  webRun: (text) => {
    const [page, number, ...rest] = text.split(field)
    const frame = frameOf(+page)
    const message = { run: rest.join(field), number: +number }
    if (frames.get(+page).isLoaded) frame.contentWindow.postMessage(message, '*')
    else frames.get(+page).waiting.push(message)
  },
  webClose: (page) => {
    frames.get(+page)?.frame.remove()
    frames.delete(+page)
  },
}
