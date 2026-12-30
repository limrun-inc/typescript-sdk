// Replaces time in the page, so a test decides when it passes. Timers and frames then happen at exact moments, and a
// test neither waits nor depends on how busy the machine is. Loaded before the page's own scripts.
;(() => {
  const RealDate = Date
  const start = RealDate.UTC(2026, 0, 15, 9, 41)
  // As often as the screens of current iPhones.
  const frameLength = 1000 / 120
  const channel = new MessageChannel()
  const waiting = []
  channel.port1.onmessage = () => waiting.shift()()
  /** Lets promises and messages that are ready run. */
  const breathe = () =>
    new Promise((resolve) => {
      waiting.push(resolve)
      channel.port2.postMessage(0)
    })

  let now = 0
  let frame = 1
  let lastID = 0
  const timers = new Map()
  const frames = new Map()

  const realFrame = window.requestAnimationFrame.bind(window)
  /** Resolves once the browser itself has shown what the page drew. Its frames take real time. */
  const shown = async () => {
    await new Promise((resolve) => realFrame(resolve))
    await breathe()
  }

  performance.now = () => now
  window.Date = class extends RealDate {
    constructor(...parts) {
      if (parts.length) super(...parts)
      else super(start + now)
    }
    static now() {
      return start + now
    }
  }
  window.setTimeout = (run, delay = 0, ...values) => {
    // Browsers never run a timer at once either. Without this, one that restarts itself would stop time.
    timers.set(++lastID, { run: () => run(...values), at: now + Math.max(1, delay) })
    return lastID
  }
  window.setInterval = (run, delay, ...values) => {
    timers.set(++lastID, { run: () => run(...values), at: now + delay, every: Math.max(1, delay) })
    return lastID
  }
  window.clearTimeout = window.clearInterval = (id) => timers.delete(id)
  window.requestAnimationFrame = (run) => {
    frames.set(++lastID, run)
    return lastID
  }
  window.cancelAnimationFrame = (id) => frames.delete(id)
  /** Whether the app needs more frames to come to rest. Spinners and carets never do. */
  const isMoving = async () => (await import('/loader/app.js')).app.awaited === 2

  /** Moves a time that is on a frame but for rounding errors right onto it. Else those would add up, and decide. */
  function snap(time) {
    const nearest = Math.round(time / frameLength) * frameLength
    return Math.abs(nearest - time) < 0.001 ? nearest : time
  }

  async function step(end) {
    const nextFrame = frame * frameLength
    const due = Math.min(...[...timers.values()].map((timer) => timer.at), nextFrame, end)
    now = Math.max(now, due)
    for (const [id, timer] of [...timers].sort((a, b) => a[1].at - b[1].at)) {
      if (timer.at > now || !timers.has(id)) continue
      if (timer.every) timer.at += timer.every
      else timers.delete(id)
      timer.run()
    }
    if (now >= nextFrame) {
      frame += 1
      const ready = [...frames.values()]
      frames.clear()
      for (const run of ready) run(now)
    }
    await breathe()
  }

  async function advance(milliseconds) {
    const end = snap(now + milliseconds)
    while (now < end) await step(end)
  }

  /** Passes time until nothing moves. Timers further away than a moment stay in the future. */
  async function settle(limit = 4000) {
    const end = snap(now + limit)
    await advance(40)
    while (now < end) {
      const soon = [...timers.values()].some((timer) => timer.at <= now + 130)
      if (soon || (await isMoving())) await step(end)
      else {
        // Images take real time.
        await (await import('/loader/gpu.js')).loaded()
        await breathe()
        if (!(await isMoving())) break
      }
    }
  }

  window.testClock = { advance, settle, isMoving, shown, now: () => now }
})()
