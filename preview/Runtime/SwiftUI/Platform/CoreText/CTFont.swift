public typealias CTFont = UIFont
public typealias CTFontDescriptor = UIFontDescriptor
public typealias CGGlyph = UInt16
public typealias CGFontIndex = UInt16

public struct CTFontSymbolicTraits: OptionSet, Sendable {
    public let rawValue: UInt32
    public init(rawValue: UInt32) { self.rawValue = rawValue }
    public static let traitItalic = Self(rawValue: 1), traitBold = Self(rawValue: 2),
        traitExpanded = Self(rawValue: 32), traitCondensed = Self(rawValue: 64), traitMonoSpace = Self(rawValue: 1024),
        italicTrait = traitItalic, boldTrait = traitBold, monoSpaceTrait = traitMonoSpace
}
public enum CTFontOrientation: UInt32, Sendable { case `default`, horizontal, vertical }
public enum CTFontUIFontType: UInt32, Sendable {
    case user, userFixedPitch, system, emphasizedSystem, smallSystem, smallEmphasizedSystem, miniSystem,
        miniEmphasizedSystem, label = 10, message = 23
}

/// A name that no font has gives Helvetica.
public func CTFontCreateWithName(
    _ name: CFString, _ size: CGFloat, _ matrix: UnsafePointer<CGAffineTransform>?
) -> CTFont {
    let size = size == 0 ? 12 : size
    return UIFont(name: name as String, size: size) ?? UIFont(name: "Helvetica", size: size)
        ?? .systemFont(ofSize: size)
}
public func CTFontCreateUIFontForLanguage(_ type: CTFontUIFontType, _ size: CGFloat, _ language: CFString?) -> CTFont? {
    let size = size == 0 ? 13 : size
    return type == .emphasizedSystem ? .boldSystemFont(ofSize: size) : .systemFont(ofSize: size)
}
public func CTFontCreateWithFontDescriptor(
    _ descriptor: CTFontDescriptor, _ size: CGFloat, _ matrix: UnsafePointer<CGAffineTransform>?
) -> CTFont { UIFont(descriptor: descriptor, size: size) }
public func CTFontCreateWithGraphicsFont(
    _ font: CGFont, _ size: CGFloat, _ matrix: UnsafePointer<CGAffineTransform>?, _ attributes: CTFontDescriptor?
) -> CTFont { CTFontCreateWithName(font.postScriptName ?? "", size, nil) }
public func CTFontCreateCopyWithAttributes(
    _ font: CTFont, _ size: CGFloat, _ matrix: UnsafePointer<CGAffineTransform>?, _ attributes: CTFontDescriptor?
) -> CTFont { size == 0 ? font : font.withSize(size) }
public func CTFontCreateCopyWithSymbolicTraits(
    _ font: CTFont, _ size: CGFloat, _ matrix: UnsafePointer<CGAffineTransform>?, _ value: CTFontSymbolicTraits,
    _ mask: CTFontSymbolicTraits
) -> CTFont? {
    let old = font.fontDescriptor.symbolicTraits.rawValue
    let traits = UIFontDescriptor.SymbolicTraits(rawValue: old & ~mask.rawValue | value.rawValue & mask.rawValue)
    return font.fontDescriptor.withSymbolicTraits(traits).map { UIFont(descriptor: $0, size: size) }
}
public func CTFontDescriptorCreateWithNameAndSize(_ name: CFString, _ size: CGFloat) -> CTFontDescriptor {
    CTFontCreateWithName(name, size, nil).fontDescriptor
}
public func CTFontCopyFontDescriptor(_ font: CTFont) -> CTFontDescriptor { font.fontDescriptor }

public func CTFontGetSize(_ font: CTFont) -> CGFloat { font.pointSize }
/// `UIFont` counts more for Helvetica.
public func CTFontGetAscent(_ font: CTFont) -> CGFloat { font.metrics.ascent * font.pointSize }
public func CTFontGetDescent(_ font: CTFont) -> CGFloat { -font.descender }
public func CTFontGetLeading(_ font: CTFont) -> CGFloat { font.leading }
public func CTFontGetCapHeight(_ font: CTFont) -> CGFloat { font.capHeight }
public func CTFontGetXHeight(_ font: CTFont) -> CGFloat { font.xHeight }
public func CTFontGetUnitsPerEm(_ font: CTFont) -> UInt32 { 2048 }
public func CTFontGetSlantAngle(_ font: CTFont) -> CGFloat { 0 }
public func CTFontGetUnderlinePosition(_ font: CTFont) -> CGFloat { -0.1 * font.pointSize }
public func CTFontGetUnderlineThickness(_ font: CTFont) -> CGFloat { 0.0586 * font.pointSize }
public func CTFontGetSymbolicTraits(_ font: CTFont) -> CTFontSymbolicTraits { .init(rawValue: font.metrics.traits) }
public func CTFontCopyPostScriptName(_ font: CTFont) -> CFString { font.fontName as CFString }
public func CTFontCopyFamilyName(_ font: CTFont) -> CFString { font.familyName as CFString }
public func CTFontCopyFullName(_ font: CTFont) -> CFString { font.metrics.fullName as CFString }
public func CTFontCopyDisplayName(_ font: CTFont) -> CFString { font.metrics.fullName as CFString }

