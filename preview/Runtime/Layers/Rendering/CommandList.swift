import CHost
import Foundation
import Graphics

/// Steps for the graphics processor, carried out by Web/loader/gpu.js. Docs/HostProtocol.md lists them.
package struct CommandList {
    package enum Step: UInt8 {
        case texture = 1
        case dropTexture, pipeline, data, beginPass, draw, endPass, copy, text, symbol, image, present
        case target, shaders, meshPipeline, buffer, write, dropBuffer, beginScene, drawMesh
        case file, address, frame, pixels, sketch, dropPicture
    }
    package private(set) var bytes: [UInt8] = []
    package init() {}
    package var isEmpty: Bool { bytes.isEmpty }

    package mutating func begin(_ step: Step, _ numbers: Int...) {
        bytes.append(step.rawValue)
        for n in numbers { add(n) }
    }
    package mutating func add(_ n: Int) {
        withUnsafeBytes(of: Int32(truncatingIfNeeded: n).littleEndian) { bytes.append(contentsOf: $0) }
    }
    package mutating func add(_ n: Double) {
        withUnsafeBytes(of: Float(n).bitPattern.littleEndian) { bytes.append(contentsOf: $0) }
    }
    package mutating func add(_ s: String) {
        add(s.utf8.count)
        bytes.append(contentsOf: s.utf8)
    }
    package mutating func add(_ data: [UInt8]) {
        add(data.count)
        bytes.append(contentsOf: data)
    }
    package mutating func add(_ data: [SIMD4<Float>]) {
        add(data.count * 16)
        data.withUnsafeBytes { bytes.append(contentsOf: $0) }
    }
    package mutating func append(_ other: CommandList) { bytes.append(contentsOf: other.bytes) }
    package mutating func send() {
        if !bytes.isEmpty { bytes.withUnsafeBufferPointer { host_draw($0.baseAddress, Int32($0.count)) } }
        bytes.removeAll(keepingCapacity: true)
    }
}

/// Numbers for textures, buffers and pipelines, which the renderer and the app's own drawing share.
package enum GraphicsNames {
    nonisolated(unsafe) private static var last = 16
    package static func next() -> Int {
        last += 1
        return last
    }
    /// Which device of the page the app draws on. The page gets a new one when the browser loses the old one, and the
    /// new one has nothing of what was sent before.
    nonisolated(unsafe) package private(set) static var generation = 0
    package static func restart() { generation += 1 }
}
