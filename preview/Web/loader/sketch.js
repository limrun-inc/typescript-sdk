// Repeats what an app drew into a picture, with the browser's 2D canvas. Runtime/Layers/Pictures/Sketch.swift writes the
// steps, and its numbers are the ones here.
import { setFont } from './text.js'

const caps = ['butt', 'round', 'square']
const joins = ['miter', 'round', 'bevel']
const color = ([red, green, blue, opacity]) => `rgb(${red * 255} ${green * 255} ${blue * 255} / ${opacity})`

function readOutline(r) {
  const path = new Path2D()
  for (let count = r.int(); count > 0; count--) {
    const kind = r.int()
    if (kind === 0) path.moveTo(...r.floats(2))
    if (kind === 1) path.lineTo(...r.floats(2))
    if (kind === 2) path.quadraticCurveTo(...r.floats(4))
    if (kind === 3) path.bezierCurveTo(...r.floats(6))
    if (kind === 4) path.closePath()
  }
  return path
}

function readFill(r, context) {
  const kind = r.int()
  if (kind === 0) return color(r.floats(4))
  let gradient
  if (kind === 1) gradient = context.createLinearGradient(...r.floats(4))
  else {
    const [x, y, start, end] = r.floats(4)
    gradient = context.createRadialGradient(x, y, start, x, y, end)
  }
  for (let count = r.int(); count > 0; count--) {
    gradient.addColorStop(Math.min(1, Math.max(0, r.float())), color(r.floats(4)))
  }
  return gradient
}

/**
 * A canvas to draw a picture in. It stays in main memory: those of the graphics processor turn empty when the browser
 * loses it.
 */
export function drawing(width, height) {
  return new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true })
}

/**
 * The canvas looks at only a few pixels around each point, so shrinking a picture a lot loses most of it. Halving it
 * first lets every pixel count.
 */
export function halved(image, width, height) {
  while (image.width >= width * 2 && image.height >= height * 2 && image.width > 1 && image.height > 1) {
    const half = drawing(Math.ceil(image.width / 2), Math.ceil(image.height / 2))
    half.drawImage(image, 0, 0, half.canvas.width, half.canvas.height)
    image = half.canvas
  }
  return image
}

const rule = (isEvenOdd) => (isEvenOdd ? 'evenodd' : 'nonzero')

/**
 * @param r A reader of the steps.
 * @param target Where to draw, already scaled to the size of the picture.
 * @param pictures What the numbers of other pictures stand for.
 */
export function repeat(r, target, pictures) {
  let context = target
  const groups = []
  const steps = {
    1: () => context.save(),
    2: () => {
      context.restore()
      context._request = undefined // The font went back to an earlier one: see setFont.
    },
    3: () => context.transform(...r.floats(6)),
    4: () => {
      const isEvenOdd = r.int()
      context.clip(readOutline(r), rule(isEvenOdd))
    },
    5: () => {
      const isEvenOdd = r.int()
      const path = readOutline(r)
      context.fillStyle = readFill(r, context)
      context.fill(path, rule(isEvenOdd))
    },
    6: () => {
      const path = readOutline(r)
      context.strokeStyle = readFill(r, context)
      context.lineWidth = r.float()
      context.lineCap = caps[r.int()]
      context.lineJoin = joins[r.int()]
      context.miterLimit = r.float()
      context.lineDashOffset = r.float()
      context.setLineDash(r.floats(r.int()))
      context.stroke(path)
    },
    7: () => context.clearRect(...r.floats(4)),
    8: () => {
      const image = pictures.get(r.int())
      const area = r.floats(4)
      context.imageSmoothingEnabled = !r.int()
      context.imageSmoothingQuality = 'high'
      if (!image) return
      const { a, b, c, d } = context.getTransform()
      const [width, height] = [area[2] * Math.hypot(a, b), area[3] * Math.hypot(c, d)]
      const isSmooth = context.imageSmoothingEnabled && width > 0 && height > 0
      context.drawImage(isSmooth ? halved(image, width, height) : image, ...area)
    },
    9: () => {
      setFont(context, r.text())
      const text = r.text()
      context.fillStyle = readFill(r, context)
      context.fillText(text, ...r.floats(2))
    },
    10: () => (context.globalAlpha = r.float()),
    11: () => (context.globalCompositeOperation = r.text()),
    12: () => {
      // The canvas does not scale shadows with what casts them.
      const { a, b } = context.getTransform()
      const scale = Math.hypot(a, b)
      context.shadowColor = color(r.floats(4))
      context.shadowBlur = r.float() * 2 * scale
      context.shadowOffsetX = r.float() * scale
      context.shadowOffsetY = r.float() * scale
    },
    13: () => {
      const { width, height } = context.canvas
      const inner = drawing(width, height)
      inner.setTransform(context.getTransform())
      groups.push(context)
      context = inner
    },
    14: () => {
      const outer = groups.pop()
      outer.save()
      outer.resetTransform()
      outer.drawImage(context.canvas, 0, 0)
      outer.restore()
      context = outer
    },
    15: () => (context.filter = r.text()),
  }
  while (r.at < r.end) steps[r.int()]()
}
