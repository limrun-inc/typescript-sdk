/// A font of UIKit, which Core Text calls `CTFont`.
public final class UIFont: NSObject, @unchecked Sendable {
    public struct Weight: RawRepresentable, Hashable, Sendable {
        public let rawValue: CGFloat
        public init(rawValue: CGFloat) { self.rawValue = rawValue }
        public init(_ rawValue: CGFloat) { self.rawValue = rawValue }
        public static let ultraLight = Self(-0.8), thin = Self(-0.6), light = Self(-0.4), regular = Self(0),
            medium = Self(0.23), semibold = Self(0.3), bold = Self(0.4), heavy = Self(0.56), black = Self(0.62)
        private static let steps: [Self] = [
            ultraLight, thin, light, regular, medium, semibold, bold, heavy, black,
        ]
        /// As a browser counts them, from 100 to 900.
        var number: Int {
            let closest = Self.steps.indices.min {
                abs(Self.steps[$0].rawValue - rawValue) < abs(Self.steps[$1].rawValue - rawValue)
            }!
            return (closest + 1) * 100
        }
        init(number: Int) { self = Self.steps[min(max(number / 100, 1), 9) - 1] }
    }
    public struct Width: RawRepresentable, Hashable, Sendable {
        public let rawValue: CGFloat
        public init(rawValue: CGFloat) { self.rawValue = rawValue }
        public static let compressed = Self(rawValue: -0.3), condensed = Self(rawValue: -0.2),
            standard = Self(rawValue: 0), expanded = Self(rawValue: 0.2)
    }
    public struct TextStyle: RawRepresentable, Hashable, Sendable {
        public let rawValue: String
        public init(rawValue: String) { self.rawValue = rawValue }
        public static let largeTitle = Self(rawValue: "UICTFontTextStyleTitle0"),
            title1 = Self(rawValue: "UICTFontTextStyleTitle1"), title2 = Self(rawValue: "UICTFontTextStyleTitle2"),
            title3 = Self(rawValue: "UICTFontTextStyleTitle3"),
            headline = Self(rawValue: "UICTFontTextStyleHeadline"),
            subheadline = Self(rawValue: "UICTFontTextStyleSubhead"), body = Self(rawValue: "UICTFontTextStyleBody"),
            callout = Self(rawValue: "UICTFontTextStyleCallout"),
            footnote = Self(rawValue: "UICTFontTextStyleFootnote"),
            caption1 = Self(rawValue: "UICTFontTextStyleCaption1"),
            caption2 = Self(rawValue: "UICTFontTextStyleCaption2")
        var font: Font { .system(style) }
        var style: Font.TextStyle {
            switch self {
            case .largeTitle: .largeTitle
            case .title1: .title
            case .title2: .title2
            case .title3: .title3
            case .headline: .headline
            case .subheadline: .subheadline
            case .callout: .callout
            case .footnote: .footnote
            case .caption1: .caption
            case .caption2: .caption2
            default: .body
            }
        }
    }

    let face: FontFace, metrics: FontMetrics
    init(_ face: FontFace, _ metrics: FontMetrics) {
        self.face = face
        self.metrics = metrics
    }
    convenience init(_ face: FontFace) { self.init(face, .system(face)) }
    public convenience init?(name: String, size: CGFloat) {
        guard let metrics = FontMetrics.named(name) else { return nil }
        self.init(FontFace(size: size <= 0 ? 12 : size, family: .named(metrics.name)), metrics)
    }
    public convenience init(descriptor: UIFontDescriptor, size: CGFloat) {
        var face = descriptor.font.face
        if size > 0 { face.size = size }
        self.init(face, face == descriptor.font.face ? descriptor.font.metrics : descriptor.font.metrics.at(face))
    }

