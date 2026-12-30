/// The points of a line or an area as one value that can move to others.
struct ChartPoints: VectorArithmetic {
    /// x, the start of y and its end for each point.
    var numbers: [Double]
    static var zero: Self { Self(numbers: []) }
    private static func each(_ a: Self, _ b: Self, _ change: (Double, Double) -> Double) -> Self {
        // A line that got more points shows them at once.
        guard a.numbers.count == b.numbers.count else { return a.numbers.isEmpty ? b : a }
        return Self(numbers: zip(a.numbers, b.numbers).map(change))
    }
    static func + (a: Self, b: Self) -> Self { each(a, b, +) }
    static func - (a: Self, b: Self) -> Self { b.numbers.isEmpty ? a : each(a, b, -) }
    mutating func scale(by r: Double) { for i in numbers.indices { numbers[i] *= r } }
    var magnitudeSquared: Double { numbers.reduce(0) { $0 + $1 * $1 } }
}

/// A line through points, or the area between its two sides. Points are parts of the plot.
struct ChartLine: Shape {
    var points: ChartPoints
    let isArea: Bool, method: InterpolationMethod
    var animatableData: ChartPoints {
        get { points }
        set { points = newValue }
    }

    func path(in rect: CGRect) -> Path {
        let count = points.numbers.count / 3
        func side(_ index: Int) -> [CGPoint] {
            (0..<count).map {
                CGPoint(
                    x: rect.minX + CGFloat(points.numbers[$0 * 3]) * rect.width,
                    y: rect.minY + CGFloat(points.numbers[$0 * 3 + index]) * rect.height)
            }
        }
        guard count > 0 else { return Path() }
        return Path { path in
            let line = side(2)
            path.move(to: line[0])
            follow(line, &path)
            guard isArea else { return }
            let back = Array(side(1).reversed())
            path.addLine(to: back[0])
            follow(back, &path)
            path.closeSubpath()
        }
    }

    private func follow(_ p: [CGPoint], _ path: inout Path) {
        guard p.count > 1 else { return }
        func slope(_ a: CGPoint, _ b: CGPoint) -> CGFloat { a.x == b.x ? 0 : (b.y - a.y) / (b.x - a.x) }
        for i in 0..<(p.count - 1) {
            let (a, b) = (p[i], p[i + 1])
            let before = i > 0 ? p[i - 1] : a
            let after = i + 2 < p.count ? p[i + 2] : b
            switch method.kind {
            case .linear: path.addLine(to: b)
            case .step(let part):
                let x = a.x + (b.x - a.x) * (b.x < a.x ? 1 - part : part)
                path.addLine(to: CGPoint(x: x, y: a.y))
                path.addLine(to: CGPoint(x: x, y: b.y))
                path.addLine(to: b)
            case .cardinal(let tension):
                let pull = (1 - tension) / 6
                path.addCurve(
                    to: b, control1: CGPoint(x: a.x + (b.x - before.x) * pull, y: a.y + (b.y - before.y) * pull),
                    control2: CGPoint(x: b.x - (after.x - a.x) * pull, y: b.y - (after.y - a.y) * pull))
            case .catmullRom(let alpha):
                // https://en.wikipedia.org/wiki/Centripetal_Catmull–Rom_spline, as a cubic curve.
                func distance(_ a: CGPoint, _ b: CGPoint) -> CGFloat { pow(hypot(b.x - a.x, b.y - a.y), alpha) }
                let (d1, d2, d3) = (distance(before, a), distance(a, b), distance(b, after))
                func control(_ far: CGFloat, _ from: CGPoint, _ point: CGPoint, _ other: CGPoint) -> CGPoint {
                    guard far > 1e-4, d2 > 1e-4 else { return point }
                    let own = 2 * far * far + 3 * far * d2 + d2 * d2
                    let all = 3 * far * (far + d2)
                    return CGPoint(
                        x: (far * far * other.x - d2 * d2 * from.x + own * point.x) / all,
                        y: (far * far * other.y - d2 * d2 * from.y + own * point.y) / all)
                }
                path.addCurve(to: b, control1: control(d1, before, a, b), control2: control(d3, after, b, a))
            case .monotone:
                // The slope at a point never makes the curve leave the range of the points next to it (Fritsch–Carlson).
                func tangent(_ i: Int) -> CGFloat {
                    if i == 0 || i == p.count - 1 {
                        let (a, b) = i == 0 ? (p[0], p[1]) : (p[i - 1], p[i])
                        let next = p.count > 2 ? tangent(i == 0 ? 1 : i - 1) : slope(a, b)
                        return (3 * slope(a, b) - next) / 2
                    }
                    let (left, right) = (slope(p[i - 1], p[i]), slope(p[i], p[i + 1]))
                    guard left * right > 0 else { return 0 }
                    let (h0, h1) = (p[i].x - p[i - 1].x, p[i + 1].x - p[i].x)
                    let middle = (left * h1 + right * h0) / (h0 + h1)
                    let least = min(abs(left), abs(right), abs(middle) / 2)
                    return (left > 0 ? 2 : -2) * least
                }
                let third = (b.x - a.x) / 3
                path.addCurve(
                    to: b, control1: CGPoint(x: a.x + third, y: a.y + third * tangent(i)),
                    control2: CGPoint(x: b.x - third, y: b.y - third * tangent(i + 1)))
            }
        }
    }
}

/// A slice of a pie or ring.
struct ChartSector: Shape {
    var from: Double, to: Double
    let inner: MarkDimension, outer: MarkDimension, inset: CGFloat, corner: CGFloat
    var animatableData: AnimatablePair<Double, Double> {
        get { AnimatablePair(from, to) }
        set { (from, to) = (newValue.first, newValue.second) }
    }
    func path(in rect: CGRect) -> Path {
        let room = min(rect.width, rect.height) / 2
        let center = CGPoint(x: rect.midX, y: rect.midY)
        let outside = outer.size(in: room, automatic: room)
        let inside = inner.size(in: room, automatic: 0)
        guard to > from, outside > 0 else { return Path() }
        // Straight gaps: the inset is a distance, so it takes a larger angle further in.
        func side(_ radius: CGFloat, _ part: Double, _ sign: CGFloat) -> CGFloat {
            let turn = CGFloat(part) * 2 * .pi - .pi / 2
            return radius > inset ? turn + sign * asin(min(1, inset / radius)) : turn
        }
        let isWhole = to - from > 0.9999
        let gap: CGFloat = isWhole ? 0 : 1
        let (a, b) = (side(outside, from, gap), side(outside, to, -gap))
        guard b > a else { return Path() }
        return Path { path in
            path.addArc(
                center: center, radius: outside, startAngle: .radians(Double(a)), endAngle: .radians(Double(b)),
                clockwise: false)
            if inside > 0 {
                let (c, d) = (side(inside, from, gap), side(inside, to, -gap))
                path.addArc(
                    center: center, radius: inside, startAngle: .radians(Double(max(c, d))),
                    endAngle: .radians(Double(min(c, d))), clockwise: true)
            } else {
                let middle = CGFloat(from + to) * .pi - .pi / 2
                let far = inset / max(0.05, sin(CGFloat(to - from) * .pi))
                path.addLine(
                    to: isWhole ? center : CGPoint(x: center.x + cos(middle) * far, y: center.y + sin(middle) * far))
            }
            path.closeSubpath()
        }
    }
}
