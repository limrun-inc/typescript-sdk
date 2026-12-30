import Foundation
import Graphics

/// Surfaces that show what lies behind them.
package enum Material: Equatable, Sendable {
    /// Blurs the background and lightens or darkens it, like the system's bar and sheet materials.
    case frosted(Frost)
    case glass(Glass)
}

/// A blurred background with other brightnesses, as Specs/Materials/Material.md describes.
package struct Frost: Equatable, Sendable {
    package var blur: CGFloat
    /// How much more vivid the background gets before its brightness changes, and how much of its color is left after.
    package var saturation: Double, chroma: Double
    /// The brightness as a polynomial of the one behind, from the constant up.
    package var tone: [Double]

    /// With the brightness that black, white and three evenly spaced grays between them turn into.
    package init(blur: CGFloat, levels: [Double], chroma: Double, saturation: Double = 1) {
        (self.blur, self.saturation, self.chroma) = (blur, saturation, chroma)
        tone = [0, 0, 0, 0, 0]
        for (i, level) in levels.enumerated() {
            var term = [level, 0, 0, 0, 0]
            for j in 0..<5 where j != i {
                let (own, root) = (Double(i) / 4, Double(j) / 4)
                for k in (0..<5).reversed() {
                    term[k] = ((k > 0 ? term[k - 1] : 0) - term[k] * root) / (own - root)
                }
            }
            for k in 0..<5 { tone[k] += term[k] }
        }
    }
    /// A share of it, and the blurred background for the rest.
    package func faded(_ share: Double) -> Frost {
        var plain = self
        (plain.saturation, plain.chroma, plain.tone) = (1, 1, [0, 1, 0, 0, 0])
        return plain.blended(to: self, share)
    }
    func blended(to end: Frost, _ t: Double) -> Frost {
        var new = end
        new.blur = max(0, blur.blended(to: end.blur, t))
        new.saturation = saturation.blended(to: end.saturation, t)
        new.chroma = chroma.blended(to: end.chroma, t)
        new.tone = zip(tone, end.tone).map { $0.blended(to: $1, t) }
        return new
    }
}

/// Liquid Glass: a lens that bends what lies behind its rim and catches light along its edge.
/// Specs/Materials/LiquidGlass.md has the measurements.
package struct Glass: Equatable, Sendable {
    package var tint: RGBA
    /// How strongly the background is blurred and how vivid it gets.
    package var blur: CGFloat = 4, saturation = 1.4
    /// The width of the bent rim, and how far it moves what lies behind it, in points. This is for glass that is at
    /// least 64 points wide and high. The renderer makes both smaller for smaller glass.
    package var rim: CGFloat = 11.3, bend: CGFloat = 82
    /// How much brighter everything behind it gets, and how much darker the tint is over black.
    package var lift = 0.0, shade = 0.0
    /// The brightness of the light along the edge.
    package var highlight = 0.5
    /// Other shapes that flow into this one: frames in the layer's coordinates with their corner radii.
    package var merged: [Drop] = [], spacing: CGFloat = 0
    package struct Drop: Equatable, Sendable {
        package var frame: CGRect, corners: Corners
        package init(frame: CGRect, corners: Corners) {
            self.frame = frame
            self.corners = corners
        }
    }
    package init(tint: RGBA) { self.tint = tint }

    /// Where the layer and all that flows into it can be, for a layer of a size.
    func extent(_ box: CGRect) -> CGRect {
        merged.isEmpty ? box : merged.reduce(box) { $0.union($1.frame) }.insetBy(dx: -spacing, dy: -spacing)
    }
}

extension Material: Blendable {
    package func blended(to end: Material, _ t: Double) -> Material {
        switch (self, end) {
        case (.frosted(let a), .frosted(let b)):
            return .frosted(a.blended(to: b, t))
        case (.glass(let a), .glass(var b)):
            b.tint = a.tint.blended(to: b.tint, t)
            b.blur = max(0, a.blur.blended(to: b.blur, t))
            b.saturation = a.saturation.blended(to: b.saturation, t)
            b.rim = max(0, a.rim.blended(to: b.rim, t))
            b.bend = a.bend.blended(to: b.bend, t)
            b.lift = a.lift.blended(to: b.lift, t)
            b.shade = a.shade.blended(to: b.shade, t)
            b.highlight = a.highlight.blended(to: b.highlight, t)
            if a.merged.count == b.merged.count {
                b.merged = zip(a.merged, b.merged).map {
                    .init(frame: $0.frame.blended(to: $1.frame, t), corners: $1.corners)
                }
            }
            return .glass(b)
        default: return end
        }
    }
}
