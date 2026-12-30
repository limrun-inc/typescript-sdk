// The phone around the app and the controls above it.
import { app, element, enter } from './app.js'
import { languages } from './files.js'
import { showPhones } from './phones.js'

const query = new URLSearchParams(location.search)
// A program sees the same on every Mac: like a new iPhone, it starts light.
const systemIsDark = !query.has('hidden') && matchMedia('(prefers-color-scheme:dark)').matches
const choices = {
  preview: +(query.get('preview') ?? sessionStorage.preview ?? -1),
  landscape: (query.get('landscape') ?? sessionStorage.landscape) === '1',
  dark: (query.get('dark') ?? sessionStorage.dark ?? (systemIsDark ? '1' : '0')) === '1',
}

/** Whether this is one of several phones next to each other. */
export const isFramed = query.has('framed')
export const view = () => (isFramed ? 'one' : (sessionStorage.view ?? 'one'))
export const size = () => ({ width: element('screen').offsetWidth, height: element('screen').offsetHeight })

/**
 * A device from the menu, the way it is held: its size, its safe areas and what its frame looks like.
 * Specs/Layout/Devices.md has the measurements.
 */
export function shape(device, isLandscape) {
  const [width, height, top, bottom] = device.split(',').map(Number)
  const kind = width > 600 ? 'pad' : bottom ? 'island' : 'button'
  if (!isLandscape) return { kind, width, height, top, bottom, side: 0 }
  const turned = { kind, width: height, height: width, top: 0, bottom: 0, side: 0 }
  if (kind === 'pad') return { ...turned, top, bottom }
  return kind === 'island' ? { ...turned, bottom: 20, side: top } : turned
}

/** The space that the frame takes around the screen. */
export function frame({ kind }, isLandscape) {
  const [sides, ends] = { island: [29, 29], button: [36, 222], pad: [88, 88] }[kind]
  return isLandscape ? { across: ends, down: sides } : { across: sides, down: ends }
}

/** Fits the phone in the window and tells the app its size, safe areas, appearance and preview. */
export function configure() {
  const fillsWindow = innerWidth < 500 && !isFramed
  const isLandscape = choices.landscape && !fillsWindow
  const device = fillsWindow
    ? { kind: 'window', width: innerWidth, height: innerHeight, top: 0, bottom: 0, side: 0 }
    : shape(element('device').value, isLandscape)
  const { kind, width, height, top, bottom, side } = device
  const [phone, screen] = [element('phone'), element('screen')]
  document.body.classList.toggle('full', fillsWindow)
  document.body.classList.toggle('framed', isFramed)
  document.body.classList.toggle('several', view() !== 'one')
  screen.style.width = width + 'px'
  screen.style.height = height + 'px'
  phone.dataset.kind = kind
  phone.toggleAttribute('data-landscape', isLandscape)

  const area = element('fit').getBoundingClientRect()
  const { across, down } = fillsWindow ? { across: 0, down: 0 } : frame(device, isLandscape)
  const [outerWidth, outerHeight] = [width + across, height + down]
  const around = isFramed ? 24 : 40
  const fitting = fillsWindow
    ? 1
    : Math.min(1, (area.height - around) / outerHeight, (area.width - around) / outerWidth)
  // Whole pixels across keep the picture sharp.
  app.scale = Math.floor(fitting * width * devicePixelRatio) / (width * devicePixelRatio)
  phone.style.setProperty('--upright-width', `${Math.min(outerWidth, outerHeight)}px`)
  phone.style.setProperty('--upright-height', `${Math.max(outerWidth, outerHeight)}px`)
  phone.style.transform = `scale(${app.scale}) translateX(-50%)`
  phone.style.top = fillsWindow ? 0 : (area.height - outerHeight * app.scale) / 2 + 'px'

  element('dark').setAttribute('aria-pressed', choices.dark)
  element('turn').setAttribute('aria-pressed', choices.landscape)
  // What differs between the phones cannot be chosen for all of them.
  element('dark').hidden = view() === 'appearances'
  element('device').hidden = view() === 'devices'
  element('text').hidden = view() === 'texts'
  element('picture').hidden = view() !== 'one'
  if (!app.exports) return
  const pixels = app.scale * devicePixelRatio
  const textSize = element('text').selectedIndex
  enter(() =>
    app.exports.ui_config(
      ...[width, height, top, bottom, side, pixels, choices.dark ? 1 : 0, choices.preview, textSize],
    ),
  )
}

