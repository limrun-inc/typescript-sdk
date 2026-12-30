public struct Rectangle: InsettableShape {
    var i: CGFloat = 0
    nonisolated public init() {}
    public func path(in r: CGRect) -> Path { Path(r.insetBy(dx: i, dy: i)) }
    public func inset(by v: CGFloat) -> Rectangle {
        var s = self
        s.i += v
        return s
    }
    public var _radii: (CGSize) -> [CGFloat]? { { _ in [0, 0, 0, 0] } }
    public var _inset: CGFloat { i }
}

public struct RoundedRectangle: InsettableShape {
    let r: CGFloat
    var i: CGFloat = 0
    nonisolated public init(cornerRadius: CGFloat, style: RoundedCornerStyle = .continuous) { r = cornerRadius }
    nonisolated public init(cornerSize: CGSize, style: RoundedCornerStyle = .continuous) { r = cornerSize.width }
    public func path(in q: CGRect) -> Path { Path(roundedRect: q.insetBy(dx: i, dy: i), cornerRadius: max(0, r - i)) }
    public func inset(by v: CGFloat) -> RoundedRectangle {
        var s = self
        s.i += v
        return s
    }
    public var _radii: (CGSize) -> [CGFloat]? {
        { z in
            let c = max(0, min(r, min(z.width, z.height) / 2) - i)
            return [c, c, c, c]
        }
    }
    public var _inset: CGFloat { i }
}

public struct RectangleCornerRadii: Equatable, Sendable {
    public var topLeading, bottomLeading, bottomTrailing, topTrailing: CGFloat
    public init(
        topLeading: CGFloat = 0, bottomLeading: CGFloat = 0, bottomTrailing: CGFloat = 0, topTrailing: CGFloat = 0
    ) {
        self.topLeading = topLeading
        self.bottomLeading = bottomLeading
        self.bottomTrailing = bottomTrailing
        self.topTrailing = topTrailing
    }
}

public struct UnevenRoundedRectangle: InsettableShape {
    let c: RectangleCornerRadii
    var i: CGFloat = 0
    nonisolated public init(cornerRadii: RectangleCornerRadii, style: RoundedCornerStyle = .continuous) {
        c = cornerRadii
    }
    nonisolated public init(
        topLeadingRadius: CGFloat = 0, bottomLeadingRadius: CGFloat = 0, bottomTrailingRadius: CGFloat = 0,
        topTrailingRadius: CGFloat = 0, style: RoundedCornerStyle = .continuous
    ) {
        c = .init(
            topLeading: topLeadingRadius, bottomLeading: bottomLeadingRadius, bottomTrailing: bottomTrailingRadius,
            topTrailing: topTrailingRadius)
    }
    private var q: [CGFloat] {
        [c.topLeading, c.topTrailing, c.bottomTrailing, c.bottomLeading].map { max(0, $0 - i) }
    }
    public func path(in r: CGRect) -> Path {
        var p = Path()
        p.corners(r.insetBy(dx: i, dy: i), q)
        return p
    }
    public func inset(by v: CGFloat) -> Self {
        var s = self
        s.i += v
        return s
    }
    public var _radii: (CGSize) -> [CGFloat]? { { _ in q } }
    public var _inset: CGFloat { i }
}

public struct ContainerRelativeShape: InsettableShape {
    var i: CGFloat = 0
    nonisolated public init() {}
    public func path(in r: CGRect) -> Path { Path(r.insetBy(dx: i, dy: i)) }
    public func inset(by v: CGFloat) -> Self {
        var s = self
        s.i += v
        return s
    }
}
