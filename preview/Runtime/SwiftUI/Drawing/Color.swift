public struct Color: Hashable, Sendable {
    indirect enum K: Hashable, Sendable {
        case rgba(RGBA), adaptive(RGBA, RGBA), named(String), accent, primary, opacity(Color, Double), mix(
            Color, Color, Double)
    }
    let k: K
    init(k: K) { self.k = k }
    init(_ light: UInt32, _ dark: UInt32, _ la: Double = 1, _ da: Double? = nil) {
        k = .adaptive(RGBA(hex: light, la), RGBA(hex: dark, da ?? la))
    }
    public enum RGBColorSpace: Sendable, Hashable { case sRGB, sRGBLinear, displayP3 }
    public init(_ s: RGBColorSpace = .sRGB, red: Double, green: Double, blue: Double, opacity: Double = 1) {
        k = .rgba(RGBA(red, green, blue, opacity))
    }
    public init(_ s: RGBColorSpace = .sRGB, white: Double, opacity: Double = 1) {
        k = .rgba(RGBA(white, white, white, opacity))
    }
    public init(hue h: Double, saturation s: Double, brightness v: Double, opacity: Double = 1) {
        let i = Int((h * 6).rounded(.down))
        let f = h * 6 - Double(i)
        let p = v * (1 - s)
        let q = v * (1 - f * s)
        let t = v * (1 - (1 - f) * s)
        let c: (Double, Double, Double) =
            switch ((i % 6) + 6) % 6 {
            case 0: (v, t, p)
            case 1: (q, v, p)
            case 2: (p, v, t)
            case 3: (p, q, v)
            case 4: (t, p, v)
            default: (v, p, q)
            }
        k = .rgba(RGBA(c.0, c.1, c.2, opacity))
    }
    public init(_ name: String, bundle: Bundle? = nil) { k = .named(Assets.name(name, bundle)) }
    /// A color of the asset catalog comes first where both could be meant.
    @_disfavoredOverload public init(_ c: UIColor) { self = c.color }
    public init(uiColor c: UIColor) { self = c.color }
    public init(_ r: ColorResource) { k = .named(r.name) }

    public static let red = Color(0xFF383C, 0xFF4245), orange = Color(0xFF8D28, 0xFF9230),
        yellow = Color(0xFFCC00, 0xFFD600), green = Color(0x34C759, 0x30D158)
    public static let mint = Color(0x00C8B3, 0x00DAC3), teal = Color(0x00C3D0, 0x00D2E0),
        cyan = Color(0x00C0E8, 0x3CD3FE), blue = Color(0x0088FF, 0x0091FF)
    public static let indigo = Color(0x6155F5, 0x6D7CFF), purple = Color(0xCB30E0, 0xDB34F2),
        pink = Color(0xFF2D55, 0xFF375F), brown = Color(0xAC7F5E, 0xB78A66)
    public static let gray = Color(0x8E8E93, 0x8E8E93), white = Color(k: .rgba(RGBA(1, 1, 1))),
        black = Color(k: .rgba(RGBA(0, 0, 0))), clear = Color(k: .rgba(RGBA(0, 0, 0, 0)))
    public static let primary = Color(k: .primary), secondary = Color(0x3C3C43, 0xEBEBF5, 0.6),
        accentColor = Color(k: .accent)
    static let systemBackground = Color(0xFFFFFF, 0x000000), groupedBackground = Color(0xF2F2F7, 0x000000),
        cell = Color(0xFFFFFF, 0x1C1C1E)
    /// Behind the first column of a split view.
    @MainActor static var sidebar: Color {
        Session.shared.device.isPad ? Color(0xE5EAEE, 0x181E21) : .systemBackground
    }
    static let gray2 = Color(0xAEAEB2, 0x636366), gray3 = Color(0xC7C7CC, 0x48484A),
        gray4 = Color(0xD1D1D6, 0x3A3A3C), gray5 = Color(0xE5E5EA, 0x2C2C2E), gray6 = Color(0xF2F2F7, 0x1C1C1E)
    /// Between rows of a list. Specs/Lists/Rows.md has the measurements.
    static let rowSeparator = Color(0x3C3C43, 0x545458, 0.13, 0.54)
    static let separator = Color(0x3C3C43, 0x545458, 0.29, 0.6), fill = Color(0x787880, 0x787880, 0.2, 0.36),
        fill3 = Color(0x767680, 0x767680, 0.12, 0.24), placeholder = Color(0x3C3C43, 0xEBEBF5, 0.3)

    public func opacity(_ o: Double) -> Color { Color(k: .opacity(self, o)) }
    public func mix(with c: Color, by t: Double, in s: Gradient.ColorSpace = .perceptual) -> Color {
        Color(k: .mix(self, c, t))
    }
    public var gradient: AnyGradient { AnyGradient(c: self) }

    func rgba(_ e: EnvironmentValues) -> RGBA {
        switch k {
        case .rgba(let c): return c
        case .adaptive(let l, let d):
            // Rows on the glass of a half open sheet let it through.
            if self == .cell, e.f.surface?.isGlass == true {
                return e.colorScheme == .dark ? RGBA(1, 1, 1, 0.08) : RGBA(0, 0, 0, 0.07)
            }
            if e.colorScheme != .dark { return l }
            if e.f.elevated, self == .systemBackground || self == .groupedBackground {
                return RGBA(0.11, 0.11, 0.118, 1)
            }
            if e.f.elevated, self == .cell { return RGBA(0.173, 0.173, 0.18, 1) }
            return d
        case .named(let n):
            return Assets.color(n, e)
                ?? {
                    Host.warn("Color \"\(n)\" is not in the asset catalog")
                    return RGBA(0, 0, 0, 0)
                }()
        case .accent:
            if let tint = e.f.tint {
                // In a tint, the accent color is the app's own.
                var outside = e
                outside.f.tint = nil
                return tint.rgba(outside)
            }
            return Assets.color("AccentColor", e) ?? Color.blue.rgba(e)
        case .primary: return e.colorScheme == .dark ? RGBA(1, 1, 1) : RGBA(0, 0, 0)
        case .opacity(let c, let o):
            var x = c.rgba(e)
            x.a *= o
            return x
        case .mix(let a, let b, let t): return a.rgba(e).mix(b.rgba(e), t)
        }
    }
    public struct Resolved: Hashable, Sendable { public var red, green, blue, opacity: Float }
    public func resolve(in e: EnvironmentValues) -> Resolved {
        let c = rgba(e)
        return .init(red: Float(c.r), green: Float(c.g), blue: Float(c.b), opacity: Float(c.a))
    }
}

extension Color: ShapeStyle { public func _paint(_ e: EnvironmentValues) -> _Paint { .init(p: .color(rgba(e))) } }

extension Color: View {
    public var body: Never { fatalError() }
    public func _build(_ ctx: _BuildContext) -> [LayoutElement] {
        [FillElement(ctx, paint: paint(ctx.env), shape: nil)]
    }
}