// The browser does not number its glyphs, so letters stand for them.

public func CTFontGetGlyphsForCharacters(
    _ font: CTFont, _ characters: UnsafePointer<UniChar>, _ glyphs: UnsafeMutablePointer<CGGlyph>, _ count: Int
) -> Bool {
    for i in 0..<count { glyphs[i] = characters[i] }
    return true
}
public func CTFontGetAdvancesForGlyphs(
    _ font: CTFont, _ orientation: CTFontOrientation, _ glyphs: UnsafePointer<CGGlyph>,
    _ advances: UnsafeMutablePointer<CGSize>?, _ count: Int
) -> Double {
    (0..<count).reduce(0) { sum, i in
        let width = TextMeasuring.width(String(decoding: [glyphs[i]], as: UTF16.self), font.face)
        advances?[i] = CGSize(width: width, height: 0)
        return sum + width
    }
}
public func CTFontGetBoundingRectsForGlyphs(
    _ font: CTFont, _ orientation: CTFontOrientation, _ glyphs: UnsafePointer<CGGlyph>,
    _ boxes: UnsafeMutablePointer<CGRect>?, _ count: Int
) -> CGRect {
    (0..<count).reduce(CGRect.null) { all, i in
        let letter = NSAttributedString(
            string: String(decoding: [glyphs[i]], as: UTF16.self), attributes: [.font: font])
        let box = CTLine.one(letter).ink
        boxes?[i] = box
        return all.union(box)
    }
}
public func CTFontCreatePathForGlyph(
    _ font: CTFont, _ glyph: CGGlyph, _ matrix: UnsafePointer<CGAffineTransform>?
) -> CGPath? {
    Host.warn("The outlines of glyphs are not available: browsers keep them to themselves")
    return nil
}
public typealias UniChar = UInt16

/// A font file. The page loads the fonts in the app's bundles itself, so this only reads what they are called.
public final class CGFont: @unchecked Sendable {
    public let postScriptName: CFString?
    public var fullName: CFString? { postScriptName }
    public init?(_ provider: CGDataProvider) {
        guard let data = provider.data as Data?, let name = Self.name(in: [UInt8](data)) else { return nil }
        postScriptName = name as CFString
    }
    public init?(_ name: CFString) {
        guard UIFont(name: name as String, size: 12) != nil else { return nil }
        postScriptName = name
    }
    /// From the table `name` of the OpenType format.
    private static func name(in b: [UInt8]) -> String? {
        func u16(_ at: Int) -> Int { at + 1 < b.count ? Int(b[at]) << 8 | Int(b[at + 1]) : 0 }
        func u32(_ at: Int) -> Int { u16(at) << 16 | u16(at + 2) }
        for i in 0..<u16(4) where u32(12 + i * 16) == 0x6E61_6D65 {
            let table = u32(12 + i * 16 + 8)
            for j in 0..<u16(table + 2) {
                let record = table + 6 + j * 12
                guard u16(record + 6) == 6 else { continue }
                let start = table + u16(table + 4) + u16(record + 10)
                guard start + u16(record + 8) <= b.count else { return nil }
                return String(decoding: b[start..<(start + u16(record + 8))].filter { $0 != 0 }, as: UTF8.self)
            }
        }
        return nil
    }
}

public enum CTFontManagerScope: UInt32, Sendable { case none, process, persistent, session }

/// True if the page knows the font already, as it does those in the app's bundles.
public func CTFontManagerRegisterFontsForURL(
    _ url: CFURL, _ scope: CTFontManagerScope, _ error: UnsafeMutablePointer<Unmanaged<CFError>?>?
) -> Bool {
    guard let provider = CGDataProvider(url: url), let font = CGFont(provider) else { return false }
    return CTFontManagerRegisterGraphicsFont(font, error)
}
public func CTFontManagerRegisterGraphicsFont(
    _ font: CGFont, _ error: UnsafeMutablePointer<Unmanaged<CFError>?>?
) -> Bool {
    let isKnown = font.postScriptName.map { Host.ask("ownFont", $0 as String) != nil } ?? false
    if !isKnown { Host.warn("Only fonts in the app's bundles can be registered so far") }
    return isKnown
}
public func CTFontManagerRegisterFontURLs(
    _ urls: CFArray, _ scope: CTFontManagerScope, _ enabled: Bool, _ handler: ((CFArray, Bool) -> Bool)?
) {
    for case let url as URL in urls { _ = CTFontManagerRegisterFontsForURL(url as CFURL, scope, nil) }
    _ = handler?([] as CFArray, true)
}
public func CTFontManagerUnregisterFontsForURL(
    _ url: CFURL, _ scope: CTFontManagerScope, _ error: UnsafeMutablePointer<Unmanaged<CFError>?>?
) -> Bool { true }
public func CTFontManagerCopyAvailableFontFamilyNames() -> CFArray { UIFont.familyNames as CFArray }
