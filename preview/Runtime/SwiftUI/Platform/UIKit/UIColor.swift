public final class UIColor: @unchecked Sendable, Hashable {
    let color: Color
    init(_ c: Color, _: Int) { color = c }
    public init(_ c: Color) { color = c }
    public static func == (a: UIColor, b: UIColor) -> Bool { a.color == b.color }
    public func hash(into h: inout Hasher) { h.combine(color) }
    public init(red: CGFloat, green: CGFloat, blue: CGFloat, alpha: CGFloat) {
        color = Color(red: red, green: green, blue: blue, opacity: alpha)
    }
    public init(white: CGFloat, alpha: CGFloat) { color = Color(white: white, opacity: alpha) }
    public init(hue: CGFloat, saturation: CGFloat, brightness: CGFloat, alpha: CGFloat) {
        color = Color(hue: hue, saturation: saturation, brightness: brightness, opacity: alpha)
    }
    public init?(named: String) { color = Color(named) }
    public init(dynamicProvider f: @escaping (UITraitCollection) -> UIColor) {
        var l = EnvironmentValues()
        var d = l
        l.colorScheme = .light
        d.colorScheme = .dark
        color = Color(
            k: .adaptive(f(UITraitCollection(.light)).color.rgba(l), f(UITraitCollection(.dark)).color.rgba(d)))
    }
    public func resolvedColor(with traits: UITraitCollection) -> UIColor {
        var looks = currentTraits
        looks.colorScheme = traits.userInterfaceStyle == .dark ? .dark : .light
        let own = color.rgba(looks)
        return UIColor(red: own.r, green: own.g, blue: own.b, alpha: own.a)
    }
    public func withAlphaComponent(_ a: CGFloat) -> UIColor { UIColor(color.opacity(a)) }
    public static let systemBackground = UIColor(.systemBackground),
        secondarySystemBackground = UIColor(.gray6),
        tertiarySystemBackground = UIColor(Color(0xFFFFFF, 0x2C2C2E))
    public static let systemGroupedBackground = UIColor(.groupedBackground),
        secondarySystemGroupedBackground = UIColor(.cell),
        tertiarySystemGroupedBackground = UIColor(Color(0xF2F2F7, 0x2C2C2E))
    public static let label = UIColor(.primary), secondaryLabel = UIColor(.secondary),
        tertiaryLabel = UIColor(.placeholder), quaternaryLabel = UIColor(Color(0x3C3C43, 0xEBEBF5, 0.18)),
        placeholderText = UIColor(.placeholder), separator = UIColor(.separator),
        opaqueSeparator = UIColor(Color(0xC6C6C8, 0x38383A)), link = UIColor(.blue)
    public static let systemFill = UIColor(.fill), secondarySystemFill = UIColor(Color(0x787880, 0x787880, 0.16, 0.32)),
        tertiarySystemFill = UIColor(.fill3), quaternarySystemFill = UIColor(Color(0x747480, 0x767680, 0.08, 0.18))
    public static let systemGray = UIColor(.gray), systemGray2 = UIColor(.gray2),
        systemGray3 = UIColor(.gray3), systemGray4 = UIColor(.gray4),
        systemGray5 = UIColor(.gray5), systemGray6 = UIColor(.gray6)
    public static let systemRed = UIColor(.red), systemOrange = UIColor(.orange), systemYellow = UIColor(.yellow),
        systemGreen = UIColor(.green), systemMint = UIColor(.mint), systemTeal = UIColor(.teal),
        systemCyan = UIColor(.cyan), systemBlue = UIColor(.blue), systemIndigo = UIColor(.indigo),
        systemPurple = UIColor(.purple), systemPink = UIColor(.pink), systemBrown = UIColor(.brown),
        tintColor = UIColor(.accentColor)
    public static let red = UIColor(red: 1, green: 0, blue: 0, alpha: 1),
        green = UIColor(red: 0, green: 1, blue: 0, alpha: 1), blue = UIColor(red: 0, green: 0, blue: 1, alpha: 1),
        white = UIColor(.white), black = UIColor(.black), clear = UIColor(.clear), gray = UIColor(white: 0.5, alpha: 1),
        lightGray = UIColor(white: 0.667, alpha: 1), darkGray = UIColor(white: 0.333, alpha: 1),
        orange = UIColor(red: 1, green: 0.5, blue: 0, alpha: 1), yellow = UIColor(red: 1, green: 1, blue: 0, alpha: 1),
        purple = UIColor(red: 0.5, green: 0, blue: 0.5, alpha: 1),
        cyan = UIColor(red: 0, green: 1, blue: 1, alpha: 1), magenta = UIColor(red: 1, green: 0, blue: 1, alpha: 1),
        brown = UIColor(red: 0.6, green: 0.4, blue: 0.2, alpha: 1)
}
