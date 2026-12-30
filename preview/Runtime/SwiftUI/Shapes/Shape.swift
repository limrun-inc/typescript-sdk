/// Views belong to the main actor, but shapes may be drawn anywhere.
nonisolated public protocol Shape: Animatable, View, Sendable {
    func path(in rect: CGRect) -> Path
    func sizeThatFits(_ p: ProposedViewSize) -> CGSize
    /// Corner radii when the shape is a plain box, which the browser can animate itself.
    var _radii: (CGSize) -> [CGFloat]? { get }
    var _inset: CGFloat { get }
}

extension Shape {
    public func sizeThatFits(_ p: ProposedViewSize) -> CGSize { p.replacingUnspecifiedDimensions() }
    public var _radii: (CGSize) -> [CGFloat]? { { _ in nil } }
    public var _inset: CGFloat { 0 }
    @MainActor public var body: Never { fatalError() }
    @MainActor public func _build(_ ctx: _BuildContext) -> [LayoutElement] {
        [FillElement(ctx, paint: ForegroundStyle().paint(ctx.env), shape: self)]
    }
}

public protocol InsettableShape: Shape {
    associatedtype InsetShape: InsettableShape
    func inset(by: CGFloat) -> InsetShape
}

public struct AnyShape: Shape {
    let s: any Shape
    public init<S: Shape>(_ s: S) { self.s = s }
    public func path(in r: CGRect) -> Path { s.path(in: r) }
    public func sizeThatFits(_ p: ProposedViewSize) -> CGSize { s.sizeThatFits(p) }
    public var _radii: (CGSize) -> [CGFloat]? { s._radii }
    public var _inset: CGFloat { s._inset }
}

extension Shape where Self == Rectangle { public static var rect: Rectangle { .init() } }

extension Shape where Self == RoundedRectangle {
    public static func rect(cornerRadius: CGFloat, style: RoundedCornerStyle = .continuous) -> Self {
        .init(cornerRadius: cornerRadius)
    }
}

extension Shape where Self == UnevenRoundedRectangle {
    public static func rect(
        topLeadingRadius: CGFloat = 0, bottomLeadingRadius: CGFloat = 0, bottomTrailingRadius: CGFloat = 0,
        topTrailingRadius: CGFloat = 0, style: RoundedCornerStyle = .continuous
    ) -> Self {
        .init(
            topLeadingRadius: topLeadingRadius, bottomLeadingRadius: bottomLeadingRadius,
            bottomTrailingRadius: bottomTrailingRadius, topTrailingRadius: topTrailingRadius)
    }
    public static func rect(cornerRadii: RectangleCornerRadii, style: RoundedCornerStyle = .continuous) -> Self {
        .init(cornerRadii: cornerRadii)
    }
}

extension Shape where Self == Circle { public static var circle: Circle { .init() } }

extension Shape where Self == Capsule {
    public static var capsule: Capsule { .init() }
    public static func capsule(style: RoundedCornerStyle) -> Capsule { .init() }
}

extension Shape where Self == Ellipse { public static var ellipse: Ellipse { .init() } }

extension Shape {
    public func trim(from a: CGFloat = 0, to b: CGFloat = 1) -> TrimmedShape<Self> { .init(s: self, a: a, b: b) }
    public func rotation(_ a: Angle, anchor: UnitPoint = .center) -> some Shape {
        DerivedShape(s: self) { p, r in
            let x = r.minX + r.width * anchor.x
            let y = r.minY + r.height * anchor.y
            return p.applying(
                CGAffineTransform(translationX: -x, y: -y).concatenating(.init(rotationAngle: a.radians)).concatenating(
                    .init(translationX: x, y: y)))
        }
    }
    public func offset(x: CGFloat = 0, y: CGFloat = 0) -> some Shape {
        DerivedShape(s: self) { p, _ in p.offsetBy(dx: x, dy: y) }
    }
    public func transform(_ t: CGAffineTransform) -> some Shape { DerivedShape(s: self) { p, _ in p.applying(t) } }
    public func size(width: CGFloat, height: CGFloat) -> some Shape {
        let s = self
        return DerivedShape(s: self) { _, r in s.path(in: CGRect(x: r.minX, y: r.minY, width: width, height: height)) }
    }
    public func fill<S: ShapeStyle>(_ c: S, style: FillStyle = FillStyle()) -> _ShapeView<Self> {
        .init(shape: self, layers: [.fill(c, style.isEOFilled)])
    }
    public func fill(style: FillStyle = FillStyle()) -> _ShapeView<Self> { fill(ForegroundStyle(), style: style) }
    public func stroke<S: ShapeStyle>(_ c: S, style: StrokeStyle, antialiased: Bool = true) -> _ShapeView<Self> {
        .init(shape: self, layers: [.stroke(c, style, false)])
    }
    public func stroke<S: ShapeStyle>(_ c: S, lineWidth: CGFloat = 1, antialiased: Bool = true) -> _ShapeView<Self> {
        stroke(c, style: StrokeStyle(lineWidth: lineWidth))
    }
    public func stroke(lineWidth: CGFloat = 1) -> _ShapeView<Self> { stroke(ForegroundStyle(), lineWidth: lineWidth) }
    public func stroke(style: StrokeStyle) -> _ShapeView<Self> { stroke(ForegroundStyle(), style: style) }
}

extension InsettableShape {
    public func strokeBorder<S: ShapeStyle>(_ c: S, style: StrokeStyle, antialiased: Bool = true) -> _ShapeView<Self> {
        .init(shape: self, layers: [.stroke(c, style, true)])
    }
    public func strokeBorder<S: ShapeStyle>(_ c: S, lineWidth: CGFloat = 1, antialiased: Bool = true) -> _ShapeView<
        Self
    > { strokeBorder(c, style: StrokeStyle(lineWidth: lineWidth)) }
    public func strokeBorder(lineWidth: CGFloat = 1) -> _ShapeView<Self> {
        strokeBorder(ForegroundStyle(), lineWidth: lineWidth)
    }
    public func strokeBorder(style: StrokeStyle) -> _ShapeView<Self> { strokeBorder(ForegroundStyle(), style: style) }
}