/** Fills the menu of previews. The first line is '1' when the project also has an app to run. */
export function showPreviews(text) {
  const [hasApp, ...names] = text.split('\n')
  const menu = element('pick')
  const options = names.filter((name) => name !== '').map((name, index) => new Option(name, index))
  if (hasApp === '1') options.unshift(new Option('App', -1))
  menu.replaceChildren(...options)
  menu.hidden = options.length < 2
  const isListed = options.some((option) => +option.value === choices.preview)
  if (!isListed) choices.preview = +(options[0]?.value ?? -1)
  menu.value = choices.preview
  if (!isFramed) sessionStorage.previews = JSON.stringify(options.map((option) => [option.text, option.value]))
}

/** The language picked in the menu, or an empty text for the browser's own. */
export const languageChoice = () => query.get('language') ?? sessionStorage.language ?? ''

function showLanguages() {
  const names = new Intl.DisplayNames([navigator.language], { type: 'language' })
  const options = languages.map((language) => new Option(names.of(language), language))
  element('language').replaceChildren(new Option('Language', ''), ...options)
  element('language').value = languages.includes(languageChoice()) ? languageChoice() : ''
  element('language').hidden = languages.length < 2
}

function showTime() {
  const time = new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
  element('time').textContent = time.replace(/\s?[AP]M/i, '')
  const date = new Date().toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' })
  element('date').textContent = date.replace(',', '')
}

/** Shows what was chosen, on one phone or on several. */
export function update() {
  configure()
  if (view() !== 'one') showPhones(view(), choices)
}

element('device').value = query.get('device') ?? sessionStorage.device ?? element('device').value
element('device').onchange = (event) => {
  sessionStorage.device = event.target.value
  update()
}
element('text').value = query.get('text') ?? sessionStorage.text ?? element('text').value
element('text').onchange = (event) => {
  sessionStorage.text = event.target.value
  update()
}
element('dark').onclick = () => {
  choices.dark = !choices.dark
  sessionStorage.dark = choices.dark ? 1 : 0
  update()
}
element('turn').onclick = () => {
  choices.landscape = !choices.landscape
  sessionStorage.landscape = choices.landscape ? 1 : 0
  update()
}
element('pick').onchange = (event) => {
  choices.preview = +event.target.value
  sessionStorage.preview = choices.preview
  update()
}
element('view').value = view()
element('view').onchange = (event) => {
  sessionStorage.view = event.target.value
  location.reload()
}
element('picture').onclick = async () => {
  const { picture } = await import('./gpu.js')
  const link = Object.assign(document.createElement('a'), { href: picture('image/png') })
  link.download = `${element('title').textContent}.png`
  link.click()
}

element('inspect').onclick = async () => (await import('./inspect.js')).toggleInspecting()

const named = (id) => [...element(id).options].map((option) => option.text)
const shown = (id) => element(id).selectedOptions[0]?.text

/** Everything that `choose` takes. */
export const choosable = () => [
  ...['light', 'dark', 'portrait', 'landscape'],
  ...[...element('text').options].map((option) => option.value),
  ...named('pick'),
  ...named('device'),
]

/** What the page shows, and what else it could. */
export function information() {
  const { width, height } = size()
  const lines = {
    App: element('title').textContent,
    Device: `${shown('device')}, ${width} by ${height} points, ${choices.landscape ? 'landscape' : 'portrait'}`,
    Appearance: element('screen').hasAttribute('data-dark') ? 'dark' : 'light',
    'Text size': element('text').value,
    Showing: shown('pick') ?? 'the app',
    'Can show': choosable().join(', '),
    'Differences from iOS': [...element('notes').querySelectorAll('li')].map((e) => `\n  ${e.textContent}`).join(''),
  }
  return Object.entries(lines).map(([name, value]) => `${name}: ${value || 'none known'}`).join('\n')
}

/** Shows a preview, a device, a text size, a light or dark screen, or portrait or landscape by its name. Says whether there is one. */
export function choose(name) {
  // A text size goes by the name that it has in code. The values of the other menus say nothing to people.
  const nameOf = (menu, option) => (menu.id === 'text' ? option.value : option.text)
  if (/^(light|dark)$/i.test(name)) {
    if (choices.dark !== /^dark$/i.test(name)) element('dark').click()
    return true
  }
  if (/^(portrait|landscape)$/i.test(name)) {
    if (choices.landscape !== /^landscape$/i.test(name)) element('turn').click()
    return true
  }
  for (const menu of [element('pick'), element('device'), element('text')]) {
    const option = [...menu.options].find((each) => nameOf(menu, each).toLowerCase() === name.toLowerCase())
    if (!option) continue
    menu.value = option.value
    menu.dispatchEvent(new Event('change'))
    return true
  }
  return false
}
element('language').onchange = (event) => {
  // An app reads its language once, when it starts.
  sessionStorage.language = event.target.value
  location.reload()
}
element('again').onclick = () => location.reload()
addEventListener('resize', configure)
showLanguages()
showTime()
setInterval(showTime, 5000)
