public struct Circle: InsettableShape {
    var i: CGFloat = 0
    nonisolated public init() {}
    public func path(in r: CGRect) -> Path {
        let d = min(r.width, r.height)
        return Path(ellipseIn: CGRect(x: r.midX - d / 2, y: r.midY - d / 2, width: d, height: d).insetBy(dx: i, dy: i))
    }
    public func inset(by v: CGFloat) -> Circle {
        var s = self
        s.i += v
        return s
    }
    public func sizeThatFits(_ p: ProposedViewSize) -> CGSize {
        let s = p.replacingUnspecifiedDimensions()
        let d = p.width == nil ? s.height : p.height == nil ? s.width : min(s.width, s.height)
        return CGSize(width: d, height: d)
    }
    public var _radii: (CGSize) -> [CGFloat]? {
        { z in abs(z.width - z.height) < 0.6 ? [z.width / 2, z.width / 2, z.width / 2, z.width / 2] : nil }
    }
    public var _inset: CGFloat { i }
}

public struct Ellipse: InsettableShape {
    var i: CGFloat = 0
    nonisolated public init() {}
    public func path(in r: CGRect) -> Path { Path(ellipseIn: r.insetBy(dx: i, dy: i)) }
    public func inset(by v: CGFloat) -> Ellipse {
        var s = self
        s.i += v
        return s
    }
}

public struct Capsule: InsettableShape {
    var i: CGFloat = 0
    nonisolated public init(style: RoundedCornerStyle = .continuous) {}
    public func path(in r: CGRect) -> Path {
        let q = r.insetBy(dx: i, dy: i)
        return Path(roundedRect: q, cornerRadius: min(q.width, q.height) / 2)
    }
    public func inset(by v: CGFloat) -> Capsule {
        var s = self
        s.i += v
        return s
    }
    public var _radii: (CGSize) -> [CGFloat]? {
        { z in
            let c = max(0, min(z.width, z.height) / 2 - i)
            return [c, c, c, c]
        }
    }
    public var _inset: CGFloat { i }
}
