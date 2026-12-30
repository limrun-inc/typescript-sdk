/// An image that filters work on. Its origin is at the bottom left.
public final class CIImage: NSObject, @unchecked Sendable {
    enum Source { case image(CGImage), color(RGBA) }
    let source: Source
    /// Where the pixels are.
    let core: CGRect
    /// Whether the pixels at the edges go on forever.
    let isClamped: Bool
    init(_ source: Source, _ core: CGRect, isClamped: Bool = false) {
        (self.source, self.core, self.isClamped) = (source, core, isClamped)
    }
    public var extent: CGRect { isClamped ? .infinite : core }
    public convenience init(cgImage image: CGImage, options: [AnyHashable: Any]? = nil) {
        self.init(.image(image), CGRect(x: 0, y: 0, width: image.width, height: image.height))
    }
    public convenience init(color: CIColor) { self.init(.color(color.rgba), .infinite) }
    public convenience init?(image: UIImage, options: [AnyHashable: Any]? = nil) {
        if let own = image.ciImage {
            self.init(own.source, own.core, isClamped: own.isClamped)
        } else if let image = image.cgImage {
            self.init(cgImage: image)
        } else {
            return nil
        }
    }
    public convenience init?(data: Data, options: [AnyHashable: Any]? = nil) {
        guard let image = UIImage(data: data)?.cgImage else { return nil }
        self.init(cgImage: image)
    }
    public convenience init?(contentsOf url: URL, options: [AnyHashable: Any]? = nil) {
        guard let data = try? Data(contentsOf: url) else { return nil }
        self.init(data: data)
    }
    public static func empty() -> CIImage { CIImage(.color(RGBA(0, 0, 0, 0)), .zero) }
    public var cgImage: CGImage? { if case .image(let image) = source { image } else { nil } }

    /// Draws `images` over each other, the first one at the back, and cuts out `area`.
    static func drawing(_ images: [CIImage], in area: CGRect, blend: CGBlendMode = .normal) -> CIImage {
        let area = area.integral
        guard area.width >= 1, area.height >= 1, area.width < 16384, area.height < 16384 else { return .empty() }
        let context = CGContext(size: area.size, scale: 1)
        for (i, image) in images.enumerated() {
            if i > 0 { context.setBlendMode(blend) }
            let image = image.isClamped ? image.spread(over: area.union(image.core)) : image
            let e = image.core
            let place = CGRect(x: e.minX - area.minX, y: area.maxY - e.maxY, width: e.width, height: e.height)
            switch image.source {
            case .image(let own): context.drawDown(own.picture, in: place)
            case .color(let color):
                context.setFillColor(CGColor(color))
                context.fill(place.intersection(CGRect(origin: .zero, size: area.size)))
            }
        }
        return CIImage(.image(CGImage(context.picture())), area)
    }
    public func cropped(to rect: CGRect) -> CIImage {
        let area = extent.intersection(rect)
        guard !area.isNull else { return .empty() }
        if case .color = source { return CIImage(source, area) }
        if isClamped, area == core { return CIImage(source, core) }
        return area == extent ? self : Self.drawing([self], in: area)
    }
    public func composited(over back: CIImage) -> CIImage {
        let isEndless = extent.isInfinite || back.extent.isInfinite
        if isEndless {
            // The part that both can say something about is what gets cut out in the end.
            let area = extent.isInfinite ? back.extent : extent
            return area.isInfinite ? self : Self.drawing([back, self], in: area)
        }
        return Self.drawing([back, self], in: extent.union(back.extent))
    }
    public func transformed(by t: CGAffineTransform) -> CIImage {
        guard cgImage != nil, core.width > 0 else { return self }
        let area = core.applying(t).integral
        let context = CGContext(size: area.size, scale: 1)
        // Turns the drawing over, moves, and turns it back, because Core Image counts from the bottom.
        context.translateBy(x: -area.minX, y: area.maxY)
        context.scaleBy(x: 1, y: -1)
        context.concatenate(t)
        if let image = cgImage { context.draw(image, in: core) }
        return CIImage(.image(CGImage(context.picture())), area, isClamped: isClamped)
    }
    public func clampedToExtent() -> CIImage {
        extent.isInfinite || extent.isEmpty ? self : CIImage(source, core, isClamped: true)
    }
    /// This image with its edges repeated until it fills `area`.
    func spread(over area: CGRect) -> CIImage {
        guard let own = cgImage else { return CIImage(source, area) }
        let area = area.integral
        let (w, h) = (CGFloat(own.width), CGFloat(own.height))
        let context = CGContext(size: area.size, scale: 1)
        // Down from the top: what comes before, the image and what comes after.
        let (left, top) = (core.minX - area.minX, area.maxY - core.maxY)
        let columns = [(0, 1, 0, left), (0, w, left, w), (w - 1, 1, left + w, area.width - left - w)]
        let rows = [(0, 1, 0, top), (0, h, top, h), (h - 1, 1, top + h, area.height - top - h)]
        for (fromY, fromHeight, y, height) in rows where height > 0 {
            for (fromX, fromWidth, x, width) in columns where width > 0 {
                guard let part = own.cropping(to: CGRect(x: fromX, y: fromY, width: fromWidth, height: fromHeight))
                else {
                    continue
                }
                context.drawDown(part.picture, in: CGRect(x: x, y: y, width: width, height: height))
            }
        }
        return CIImage(.image(CGImage(context.picture())), area)
    }
    public func oriented(_ o: CGImagePropertyOrientation) -> CIImage {
        cgImage.map { CIImage(cgImage: $0.turned(o)) } ?? self
    }
    public func applyingFilter(_ name: String, parameters: [String: Any] = [:]) -> CIImage {
        guard let filter = CIFilter(name: name, parameters: parameters) else { return self }
        filter.setValue(self, forKey: kCIInputImageKey)
        return filter.outputImage ?? self
    }
    public func applyingGaussianBlur(sigma: Double) -> CIImage {
        applyingFilter("CIGaussianBlur", parameters: [kCIInputRadiusKey: sigma])
    }