    public static func systemFont(ofSize size: CGFloat) -> UIFont { systemFont(ofSize: size, weight: .regular) }
    public static func systemFont(ofSize size: CGFloat, weight: Weight) -> UIFont {
        UIFont(FontFace(size: size, weight: weight.number))
    }
    public static func systemFont(ofSize size: CGFloat, weight: Weight, width: Width) -> UIFont {
        var face = FontFace(size: size, weight: weight.number)
        face.width = width == .compressed ? 62 : width == .condensed ? 80 : width == .expanded ? 130 : 100
        return UIFont(face)
    }
    /// Bold here is what is called semibold everywhere else.
    public static func boldSystemFont(ofSize size: CGFloat) -> UIFont { systemFont(ofSize: size, weight: .semibold) }
    public static func italicSystemFont(ofSize size: CGFloat) -> UIFont {
        var face = FontFace(size: size)
        face.isItalic = true
        return UIFont(face)
    }
    public static func monospacedSystemFont(ofSize size: CGFloat, weight: Weight) -> UIFont {
        UIFont(FontFace(size: size, weight: weight.number, family: .monospaced))
    }
    public static func monospacedDigitSystemFont(ofSize size: CGFloat, weight: Weight) -> UIFont {
        var face = FontFace(size: size, weight: weight.number)
        face.hasEvenDigits = true
        return UIFont(face)
    }
    public static func preferredFont(forTextStyle style: TextStyle) -> UIFont {
        preferredFont(forTextStyle: style, compatibleWith: nil)
    }
    public static func preferredFont(forTextStyle style: TextStyle, compatibleWith traits: UITraitCollection?) -> UIFont
    {
        UIFont(style.font.at((traits ?? .current).textSize).face)
    }
    public static var familyNames: [String] { FontMetrics.families }
    public static func fontNames(forFamilyName family: String) -> [String] { FontMetrics.names(in: family) }
    public static let systemFontSize: CGFloat = 14, labelFontSize: CGFloat = 17, buttonFontSize: CGFloat = 18,
        smallSystemFontSize: CGFloat = 12

    public var pointSize: CGFloat { face.size }
    public var fontName: String { metrics.name }
    public var familyName: String { metrics.family }
    public var ascender: CGFloat { (metrics.ascent + metrics.extra) * face.size }
    public var descender: CGFloat { -metrics.descent * face.size }
    public var leading: CGFloat { metrics.leading * face.size }
    public var capHeight: CGFloat { metrics.capHeight * face.size }
    public var xHeight: CGFloat { metrics.xHeight * face.size }
    public var lineHeight: CGFloat { ascender - descender }
    public var fontDescriptor: UIFontDescriptor { UIFontDescriptor(self) }
    public func withSize(_ size: CGFloat) -> UIFont {
        var face = face
        face.size = size
        return UIFont(face, metrics.at(face))
    }
    public override func isEqual(_ other: Any?) -> Bool { (other as? UIFont)?.face == face }
    public override var hash: Int { face.hashValue }
}
extension FontMetrics {
    /// The system's font changes a little with its size.
    func at(_ face: FontFace) -> FontMetrics { if case .named = face.family { self } else { .system(face) } }
}

public final class UIFontDescriptor: NSObject, @unchecked Sendable {
    public struct SymbolicTraits: OptionSet, Sendable {
        public let rawValue: UInt32
        public init(rawValue: UInt32) { self.rawValue = rawValue }
        public static let traitItalic = Self(rawValue: 1), traitBold = Self(rawValue: 2),
            traitExpanded = Self(rawValue: 32), traitCondensed = Self(rawValue: 64),
            traitMonoSpace = Self(rawValue: 1024), traitTightLeading = Self(rawValue: 1 << 15),
            traitLooseLeading = Self(rawValue: 1 << 16)
    }
    public struct SystemDesign: Hashable, Sendable {
        let family: FontFace.Family
        public static let `default` = Self(family: .system), rounded = Self(family: .rounded),
            serif = Self(family: .serif), monospaced = Self(family: .monospaced)
    }
    let font: UIFont
    init(_ font: UIFont) { self.font = font }
    public convenience init(name: String, size: CGFloat) {
        self.init(UIFont(name: name, size: size) ?? .systemFont(ofSize: size))
    }
    public static func preferredFontDescriptor(withTextStyle style: UIFont.TextStyle) -> UIFontDescriptor {
        UIFontDescriptor(.preferredFont(forTextStyle: style))
    }
    public var pointSize: CGFloat { font.pointSize }
    public var postscriptName: String { font.fontName }
    public var symbolicTraits: SymbolicTraits { SymbolicTraits(rawValue: font.metrics.traits) }
    private func with(_ change: (inout FontFace) -> Void) -> UIFontDescriptor {
        var face = font.face
        change(&face)
        return UIFontDescriptor(UIFont(face, font.metrics.at(face)))
    }
    /// Of the features only digits of one width are known.
    public func addingAttributes(_ attributes: [AttributeName: Any] = [:]) -> UIFontDescriptor {
        let features = attributes[.featureSettings] as? [[FeatureKey: Int]] ?? []
        let isEven = features.contains {
            $0[.type] == kNumberSpacingType && $0[.selector] == kMonospacedNumbersSelector
        }
        return with {
            if isEven { $0.hasEvenDigits = true }
            if let size = attributes[.size] as? CGFloat { $0.size = size }
        }
    }
    public func withSize(_ size: CGFloat) -> UIFontDescriptor { with { $0.size = size } }
    public func withDesign(_ design: SystemDesign) -> UIFontDescriptor? { with { $0.family = design.family } }
    public func withSymbolicTraits(_ traits: SymbolicTraits) -> UIFontDescriptor? {
        if case .named = font.face.family {
            // Another font of the same family.
            let wanted = traits.rawValue & 3
            let names = FontMetrics.names(in: font.familyName).compactMap(FontMetrics.named)
            let now = font.metrics
            let weight = wanted & 2 != 0 ? UIFont.Weight.bold.rawValue : now.traits & 2 != 0 ? 0 : now.weight
            guard
                let found = names.filter({ $0.traits & 3 == wanted })
                    .min(by: { (abs($0.weight - weight), -$0.weight) < (abs($1.weight - weight), -$1.weight) })
            else { return nil }
            return UIFontDescriptor(UIFont(FontFace(size: font.pointSize, family: .named(found.name)), found))
        }
        return with {
            $0.isItalic = traits.contains(.traitItalic)
            $0.weight = traits.contains(.traitBold) ? max(600, $0.weight) : min(500, $0.weight)
            if traits.contains(.traitMonoSpace) { $0.family = .monospaced }
        }
    }
}

