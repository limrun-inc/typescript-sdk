// The app's files: its bundle, which the build put next to the page, and what it writes while it runs. What it writes
// is gone after a reload.
import { bytes, encode, readText, view } from './app.js'

const [noSuchFile, badFile, exists, invalid, isFolder, notFolder, notEmpty] = [44, 8, 20, 28, 31, 54, 55]
const folderType = 3
const fileType = 4

let lastNumber = 0
const folder = () => ({ number: ++lastNumber, entries: new Map(), time: Date.now() })
const file = (data) => ({ number: ++lastNumber, data, time: Date.now() })

const root = folder()

/** Finds what is at a path below a folder, or undefined. */
function find(from, path) {
  let place = from
  const above = []
  for (const name of path.split('/')) {
    if (name === '' || name === '.') continue
    if (name === '..') {
      place = above.pop() ?? root
      continue
    }
    if (!place?.entries) return undefined
    above.push(place)
    place = place.entries.get(name)
  }
  return place
}

/** The folder a path is in and the last name of the path. */
function split(from, path) {
  const trimmed = path.replace(/\/+$/, '')
  const cut = trimmed.lastIndexOf('/')
  return [find(from, trimmed.slice(0, Math.max(0, cut))), trimmed.slice(cut + 1)]
}

function makeFolders(path) {
  let place = root
  for (const name of path.split('/').filter(Boolean)) {
    if (!place.entries.has(name)) place.entries.set(name, folder())
    place = place.entries.get(name)
  }
  return place
}

/** Puts a file that is next to the page where the app finds it. */
function place(path, size, address) {
  const cut = path.lastIndexOf('/')
  makeFolders(path.slice(0, Math.max(0, cut))).entries.set(path.slice(cut + 1), { ...file(null), size, address })
}

// A file is fetched when the app first reads it, so a large video costs nothing until then.
const [bundle, shared] = await Promise.all(
  ['bundle.json', 'languages/list.json'].map(async (address) => {
    const response = await fetch(address)
    return response.ok ? response.json() : undefined
  }),
)
/** The languages the app has texts in. */
export const languages = bundle?.languages ?? []
for (const [path, size] of bundle?.files ?? []) place('Main.app/' + path, size, 'bundle/' + path)
// What Foundation knows of other languages than English: see Scripts/split-languages.py.
for (const [path, size] of Object.entries(shared ?? {})) place('Languages/' + path, size, 'languages/' + path)
for (const path of ['Data/Documents', 'Data/Library/Caches', 'Data/Library/Application Support', 'tmp']) {
  makeFolders(path)
}

function contents(node) {
  if (node.data) return node.data
  // The app waits for its answer and a page cannot, so this is the one request that blocks.
  const request = new XMLHttpRequest()
  request.open('GET', node.address.split('/').map(encodeURIComponent).join('/'), false)
  request.overrideMimeType('text/plain; charset=x-user-defined')
  request.send()
  node.data = Uint8Array.from(request.responseText, (letter) => letter.charCodeAt(0) & 255)
  return node.data
}

const sizeOf = (node) => (node.entries ? 0 : (node.data?.length ?? node.size))

function resize(node, size) {
  const data = new Uint8Array(size)
  data.set(contents(node).subarray(0, size))
  node.data = data
  node.time = Date.now()
}

/** Open files by number. WASI programs start with one open folder, which every path is relative to. */
const open = new Map([[3, { node: root, at: 0 }]])

function describe(node, out) {
  const data = view()
  bytes(out, 64).fill(0)
  data.setBigUint64(out + 8, BigInt(node.number), true)
  data.setUint8(out + 16, node.entries ? folderType : fileType)
  data.setBigUint64(out + 24, 1n, true)
  data.setBigUint64(out + 32, BigInt(sizeOf(node)), true)
  for (const offset of [40, 48, 56]) data.setBigUint64(out + offset, BigInt(Math.floor(node.time)) * 1000000n, true)
  return 0
}

/** Calls `each` with the address and length of every piece of a scattered buffer. */
function pieces(list, count, each) {
  for (let i = 0; i < count; i++) {
    each(view().getUint32(list + 8 * i, true), view().getUint32(list + 8 * i + 4, true))
  }
}

function read(handle, list, count, from, out) {
  if (handle.node.entries) return isFolder
  const data = contents(handle.node)
  let at = from
  pieces(list, count, (address, length) => {
    const part = data.subarray(at, at + length)
    bytes(address, part.length).set(part)
    at += part.length
  })
  view().setUint32(out, at - from, true)
  return 0
}

function write(handle, list, count, from, out) {
  let length = 0
  pieces(list, count, (_, piece) => (length += piece))
  if (from + length > sizeOf(handle.node)) resize(handle.node, from + length)
  let at = from
  pieces(list, count, (address, piece) => {
    contents(handle.node).set(bytes(address, piece), at)
    at += piece
  })
  view().setUint32(out, length, true)
  return 0
}

/** Runs a call on an open file, or answers that there is none. */
const on = (number, call) => {
  const handle = open.get(number)
  return handle ? call(handle) : badFile
}
/** Runs a call on what is at a path. */
const at = (number, path, length, call) =>
  on(number, ({ node }) => {
    const found = find(node, readText(path, length))
    return found ? call(found) : noSuchFile
  })
/** Runs a call on the folder that a path is in, with the last name of the path. */
const inFolder = (number, path, length, call) =>
  on(number, ({ node }) => {
    const [parent, name] = split(node, readText(path, length))
    return parent?.entries ? call(parent.entries, name) : noSuchFile
  })

