// Reads the steps an app sends. Runtime/Layers/Rendering/CommandList.swift writes them.
import { readText, view } from './app.js'

export class Reader {
  constructor(pointer, length) {
    this.data = view()
    this.at = pointer
    this.end = pointer + length
  }
  byte() {
    return this.data.getUint8(this.at++)
  }
  int() {
    this.at += 4
    return this.data.getInt32(this.at - 4, true)
  }
  float() {
    this.at += 4
    return this.data.getFloat32(this.at - 4, true)
  }
  floats(count) {
    return Array.from({ length: count }, () => this.float())
  }
  text() {
    const size = this.int()
    this.at += size
    return readText(this.at - size, size)
  }
  /** Stays valid only until the app runs again. */
  bytes() {
    const size = this.int()
    this.at += size
    return new Uint8Array(this.data.buffer, this.at - size, size)
  }
}
