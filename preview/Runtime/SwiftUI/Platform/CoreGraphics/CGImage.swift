public enum CGImageAlphaInfo: UInt32, Sendable {
    case none, premultipliedLast, premultipliedFirst, last, first, noneSkipLast, noneSkipFirst, alphaOnly
}
public enum CGImageByteOrderInfo: UInt32, Sendable {
    case orderMask = 0x7000, orderDefault = 0, order16Little = 0x1000, order32Little = 0x2000, order16Big = 0x3000,
        order32Big = 0x4000
}
public enum CGImagePixelFormatInfo: UInt32, Sendable {
    case mask = 0xF0000, packed = 0, RGB555 = 0x10000, RGB565 = 0x20000, RGB101010 = 0x30000, RGBCIF10 = 0x40000
}
public struct CGBitmapInfo: OptionSet, Sendable {
    public let rawValue: UInt32
    public init(rawValue: UInt32) { self.rawValue = rawValue }
    public init(alpha: CGImageAlphaInfo, byteOrder: CGImageByteOrderInfo = .orderDefault) {
        rawValue = alpha.rawValue | byteOrder.rawValue
    }
    public static let alphaInfoMask = Self(rawValue: 0x1F), floatComponents = Self(rawValue: 0x100),
        byteOrderMask = Self(rawValue: 0x7000), byteOrder16Little = Self(rawValue: 0x1000),
        byteOrder32Little = Self(rawValue: 0x2000), byteOrder16Big = Self(rawValue: 0x3000),
        byteOrder32Big = Self(rawValue: 0x4000)
    public static let byteOrderDefault: Self = []
}

/// Bytes that an image is made from.
public final class CGDataProvider: @unchecked Sendable {
    private let read: () -> Data?
    init(reading read: @escaping () -> Data?) { self.read = read }
    public convenience init?(data: CFData) {
        let data = data as Data
        self.init { data }
    }
    public convenience init?(url: CFURL) {
        guard let data = try? Data(contentsOf: url as URL) else { return nil }
        self.init { data }
    }
    public convenience init?(filename: UnsafePointer<CChar>) {
        self.init(url: URL(fileURLWithPath: String(cString: filename)) as CFURL)
    }
    public convenience init?(
        dataInfo: UnsafeMutableRawPointer?, data: UnsafeRawPointer, size: Int,
        releaseData: @convention(c) (UnsafeMutableRawPointer?, UnsafeRawPointer, Int) -> Void
    ) {
        let copy = Data(bytes: data, count: size)
        releaseData(dataInfo, data, size)
        self.init { copy }
    }
    public var data: CFData? { read().map { $0 as CFData } }
}

/// How the colors of a pixel lie in memory. Eight bits for each of them.
struct PixelFormat {
    var order: (red: Int, green: Int, blue: Int, alpha: Int?), bytes: Int, isMultiplied: Bool, isGray = false

    init?(bitsPerComponent: Int, bitsPerPixel: Int, info: CGBitmapInfo, space: CGColorSpace?) {
        guard bitsPerComponent == 8, !info.contains(.floatComponents) else { return nil }
        let alpha = CGImageAlphaInfo(rawValue: info.rawValue & 0x1F) ?? .none
        isMultiplied = alpha == .premultipliedFirst || alpha == .premultipliedLast
        bytes = bitsPerPixel / 8
        switch bytes {
        case 1:
            isGray = true
            order = alpha == .alphaOnly ? (0, 0, 0, 0) : (0, 0, 0, nil)
        case 2:
            isGray = true
            order = (0, 0, 0, 1)
        case 3: order = (0, 1, 2, nil)
        case 4:
            let isFirst = [.first, .premultipliedFirst, .noneSkipFirst].contains(alpha)
            let isSkipped = [.none, .noneSkipFirst, .noneSkipLast].contains(alpha)
            order = isFirst ? (1, 2, 3, isSkipped ? nil : 0) : (0, 1, 2, isSkipped ? nil : 3)
            if info.rawValue & 0x7000 == CGImageByteOrderInfo.order32Little.rawValue {
                order = (3 - order.red, 3 - order.green, 3 - order.blue, order.alpha.map { 3 - $0 })
            }
        default: return nil
        }
    }

