import Foundation

/// Everything that decides which glyphs a text gets.
package struct FontFace: Hashable, Sendable {
    package enum Family: Hashable, Sendable { case system, serif, rounded, monospaced, named(String) }
    package var size: CGFloat, family = Family.system
    package var weight = 400 { didSet { isExact = false } }
    /// Whether a named font stays the one that was named. With a weight it is another one of its family.
    package var isExact = false
    package var isItalic = false, hasSmallCaps = false
    /// Gives every digit the same width, so that numbers do not move when they change.
    package var hasEvenDigits = false
    /// In percent.
    package var width = 100
    package var tracking: CGFloat = 0
    package init(size: CGFloat, weight: Int = 400, family: Family = .system) {
        self.size = size
        self.weight = weight
        self.family = family
    }
    package static func exactly(_ name: String, size: CGFloat) -> FontFace {
        var face = FontFace(size: size, family: .named(name))
        face.isExact = true
        return face
    }

    /// How far a line reaches above and below its baseline, as a share of the size. These are San Francisco's.
    package static let ascent: CGFloat = 0.9526, descent: CGFloat = 0.2408
    package var ascent: CGFloat { size * Self.ascent }
    package var lineHeight: CGFloat { (size * 1.1934 * 3).rounded(.up) / 3 }

    /// What the page needs to find the font: style, weight, size and family, then what the canvas takes apart.
    package var request: String {
        let name =
            switch family {
            case .system: "system"
            case .serif: "serif"
            case .rounded: "rounded"
            case .monospaced: "monospaced"
            case .named(let n): "=" + n
            }
        return
            "\(isItalic ? "italic" : "normal")|\(isExact ? 0 : weight)|\(size)|\(width)|\(hasSmallCaps ? 1 : 0)|\(tracking)|\(name)"
    }
}
