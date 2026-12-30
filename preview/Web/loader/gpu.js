// Carries out the app's drawing steps with WebGPU. It knows nothing about what is drawn: shaders, textures and data
// all come from the app. Docs/HostProtocol.md describes the steps.
import { app, element, enter, showError } from './app.js'
import { meshes } from './meshes.js'
import { find, steps as pictureSteps } from './pictures.js'
import { Reader } from './reader.js'
import { drawing, halved } from './sketch.js'
import { setFont } from './text.js'

const format = navigator.gpu?.getPreferredCanvasFormat()

const canvas = element('canvas')
const context = canvas.getContext('webgpu')
const outlines = new Map()

/** Reads the outlines of all symbols: a name, a position and a fill rule, and the path, separated by tabs. */
export async function loadSymbols() {
  const lines = await (await fetch('symbols/outlines.txt')).text()
  for (const line of lines.split('\n')) {
    const [name, place, path] = line.split('\t')
    if (path) outlines.set(name, { place, path })
  }
}

const textures = new Map()
const pipelines = new Map()
const groups = new Map()
let device, mesh, layout, sampler, blank, buffer, encoder, pass
/** Settles once the app has drawn everything on the newest device. */
let reconnected
export const isSupported = await connect(2)

/** The browser's own time. Tests decide about that of the timers. */
function pause(milliseconds) {
  return new Promise((done) => (AbortSignal.timeout(milliseconds).onabort = done))
}

/**
 * A device, or nothing if the browser has none. While its drawing process starts again, it has none for a moment, and
 * on a busy computer for several seconds.
 */
async function newDevice(seconds) {
  if (!navigator.gpu) return
  for (const end = AbortSignal.timeout(seconds * 1000); !end.aborted; ) {
    try {
      const adapter = await navigator.gpu.requestAdapter()
      const { maxStorageBufferBindingSize } = adapter.limits
      return await adapter.requestDevice({ requiredLimits: { maxStorageBufferBindingSize } })
    } catch {
      await pause(50)
    }
  }
}

async function connect(seconds) {
  const found = await newDevice(seconds)
  if (!found) return false
  device = found
  device.addEventListener('uncapturederror', (event) => console.error(event.error.message))
  device.lost.then((loss) => (reconnected = reconnect(loss)))
  mesh = meshes(device, format, textures)
  return true
}

/** Browsers take the device away when the process that draws stops, and everything the app put there goes with it. */
async function reconnect({ message }) {
  console.warn(`The graphics device was lost: ${message}`)
  // This browser has drawn before, so it is worth waiting for.
  if (!(await connect(30))) return showError('The browser stopped drawing. Reload the page to go on.')
  for (const things of [textures, pipelines, groups]) things.clear()
  layout = buffer = undefined
  canvas._ready = false
  if (!app.exports) return
  enter(() => app.exports.ui_restart())
  enter(() => app.exports.ui_frame())
  await loaded()
  enter(() => app.exports.ui_frame())
}

function prepare() {
  const { FRAGMENT, VERTEX } = GPUShaderStage
  const texture = (binding) => ({ binding, visibility: FRAGMENT, texture: {} })
  layout = device.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: VERTEX | FRAGMENT, buffer: { type: 'read-only-storage' } },
      { binding: 1, visibility: FRAGMENT, sampler: {} },
      texture(2),
      texture(3),
      texture(4),
    ],
  })
  sampler = device.createSampler({ magFilter: 'linear', minFilter: 'linear' })
  blank = createTexture(1, 1)
}

function createTexture(width, height) {
  const { COPY_DST, COPY_SRC, RENDER_ATTACHMENT, TEXTURE_BINDING } = GPUTextureUsage
  const texture = device.createTexture({
    size: [width, height],
    format,
    usage: COPY_DST | COPY_SRC | RENDER_ATTACHMENT | TEXTURE_BINDING,
  })
  texture.view = texture.createView()
  return texture
}

