// What the app can ask of the browser: storage, links, sharing, the network.
import { app, bytes, element, encode, enter, pass, readText } from './app.js'
import { languageChoice, showPreviews } from './device.js'
import { requests } from './elements.js'
import { requests as webRequests } from './webviews.js'
import { questions as placeQuestions, requests as placeRequests } from './place.js'
import { inkBox, ownFont, systemFonts } from './fonts.js'
import { saveFile } from './downloads.js'
import { pickPhotos, readPhoto } from './photos.js'
import { prepare, read } from './pictures.js'
import { useSocket } from './sockets.js'
import { hush, speak } from './speech.js'

const load = async (file) => {
  const response = await fetch(file)
  return response.ok ? response.text() : ''
}
const files = ['assets.json', 'symbols/boxes.txt', 'symbols/sizes.txt']
const [assets, symbols, sizes] = await Promise.all(files.map(load))
// Specs/Images/Symbols.md says what the numbers are.
const symbolSizes = new Map(sizes.split('\n').map((line) => [line.split(' ', 1)[0], line]))
const stored = (key) => 'app:' + key

const calls = {
  warn: (text) => console.warn(text),
  open: (url) => {
    if (/^(https?|mailto|tel|sms):/.test(url)) window.open(url, '_blank', 'noopener')
  },
  save: (entry) => {
    const split = entry.indexOf('\0')
    if (split < 0) localStorage.removeItem(stored(entry))
    else localStorage.setItem(stored(entry.slice(0, split)), entry.slice(split + 1))
  },
  share: (text) => navigator.share?.({ text }).catch(() => {}),
  copy: (text) => navigator.clipboard?.writeText(text).catch(() => {}),
  hush,
  previews: showPreviews,
  statusBar: (state) => element('screen').toggleAttribute('data-no-status', state === 'hidden'),
  appearance: (name) => element('screen').toggleAttribute('data-dark', name === 'dark'),
  // Tests/BrowserTests/Support/inspect.js asks for this.
  inspected: (text) => (app.inspected = text),
  ...requests,
  ...webRequests,
  ...placeRequests,
}

const questions = {
  // Everything the app keeps, by its name.
  stored: () => {
    const kept = Object.entries(localStorage).filter(([key]) => key.startsWith(stored('')))
    return JSON.stringify(Object.fromEntries(kept.map(([key, value]) => [key.slice(stored('').length), value])))
  },
  languages: () => [languageChoice(), ...navigator.languages].filter(Boolean).join(','),
  region: () => new Intl.Locale(navigator.language).maximize().region,
  // Which form of a word goes with a number: "fr 1.5" is "one".
  plural: (request) => {
    const [language, number] = request.split(' ')
    return new Intl.PluralRules(language).select(+number)
  },
  assets: () => assets,
  symbols: () => symbols,
  symbolSize: (name) => symbolSizes.get(name) ?? null,
  pixels: read,
  systemFonts,
  ownFont,
  inkBox,
  // Where a variable of C lies in memory. The linker exports the names that the app's `dlsym` may look for.
  symbol: (name) => {
    const found = app.exports[name]
    return found instanceof WebAssembly.Global ? String(found.value) : null
  },
  ...placeQuestions,
  reduceMotion: () => (matchMedia('(prefers-reduced-motion:reduce)').matches ? '1' : '0'),
}

let answer = new Uint8Array()

export function call(name, nameLength, argument, argumentLength) {
  calls[readText(name, nameLength)]?.(readText(argument, argumentLength))
}

/** Returns the length of the answer, or -1. The app then makes room and calls `take`. */
export function ask(name, nameLength, argument, argumentLength) {
  const found = questions[readText(name, nameLength)]?.(readText(argument, argumentLength))
  if (found == null) return -1
  answer = typeof found === 'string' ? encode(found) : found
  return answer.length
}

export function take(pointer) {
  bytes(pointer, answer.length).set(answer)
}

async function imageSize(url) {
  const image = new Image()
  image.src = url
  await image.decode()
  return { status: 200, head: `${image.naturalWidth}x${image.naturalHeight}`, data: new Uint8Array() }
}

async function readFile(number) {
  const data = await readPhoto(number)
  await prepare(data)
  return { status: 200, head: '', data }
}

async function request(method, url, headerLines, body) {
  const headers = headerLines.map((line) => {
    const split = line.indexOf(':')
    return [line.slice(0, split), line.slice(split + 2)]
  })
  const response = await fetch(url, { method, headers, body: body.length ? body : undefined })
  const data = new Uint8Array(await response.arrayBuffer())
  await prepare(data)
  const head = [...response.headers].map(([name, value]) => `${name}: ${value}`).join('\n')
  return { status: response.status, head, data }
}

export async function fetchForApp(id, text, textLength, body, bodyLength) {
  const [kind, url, ...headers] = readText(text, textLength).split('\n')
  const copy = bytes(body, bodyLength).slice()
  let result = { status: -1, head: '', data: new Uint8Array() }
  try {
    if (kind === 'IMAGE') result = await imageSize(url)
    else if (kind === 'PHOTOS') result = await pickPhotos(url, +headers[0])
    else if (kind === 'PHOTO') result = await readFile(+url)
    else if (kind === 'SAVE') result = saveFile(url, headers[0], copy)
    else if (kind.startsWith('SOCKET')) result = await useSocket(kind, url.split(' '), copy)
    else if (kind === 'SPEAK') result = await speak(url, headers, new TextDecoder().decode(copy))
    else result = await request(kind, url, headers, copy)
  } catch (error) {
    console.warn(`${kind} ${url} failed. The browser blocks sites that do not allow cross-origin requests.`, error)
  }
  enter(() => {
    const [head, headLength] = pass(encode(result.head))
    const [data, dataLength] = pass(result.data)
    app.exports.ui_fetched(id, result.status, head, headLength, data, dataLength)
    app.exports.ui_free(head)
    app.exports.ui_free(data)
  })
}
