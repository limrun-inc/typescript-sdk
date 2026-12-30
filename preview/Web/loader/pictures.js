// Pictures that the app read or made itself: files, pixels and drawings. Runtime/Layers/Pictures describes them.
import { Reader } from './reader.js'
import { drawing, repeat } from './sketch.js'

const pictures = new Map()

/** Decoded pictures, the ones used last at the end. They take up far more memory than files, so only so many stay. */
const decoded = new Map()
const mostPixels = 64e6
let pixels = 0

function keep(key, bitmap) {
  forget(key)
  decoded.set(key, bitmap)
  pixels += bitmap.width * bitmap.height
  for (const old of decoded.keys()) {
    if (pixels <= mostPixels || old === key) break
    forget(old)
  }
  return bitmap
}

function recall(key) {
  const bitmap = decoded.get(key)
  if (bitmap) {
    decoded.delete(key)
    decoded.set(key, bitmap)
  }
  return bitmap
}

function forget(key) {
  const bitmap = decoded.get(key)
  if (!bitmap) return
  decoded.delete(key)
  pixels -= bitmap.width * bitmap.height
  bitmap.close?.()
}

/** Forgets the later pictures of an animation. */
function forgetParts(id) {
  for (const key of [...decoded.keys()]) if (`${key}`.startsWith(`${id} `)) forget(key)
}

const canvas = (width, height) => drawing(Math.max(1, width), Math.max(1, height))

const startsWith = (data, text, at = 0) => [...text].every((letter, index) => data[at + index] === letter.charCodeAt(0))

function typeOf(data) {
  if (data[0] === 0xff && data[1] === 0xd8) return 'image/jpeg'
  if (startsWith(data, 'PNG', 1)) return 'image/png'
  if (startsWith(data, 'GIF8')) return 'image/gif'
  if (startsWith(data, 'RIFF') && startsWith(data, 'WEBP', 8)) return 'image/webp'
  if (startsWith(data, 'BM')) return 'image/bmp'
  if (startsWith(data, 'ftypavi', 4)) return 'image/avif'
  if (startsWith(data, 'ftyp', 4)) return 'image/heic'
  return ''
}

/** Apps turn files the way they were taken themselves, so this leaves them as they are stored. */
const decode = (data, type) => createImageBitmap(new Blob([data], { type }), { imageOrientation: 'none' })

/**
 * Decoded files that no picture uses: those that just arrived, before the app gets them, and those it may read again.
 * An app may ask for the pixels of a file at once, and the browser has no way to decode it while the app waits.
 */
const spare = new Map()

function setAside(key, bitmap) {
  spare.get(key)?.close()
  spare.set(key, bitmap)
  if (spare.size <= 8) return
  const [oldest] = spare.keys()
  spare.get(oldest).close()
  spare.delete(oldest)
}

/** The same for files with the same contents, so an app that reads a file twice decodes it once. */
function keyOf(data) {
  let [one, two] = [data.length, 5381]
  for (const byte of data) {
    one = (Math.imul(one, 31) + byte) | 0
    two = Math.imul(two ^ byte, 16777619)
  }
  return `file${data.length},${one},${two}`
}

export async function prepare(data) {
  const type = typeOf(data)
  if (!type) return
  try {
    const key = keyOf(data)
    if (!decoded.has(key)) setAside(key, await decode(data, type))
  } catch {
    // The app finds out when it shows the file.
  }
}

/** Every kind of picture has `now`, which returns what to draw if it is there, and `load`, which gets it. */
class File {
  constructor(data) {
    this.id = keyOf(data)
    this.data = data
    this.type = typeOf(data)
    if (spare.has(this.id)) keep(this.id, spare.get(this.id))
    spare.delete(this.id)
  }
  /** Called when the app lets go of it. */
  drop() {
    this.decoder?.close()
    if ([...pictures.values()].some((other) => other.id === this.id)) return
    const bitmap = decoded.get(this.id)
    if (bitmap) {
      decoded.delete(this.id)
      pixels -= bitmap.width * bitmap.height
      setAside(this.id, bitmap)
    }
    forgetParts(this.id)
  }
  now = () => recall(this.id)
  load = async () => keep(this.id, await decode(this.data, this.type))
}

class Address {
  constructor(id, url) {
    this.id = id
    this.url = url
  }
  now = () => recall(this.id)
  load = async () => {
    const image = new Image()
    image.crossOrigin = 'anonymous'
    image.src = this.url
    await image.decode()
    return keep(this.id, await createImageBitmap(image))
  }
}

