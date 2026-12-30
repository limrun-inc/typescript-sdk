import Foundation

/// Lines and curves, like a `CGPath`.
package struct Outline: Equatable, Sendable {
    package enum Step: Equatable, Sendable {
        case move(CGPoint), line(CGPoint), quad(CGPoint, control: CGPoint)
        case cubic(CGPoint, CGPoint, CGPoint), close
    }
    package var steps: [Step]
    package init(_ steps: [Step] = []) { self.steps = steps }

    package init(_ contours: [Contour]) {
        steps = contours.flatMap { c in
            c.points.enumerated().map { $0 == 0 ? .move($1) : .line($1) } + (c.isClosed ? [.close] : [])
        }
    }

    /// One unbroken run of straight lines.
    package struct Contour: Sendable {
        package var points: [CGPoint], isClosed = false
        var length: CGFloat {
            zip(points, points.dropFirst()).reduce(0) { $0 + hypot($1.1.x - $1.0.x, $1.1.y - $1.0.y) }
        }
    }

    /// Straight lines that stay within a small distance of the curves.
    package func flattened(tolerance: CGFloat = 0.05) -> [Contour] {
        var out: [Contour] = []
        var now = Contour(points: [])
        func finish() {
            if now.points.count > 1 { out.append(now) }
        }
        for step in steps {
            let last = now.points.last ?? .zero
            switch step {
            case .move(let p):
                finish()
                now = Contour(points: [p])
            case .line(let p): now.points.append(p)
            case .quad(let p, let c):
                let bend = hypot(last.x - 2 * c.x + p.x, last.y - 2 * c.y + p.y)
                let count = max(1, Int((bend / (4 * tolerance)).squareRoot().rounded(.up)))
                for i in 1...min(64, count) {
                    let t = CGFloat(i) / CGFloat(min(64, count))
                    let u = 1 - t
                    now.points.append(
                        CGPoint(
                            x: u * u * last.x + 2 * u * t * c.x + t * t * p.x,
                            y: u * u * last.y + 2 * u * t * c.y + t * t * p.y))
                }
            case .cubic(let a, let b, let p):
                let bend = max(
                    hypot(last.x - 2 * a.x + b.x, last.y - 2 * a.y + b.y),
                    hypot(a.x - 2 * b.x + p.x, a.y - 2 * b.y + p.y))
                let count = min(64, max(1, Int((0.75 * bend / tolerance).squareRoot().rounded(.up))))
                for i in 1...count {
                    let t = CGFloat(i) / CGFloat(count)
                    let u = 1 - t
                    let (k0, k1, k2, k3) = (u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t)
                    now.points.append(
                        CGPoint(
                            x: k0 * last.x + k1 * a.x + k2 * b.x + k3 * p.x,
                            y: k0 * last.y + k1 * a.y + k2 * b.y + k3 * p.y))
                }
            case .close:
                if let first = now.points.first, first != last { now.points.append(first) }
                now.isClosed = true
                finish()
                now = Contour(points: now.points.first.map { [$0] } ?? [])
            }
        }
        finish()
        return out
    }
}

extension Outline: Blendable {
    /// Outlines blend when they have the same steps, as one shape at two sizes does.
    package func blended(to end: Outline, _ t: Double) -> Outline {
        guard steps.count == end.steps.count else { return end }
        var out: [Step] = []
        out.reserveCapacity(steps.count)
        for (a, b) in zip(steps, end.steps) {
            switch (a, b) {
            case (.move(let p), .move(let q)): out.append(.move(p.blended(to: q, t)))
            case (.line(let p), .line(let q)): out.append(.line(p.blended(to: q, t)))
            case (.quad(let p, let c), .quad(let q, let d)):
                out.append(.quad(p.blended(to: q, t), control: c.blended(to: d, t)))
            case (.cubic(let p, let c, let e), .cubic(let q, let d, let f)):
                out.append(.cubic(p.blended(to: q, t), c.blended(to: d, t), e.blended(to: f, t)))
            case (.close, .close): out.append(.close)
            default: return end
            }
        }
        return Outline(out)
    }
}

extension [Outline.Contour] {
    /// The part between two shares of the whole length.
    package func trimmed(from start: CGFloat, to end: CGFloat) -> [Outline.Contour] {
        guard start > 0 || end < 1 else { return self }
        let total = reduce(0) { $0 + $1.length }
        return cut([(start * total, end * total)])
    }

    /// Lines and gaps of the given lengths, repeated.
    package func dashed(_ pattern: [CGFloat], phase: CGFloat) -> [Outline.Contour] {
        let pattern = pattern.count % 2 == 0 ? pattern : pattern + pattern
        let period = pattern.reduce(0, +)
        guard period > 0.01 else { return self }
        var out: [Outline.Contour] = []
        for contour in self {
            var ranges: [(CGFloat, CGFloat)] = []
            var at = -(phase.truncatingRemainder(dividingBy: period))
            if at > 0 { at -= period }
            let length = contour.length
            while at < length, ranges.count < 2000 {
                for (i, part) in pattern.enumerated() {
                    if i % 2 == 0, at + part > 0, at < length { ranges.append((at, at + part)) }
                    at += part
                }
            }
            out += [contour].cut(ranges)
        }
        return out
    }

    private func cut(_ ranges: [(CGFloat, CGFloat)]) -> [Outline.Contour] {
        var out: [Outline.Contour] = []
        for (from, to) in ranges where to > from {
            var at: CGFloat = 0
            for contour in self {
                var piece = Outline.Contour(points: [])
                for (a, b) in zip(contour.points, contour.points.dropFirst()) {
                    let length = hypot(b.x - a.x, b.y - a.y)
                    let (start, end) = (Swift.max(from, at), Swift.min(to, at + length))
                    if end > start, length > 0 {
                        let (s, e) = (Double((start - at) / length), Double((end - at) / length))
                        if piece.points.isEmpty { piece.points.append(a.blended(to: b, s)) }
                        piece.points.append(a.blended(to: b, e))
                    }
                    at += length
                }
                if piece.points.count > 1 { out.append(piece) }
            }
        }
        return out
    }
}
