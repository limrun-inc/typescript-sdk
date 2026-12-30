public struct Path: Equatable, Sendable {
    public enum Element: Equatable, Sendable {
        case move(to: CGPoint), line(to: CGPoint), quadCurve(to: CGPoint, control: CGPoint), curve(
            to: CGPoint, control1: CGPoint, control2: CGPoint), closeSubpath
    }
    var e: [Element] = []
    public init() {}
    public init(_ f: (inout Path) -> Void) { f(&self) }
    public init(_ r: CGRect) { addRect(r) }
    public init(ellipseIn r: CGRect) { addEllipse(in: r) }
    public init(roundedRect r: CGRect, cornerRadius c: CGFloat, style: RoundedCornerStyle = .continuous) {
        addRoundedRect(in: r, cornerSize: CGSize(width: c, height: c))
    }
    public init(roundedRect r: CGRect, cornerSize c: CGSize, style: RoundedCornerStyle = .continuous) {
        addRoundedRect(in: r, cornerSize: c)
    }
    public var isEmpty: Bool { e.isEmpty }
    public var currentPoint: CGPoint? {
        for x in e.reversed() {
            switch x {
            case .move(let p), .line(let p), .quadCurve(let p, _), .curve(let p, _, _): return p
            case .closeSubpath: continue
            }
        }
        return nil
    }
    public mutating func move(to p: CGPoint) { e.append(.move(to: p)) }
    public mutating func addLine(to p: CGPoint) { e.append(.line(to: p)) }
    public mutating func addLines(_ p: [CGPoint]) {
        if let f = p.first { move(to: f) }
        p.dropFirst().forEach { addLine(to: $0) }
    }
    public mutating func addQuadCurve(to p: CGPoint, control c: CGPoint) { e.append(.quadCurve(to: p, control: c)) }
    public mutating func addCurve(to p: CGPoint, control1 a: CGPoint, control2 b: CGPoint) {
        e.append(.curve(to: p, control1: a, control2: b))
    }
    public mutating func closeSubpath() { e.append(.closeSubpath) }
    public mutating func addPath(_ p: Path, transform t: CGAffineTransform = .identity) { e += p.applying(t).e }
    public mutating func addRect(_ r: CGRect) {
        addLines([
            r.origin, CGPoint(x: r.maxX, y: r.minY), CGPoint(x: r.maxX, y: r.maxY), CGPoint(x: r.minX, y: r.maxY),
        ])
        closeSubpath()
    }
    public mutating func addRects(_ rects: [CGRect], transform: CGAffineTransform = .identity) {
        for rect in rects { addPath(Path(rect), transform: transform) }
    }
    public mutating func addEllipse(in r: CGRect) {
        let k: CGFloat = 0.5523
        let a = r.width / 2
        let b = r.height / 2
        let c = CGPoint(x: r.midX, y: r.midY)
        func p(_ x: CGFloat, _ y: CGFloat) -> CGPoint { CGPoint(x: c.x + x * a, y: c.y + y * b) }
        move(to: p(1, 0))
        addCurve(to: p(0, 1), control1: p(1, k), control2: p(k, 1))
        addCurve(to: p(-1, 0), control1: p(-k, 1), control2: p(-1, k))
        addCurve(to: p(0, -1), control1: p(-1, -k), control2: p(-k, -1))
        addCurve(to: p(1, 0), control1: p(k, -1), control2: p(1, -k))
        closeSubpath()
    }
    public mutating func addRoundedRect(in r: CGRect, cornerSize c: CGSize, style: RoundedCornerStyle = .continuous) {
        corners(r, [c.width, c.width, c.width, c.width])
    }
    /// Corner radii in the order top-left, top-right, bottom-right, bottom-left.
    mutating func corners(_ r: CGRect, _ q: [CGFloat]) {
        let m = min(r.width, r.height) / 2
        let q = q.map { min(max(0, $0), m) }
        let k: CGFloat = 0.4477
        move(to: CGPoint(x: r.minX + q[0], y: r.minY))
        addLine(to: CGPoint(x: r.maxX - q[1], y: r.minY))
        addCurve(
            to: CGPoint(x: r.maxX, y: r.minY + q[1]), control1: CGPoint(x: r.maxX - q[1] * k, y: r.minY),
            control2: CGPoint(x: r.maxX, y: r.minY + q[1] * k))
        addLine(to: CGPoint(x: r.maxX, y: r.maxY - q[2]))
        addCurve(
            to: CGPoint(x: r.maxX - q[2], y: r.maxY), control1: CGPoint(x: r.maxX, y: r.maxY - q[2] * k),
            control2: CGPoint(x: r.maxX - q[2] * k, y: r.maxY))
        addLine(to: CGPoint(x: r.minX + q[3], y: r.maxY))
        addCurve(
            to: CGPoint(x: r.minX, y: r.maxY - q[3]), control1: CGPoint(x: r.minX + q[3] * k, y: r.maxY),
            control2: CGPoint(x: r.minX, y: r.maxY - q[3] * k))
        addLine(to: CGPoint(x: r.minX, y: r.minY + q[0]))
        addCurve(
            to: CGPoint(x: r.minX + q[0], y: r.minY), control1: CGPoint(x: r.minX, y: r.minY + q[0] * k),
            control2: CGPoint(x: r.minX + q[0] * k, y: r.minY))
        closeSubpath()
    }
    public mutating func addArc(
        center c: CGPoint, radius r: CGFloat, startAngle s: Angle, endAngle t: Angle, clockwise: Bool,
        transform: CGAffineTransform = .identity
    ) {
        // SwiftUI's y axis points down, so "clockwise" runs toward smaller angles.
        var d = t.radians - s.radians
        let full = 2 * Double.pi
        if clockwise {
            while d > 0 { d -= full }
            d = max(d, -full)
        } else {
            while d < 0 { d += full }
            d = min(d, full)
        }
        func p(_ a: Double) -> CGPoint { CGPoint(x: c.x + r * cos(a), y: c.y + r * sin(a)).applying(transform) }
        if e.isEmpty || e.last == .closeSubpath { move(to: p(s.radians)) } else { addLine(to: p(s.radians)) }
        let n = max(1, Int((abs(d) / (.pi / 2)).rounded(.up)))
        let step = d / Double(n)
        let k = 4 / 3 * tan(step / 4)
        for i in 0..<n {
            let a = s.radians + Double(i) * step
            let b = a + step
            addCurve(
                to: p(b),
                control1: CGPoint(x: c.x + r * (cos(a) - k * sin(a)), y: c.y + r * (sin(a) + k * cos(a))).applying(
                    transform),
                control2: CGPoint(x: c.x + r * (cos(b) + k * sin(b)), y: c.y + r * (sin(b) - k * cos(b))).applying(
                    transform))
        }
    }
    public mutating func addRelativeArc(center: CGPoint, radius: CGFloat, startAngle: Angle, delta: Angle) {
        addArc(
            center: center, radius: radius, startAngle: startAngle, endAngle: startAngle + delta,
            clockwise: delta.radians < 0)
    }
    public mutating func addArc(tangent1End a: CGPoint, tangent2End b: CGPoint, radius r: CGFloat) {
        guard let p = currentPoint else { return }
        let u = (p.x - a.x, p.y - a.y)
        let v = (b.x - a.x, b.y - a.y)
        let lu = hypot(u.0, u.1)
        let lv = hypot(v.0, v.1)
        guard lu > 0, lv > 0 else { return addLine(to: a) }
        let half = acos(Double(((u.0 * v.0 + u.1 * v.1) / (lu * lv)).clamp(-1, 1))) / 2
        let t = r / CGFloat(tan(half))
        addLine(to: CGPoint(x: a.x + u.0 / lu * t, y: a.y + u.1 / lu * t))
        addQuadCurve(to: CGPoint(x: a.x + v.0 / lv * t, y: a.y + v.1 / lv * t), control: a)
    }
    public func applying(_ t: CGAffineTransform) -> Path {
        var p = Path()
        p.e = e.map {
            switch $0 {
            case .move(let a): .move(to: a.applying(t))
            case .line(let a): .line(to: a.applying(t))
            case .quadCurve(let a, let c): .quadCurve(to: a.applying(t), control: c.applying(t))
            case .curve(let a, let c, let d):
                .curve(to: a.applying(t), control1: c.applying(t), control2: d.applying(t))
            case .closeSubpath: .closeSubpath
            }
        }
        return p
    }
    public func trimmedPath(from start: CGFloat, to end: CGFloat) -> Path {
        var part = Path()
        for contour in outline.flattened().trimmed(from: start.clamp(0, 1), to: end.clamp(0, 1)) {
            part.addLines(contour.points)
            if contour.isClosed { part.closeSubpath() }
        }
        return part
    }
    public func offsetBy(dx: CGFloat, dy: CGFloat) -> Path { applying(.init(translationX: dx, y: dy)) }
    public var boundingRect: CGRect {
        var a = CGPoint(x: CGFloat.infinity, y: .infinity)
        var b = CGPoint(x: -CGFloat.infinity, y: -.infinity)
        func add(_ p: CGPoint) {
            a.x = min(a.x, p.x)
            a.y = min(a.y, p.y)
            b.x = max(b.x, p.x)
            b.y = max(b.y, p.y)
        }
        for x in e {
            switch x {
            case .move(let p), .line(let p): add(p)
            case .quadCurve(let p, let c):
                add(p)
                add(c)
            case .curve(let p, let c, let d):
                add(p)
                add(c)
                add(d)
            case .closeSubpath: break
            }
        }
        return a.x.isFinite ? CGRect(x: a.x, y: a.y, width: b.x - a.x, height: b.y - a.y) : .zero
    }
    public func forEach(_ f: (Element) -> Void) { e.forEach(f) }
    public func contains(_ p: CGPoint, eoFill: Bool = false) -> Bool { boundingRect.contains(p) }
}

extension Path: Shape { public func path(in r: CGRect) -> Path { self } }