    /// Turns rows of this format into `Picture.Source.pixels`.
    func read(_ from: UnsafeRawBufferPointer, width: Int, height: Int, bytesPerRow: Int) -> [UInt8] {
        var out = [UInt8](repeating: 0, count: width * height * 4)
        for y in 0..<height where y * bytesPerRow + width * bytes <= from.count {
            for x in 0..<width {
                let (at, to) = (y * bytesPerRow + x * bytes, (y * width + x) * 4)
                var color = (Int(from[at + order.red]), Int(from[at + order.green]), Int(from[at + order.blue]))
                let alpha = order.alpha.map { Int(from[at + $0]) } ?? 255
                if isMultiplied, alpha > 0, alpha < 255 {
                    color = (color.0 * 255 / alpha, color.1 * 255 / alpha, color.2 * 255 / alpha)
                }
                out[to] = UInt8(min(255, color.0))
                out[to + 1] = UInt8(min(255, color.1))
                out[to + 2] = UInt8(min(255, color.2))
                out[to + 3] = UInt8(alpha)
            }
        }
        return out
    }

    func write(_ pixels: [UInt8], to: UnsafeMutableRawBufferPointer, width: Int, height: Int, bytesPerRow: Int) {
        for y in 0..<height {
            for x in 0..<width {
                let (at, from) = (y * bytesPerRow + x * bytes, (y * width + x) * 4)
                let alpha = Int(pixels[from + 3])
                // Without a place for the opacity, what is behind counts as black.
                let share = isMultiplied || order.alpha == nil ? alpha : 255
                func part(_ i: Int) -> Int { (Int(pixels[from + i]) * share + 127) / 255 }
                if isGray {
                    let light = Double(part(0)) * 0.2126 + Double(part(1)) * 0.7152 + Double(part(2)) * 0.0722
                    to[at + order.red] = UInt8(light.rounded())
                } else {
                    to[at + order.red] = UInt8(part(0))
                    to[at + order.green] = UInt8(part(1))
                    to[at + order.blue] = UInt8(part(2))
                }
                if let place = order.alpha { to[at + place] = UInt8(alpha) }
            }
        }
    }
}

/// A picture that the page decodes or draws when it is first shown.
public final class CGImage: Hashable, @unchecked Sendable {
    let picture: Picture
    public let width: Int, height: Int, alphaInfo: CGImageAlphaInfo, colorSpace: CGColorSpace?, utType: CFString?
    /// The file this is the only picture of. Saving it again in the same format needs no work.
    let file: Data?

    init(_ picture: Picture, isOpaque: Bool = false, type: String? = nil, file: Data? = nil) {
        self.picture = picture
        width = picture.width
        height = picture.height
        alphaInfo = isOpaque ? .noneSkipLast : .premultipliedLast
        colorSpace = CGColorSpace(name: CGColorSpace.sRGB)
        utType = type.map { $0 as CFString }
        self.file = file
    }
    public convenience init?(
        width: Int, height: Int, bitsPerComponent: Int, bitsPerPixel: Int, bytesPerRow: Int, space: CGColorSpace,
        bitmapInfo: CGBitmapInfo, provider: CGDataProvider, decode: UnsafePointer<CGFloat>?, shouldInterpolate: Bool,
        intent: CGColorRenderingIntent
    ) {
        guard width > 0, height > 0, let data = provider.data as Data?, data.count >= bytesPerRow * height else {
            return nil
        }
        guard
            let format = PixelFormat(
                bitsPerComponent: bitsPerComponent, bitsPerPixel: bitsPerPixel, info: bitmapInfo, space: space)
        else {
            Host.warn("Only images with 8 bits for each color can be shown yet")
            return nil
        }
        let pixels = data.withUnsafeBytes { format.read($0, width: width, height: height, bytesPerRow: bytesPerRow) }
        self.init(Picture(.pixels(pixels), width: width, height: height), isOpaque: format.order.alpha == nil)
    }
    public convenience init?(
        pngDataProviderSource source: CGDataProvider, decode: UnsafePointer<CGFloat>?, shouldInterpolate: Bool,
        intent: CGColorRenderingIntent
    ) { self.init(file: source) }
    public convenience init?(
        jpegDataProviderSource source: CGDataProvider, decode: UnsafePointer<CGFloat>?, shouldInterpolate: Bool,
        intent: CGColorRenderingIntent
    ) { self.init(file: source) }
    private convenience init?(file: CGDataProvider) {
        guard let data = file.data as Data?, let file = ImageFile(data) else { return nil }
        self.init(
            Picture(.file(data), width: file.width, height: file.height), isOpaque: !file.hasAlpha, type: file.type,
            file: data)
    }