class Frame {
  constructor(file, index) {
    this.file = file
    this.index = index
  }
  key = (index) => (index ? `${this.file.id} ${index}` : this.file.id)
  now = () => {
    const bitmap = recall(this.key(this.index))
    // Whoever shows one picture of an animation soon shows the next.
    if (bitmap && this.index) this.#decode(this.index + 1)
    return bitmap
  }
  load = async () => {
    if (!this.index) return this.file.load()
    const bitmap = await this.#decode(this.index)
    this.#decode(this.index + 1)
    return bitmap
  }
  async #decode(index) {
    const key = this.key(index)
    if (decoded.has(key)) return recall(key)
    if (!globalThis.ImageDecoder) {
      console.warn('This browser shows only the first picture of an animated image.')
      return this.file.now() ?? this.file.load()
    }
    this.file.waiting ??= new Map()
    if (!this.file.waiting.has(key)) this.file.waiting.set(key, this.#read(index, key))
    return this.file.waiting.get(key)
  }
  async #read(index, key) {
    try {
      this.file.decoder ??= new ImageDecoder({ data: this.file.data, type: this.file.type })
      await this.file.decoder.tracks.ready
      if (index >= this.file.decoder.tracks.selectedTrack.frameCount) return null
      const { image } = await this.file.decoder.decode({ frameIndex: index })
      const bitmap = await createImageBitmap(image)
      image.close()
      return keep(key, bitmap)
    } finally {
      this.file.waiting.delete(key)
    }
  }
}

class Pixels {
  constructor(width, height, data) {
    this.context = canvas(width, height)
    this.context.putImageData(new ImageData(data, width, height), 0, 0)
  }
  now = () => this.context.canvas
}

class Sketch {
  constructor(id, r) {
    this.id = id
    ;[this.width, this.height, this.isScalable] = [r.int(), r.int(), r.int()]
    this.size = r.floats(2)
    this.parts = Array.from({ length: r.int() }, () => r.int()).map((part) => [part, pictures.get(part)])
    this.steps = r.bytes().slice()
  }
  now = (width = 0) => {
    const scale = this.isScalable && width ? width / this.width : 1
    if (!this.isScalable && recall(this.id)) return recall(this.id)
    const images = new Map(this.parts.map(([part, picture]) => [part, picture.now()]))
    if ([...images.values()].some((image) => !image)) return undefined
    const context = canvas(Math.round(this.width * scale), Math.round(this.height * scale))
    const result = context.canvas
    context.scale(result.width / this.size[0], result.height / this.size[1])
    const r = new Reader(0, this.steps.length)
    r.data = new DataView(this.steps.buffer)
    r.text = () => {
      const size = r.int()
      r.at += size
      return new TextDecoder().decode(this.steps.subarray(r.at - size, r.at))
    }
    repeat(r, context, images)
    return this.isScalable ? result : keep(this.id, result)
  }
  load = async () => {
    for (const [, picture] of this.parts) if (!picture.now()) await picture.load()
    return this.now()
  }
}

/** The steps that tell about pictures, as in gpu.js. */
export const steps = {
  // file
  21: (r) => {
    const id = r.int()
    pictures.set(id, new File(r.bytes().slice()))
  },
  // address
  22: (r) => {
    const id = r.int()
    pictures.set(id, new Address(id, r.text()))
  },
  // frame
  23: (r) => pictures.set(r.int(), new Frame(pictures.get(r.int()), r.int())),
  // pixels
  24: (r) => pictures.set(r.int(), new Pixels(r.int(), r.int(), new Uint8ClampedArray(r.bytes()))),
  // sketch
  25: (r) => {
    const id = r.int()
    pictures.set(id, new Sketch(id, r))
  },
  // dropPicture
  26: (r) => {
    const id = r.int()
    const picture = pictures.get(id)
    pictures.delete(id)
    if (picture?.drop) picture.drop()
    else forget(id)
  },
}

/** What to draw for an address like `picture:12`, or a promise of it. Null if the address is of another kind. */
export function find(address, width) {
  if (!address.startsWith('picture:')) return null
  const picture = pictures.get(+address.slice(8))
  return picture.now(width) ?? picture.load().then(() => picture.now(width))
}

/** A picture's pixels, if it is decoded. If not, they will be there a moment later. */
export function read(id) {
  const picture = pictures.get(+id)
  const image = picture?.now()
  if (!image) {
    picture?.load().catch(() => {})
    return null
  }
  const context = canvas(image.width, image.height)
  context.drawImage(image, 0, 0)
  return new Uint8Array(context.getImageData(0, 0, image.width, image.height).data.buffer)
}
