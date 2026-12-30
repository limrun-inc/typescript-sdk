/// The shape of a font, as shares of its size. Specs/Platform/CoreText.md has the measurements.
struct FontMetrics: Equatable {
    var name: String, family: String, fullName: String
    var ascent = 0.0, descent = 0.0, leading = 0.0, capHeight = 0.0, xHeight = 0.0
    /// 1 is italic, 2 bold, and 1024 gives every letter the same width.
    var traits: UInt32 = 0
    /// `UIFont` makes these larger than `CTFont` does.
    var extra = 0.0

    /// How heavy it is on the scale of `UIFont.Weight`, which only the app's own fonts say.
    var weight = 0.0
    var isOwn = false

    /// Every font of iOS and of the app, by its name in small letters.
    nonisolated(unsafe) private static let all: [String: FontMetrics] = {
        var all: [String: FontMetrics] = [:]
        for line in (Host.ask("systemFonts") ?? "").split(separator: "\n") where !line.hasPrefix("#") {
            let parts = line.split(separator: "\t", omittingEmptySubsequences: false).map(String.init)
            guard parts.count >= 9 else { continue }
            let numbers = parts[3...7].map { (Double($0) ?? 0) / 1000 }
            var font = FontMetrics(
                name: parts[0], family: parts[1], fullName: parts[2], ascent: numbers[0], descent: numbers[1],
                leading: numbers[2], capHeight: numbers[3], xHeight: numbers[4], traits: UInt32(parts[8]) ?? 0)
            if font.family == "Helvetica" {
                font.extra = 0.15
                font.ascent -= 0.15
            }
            if parts.count > 9 {
                font.weight = Double(parts[9]) ?? 0
                font.isOwn = true
            }
            all[font.name.lowercased()] = font
        }
        return all
    }()
    /// The answers of `named`, because texts ask for them all the time.
    nonisolated(unsafe) private static var asked: [String: FontMetrics?] = [:]
    /// How far a font's letters reach up and down, as shares of its size. Without a name it is the system's.
    static func reach(_ name: String?) -> (ascent: CGFloat, descent: CGFloat) {
        guard let name else { return (FontFace.ascent, FontFace.descent) }
        if asked[name] == nil { asked[name] = .some(named(name)) }
        guard let found = asked[name] ?? nil else { return (FontFace.ascent, FontFace.descent) }
        return (found.ascent + found.extra, found.descent)
    }
    static var families: [String] { Set(all.values.map(\.family)).sorted() }
    static func names(in family: String) -> [String] { all.values.filter { $0.family == family }.map(\.name).sorted() }

    /// The font with a PostScript name, a family's name or a full name.
    static func named(_ name: String) -> FontMetrics? {
        let name = name.lowercased()
        if let known = all[name] { return known }
        let family = all.values.filter { $0.family.lowercased() == name }.sorted {
            (abs($0.weight), $0.traits, $0.name.count) < (abs($1.weight), $1.traits, $1.name.count)
        }
        return family.first ?? all.values.first { $0.fullName.lowercased() == name }
    }

    private struct Wish: Hashable { let name: String, weight: Font.Weight?, isItalic: Bool }
    nonisolated(unsafe) private static var choices: [Wish: FontMetrics?] = [:]
    /// Which of the app's own fonts shows for a name, or nil if the app has none of that name. Specs/Text/OwnFonts.md has
    /// the rule.
    static func own(_ name: String, weight: Font.Weight?, isItalic: Bool) -> FontMetrics? {
        let wish = Wish(name: name, weight: weight, isItalic: isItalic)
        if let known = choices[wish] { return known }
        let choice = choose(wish)
        choices[wish] = .some(choice)
        return choice
    }
    private static func choose(_ wish: Wish) -> FontMetrics? {
        guard let named = named(wish.name), named.isOwn else { return nil }
        let isItalic = wish.isItalic || named.traits & 1 == 1
        if wish.weight == nil, isItalic == (named.traits & 1 == 1) { return named }
        let wanted = wish.weight.map { UIFont.Weight(number: $0.v).rawValue } ?? named.weight
        let family = all.values.filter { $0.isOwn && $0.family == named.family }
        let slanted = family.filter { ($0.traits & 1 == 1) == isItalic }
        // Of two that are as close, the heavier one.
        return (slanted.isEmpty ? family : slanted).min {
            (abs($0.weight - wanted), -$0.weight, $0.name) < (abs($1.weight - wanted), -$1.weight, $1.name)
        }
    }

    /// Small letters get a little lower between 17 and 28 pt.
    private static func smallHeight(_ size: CGFloat) -> CGFloat {
        let steps: [(CGFloat, CGFloat)] = [(17, 0.52637), (19, 0.5249), (24, 0.51123), (28, 0.50781)]
        guard let next = steps.firstIndex(where: { size <= $0.0 }) else { return 0.50781 }
        guard next > 0 else { return 0.52637 }
        let (a, b) = (steps[next - 1], steps[next])
        return a.1 + (b.1 - a.1) * (size - a.0) / (b.0 - a.0)
    }

    static func system(_ face: FontFace) -> FontMetrics {
        let weights = [
            (150, "Ultralight"), (250, "Thin"), (350, "Light"), (450, "Regular"), (550, "Medium"), (650, "Semibold"),
            (750, "Bold"), (850, "Heavy"), (Int.max, "Black"),
        ]
        let weight = weights.first { face.weight < $0.0 }!.1
        let isMono = face.family == .monospaced
        let family = isMono ? ".AppleSystemUIFontMonospaced" : ".AppleSystemUIFont"
        let traits = UInt32((face.isItalic ? 1 : 0) | (face.weight >= 600 ? 2 : 0) | (isMono ? 1024 : 0))
        return FontMetrics(
            name: (isMono ? family : ".SFUI") + "-\(weight)\(face.isItalic ? "Italic" : "")", family: family,
            fullName: "System Font \(weight)\(face.isItalic ? " Italic" : "")", ascent: 0.95215, descent: 0.24121,
            capHeight: 0.70459, xHeight: smallHeight(face.size), traits: traits)
    }
}
