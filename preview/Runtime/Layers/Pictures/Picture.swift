import CHost
import Foundation
import Graphics

/// A picture that the app read or made itself. The page keeps it under a number until the app lets go of it.
package final class Picture: @unchecked Sendable, Equatable {
    package enum Source {
        /// An encoded file, such as a JPEG.
        case file(Data)
        /// A file the page can load.
        case address(String)
        /// One of several pictures in a file.
        case frame(of: Picture, index: Int)
        /// Red, green, blue and opacity for each pixel, a byte each. Colors are not multiplied by the opacity.
        case pixels([UInt8])
        case sketch(Sketch)
    }
    package let source: Source, width: Int, height: Int
    /// Whether it looks sharp at any size, because it is drawn anew for each.
    package let isScalable: Bool
    /// What the page calls it, once it knows it.
    private var number: Int?

    package init(_ source: Source, width: Int, height: Int, isScalable: Bool = false) {
        self.source = source
        self.width = width
        self.height = height
        self.isScalable = isScalable
    }
    package static func == (a: Picture, b: Picture) -> Bool { a === b }

    /// Pictures the renderer can forget.
    nonisolated(unsafe) static var gone: [Int] = []

    deinit {
        guard let number else { return }
        Self.gone.append(number)
        var commands = CommandList()
        commands.begin(.dropPicture, number)
        commands.send()
    }

    private static let prefix = "picture:"
    static func address(_ number: Int) -> String { prefix + String(number) }
    package var address: String { Self.address(shared()) }

    /// Gives the picture to the page the first time it is needed.
    func shared() -> Int {
        if let number { return number }
        let id = GraphicsNames.next()
        number = id
        var commands = CommandList()
        switch source {
        case .file(let data):
            commands.begin(.file, id)
            commands.add([UInt8](data))
        case .address(let address):
            commands.begin(.address, id)
            commands.add(address)
        case .frame(let file, let index): commands.begin(.frame, id, file.shared(), index)
        case .pixels(let pixels):
            commands.begin(.pixels, id, width, height)
            commands.add(pixels)
        case .sketch(let sketch):
            let parts = sketch.pictures.map { $0.shared() }
            commands.begin(.sketch, id, width, height, isScalable ? 1 : 0)
            commands.add(Double(sketch.size.width))
            commands.add(Double(sketch.size.height))
            commands.add(parts.count)
            for part in parts { commands.add(part) }
            commands.add(sketch.encoded())
        }
        commands.send()
        return id
    }

    /// The pixels in the order of `Source.pixels`. The browser decodes files in its own time, so this is nil if it has
    /// not done so yet.
    package func pixels() -> [UInt8]? {
        if case .pixels(let pixels) = source { return pixels }
        let (name, argument) = (Array("pixels".utf8), Array(String(shared()).utf8))
        let count = host_ask(name, Int32(name.count), argument, Int32(argument.count))
        guard count >= 0 else { return nil }
        return [UInt8](unsafeUninitializedCapacity: Int(count)) { buffer, used in
            host_take(buffer.baseAddress)
            used = Int(count)
        }
    }
}
