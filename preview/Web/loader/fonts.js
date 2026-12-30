// What apps want to know about fonts beyond the width of a text.
import { lines } from './own-fonts.js'
import { setFont } from './text.js'

const ruler = new OffscreenCanvas(1, 1).getContext('2d')

/** Every font that comes with iOS and then those of the app, read when an app first asks for a font by its name. */
let table
export function systemFonts() {
  if (table === undefined) {
    const request = new XMLHttpRequest()
    request.open('GET', 'fonts/ios.txt', false)
    request.send()
    table = [request.status === 200 ? request.responseText : '', ...lines].join('\n')
  }
  return table
}

/** The box around the ink of a text: how far it reaches left, up, right and down from where it starts. */
export function inkBox(question) {
  const [face, text] = question.split('\n')
  setFont(ruler, face)
  const box = ruler.measureText(text)
  const { actualBoundingBoxLeft, actualBoundingBoxAscent } = box
  return [actualBoundingBoxLeft, actualBoundingBoxAscent, box.actualBoundingBoxRight, box.actualBoundingBoxDescent].join('\t')
}