function createPipeline(code, replaces) {
  const module = device.createShaderModule({ code })
  const over = { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' }
  return device.createRenderPipeline({
    layout: device.createPipelineLayout({ bindGroupLayouts: [layout] }),
    vertex: { module },
    fragment: { module, targets: [{ format, blend: replaces ? undefined : { color: over, alpha: over } }] },
    primitive: { topology: 'triangle-strip' },
  })
}

function setData(bytes) {
  if (!buffer || buffer.size < bytes.length) {
    buffer?.destroy()
    const { COPY_DST, STORAGE } = GPUBufferUsage
    buffer = device.createBuffer({ size: Math.max(1 << 16, bytes.length * 2), usage: STORAGE | COPY_DST })
    groups.clear()
  }
  device.queue.writeBuffer(buffer, 0, bytes)
}

function bindGroup(first, second) {
  const key = `${first} ${second}`
  let group = groups.get(key)
  if (!group) {
    const resource = (id) => (textures.get(id) ?? blank).view
    group = device.createBindGroup({
      layout,
      entries: [
        { binding: 0, resource: { buffer } },
        { binding: 1, resource: sampler },
        { binding: 2, resource: resource(2) },
        { binding: 3, resource: resource(first) },
        { binding: 4, resource: resource(second) },
      ],
    })
    groups.set(key, group)
  }
  return group
}

/** Everything drawn with the browser's 2D canvas goes through these, and from there into a texture. */
const scratch = drawing(1024, 128)
const large = drawing(4096, 512)

function clear(canvas, width, height) {
  const { width: oldWidth, height: oldHeight } = canvas.canvas
  if (oldWidth < width || oldHeight < height) {
    canvas.canvas.width = Math.max(oldWidth, width)
    canvas.canvas.height = Math.max(oldHeight, height)
    canvas._request = null
  }
  canvas.setTransform(1, 0, 0, 1, 0, 0)
  canvas.clearRect(0, 0, width, height)
}

/**
 * Browsers draw small text bolder than iOS does. They leave large text as it is, so this draws everything larger and
 * shrinks it. White would be bolder still, and the app only looks at how opaque the result is.
 */
function drawInto(texture, x, y, width, height, draw) {
  const zoom = Math.max(1, Math.min(4, Math.floor(8192 / Math.max(width, height))))
  clear(large, width * zoom, height * zoom)
  draw(large, zoom)
  clear(scratch, width, height)
  scratch.imageSmoothingQuality = 'high'
  scratch.drawImage(large.canvas, 0, 0, width * zoom, height * zoom, 0, 0, width, height)
  upload(scratch, texture, x, y, width, height)
}

/**
 * Writes what a canvas shows into a texture. Chrome 160 on a Mac loses some canvases, or shows an earlier one, if many are
 * given to copyExternalImageToTexture in a row, so this hands over the pixels themselves.
 */
function upload(canvas, texture, x, y, width, height) {
  const { data } = canvas.getImageData(0, 0, width, height)
  const [red, blue] = format === 'bgra8unorm' ? [2, 0] : [0, 2]
  for (let i = 0; i < data.length; i += 4) {
    const alpha = data[i + 3] / 255
    const [r, g, b] = [data[i] * alpha, data[i + 1] * alpha, data[i + 2] * alpha]
    data[i + red] = r
    data[i + 1] = g
    data[i + blue] = b
  }
  device.queue.writeTexture({ texture, origin: [x, y] }, data, { bytesPerRow: width * 4 }, [width, height])
}

/** Images that are on their way. */
const loads = new Set()

function startLoading(...image) {
  const load = loadImage(...image).finally(() => loads.delete(load))
  loads.add(load)
}

/** Resolves once the images that were asked for so far have arrived or failed. */
export const loaded = () => Promise.all(loads)

/** Puts an image into a texture, shrunk if it is shown smaller. */
function setImage(id, image, width, height) {
  const isSmall = width > 0 && width < image.width && height < image.height
  const size = isSmall ? [width, height] : [image.width, image.height]
  const texture = createTexture(...size)
  if (isSmall) {
    clear(scratch, width, height)
    scratch.imageSmoothingQuality = 'high'
    scratch.drawImage(halved(image, width, height), 0, 0, width, height)
    upload(scratch, texture, 0, 0, width, height)
  } else {
    device.queue.copyExternalImageToTexture({ source: image }, { texture, premultipliedAlpha: true }, size)
  }
  textures.set(id, texture)
  groups.clear()
}

async function loadImage(id, url, width, height, found) {
  const token = (textures.get(id).loading = {})
  try {
    if (found) {
      const image = await found
      if (textures.get(id)?.loading !== token || !image) return
      setImage(id, image, width, height)
      return enter(() => app.exports.ui_redraw())
    }
    const image = new Image()
    image.crossOrigin = 'anonymous'
    image.src = url
    await image.decode()
    if (width > 0 && url.endsWith('.svg')) {
      // Drawings are sharp at any size, but as a bitmap they would have their own.
      // Magnified, they can ask for more than a texture may have.
      const scale = Math.min(1, 4096 / Math.max(width, height))
      const size = [width, height].map((n) => Math.max(1, Math.round(n * scale)))
      const drawn = drawing(...size)
      drawn.drawImage(image, 0, 0, ...size)
      if (textures.get(id)?.loading !== token) return
      const texture = createTexture(...size)
      upload(drawn, texture, 0, 0, ...size)
      textures.set(id, texture)
      groups.clear()
      return enter(() => app.exports.ui_redraw())
    }
    const small = width > 0 && width < image.naturalWidth && height < image.naturalHeight
    const options = small ? { resizeWidth: width, resizeHeight: height, resizeQuality: 'high' } : undefined
    const bitmap = await createImageBitmap(image, options)
    if (textures.get(id)?.loading !== token) return
    const texture = createTexture(bitmap.width, bitmap.height)
    device.queue.copyExternalImageToTexture({ source: bitmap }, { texture, premultipliedAlpha: true }, [
      bitmap.width,
      bitmap.height,
    ])
    textures.set(id, texture)
    groups.clear()
    enter(() => app.exports.ui_redraw())
  } catch (error) {
    console.warn(`The image ${url} did not load.`, error)
  }
}

/** Textures that are gone, but that something earlier in the same frame may show. */
const dropped = []

const steps = {
  // texture
  1: (r) => {
    textures.set(r.int(), createTexture(r.int(), r.int()))
    groups.clear()
  },
  // dropTexture
  2: (r) => {
    const id = r.int()
    if (textures.has(id)) dropped.push(textures.get(id))
    textures.delete(id)
    groups.clear()
  },
  // pipeline
  3: (r) => {
    const [id, replaces] = [r.int(), r.int()]
    pipelines.set(id, createPipeline(r.text(), replaces))
  },
  // data
  4: (r) => setData(r.bytes()),
  // beginPass
  5: (r) => {
    const [target, clears, width, height] = [r.int(), r.int(), r.int(), r.int()]
    pass = encoder.beginRenderPass({
      colorAttachments: [{ view: textures.get(target).view, loadOp: clears ? 'clear' : 'load', storeOp: 'store' }],
    })
    pass.setViewport(0, 0, width, height, 0, 1)
  },
  // draw
  6: (r) => {
    pass.setPipeline(pipelines.get(r.int()))
    pass.setBindGroup(0, bindGroup(r.int(), r.int()))
    const [start, count] = [r.int(), r.int()]
    pass.draw(4, count, 0, start)
  },
  // endPass
  7: () => pass.end(),
  // copy
  8: (r) => {
    const [from, to] = [textures.get(r.int()), textures.get(r.int())]
    encoder.copyTextureToTexture({ texture: from }, { texture: to }, [r.int(), r.int()])
  },
  // text
  9: (r) => {
    const [x, y, width, height] = [r.int(), r.int(), r.int(), r.int()]
    const [scale, left, top] = [r.float(), r.float(), r.float()]
    const [face, text] = [r.text(), r.text()]
    drawInto(textures.get(2), x, y, width, height, (canvas, zoom) => {
      setFont(canvas, face)
      canvas.setTransform(scale * zoom, 0, 0, scale * zoom, left * zoom, top * zoom)
      canvas.fillText(text, 0, 0)
    })
  },
  // symbol
  10: (r) => {
    const [x, y, width, height] = [r.int(), r.int(), r.int(), r.int()]
    const [scaleX, scaleY, left, top] = [r.float(), r.float(), r.float(), r.float()]
    const thickening = r.float()
    const symbol = outlines.get(r.text())
    if (!symbol) return
    const [moveX, moveY, rule] = symbol.place.split(' ')
    drawInto(textures.get(2), x, y, width, height, (canvas, zoom) => {
      canvas.scale(zoom, zoom)
      canvas.transform(scaleX, 0, 0, scaleY, left + moveX * scaleX, top + moveY * scaleY)
      const path = new Path2D(symbol.path)
      canvas.fill(path, rule === 'e' ? 'evenodd' : 'nonzero')
      if (thickening === 0) return
      // Thinner lines lose what a stroke along their edges covers.
      if (thickening < 0) canvas.globalCompositeOperation = 'destination-out'
      canvas.lineWidth = Math.abs(thickening)
      canvas.lineJoin = 'round'
      canvas.stroke(path)
      canvas.globalCompositeOperation = 'source-over'
    })
  },
  // image
  11: (r) => {
    const [id, width, height] = [r.int(), r.int(), r.int()]
    const address = r.text()
    const found = find(address, width)
    if (found && !(found instanceof Promise)) return setImage(id, found, width, height)
    textures.set(id, createTexture(1, 1))
    groups.clear()
    startLoading(id, address, width, height, found)
  },
  // present
  12: (r) => {
    const texture = textures.get(r.int())
    if (canvas.width !== texture.width || canvas.height !== texture.height || !canvas._ready) {
      canvas.width = texture.width
      canvas.height = texture.height
      canvas._ready = true
      const { COPY_DST, RENDER_ATTACHMENT } = GPUTextureUsage
      context.configure({ device, format, alphaMode: 'premultiplied', usage: COPY_DST | RENDER_ATTACHMENT })
    }
    encoder.copyTextureToTexture({ texture }, { texture: context.getCurrentTexture() }, [texture.width, texture.height])
  },
  // target, shaders, meshPipeline, buffer, write, dropBuffer
  13: (r) => mesh.target(r),
  14: (r) => mesh.shaders(r),
  15: (r) => mesh.pipeline(r),
  16: (r) => mesh.buffer(r),
  17: (r) => mesh.write(r),
  18: (r) => mesh.dropBuffer(r),
  // beginScene
  19: (r) => (pass = mesh.begin(r, encoder)),
  // drawMesh
  20: (r) => mesh.draw(r, pass),
  ...pictureSteps,
}

export function draw(pointer, length) {
  if (!layout) prepare()
  const reader = new Reader(pointer, length)
  encoder = device.createCommandEncoder()
  while (reader.at < reader.end) steps[reader.byte()](reader)
  device.queue.submit([encoder.finish()])
  for (const texture of dropped.splice(0)) texture.destroy()
}

/** The screen as the address of an image. The canvas has its content only until the task ends, so this draws it again. */
export function picture(type) {
  enter(() => app.exports.ui_redraw())
  enter(() => app.exports.ui_frame())
  // The screen rarely ends at a whole pixel, which leaves the last row half clear. The one above it shows through.
  const { width, height } = canvas
  const copy = Object.assign(document.createElement('canvas'), { width, height })
  const context = copy.getContext('2d')
  context.drawImage(canvas, 0, height - 2, width, 1, 0, height - 1, width, 1)
  context.drawImage(canvas, 0, 0)
  return copy.toDataURL(type, 0.9)
}

/** Resolves to the device once everything drawn so far is on the screen, on a new one if this one is lost. */
export async function drawn() {
  const used = device
  const isLost = await Promise.race([
    used.lost.then(() => true),
    used.queue.onSubmittedWorkDone().then(
      () => false,
      () => true,
    ),
  ])
  if (!isLost) return used
  await used.lost
  await reconnected
  return device === used ? used : drawn()
}
