// Text, which only the browser can measure and draw with the system's fonts.
import { readText } from './app.js'
import { ownFont } from './own-fonts.js'

const system = "BlinkMacSystemFont, -apple-system, 'SF Pro Text', 'SF Pro', Inter, system-ui, sans-serif"
const families = {
  system,
  serif: `ui-serif, 'New York', Georgia, serif`,
  rounded: `ui-rounded, 'SF Pro Rounded', ${system}`,
  monospaced: `ui-monospace, 'SF Mono', Menlo, monospace`,
}
const stretches = [
  [62.5, 'extra-condensed'],
  [80, 'condensed'],
  [99, 'semi-condensed'],
  [101, 'normal'],
  [Infinity, 'expanded'],
]

/** Sets a canvas up for a font described by `FontFace.request`. */
export function setFont(context, request) {
  if (context._request === request) return
  context._request = request
  const [style, weight, size, width, smallCaps, tracking, name] = request.split('|')
  const own = name.startsWith('=') ? ownFont(name.slice(1), weight, style === 'italic') : undefined
  if (own) {
    context.font = `${own.axis} ${size}px '${own.family}', ${system}`
  } else {
    const family = name.startsWith('=') ? `'${name.slice(1).replaceAll("'", '')}', ${system}` : families[name]
    context.font = `${style} ${weight === '0' ? 400 : weight} ${size}px ${family}`
  }
  context.letterSpacing = `${tracking}px`
  context.fontVariantCaps = smallCaps === '1' ? 'small-caps' : 'normal'
  context.fontStretch = stretches.find(([limit]) => +width <= limit)[1]
}

const ruler = new OffscreenCanvas(1, 1).getContext('2d')

export function textWidth(face, faceLength, text, textLength) {
  setFont(ruler, readText(face, faceLength))
  return ruler.measureText(readText(text, textLength)).width
}