public final class UIFontMetrics: NSObject, @unchecked Sendable {
    public static let `default` = UIFontMetrics(forTextStyle: .body)
    private let style: Font.TextStyle
    public init(forTextStyle style: UIFont.TextStyle) { self.style = style.style }
    public func scaledFont(for font: UIFont) -> UIFont { scaledFont(for: font, maximumPointSize: .infinity) }
    public func scaledFont(for font: UIFont, compatibleWith traits: UITraitCollection?) -> UIFont {
        scaledFont(for: font, maximumPointSize: .infinity, compatibleWith: traits)
    }
    public func scaledFont(for font: UIFont, maximumPointSize: CGFloat) -> UIFont {
        scaledFont(for: font, maximumPointSize: maximumPointSize, compatibleWith: nil)
    }
    public func scaledFont(
        for font: UIFont, maximumPointSize: CGFloat, compatibleWith traits: UITraitCollection?
    ) -> UIFont {
        font.withSize(min(maximumPointSize, scaledValue(for: font.pointSize, compatibleWith: traits).rounded()))
    }
    public func scaledValue(for value: CGFloat) -> CGFloat { scaledValue(for: value, compatibleWith: nil) }
    public func scaledValue(for value: CGFloat, compatibleWith traits: UITraitCollection?) -> CGFloat {
        style.scaled(value, (traits ?? .current).textSize)
    }
}

extension Font {
    public init(_ font: CTFont) {
        let face = font.face
        self.init(size: face.size, line: Font.lineHeight(face.size), w: Weight(v: face.weight), weightSet: true)
        switch face.family {
        case .system: break
        case .serif: d = .serif
        case .rounded: d = .rounded
        case .monospaced: d = .monospaced
        case .named(let n):
            name = n
            weightSet = false
            line = font.lineHeight + font.leading
        }
        it = face.isItalic
        mono = face.hasEvenDigits
        wd = Width(v: face.width)
    }
}

extension UIFontDescriptor {
    public struct AttributeName: RawRepresentable, Hashable, Sendable {
        public let rawValue: String
        public init(rawValue: String) { self.rawValue = rawValue }
        public static let size = Self(rawValue: "size"), featureSettings = Self(rawValue: "featureSettings")
    }
    public struct FeatureKey: RawRepresentable, Hashable, Sendable {
        public let rawValue: String
        public init(rawValue: String) { self.rawValue = rawValue }
        public static let type = Self(rawValue: "type"), selector = Self(rawValue: "selector")
    }
}
/// The numbers that TrueType gives to these features.
public let kNumberSpacingType = 6
public let kMonospacedNumbersSelector = 0
public let kProportionalNumbersSelector = 1
