public enum CGColorSpaceModel: Int32, Sendable {
    case unknown = -1
    case monochrome, rgb, cmyk, lab, deviceN, indexed, pattern, XYZ
}

/// Everything is drawn in sRGB, so other color spaces only keep their name.
public final class CGColorSpace: Hashable, @unchecked Sendable {
    public let name: CFString?, model: CGColorSpaceModel
    init(_ name: CFString?, _ model: CGColorSpaceModel) {
        self.name = name
        self.model = model
    }
    public convenience init?(name: CFString) {
        let text = name as String
        self.init(name, text.contains("Gray") ? .monochrome : text.contains("CMYK") ? .cmyk : .rgb)
    }
    public var numberOfComponents: Int { model == .monochrome ? 1 : model == .cmyk ? 4 : 3 }
    public var supportsOutput: Bool { true }
    public var isWideGamutRGB: Bool { (name as String?)?.contains("P3") == true }
    public static func == (a: CGColorSpace, b: CGColorSpace) -> Bool { a.name == b.name && a.model == b.model }
    public func hash(into h: inout Hasher) { h.combine(model) }

    nonisolated(unsafe) public static let sRGB: CFString = "kCGColorSpaceSRGB",
        extendedSRGB: CFString = "kCGColorSpaceExtendedSRGB", linearSRGB: CFString = "kCGColorSpaceLinearSRGB",
        extendedLinearSRGB: CFString = "kCGColorSpaceExtendedLinearSRGB",
        displayP3: CFString = "kCGColorSpaceDisplayP3", genericRGB: CFString = "kCGColorSpaceGenericRGB",
        genericRGBLinear: CFString = "kCGColorSpaceGenericRGBLinear",
        genericGrayGamma2_2: CFString = "kCGColorSpaceGenericGrayGamma2_2",
        linearGray: CFString = "kCGColorSpaceLinearGray", genericCMYK: CFString = "kCGColorSpaceGenericCMYK"
}
public func CGColorSpaceCreateDeviceRGB() -> CGColorSpace { CGColorSpace(nil, .rgb) }
public func CGColorSpaceCreateDeviceGray() -> CGColorSpace { CGColorSpace(nil, .monochrome) }
public func CGColorSpaceCreateDeviceCMYK() -> CGColorSpace { CGColorSpace(nil, .cmyk) }

public enum CGColorRenderingIntent: Int32, Sendable {
    case defaultIntent, absoluteColorimetric, relativeColorimetric, perceptual, saturation
}

public final class CGColor: Hashable, @unchecked Sendable {
    /// As it is drawn, in sRGB.
    let rgba: RGBA
    /// As the app gave it, if that is not sRGB.
    private var given: RGBA?
    public let colorSpace: CGColorSpace?
    init(_ rgba: RGBA, _ space: CGColorSpace? = CGColorSpace(name: CGColorSpace.sRGB)) {
        self.rgba = rgba
        colorSpace = space
    }
    /// A color of Generic RGB, which has a gamma of 1.8 and other primaries than sRGB: see Specs/Platform/CoreGraphics.md.
    public convenience init(red: CGFloat, green: CGFloat, blue: CGFloat, alpha: CGFloat) {
        let c = [red, green, blue].map { Double(pow(min(max($0, 0), 1), 1.8)) }
        func part(_ r: Double, _ g: Double, _ b: Double) -> Double {
            let linear = min(max(r * c[0] + g * c[1] + b * c[2], 0), 1)
            return linear <= 0.0031308 ? linear * 12.92 : 1.055 * pow(linear, 1 / 2.4) - 0.055
        }
        self.init(
            RGBA(
                part(1.02524, -0.02655, 0.00131), part(0.0194, 0.94801, 0.03259), part(-0.00176, -0.00143, 1.00319),
                Double(alpha)), CGColorSpace(name: CGColorSpace.genericRGB))
        given = RGBA(red, green, blue, alpha)
    }
    public convenience init(srgbRed red: CGFloat, green: CGFloat, blue: CGFloat, alpha: CGFloat) {
        self.init(RGBA(red, green, blue, alpha))
    }
    public convenience init(gray: CGFloat, alpha: CGFloat) {
        self.init(RGBA(gray, gray, gray, alpha), CGColorSpace(name: CGColorSpace.genericGrayGamma2_2))
    }
    public convenience init(genericGrayGamma2_2Gray gray: CGFloat, alpha: CGFloat) {
        self.init(gray: gray, alpha: alpha)
    }
    /// The last component is the opacity.
    public convenience init?(colorSpace: CGColorSpace, components: UnsafePointer<CGFloat>) {
        let parts = (0...colorSpace.numberOfComponents).map { components[$0] }
        guard let color = Self.color(parts, colorSpace) else { return nil }
        self.init(color, colorSpace)
    }
    static func color(_ parts: [CGFloat], _ space: CGColorSpace?) -> RGBA? {
        switch parts.count {
        case 1, 2: RGBA(parts[0], parts[0], parts[0], parts.count > 1 ? parts[1] : 1)
        case 3, 4: RGBA(parts[0], parts[1], parts[2], parts.count > 3 ? parts[3] : 1)
        case 5:
            RGBA(
                (1 - parts[0]) * (1 - parts[3]), (1 - parts[1]) * (1 - parts[3]), (1 - parts[2]) * (1 - parts[3]),
                parts[4])
        default: nil
        }
    }
    public var alpha: CGFloat { rgba.a }
    public var components: [CGFloat]? {
        let c = given ?? rgba
        return colorSpace?.model == .monochrome ? [c.r, c.a] : [c.r, c.g, c.b, c.a]
    }
    public var numberOfComponents: Int { colorSpace?.model == .monochrome ? 2 : 4 }
    public func copy(alpha: CGFloat) -> CGColor? {
        let copy = CGColor(RGBA(rgba.r, rgba.g, rgba.b, alpha), colorSpace)
        copy.given = given.map { RGBA($0.r, $0.g, $0.b, alpha) }
        return copy
    }
    public func copy() -> CGColor? { self }
    public func converted(to space: CGColorSpace, intent: CGColorRenderingIntent, options: CFDictionary?) -> CGColor? {
        CGColor(rgba, space)
    }
    public static func == (a: CGColor, b: CGColor) -> Bool { a.rgba == b.rgba }
    public func hash(into h: inout Hasher) { h.combine(rgba) }
    public static let black = CGColor(gray: 0, alpha: 1), white = CGColor(gray: 1, alpha: 1),
        clear = CGColor(gray: 0, alpha: 0)
}

/// Colors that change with the appearance, as they look now.
var currentTraits: EnvironmentValues {
    var values = EnvironmentValues()
    values.colorScheme = MainActor.assumeIsolated { Session.shared.scheme }
    return values
}

extension Color {
    public init(_ c: CGColor) { self.init(k: .rgba(c.rgba)) }
    public init(cgColor c: CGColor) { self.init(k: .rgba(c.rgba)) }
    public var cgColor: CGColor? { if case .rgba(let c) = k { CGColor(c) } else { nil } }
}
extension Color.Resolved {
    public var cgColor: CGColor { CGColor(RGBA(Double(red), Double(green), Double(blue), Double(opacity))) }
}
public func CGColorSpaceUsesITUR_2100TF(_ space: CGColorSpace) -> Bool { false }
