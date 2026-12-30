// Reads what an app shows, for recordings that people and programs can compare. The app draws on a canvas, so all of
// this comes from the invisible page over it and from what the app says about itself.
;(() => {
  const root = () => document.getElementById('root')
  const loader = (file) => import(`/loader/${file}.js`)
  const all = (selector) => [...root().querySelectorAll(selector)]
  const name = (e) => e.ariaLabel ?? e.placeholder ?? e.textContent

  async function ask(what, x = 0, y = 0) {
    const { app } = await loader('app')
    app.exports.ui_inspect(what, x, y)
    return app.inspected
  }

  /** Left, top, width and height within the app's screen, in points. */
  const frame = (e) => ['left', 'top', 'width', 'height'].map((side) => parseFloat(e.style[side]))

  function layout() {
    const texts = all('p').map((e) => ({ kind: 'text', name: e.textContent, frame: frame(e) }))
    const buttons = all('button')
      .filter((e) => e.role !== 'link')
      .map((e) => ({ kind: 'button', name: e.ariaLabel, frame: frame(e) }))
      .filter((item) => item.name)
    return [...texts, ...buttons]
  }

  /** What a person would call by this name, the frontmost first. */
  const named = (text) => all('*').filter((e) => name(e) === text).reverse()
  const sees = (text) => named(text).length > 0 || all('input, textarea').some((e) => e.value === text)

  /** The middle of the first element that a finger would reach, on the page. */
  async function reach(candidates) {
    for (const e of candidates) {
      const [x, y, width, height] = frame(e)
      const reached = await ask(2, x + width / 2, y + height / 2)
      if (!reached.split(' ').includes(e.id.slice(1))) continue
      const r = e.getBoundingClientRect()
      return [r.left + r.width / 2, r.top + r.height / 2]
    }
    return null
  }
  function slider(text) {
    const e = named(text).find((e) => e.role === 'slider') ?? root().querySelector('[role=slider]')
    if (!e) return null
    const track = e.getBoundingClientRect()
    // The knob is 37 points wide, and its middle is the value.
    const [left, right] = [track.left + 18.5, track.right - 18.5]
    return [left + (right - left) * +e.ariaValueNow, track.top + track.height / 2, left, right]
  }
  function middle() {
    const r = root().getBoundingClientRect()
    return [r.left + r.width / 2, r.top + r.height / 2]
  }

  // A film follows every layer from the moment it first moves.
  const startFilm = () => ask(0)
  async function filmFrame() {
    const lines = (await ask(1)).split('\x1e').filter((line) => line)
    return lines.map((line) => {
      const [name, x, y, width, height, opacity, color] = line.split('\x1f')
      return { name, frame: [x, y, width, height].map(Number), opacity: +opacity, color }
    })
  }

  /** The graphics device that drew the last screenshot. */
  let shownOn

  /** Hides what differs between runs or never exists on iOS screenshots, and waits for the picture. */
  async function prepareScreenshot() {
    if (!document.getElementById('bare')) {
      const style = document.createElement('style')
      style.id = 'bare'
      style.textContent = '#status, #home { display: none } #phone, #screen { border-radius: 0 !important }'
      document.head.append(style)
    }
    const { drawn } = await loader('gpu')
    shownOn = await drawn()
    await testClock.shown()
    const r = root().getBoundingClientRect()
    return [r.left, r.top, r.width, r.height]
  }

  /** Whether the device that drew the last screenshot is still there. A hung one leaves it empty, and says so later. */
  const isStillShown = async () => (await (await loader('gpu')).drawn()) === shownOn

  window.testInspect = {
    isStillShown,
    layout,
    named,
    sees,
    reach,
    slider,
    middle,
    startFilm,
    filmFrame,
    prepareScreenshot,
  }
})()
