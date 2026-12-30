import Foundation
import Layers

extension Path {
    /// The outline of a line along this path, to fill, to clip with or to draw a line around.
    public func strokedPath(_ style: StrokeStyle) -> Path {
        guard style.lineWidth > 0 else { return Path() }
        var contours = outline.flattened()
        if !style.dash.isEmpty { contours = contours.dashed(style.dash, phase: style.dashPhase) }
        let sides = Sides(style: style)
        var made = Path()
        for contour in contours {
            var p = contour.points.reduce(into: [CGPoint]()) { if $0.last != $1 { $0.append($1) } }
            let isClosed = contour.isClosed && style.dash.isEmpty && p.count > 2
            if isClosed {
                if p.first == p.last { p.removeLast() }
                for loop in [p, p.reversed()] { made.addLoop(sides.side(of: loop, isClosed: true)) }
            } else if p.count > 1 {
                made.addLoop([p, p.reversed()].flatMap { sides.side(of: $0, isClosed: false) + sides.cap(of: $0) })
            } else if let dot = p.first, style.lineCap != .butt {
                let area = CGRect(origin: dot, size: .zero).insetBy(dx: -sides.half, dy: -sides.half)
                if style.lineCap == .round { made.addEllipse(in: area) } else { made.addRect(area) }
            }
        }
        return made
    }
    private mutating func addLoop(_ points: [CGPoint]) {
        addLines(points)
        closeSubpath()
    }
}

/// Walks along points and says where the left edge of the line is.
private struct Sides {
    let style: StrokeStyle
    var half: CGFloat { style.lineWidth / 2 }

    private func way(_ a: CGPoint, _ b: CGPoint) -> CGFloat { atan2(b.y - a.y, b.x - a.x) }
    private func beside(_ p: CGPoint, _ way: CGFloat) -> CGPoint {
        CGPoint(x: p.x + sin(way) * half, y: p.y - cos(way) * half)
    }
    private func arc(_ p: CGPoint, from way: CGFloat, turning turn: CGFloat) -> [CGPoint] {
        let steps = max(1, Int((turn / (2 * acos(max(0, 1 - 0.02 / half)))).rounded(.up)))
        return (0...steps).map { beside(p, way + turn * CGFloat($0) / CGFloat(steps)) }
    }

    func side(of p: [CGPoint], isClosed: Bool) -> [CGPoint] {
        var made: [CGPoint] = []
        for i in p.indices {
            let before = i > 0 ? p[i - 1] : isClosed ? p[p.count - 1] : nil
            let after = i + 1 < p.count ? p[i + 1] : isClosed ? p[0] : nil
            guard let before, let after else {
                made.append(beside(p[i], after.map { way(p[i], $0) } ?? way(before!, p[i])))
                continue
            }
            let (first, last) = (way(before, p[i]), way(p[i], after))
            let turn = (last - first).remainder(dividingBy: 2 * .pi)
            let reach = 1 / max(cos(turn / 2), 1e-6)
            /// Where the two edges meet.
            var tip: CGPoint {
                let middle = beside(p[i], first + turn / 2)
                return CGPoint(x: p[i].x + (middle.x - p[i].x) * reach, y: p[i].y + (middle.y - p[i].y) * reach)
            }
            if abs(turn) < 0.3 {
                made.append(tip)
            } else if turn < 0 {
                // The inside of a corner. Going through the corner itself leaves no gap, however short the parts are.
                made += [beside(p[i], first), p[i], beside(p[i], last)]
            } else if style.lineJoin == .round {
                made += arc(p[i], from: first, turning: turn)
            } else if style.lineJoin == .miter, reach <= style.miterLimit {
                made.append(tip)
            } else {
                made += [beside(p[i], first), beside(p[i], last)]
            }
        }
        return made
    }

    /// From the left edge around the end to the right one.
    func cap(of p: [CGPoint]) -> [CGPoint] {
        let (end, way) = (p[p.count - 1], way(p[p.count - 2], p[p.count - 1]))
        switch style.lineCap {
        case .round: return arc(end, from: way, turning: .pi)
        case .square:
            let far = CGPoint(x: end.x + cos(way) * half, y: end.y + sin(way) * half)
            return [beside(far, way), beside(far, way + .pi)]
        default: return []
        }
    }
}
