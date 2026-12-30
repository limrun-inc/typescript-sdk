import Foundation

/// What an area is painted with.
package enum Fill: Equatable, Sendable {
    case color(RGBA)
    case gradient(GradientFill)

    package var solid: RGBA? { if case .color(let c) = self { c } else { nil } }
    package var isClear: Bool {
        switch self {
        case .color(let c): c.a <= 0
        case .gradient(let g): g.stops.allSatisfy { $0.color.a <= 0 }
        }
    }
    package func faded(_ share: Double) -> Fill {
        switch self {
        case .color(let c): return .color(c.faded(share))
        case .gradient(var g):
            g.stops = g.stops.map { .init($0.color.faded(share), $0.at) }
            return .gradient(g)
        }
    }
}

package struct GradientFill: Equatable, Sendable {
    package struct Stop: Equatable, Sendable {
        package var color: RGBA, at: Double
        package init(_ color: RGBA, _ at: Double) {
            self.color = color
            self.at = at
        }
    }
    package enum Kind: Equatable, Sendable {
        /// Between two points in units of the area's size.
        case linear(CGPoint, CGPoint)
        /// Around a point in units of the size, between two radii in points.
        case radial(CGPoint, CGFloat, CGFloat)
        /// Like `radial`, but stretched with the area. Radii are shares of its size.
        case elliptical(CGPoint, CGFloat, CGFloat)
        /// Around a point, between two angles in radians, clockwise from the right.
        case angular(CGPoint, Double, Double)
        /// Colors on an even grid with this many columns.
        case grid(columns: Int)
    }
    package var kind: Kind, stops: [Stop]
    package init(_ kind: Kind, _ stops: [Stop]) {
        self.kind = kind
        self.stops = stops
    }
}

extension Fill: Blendable {
    package func blended(to end: Fill, _ t: Double) -> Fill {
        switch (self, end) {
        case (.color(let a), .color(let b)): return .color(a.blended(to: b, t))
        case (.gradient(let a), .gradient(let b)) where a.stops.count == b.stops.count:
            return .gradient(GradientFill(a.kind.blended(to: b.kind, t), Self.blend(a.stops, b.stops, t)))
        case (.color(let a), .gradient(let b)):
            return .gradient(GradientFill(b.kind, Self.blend(b.stops.map { .init(a, $0.at) }, b.stops, t)))
        case (.gradient(let a), .color(let b)):
            return .gradient(GradientFill(a.kind, Self.blend(a.stops, a.stops.map { .init(b, $0.at) }, t)))
        default: return end
        }
    }
    private static func blend(_ a: [GradientFill.Stop], _ b: [GradientFill.Stop], _ t: Double) -> [GradientFill.Stop] {
        zip(a, b).map { .init($0.color.blended(to: $1.color, t), $0.at.blended(to: $1.at, t)) }
    }
}

extension GradientFill.Kind: Blendable {
    package func blended(to end: Self, _ t: Double) -> Self {
        switch (self, end) {
        case (.linear(let a, let b), .linear(let c, let d)): .linear(a.blended(to: c, t), b.blended(to: d, t))
        case (.radial(let p, let a, let b), .radial(let q, let c, let d)):
            .radial(p.blended(to: q, t), a.blended(to: c, t), b.blended(to: d, t))
        case (.elliptical(let p, let a, let b), .elliptical(let q, let c, let d)):
            .elliptical(p.blended(to: q, t), a.blended(to: c, t), b.blended(to: d, t))
        case (.angular(let p, let a, let b), .angular(let q, let c, let d)):
            .angular(p.blended(to: q, t), a.blended(to: c, t), b.blended(to: d, t))
        default: end
        }
    }
}
