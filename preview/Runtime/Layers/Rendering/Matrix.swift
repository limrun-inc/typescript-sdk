import Foundation
import Graphics

/// Maps points of a plane to another, with perspective.
package struct Matrix: Equatable, Sendable {
    package var a = 1.0, b = 0.0, c = 0.0, d = 1.0, x = 0.0, y = 0.0
    /// How much farther away a point gets per unit.
    package var gx = 0.0, gy = 0.0
    package init(
        a: Double = 1, b: Double = 0, c: Double = 0, d: Double = 1, x: Double = 0, y: Double = 0, gx: Double = 0,
        gy: Double = 0
    ) {
        (self.a, self.b, self.c, self.d) = (a, b, c, d)
        (self.x, self.y, self.gx, self.gy) = (x, y, gx, gy)
    }

    package static func scale(_ s: Double) -> Matrix { Matrix(a: s, d: s) }
    package static func move(_ x: CGFloat, _ y: CGFloat) -> Matrix { Matrix(x: Double(x), y: Double(y)) }

    /// Applies `m` first and then this.
    package func after(_ m: Matrix) -> Matrix {
        let w = gx * m.x + gy * m.y + 1
        return Matrix(
            a: (a * m.a + c * m.b + x * m.gx) / w, b: (b * m.a + d * m.b + y * m.gx) / w,
            c: (a * m.c + c * m.d + x * m.gy) / w, d: (b * m.c + d * m.d + y * m.gy) / w,
            x: (a * m.x + c * m.y + x) / w, y: (b * m.x + d * m.y + y) / w,
            gx: (gx * m.a + gy * m.b + m.gx) / w, gy: (gx * m.c + gy * m.d + m.gy) / w)
    }
    package func callAsFunction(_ p: CGPoint) -> CGPoint {
        let w = gx * Double(p.x) + gy * Double(p.y) + 1
        return CGPoint(
            x: (a * Double(p.x) + c * Double(p.y) + x) / w, y: (b * Double(p.x) + d * Double(p.y) + y) / w)
    }
    /// More than any screen shows.
    package static let everywhere = CGRect(x: -1e6, y: -1e6, width: 2e6, height: 2e6)
    /// The smallest upright rectangle around a mapped one.
    package func callAsFunction(_ r: CGRect) -> CGRect {
        if isPlain {
            return CGRect(
                x: a * Double(r.minX) + x, y: d * Double(r.minY) + y, width: a * Double(r.width),
                height: d * Double(r.height))
        }
        let corners = [
            r.origin, CGPoint(x: r.maxX, y: r.minY), CGPoint(x: r.minX, y: r.maxY), CGPoint(x: r.maxX, y: r.maxY),
        ]
        // What reaches behind the viewer has no corners there, and can show anywhere.
        guard corners.allSatisfy({ gx * Double($0.x) + gy * Double($0.y) + 1 > 1e-3 }) else { return Self.everywhere }
        let p = corners.map { self($0) }
        let (x, y) = (p.map(\.x), p.map(\.y))
        return CGRect(x: x.min()!, y: y.min()!, width: x.max()! - x.min()!, height: y.max()! - y.min()!)
    }
    package var inverse: Matrix? {
        // The cofactors of the 3 × 3 matrix [a c x; b d y; gx gy 1].
        let (i, j, k) = (d - y * gy, y * gx - b, b * gy - d * gx)
        let determinant = a * i + c * j + x * k
        let last = a * d - c * b
        guard abs(determinant) > 1e-12, abs(last) > 1e-12 else { return nil }
        return Matrix(
            a: i / last, b: j / last, c: (x * gy - c) / last, d: (a - x * gx) / last, x: (c * y - x * d) / last,
            y: (x * b - a * y) / last, gx: k / last, gy: (c * gx - a * gy) / last)
    }
    package func blended(to end: Matrix, _ t: Double) -> Matrix {
        Matrix(
            a: a.blended(to: end.a, t), b: b.blended(to: end.b, t), c: c.blended(to: end.c, t),
            d: d.blended(to: end.d, t), x: x.blended(to: end.x, t), y: y.blended(to: end.y, t),
            gx: gx.blended(to: end.gx, t), gy: gy.blended(to: end.gy, t))
    }
    /// How much larger things get.
    package var size: Double { abs(a * d - b * c).squareRoot() }
    /// Whether upright text stays upright and even.
    package var isPlain: Bool { b == 0 && c == 0 && gx == 0 && gy == 0 && abs(a - d) < 1e-9 && a > 0 }
}

extension LayerProperties {
    /// From the layer's coordinates to those of the layer around it.
    package var matrix: Matrix {
        let t = transform
        if t == .identity { return .move(frame.minX, frame.minY) }
        let (w, h) = (frame.width, frame.height)
        let (ax, ay) = (t.anchor.x * w, t.anchor.y * h)
        var m = Matrix.move(-ax, -ay).after(t.matrix)
        m = Matrix(a: Double(t.scale.width), d: Double(t.scale.height)).after(m)
        if t.angle != 0 {
            let n = max(1e-9, (t.axis.x * t.axis.x + t.axis.y * t.axis.y + t.axis.z * t.axis.z).squareRoot())
            let (x, y, z) = (t.axis.x / n, t.axis.y / n, t.axis.z / n)
            let (s, k) = (sin(t.angle), cos(t.angle))
            let u = 1 - k
            let far = Double(max(w, h, 1)) / max(0.05, t.perspective)
            let bends = t.perspective > 0
            m = Matrix(
                a: k + x * x * u, b: y * x * u + z * s, c: x * y * u - z * s, d: k + y * y * u, x: 0, y: 0,
                gx: bends ? -(z * x * u - y * s) / far : 0, gy: bends ? -(z * y * u + x * s) / far : 0
            ).after(m)
        }
        return Matrix.move(
            frame.minX + ax + t.move.width + t.shift.width * w, frame.minY + ay + t.move.height + t.shift.height * h
        ).after(m)
    }
}
