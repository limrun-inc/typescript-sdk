public struct Font: Hashable, Sendable {
    public enum TextStyle: CaseIterable, Hashable, Sendable {
        case largeTitle, title, title2, title3, headline, subheadline, body, callout, footnote, caption, caption2
        var weight: Weight { self == .headline ? .semibold : .regular }
    }
    public struct Weight: Hashable, Sendable {
        let v: Int
        public static let ultraLight = Self(v: 100), thin = Self(v: 200), light = Self(v: 300), regular = Self(v: 400),
            medium = Self(v: 500), semibold = Self(v: 600), bold = Self(v: 700), heavy = Self(v: 800),
            black = Self(v: 900)
        /// What `bold()` asks for. How heavy that is depends on the font.
        static let emphasized = Self(v: 0)
    }
    public enum Design: Hashable, Sendable { case `default`, serif, rounded, monospaced }
    public struct Width: Hashable, Sendable {
        let v: Int
        public static let compressed = Self(v: 62), condensed = Self(v: 80), standard = Self(v: 100),
            expanded = Self(v: 130)
    }
    public enum Leading: Hashable, Sendable { case standard, tight, loose }
    var size: CGFloat, line: CGFloat, w: Weight, d: Design = .default, it = false, mono = false, name: String? = nil,
        caps = false, wd: Width? = nil, weightSet = false, growth = Growth.none
    public static func system(size: CGFloat, weight: Weight? = nil, design: Design? = nil) -> Font {
        Font(size: size, line: lineHeight(size), w: weight ?? .regular, d: design ?? .default, weightSet: weight != nil)
    }
    public static func system(_ s: TextStyle, design: Design? = nil, weight: Weight? = nil) -> Font {
        let (size, line) = s.size(.large)
        return Font(
            size: size, line: line, w: weight ?? s.weight, d: design ?? .default, weightSet: weight != nil,
            growth: .style(s))
    }
    public static func custom(_ n: String, size: CGFloat) -> Font { custom(n, size: size, relativeTo: .body) }
    public static func custom(_ n: String, size: CGFloat, relativeTo style: TextStyle) -> Font {
        var font = custom(n, fixedSize: size)
        font.growth = .with(style)
        return font
    }
    public static func custom(_ n: String, fixedSize size: CGFloat) -> Font {
        var font = Font(size: size, line: 0, w: .regular, name: n)
        font.line = font.height
        return font
    }
    static func lineHeight(_ s: CGFloat) -> CGFloat { (s * 1.1934 * 3).rounded(.up) / 3 }
    /// The name of the font that shows. For the app's own fonts the weight and slant decide which one that is.
    private var file: String? {
        name.map { FontMetrics.own($0, weight: weightSet ? w : nil, isItalic: it)?.name ?? $0 }
    }
    /// From the baseline to the top, and from there to the bottom.
    var ascent: CGFloat { size * FontMetrics.reach(file).ascent }
    private var letters: CGFloat { size * (FontMetrics.reach(file).ascent + FontMetrics.reach(file).descent) }
    var height: CGFloat { (letters * 3 - 0.001).rounded(.up) / 3 }
    /// What styles leave between lines. With larger text it can be less than nothing.
    var leading: CGFloat { if case .style = growth { line - letters } else { 0 } }
    public static let largeTitle = system(.largeTitle), title = system(.title), title2 = system(.title2),
        title3 = system(.title3), headline = system(.headline), subheadline = system(.subheadline)
    public static let body = system(.body), callout = system(.callout), footnote = system(.footnote),
        caption = system(.caption), caption2 = system(.caption2)
    public func weight(_ w: Weight) -> Font {
        var f = self
        f.set(w)
        return f
    }
    public func bold() -> Font { weight(.emphasized) }
    mutating func set(_ weight: Weight) {
        let old = height
        w = weight == .emphasized ? emphasizedWeight : weight
        weightSet = true
        if name != nil { line += height - old }
    }
    /// Specs/Text/Bold.md has the measurements.
    private var emphasizedWeight: Weight {
        if name != nil { return .bold }
        if case .style(let style) = growth {
            return [.largeTitle, .title, .title2].contains(style) ? .bold : .semibold
        }
        return w == .regular ? .semibold : w
    }
    public func italic() -> Font {
        var f = self
        f.it = true
        return f
    }
    public func monospaced() -> Font {
        var f = self
        f.d = .monospaced
        return f
    }
    public func monospacedDigit() -> Font {
        var f = self
        f.mono = true
        return f
    }
    public func smallCaps() -> Font {
        var f = self
        f.caps = true
        return f
    }
    public func lowercaseSmallCaps() -> Font { smallCaps() }
    /// Browsers have no way to ask for small capitals only where capitals stand.
    public func uppercaseSmallCaps() -> Font { self }
    public func width(_ w: Width) -> Font {
        var f = self
        f.wd = w
        return f
    }
    public func leading(_ l: Leading) -> Font {
        var f = self
        f.line += l == .tight ? -2 : l == .loose ? 2 : 0
        return f
    }

    var face: FontFace {
        var f = FontFace(size: size, weight: w.v)
        switch d {
        case .default: f.family = .system
        case .serif: f.family = .serif
        case .rounded: f.family = .rounded
        case .monospaced: f.family = .monospaced
        }
        if let file { f.family = .named(file) }
        f.isItalic = it
        f.hasEvenDigits = mono
        f.hasSmallCaps = caps
        f.width = wd?.v ?? 100
        return f
    }
}

extension EnvironmentValues {
    /// The environment's font after weight, design and style overrides, at the text size that was chosen.
    var resolvedFont: Font {
        var x = (f.font ?? .body).at(dynamicTypeSize)
        if let w = f.weight { x.set(w) }
        if f.italic { x.it = true }
        if let d = f.design, x.name == nil { x.d = d }
        if f.monoDigit { x.mono = true }
        if let w = f.width { x.wd = w }
        return x
    }
}