    /// Changes each pixel by itself. Colors are as bright as light is, not as screens count them.
    func mapped(_ f: (SIMD3<Float>) -> SIMD3<Float>) -> CIImage {
        guard let image = cgImage else {
            guard case .color(let c) = source else { return self }
            let new = f(SIMD3(Light.of(c.r), Light.of(c.g), Light.of(c.b)))
            return CIImage(.color(RGBA(Light.screen(new.x), Light.screen(new.y), Light.screen(new.z), c.a)), core)
        }
        guard var pixels = image.pixels() else {
            Host.warn("The filter was left out, because the browser had not decoded the image yet")
            return self
        }
        // Pictures have far fewer colors than pixels, and neighbors are often the same.
        var last: (UInt8, UInt8, UInt8) = (0, 0, 0)
        var made: (UInt8, UInt8, UInt8)?
        for i in stride(from: 0, to: pixels.count, by: 4) where pixels[i + 3] > 0 {
            let now = (pixels[i], pixels[i + 1], pixels[i + 2])
            if made == nil || now != last {
                let new = f(SIMD3(Light.table[Int(now.0)], Light.table[Int(now.1)], Light.table[Int(now.2)]))
                (last, made) = (now, (Light.byte(new.x), Light.byte(new.y), Light.byte(new.z)))
            }
            (pixels[i], pixels[i + 1], pixels[i + 2]) = made!
        }
        return CIImage(
            .image(CGImage(Picture(.pixels(pixels), width: image.width, height: image.height))), core,
            isClamped: isClamped)
    }
}

/// Between how screens count colors and how much light they are.
enum Light {
    static func of(_ c: Double) -> Float { Float(c <= 0.04045 ? c / 12.92 : pow((c + 0.055) / 1.055, 2.4)) }
    static func screen(_ light: Float) -> Double {
        let c = Double(min(1, max(0, light)))
        return c <= 0.0031308 ? c * 12.92 : 1.055 * pow(c, 1 / 2.4) - 0.055
    }
    static let table = (0..<256).map { of(Double($0) / 255) }
    private static let back = (0..<8192).map { UInt8((screen(Float($0) / 8191) * 255).rounded()) }
    static func byte(_ light: Float) -> UInt8 { back[Int(min(1, max(0, light)) * 8191 + 0.5)] }
}

public final class CIColor: NSObject, @unchecked Sendable {
    let rgba: RGBA
    init(_ c: RGBA) { rgba = c }
    public convenience init(color: UIColor) { self.init(color.cgColor.rgba) }
    public convenience init(cgColor: CGColor) { self.init(cgColor.rgba) }
    public convenience init(red: CGFloat, green: CGFloat, blue: CGFloat, alpha: CGFloat = 1) {
        self.init(RGBA(Double(red), Double(green), Double(blue), Double(alpha)))
    }
    public static let black = CIColor(red: 0, green: 0, blue: 0), white = CIColor(red: 1, green: 1, blue: 1),
        red = CIColor(red: 1, green: 0, blue: 0), green = CIColor(red: 0, green: 1, blue: 0),
        blue = CIColor(red: 0, green: 0, blue: 1), clear = CIColor(red: 0, green: 0, blue: 0, alpha: 0)
}

public final class CIVector: NSObject, @unchecked Sendable {
    public let x: CGFloat, y: CGFloat, z: CGFloat, w: CGFloat
    public init(x: CGFloat, y: CGFloat = 0, z: CGFloat = 0, w: CGFloat = 0) {
        (self.x, self.y, self.z, self.w) = (x, y, z, w)
    }
    public convenience init(cgPoint p: CGPoint) { self.init(x: p.x, y: p.y) }
    public convenience init(cgRect r: CGRect) { self.init(x: r.minX, y: r.minY, z: r.width, w: r.height) }
    public var cgPointValue: CGPoint { CGPoint(x: x, y: y) }
}

public struct CIContextOption: RawRepresentable, Hashable, Sendable {
    public let rawValue: String
    public init(rawValue: String) { self.rawValue = rawValue }
    public static let useSoftwareRenderer = Self(rawValue: "software_renderer"),
        priorityRequestLow = Self(rawValue: "low_priority"), workingColorSpace = Self(rawValue: "working_color_space"),
        outputColorSpace = Self(rawValue: "output_color_space"),
        cacheIntermediates = Self(rawValue: "cache_intermediates")
}
public struct CIFormat: Hashable, Sendable {
    let name: String
    public static let RGBA8 = Self(name: "RGBA8"), BGRA8 = Self(name: "BGRA8"), RGBAh = Self(name: "RGBAh"),
        RGBA16 = Self(name: "RGBA16")
}
public final class CIContext: NSObject, @unchecked Sendable {
    public init(options: [CIContextOption: Any]? = nil) {}
    public override convenience init() { self.init(options: nil) }
    public func createCGImage(_ image: CIImage, from rect: CGRect) -> CGImage? {
        let rect = rect.integral
        guard rect.width >= 1, rect.height >= 1, !rect.isInfinite else { return nil }
        if image.extent == rect, let own = image.cgImage { return own }
        return CIImage.drawing([image], in: rect).cgImage
    }
    /// The pictures are always sRGB with eight bits for a color.
    public func createCGImage(
        _ image: CIImage, from rect: CGRect, format: CIFormat, colorSpace: CGColorSpace?, deferred: Bool = false
    ) -> CGImage? { createCGImage(image, from: rect) }
    public func clearCaches() {}
}
