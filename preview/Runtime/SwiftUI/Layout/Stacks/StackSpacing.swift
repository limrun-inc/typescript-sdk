extension HorizontalAlignment { var builtin: Bool { self == .leading || self == .center || self == .trailing } }

extension VerticalAlignment { var isBaseline: Bool { self == .firstTextBaseline || self == .lastTextBaseline } }

/// Default vertical spacing, specified in Specs/Layout/StackSpacing.md.
enum EdgeKind {
    /// The size of a text, and how much its lines are apart beyond its letters' height.
    case box, text(CGFloat, leading: CGFloat), symbol
    private static func third(_ gap: CGFloat) -> CGFloat { (gap * 3 - 0.001).rounded(.up) / 3 }
    static func gap(_ a: EdgeKind, _ b: EdgeKind) -> CGFloat {
        switch (a, b) {
        case (.text, .text(_, let leading)): third(leading)
        case (.symbol, .symbol), (.symbol, .text), (.text, .symbol): 0
        case (.text(let size, _), .box): third(size * 0.607 + 0.22)
        case (.box, .text(let size, _)): third(size * 0.359 + 0.24)
        default: 8
        }
    }
}

public struct ViewSpacing: Sendable {
    public static let zero = Self()
    public init() {}
    public mutating func formUnion(_ other: ViewSpacing, edges: Edge.Set = .all) {}
    public func union(_ other: ViewSpacing, edges: Edge.Set = .all) -> ViewSpacing { self }
    public func distance(to n: ViewSpacing, along a: Axis) -> CGFloat { 8 }
}
