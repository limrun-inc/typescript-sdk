// The few system calls Swift's standard library makes, and the app's timers.
import { app, bytes, encode, enter, readText, view } from './app.js'
import { fileCalls } from './files.js'

const unsupported = 8 // WASI's "bad file descriptor"
const variables = {
  TZ: Intl.DateTimeFormat().resolvedOptions().timeZone,
  HOME: '/Data',
  ICU_DATA: '/Languages',
  // Foundation looks for its folders as on Linux.
  XDG_CACHE_HOME: '/Data/Library/Caches',
  XDG_DATA_HOME: '/Data/Library/Application Support',
}
const environment = Object.entries(variables).map(([name, value]) => encode(`${name}=${value}\0`))
const unfinishedLine = { 1: '', 2: '' }

let slept = false
let wakeAt = Infinity
let timer = 0

/** Runs the app's waiting tasks after a delay, unless it is already due sooner. */
export function wake(milliseconds) {
  const time = performance.now() + milliseconds
  if (time >= wakeAt) return
  clearTimeout(timer)
  wakeAt = time
  timer = setTimeout(() => {
    wakeAt = Infinity
    enter(() => app.exports.ui_tick())
  }, milliseconds)
}

/** Whether the app tried to sleep since the last call. A page cannot block, so it returns and wakes up later. */
export function takeSlept() {
  const result = slept
  slept = false
  return result ? 1 : 0
}

function write(file, chunks, count, out) {
  const data = view()
  let total = 0
  for (let i = 0; i < count; i++) {
    const length = data.getUint32(chunks + 8 * i + 4, true)
    unfinishedLine[file] += readText(data.getUint32(chunks + 8 * i, true), length)
    total += length
  }
  data.setUint32(out, total, true)
  if (file === 2) app.lastError = (app.lastError + unfinishedLine[2]).slice(-2000)
  const lines = unfinishedLine[file].split('\n')
  unfinishedLine[file] = lines.pop()
  for (const line of lines) (file === 2 ? console.error : console.log)(line)
  app.log = [...app.log, ...lines].slice(-500)
  app.logged += lines.length
  return 0
}

const calls = {
  ...fileCalls,
  fd_write: (number, ...rest) => (number > 2 ? fileCalls.fd_write(number, ...rest) : write(number, ...rest)),
  clock_time_get: (clock, _, out) => {
    const now = clock ? performance.now() : Date.now()
    view().setBigUint64(out, BigInt(Math.round(now * 1e6)), true)
    return 0
  },
  clock_res_get: (_, out) => {
    view().setBigUint64(out, 1000n, true)
    return 0
  },
  random_get: (pointer, length) => {
    // The browser gives at most 64 KB at a time.
    for (let i = 0; i < length; i += 65536) crypto.getRandomValues(bytes(pointer + i, Math.min(65536, length - i)))
    return 0
  },
  environ_sizes_get: (count, size) => {
    view().setUint32(count, environment.length, true)
    view().setUint32(size, environment.reduce((sum, entry) => sum + entry.length, 0), true)
    return 0
  },
  environ_get: (list, buffer) => {
    environment.reduce((address, entry, index) => {
      view().setUint32(list + 4 * index, address, true)
      bytes(address, entry.length).set(entry)
      return address + entry.length
    }, buffer)
    return 0
  },
  args_sizes_get: (count, size) => {
    view().setUint32(count, 0, true)
    view().setUint32(size, 0, true)
    return 0
  },
  args_get: () => 0,
  fd_fdstat_get: (number, out) => {
    if (number > 2) return fileCalls.fd_fdstat_get(number, out)
    bytes(out, 24).fill(0)
    view().setUint8(out, 2) // a terminal, so output is not held back
    return 0
  },
  poll_oneoff: (subscription, event, _, count) => {
    const data = view()
    let delay = Number(data.getBigUint64(subscription + 24, true)) / 1e6
    const isAbsolute = data.getUint16(subscription + 40, true) & 1
    if (isAbsolute) delay -= data.getUint32(subscription + 16, true) ? performance.now() : Date.now()
    slept = true
    wake(Math.max(0, delay))
    bytes(event, 32).fill(0)
    data.setUint32(count, 1, true)
    return 0
  },
  sched_yield: () => 0,
  proc_exit: (code) => {
    throw new Error('exit ' + code)
  },
}

export const wasi = new Proxy(calls, {
  get: (known, name) => known[name] ?? (() => unsupported),
  has: () => true,
})
