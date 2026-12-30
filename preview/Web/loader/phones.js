// Shows several phones next to each other: every preview, every device, both appearances or some text sizes. Each is a page of its own.
import { element } from './app.js'
import { frame, shape } from './device.js'

/** Every device is this much smaller than it is, so that they compare. */
const scale = 0.68

const appearances = [
  ['Light', { dark: 0 }],
  ['Dark', { dark: 1 }],
]

const texts = [
  ['Smallest text', { text: 'xSmall' }],
  ['Usual text', { text: 'large' }],
  ['Largest usual text', { text: 'xxxLarge' }],
  ['Accessibility 3', { text: 'accessibility3' }],
  ['Largest text', { text: 'accessibility5' }],
]

function choices(view) {
  const devices = [...element('device').options].map((option) => [option.text, { device: option.value }])
  const previews = JSON.parse(sessionStorage.previews ?? '[]').map(([name, index]) => [name, { preview: index }])
  if (view === 'previews') return previews
  if (view === 'devices') return devices
  if (view === 'texts') return texts
  return appearances
}

export function showPhones(view, { dark, landscape }) {
  const now = {
    ...{ dark: +dark, landscape: +landscape, preview: sessionStorage.preview },
    ...{ device: element('device').value, text: element('text').value },
  }
  const phones = choices(view).map(([name, choice], index) => {
    const chosen = Object.entries({ ...now, ...choice }).filter(([, value]) => value !== undefined)
    const phone = document.createElement('figure')
    const page = document.createElement('iframe')
    const device = shape(choice.device ?? now.device, landscape)
    const { across, down } = frame(device, landscape)
    page.style.width = `${(device.width + across) * scale + 24}px`
    page.style.height = `${(device.height + down) * scale + 24}px`
    page.name = `phone${index}`
    page.title = name
    page.src = `index.html?${new URLSearchParams([['framed', 1], ...chosen])}`
    phone.append(Object.assign(document.createElement('figcaption'), { textContent: name }), page)
    return phone
  })
  element('phones').replaceChildren(...phones)
}
