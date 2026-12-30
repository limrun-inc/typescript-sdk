import CoreGraphics
import CoreVideo
import Foundation
import ImageIO
import UniformTypeIdentifiers

/// A decoded screenshot.
public struct Picture: Sendable {
    public let width: Int
    public let height: Int
    /// Red, green, blue and alpha of every pixel.
    var pixels: [UInt8]

    public init?(png: Data) {
        guard let source = CGImageSourceCreateWithData(png as CFData, nil),
            let image = CGImageSourceCreateImageAtIndex(source, 0, nil)
        else { return nil }
        self.init(image, width: image.width, height: image.height)
    }

    /// The red, green and blue of one pixel.
    public func color(x: Int, y: Int) -> [UInt8] { Array(pixels[(y * width + x) * 4..<(y * width + x) * 4 + 3]) }

    private init(_ image: CGImage, width: Int, height: Int) {
        self.width = width
        self.height = height
        pixels = [UInt8](repeating: 0, count: width * height * 4)
        pixels.withUnsafeMutableBytes {
            let context = CGContext(
                data: $0.baseAddress, width: width, height: height, bitsPerComponent: 8, bytesPerRow: width * 4,
                space: CGColorSpace(name: CGColorSpace.sRGB)!,
                bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
            context.interpolationQuality = .high
            context.draw(image, in: CGRect(x: 0, y: 0, width: width, height: height))
        }
    }

    public init(_ buffer: CVPixelBuffer, width: Int? = nil, height: Int? = nil) throws {
        CVPixelBufferLockBaseAddress(buffer, .readOnly)
        defer { CVPixelBufferUnlockBaseAddress(buffer, .readOnly) }
        guard let image = try Self.context(on: buffer).makeImage() else {
            throw Video.Problem(description: "A frame of a video could not be copied")
        }
        self.init(image, width: width ?? image.width, height: height ?? image.height)
    }

    /// Draws in the buffer without converting colors, so writing and reading a video gives the same ones back.
    func draw(into buffer: CVPixelBuffer) throws {
        CVPixelBufferLockBaseAddress(buffer, [])
        defer { CVPixelBufferUnlockBaseAddress(buffer, []) }
        let context = try Self.context(on: buffer)
        context.draw(image, in: CGRect(x: 0, y: context.height - height, width: width, height: height))
    }

    /// The buffer has to be locked. There is no memory behind it if that failed.
    private static func context(on buffer: CVPixelBuffer) throws -> CGContext {
        let context = CGContext(
            data: CVPixelBufferGetBaseAddress(buffer), width: CVPixelBufferGetWidth(buffer),
            height: CVPixelBufferGetHeight(buffer), bitsPerComponent: 8,
            bytesPerRow: CVPixelBufferGetBytesPerRow(buffer), space: CGColorSpace(name: CGColorSpace.sRGB)!,
            bitmapInfo: CGImageAlphaInfo.premultipliedFirst.rawValue | CGBitmapInfo.byteOrder32Little.rawValue)
        guard let context else {
            throw Video.Problem(description: "A frame of a video cannot be drawn on: \(buffer)")
        }
        return context
    }

    /// The mean difference of the colors, leaving out the status bar and home indicator.
    func distance(to other: Picture) -> Double {
        guard width == other.width, height == other.height else { return 255 }
        var sum = 0
        let rows = Self.shared(height)
        pixels.withUnsafeBufferPointer { a in
            other.pixels.withUnsafeBufferPointer { b in
                for i in (rows.lowerBound * width * 4)..<(rows.upperBound * width * 4) {
                    sum += abs(Int(a[i]) - Int(b[i]))
                }
            }
        }
        return Double(sum) / Double(rows.count * width * 3)
    }

    /// Whether nothing moved between two frames of a video. Encoding alone changes colors a little.
    func isStill(since other: Picture) -> Bool {
        let rows = Self.shared(height)
        return pixels.withUnsafeBufferPointer { a in
            other.pixels.withUnsafeBufferPointer { b in
                var count = 0
                for i in (rows.lowerBound * width * 4)..<(rows.upperBound * width * 4)
                where abs(Int(a[i]) - Int(b[i])) > 12 {
                    count += 1
                    if count > 12 { return false }
                }
                return true
            }
        }
    }

    /// The rows below the status bar and above the home indicator of a screen that is 874 points high.
    private static func shared(_ height: Int) -> Range<Int> { height * 54 / 874..<height * 850 / 874 }

    private var image: CGImage {
        var copy = pixels
        return copy.withUnsafeMutableBytes {
            CGContext(
                data: $0.baseAddress, width: width, height: height, bitsPerComponent: 8, bytesPerRow: width * 4,
                space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue
            )!.makeImage()!
        }
    }

    public func scaled(width: Int, height: Int) -> Picture { Picture(image, width: width, height: height) }

    public var png: Data {
        let data = NSMutableData()
        let destination = CGImageDestinationCreateWithData(data, UTType.png.identifier as CFString, 1, nil)!
        CGImageDestinationAddImage(destination, image, nil)
        CGImageDestinationFinalize(destination)
        return data as Data
    }

    /// The largest difference of any colour channel at a pixel.
    private func difference(_ other: Picture, at index: Int) -> Int {
        (0..<3).reduce(0) { max($0, abs(Int(pixels[index + $1]) - Int(other.pixels[index + $1]))) }
    }

    /// Squares of the screen that changed, in points. Averaging over a square ignores how edges are smoothed,
    /// while still noticing a change as small as one icon.
    public func changedSquares(from old: Picture, scale: Int, size: Int = 8, tolerance: Int = 6) -> [CGRect] {
        guard width == old.width, height == old.height else {
            return [CGRect(x: 0, y: 0, width: width / scale, height: height / scale)]
        }
        let side = size * scale
        var changed: [CGRect] = []
        for top in stride(from: 0, to: height, by: side) {
            for left in stride(from: 0, to: width, by: side) {
                var sum = 0
                var count = 0
                for y in top..<min(top + side, height) {
                    for x in left..<min(left + side, width) {
                        sum += difference(old, at: (y * width + x) * 4)
                        count += 1
                    }
                }
                if sum > tolerance * count {
                    changed.append(CGRect(x: left / scale, y: top / scale, width: size, height: size))
                }
            }
        }
        return changed
    }

    /// The share of pixels that look the same as in another picture, from 0 to 100, leaving out the areas where
    /// iOS draws its status bar and home indicator.
    public func likeness(to other: Picture) -> Double {
        let (w, h) = (402, 874)
        let a = scaled(width: w, height: h)
        let b = other.scaled(width: w, height: h)
        var same = 0
        for y in 54..<(h - 24) {
            for x in 0..<w where a.difference(b, at: (y * w + x) * 4) <= 24 { same += 1 }
        }
        return Double(same) / Double(w * (h - 78)) * 100
    }

    /// This picture with the changed squares marked.
    public func marking(_ squares: [CGRect], scale: Int) -> Picture {
        var copy = self
        for square in squares {
            for y in Int(square.minY) * scale..<min(Int(square.maxY) * scale, height) {
                for x in Int(square.minX) * scale..<min(Int(square.maxX) * scale, width) {
                    let i = (y * width + x) * 4
                    copy.pixels[i] = UInt8((Int(copy.pixels[i]) + 255) / 2)
                    copy.pixels[i + 1] /= 2
                }
            }
        }
        return copy
    }
}
