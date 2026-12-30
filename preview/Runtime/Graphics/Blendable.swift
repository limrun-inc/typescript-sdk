import Foundation

/// A value that has others between it and any value like it, which is what an animation shows.
package protocol Blendable: Equatable {
    /// The value at `t` on the way to `end`. Springs go below 0 and above 1.
    func blended(to end: Self, _ t: Double) -> Self
}

extension Double: Blendable {
    package func blended(to end: Double, _ t: Double) -> Double { self + (end - self) * t }
}

extension CGFloat: Blendable {
    package func blended(to end: CGFloat, _ t: Double) -> CGFloat { self + (end - self) * CGFloat(t) }
}

extension CGPoint: Blendable {
    package func blended(to end: CGPoint, _ t: Double) -> CGPoint {
        CGPoint(x: x.blended(to: end.x, t), y: y.blended(to: end.y, t))
    }
}

extension CGSize: Blendable {
    package func blended(to end: CGSize, _ t: Double) -> CGSize {
        CGSize(width: width.blended(to: end.width, t), height: height.blended(to: end.height, t))
    }
}

extension CGRect: Blendable {
    package func blended(to end: CGRect, _ t: Double) -> CGRect {
        CGRect(origin: origin.blended(to: end.origin, t), size: size.blended(to: end.size, t))
    }
}

extension RGBA: Blendable {
    package func blended(to end: RGBA, _ t: Double) -> RGBA {
        // A clear color has no hue of its own, so fading keeps the other one's.
        if a == 0 { return RGBA(end.r, end.g, end.b, max(0, end.a * t)) }
        if end.a == 0 { return RGBA(r, g, b, max(0, a * (1 - t))) }
        return mix(end, t)
    }
}
