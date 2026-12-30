// What apps want to know about fonts beyond the width of a text.
import { setFont } from './text.js'

const ruler = new OffscreenCanvas(1, 1).getContext('2d')

/** Every font that comes with iOS, read when an app first asks for a font by its name. */
let table
export function systemFonts() {
  if (table === undefined) {
    const request = new XMLHttpRequest()
    request.open('GET', 'fonts/ios.txt', false)
    request.send()
    table = request.status === 200 ? request.responseText : ''
  }
  return table
}

/** Whether the app brought a font of this name, or its shape if it did: see FontMetrics in the runtime. */
export function ownFont(name) {
  const isOwn = [...document.fonts].some((font) => font.family.replaceAll('"', '') === name)
  if (!isOwn) return null
  // A large size, because browsers round what they say about small ones.
  setFont(ruler, `normal|400|1000|100|0|0|=${name}`)
  const [capital, small] = [ruler.measureText('H'), ruler.measureText('x')]
  const { fontBoundingBoxAscent, fontBoundingBoxDescent } = capital
  const heights = [capital.actualBoundingBoxAscent, small.actualBoundingBoxAscent]
  return [fontBoundingBoxAscent, fontBoundingBoxDescent, 0, ...heights].join('\t')
}

/** The box around the ink of a text: how far it reaches left, up, right and down from where it starts. */
export function inkBox(question) {
  const [face, text] = question.split('\n')
  setFont(ruler, face)
  const box = ruler.measureText(text)
  const { actualBoundingBoxLeft, actualBoundingBoxAscent } = box
  return [actualBoundingBoxLeft, actualBoundingBoxAscent, box.actualBoundingBoxRight, box.actualBoundingBoxDescent].join('\t')
}