function remove(entries, name, wantsFolder) {
  const node = entries.get(name)
  if (!node) return noSuchFile
  if (wantsFolder && !node.entries) return notFolder
  if (!wantsFolder && node.entries) return isFolder
  if (node.entries?.size) return notEmpty
  entries.delete(name)
  return 0
}

/** WASI's calls about files, as https://github.com/WebAssembly/WASI/blob/main/legacy/preview1/docs.md says. */
export const fileCalls = {
  fd_prestat_get: (number, out) => {
    if (number !== 3) return badFile
    view().setUint8(out, 0)
    view().setUint32(out + 4, 1, true)
    return 0
  },
  fd_prestat_dir_name: (_, out) => {
    bytes(out, 1).set(encode('/'))
    return 0
  },
  path_open: (number, _, path, length, how, __, ___, flags, out) =>
    inFolder(number, path, length, (entries, name) => {
      const [creates, wantsFolder, mustBeNew, empties] = [how & 1, how & 2, how & 4, how & 8]
      let node = find(open.get(number).node, readText(path, length))
      if (node && creates && mustBeNew) return exists
      if (!node) {
        if (!creates) return noSuchFile
        node = file(new Uint8Array())
        entries.set(name, node)
      }
      if (wantsFolder && !node.entries) return notFolder
      if (empties && !node.entries) node.data = new Uint8Array()
      let next = 4
      while (open.has(next)) next++
      open.set(next, { node, at: 0, appends: flags & 1 })
      view().setUint32(out, next, true)
      return 0
    }),
  fd_close: (number) => (open.delete(number) ? 0 : badFile),
  fd_read: (number, list, count, out) =>
    on(number, (handle) => {
      const result = read(handle, list, count, handle.at, out)
      if (result === 0) handle.at += view().getUint32(out, true)
      return result
    }),
  fd_pread: (number, list, count, offset, out) =>
    on(number, (handle) => read(handle, list, count, Number(offset), out)),
  fd_write: (number, list, count, out) =>
    on(number, (handle) => {
      if (handle.appends) handle.at = sizeOf(handle.node)
      const result = write(handle, list, count, handle.at, out)
      handle.at += view().getUint32(out, true)
      return result
    }),
  fd_pwrite: (number, list, count, offset, out) =>
    on(number, (handle) => write(handle, list, count, Number(offset), out)),
  fd_seek: (number, offset, from, out) =>
    on(number, (handle) => {
      const next = Number(offset) + [0, handle.at, sizeOf(handle.node)][from]
      if (next < 0) return invalid
      handle.at = next
      view().setBigUint64(out, BigInt(next), true)
      return 0
    }),
  fd_tell: (number, out) =>
    on(number, (handle) => {
      view().setBigUint64(out, BigInt(handle.at), true)
      return 0
    }),
  fd_fdstat_get: (number, out) =>
    on(number, ({ node, appends }) => {
      bytes(out, 24).fill(0)
      view().setUint8(out, node.entries ? folderType : fileType)
      view().setUint16(out + 2, appends ? 1 : 0, true)
      bytes(out + 8, 16).fill(255) // every right
      return 0
    }),
  fd_fdstat_set_flags: (number, flags) =>
    on(number, (handle) => {
      handle.appends = flags & 1
      return 0
    }),
  fd_filestat_get: (number, out) => on(number, ({ node }) => describe(node, out)),
  fd_filestat_set_size: (number, size) =>
    on(number, ({ node }) => {
      resize(node, Number(size))
      return 0
    }),
  fd_filestat_set_times: () => 0,
  fd_sync: () => 0,
  fd_datasync: () => 0,
  fd_advise: () => 0,
  fd_readdir: (number, out, room, cookie, used) =>
    on(number, ({ node }) => {
      if (!node.entries) return notFolder
      const list = [['.', node], ['..', node], ...node.entries]
      let filled = 0
      for (let i = Number(cookie); i < list.length && filled < room; i++) {
        const [name, entry] = [encode(list[i][0]), list[i][1]]
        const record = new Uint8Array(24 + name.length)
        const data = new DataView(record.buffer)
        data.setBigUint64(0, BigInt(i + 1), true)
        data.setBigUint64(8, BigInt(entry.number), true)
        data.setUint32(16, name.length, true)
        data.setUint8(20, entry.entries ? folderType : fileType)
        record.set(name, 24)
        // What does not fit is cut, which tells the app to ask again with more room.
        const part = record.subarray(0, room - filled)
        bytes(out + filled, part.length).set(part)
        filled += part.length
      }
      view().setUint32(used, filled, true)
      return 0
    }),
  path_filestat_get: (number, _, path, length, out) => at(number, path, length, (node) => describe(node, out)),
  path_filestat_set_times: () => 0,
  path_create_directory: (number, path, length) =>
    inFolder(number, path, length, (entries, name) => {
      if (entries.has(name)) return exists
      entries.set(name, folder())
      return 0
    }),
  path_remove_directory: (number, path, length) =>
    inFolder(number, path, length, (entries, name) => remove(entries, name, true)),
  path_unlink_file: (number, path, length) =>
    inFolder(number, path, length, (entries, name) => remove(entries, name, false)),
  path_readlink: (number, path, length) => at(number, path, length, () => invalid),
  path_rename: (number, path, length, toNumber, toPath, toLength) =>
    inFolder(number, path, length, (entries, name) =>
      inFolder(toNumber, toPath, toLength, (target, newName) => {
        const node = entries.get(name)
        if (!node) return noSuchFile
        if (target.get(newName)?.entries?.size) return notEmpty
        entries.delete(name)
        target.set(newName, node)
        return 0
      }),
    ),
}