    public static func == (a: CGImage, b: CGImage) -> Bool { a.picture == b.picture }
    public func hash(into h: inout Hasher) { h.combine(ObjectIdentifier(picture)) }

    public var bitsPerComponent: Int { 8 }
    public var bitsPerPixel: Int { 32 }
    public var bytesPerRow: Int { width * 4 }
    public var bitmapInfo: CGBitmapInfo { CGBitmapInfo(rawValue: alphaInfo.rawValue) }
    public var byteOrderInfo: CGImageByteOrderInfo { .orderDefault }
    public var pixelFormatInfo: CGImagePixelFormatInfo { .packed }
    /// Nothing here is brighter than white.
    public var contentHeadroom: Float { 1 }
    public var decode: UnsafePointer<CGFloat>? { nil }
    public var isMask: Bool { false }
    public var shouldInterpolate: Bool { true }
    public var renderingIntent: CGColorRenderingIntent { .defaultIntent }
    public var dataProvider: CGDataProvider? {
        CGDataProvider { [self] in
            guard let pixels = pixels() else { return nil }
            var out = Data(count: pixels.count)
            let format = PixelFormat(bitsPerComponent: 8, bitsPerPixel: 32, info: bitmapInfo, space: colorSpace)!
            out.withUnsafeMutableBytes {
                format.write(pixels, to: $0, width: width, height: height, bytesPerRow: bytesPerRow)
            }
            return out
        }
    }
    /// The browser decodes files while the app does something else, so an app that reads the pixels of one at once may
    /// be too early.
    func pixels() -> [UInt8]? {
        let pixels = picture.pixels()
        if pixels == nil { Host.warn("The pixels of an image were read before the browser had decoded it") }
        return pixels
    }

    public func copy() -> CGImage? { self }
    public func copy(colorSpace: CGColorSpace) -> CGImage? { self }
    public func cropping(to area: CGRect) -> CGImage? {
        let area = area.integral.intersection(CGRect(x: 0, y: 0, width: width, height: height))
        guard !area.isNull, area.width > 0, area.height > 0 else { return nil }
        return redrawn(
            width: Int(area.width), height: Int(area.height),
            transform: CGAffineTransform(translationX: -area.minX, y: -area.minY))
    }
    /// This image in another place or size, in a new image.
    func redrawn(width: Int, height: Int, transform t: CGAffineTransform) -> CGImage {
        let sketch = Sketch(
            size: CGSize(width: width, height: height),
            steps: [
                .transform([t.a, t.b, t.c, t.d, t.tx, t.ty]),
                .image(picture, CGRect(x: 0, y: 0, width: self.width, height: self.height), isPixelated: false),
            ])
        return CGImage(Picture(.sketch(sketch), width: width, height: height), isOpaque: alphaInfo == .noneSkipLast)
    }
}

extension Image {
    public init(_ image: CGImage, scale: CGFloat, orientation: Orientation = .up, label: Text) {
        self.init(decorative: image, scale: scale, orientation: orientation)
    }
    public init(decorative image: CGImage, scale: CGFloat, orientation: Orientation = .up) {
        let turned = image.turned(CGImagePropertyOrientation(orientation))
        self.init(src: .picture(turned.picture, turned.size(scale)))
    }
    public enum Orientation: UInt8, CaseIterable, Hashable, Sendable {
        case up, upMirrored, down, downMirrored, leftMirrored, right, rightMirrored, left
    }
}
extension CGImage {
    func size(_ scale: CGFloat) -> CGSize {
        CGSize(width: CGFloat(width) / max(scale, 0.001), height: CGFloat(height) / max(scale, 0.001))
    }
}
