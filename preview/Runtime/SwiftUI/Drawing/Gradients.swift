public struct Gradient: Hashable, ShapeStyle {
    public struct Stop: Hashable, Sendable {
        public var color: Color, location: CGFloat
        public init(color: Color, location: CGFloat) {
            self.color = color
            self.location = location
        }
    }
    public enum ColorSpace: Sendable, Hashable { case device, perceptual }
    public var stops: [Stop]
    public init(stops: [Stop]) { self.stops = stops }
    public init(colors: [Color]) {
        stops = colors.enumerated().map {
            Stop(color: $1, location: colors.count < 2 ? 0 : CGFloat($0) / CGFloat(colors.count - 1))
        }
    }
    func stops(_ e: EnvironmentValues) -> [GradientFill.Stop] {
        // Fading to clear keeps the neighbour's hue instead of passing through black.
        let c = stops.map { $0.color.rgba(e) }
        return stops.enumerated().map { i, s in
            var x = c[i]
            if x.a == 0, let n = (i > 0 && c[i - 1].a > 0 ? c[i - 1] : i + 1 < c.count ? c[i + 1] : nil) {
                x = RGBA(n.r, n.g, n.b, 0)
            }
            return .init(x, Double(s.location))
        }
    }
    func paint(_ kind: GradientFill.Kind, _ e: EnvironmentValues) -> _Paint {
        .init(p: .gradient(GradientFill(kind, stops(e))))
    }
    public func _paint(_ e: EnvironmentValues) -> _Paint {
        paint(.linear(CGPoint(x: 0.5, y: 0), CGPoint(x: 0.5, y: 1)), e)
    }
}

public struct AnyGradient: ShapeStyle {
    let c: Color
    public func _paint(_ e: EnvironmentValues) -> _Paint {
        // Specs/Drawing/ColorGradient.md has the measurements.
        let base = c.rgba(e)
        let isBright = base.lightness > 0.77
        let (top, bottom) = isBright ? (base, base.lighter(by: -0.058)) : (base.lighter(by: 0.09), base)
        return .init(
            p: .gradient(
                GradientFill(
                    .linear(CGPoint(x: 0.5, y: 0), CGPoint(x: 0.5, y: 1)),
                    [.init(top, 0), .init(top.mix(bottom, isBright ? 0.3 : 0.7), 0.5), .init(bottom, 1)])))
    }
}

public struct LinearGradient: ShapeStyle {
    let g: Gradient, a: UnitPoint, b: UnitPoint
    public init(gradient: Gradient, startPoint: UnitPoint, endPoint: UnitPoint) {
        g = gradient
        a = startPoint
        b = endPoint
    }
    public init(colors: [Color], startPoint: UnitPoint, endPoint: UnitPoint) {
        self.init(gradient: Gradient(colors: colors), startPoint: startPoint, endPoint: endPoint)
    }
    public init(stops: [Gradient.Stop], startPoint: UnitPoint, endPoint: UnitPoint) {
        self.init(gradient: Gradient(stops: stops), startPoint: startPoint, endPoint: endPoint)
    }
    public func _paint(_ e: EnvironmentValues) -> _Paint {
        g.paint(.linear(a.point, b.point), e)
    }
}

public struct RadialGradient: ShapeStyle {
    let g: Gradient, c: UnitPoint, r0: CGFloat, r1: CGFloat
    public init(gradient: Gradient, center: UnitPoint, startRadius: CGFloat, endRadius: CGFloat) {
        g = gradient
        c = center
        r0 = startRadius
        r1 = endRadius
    }
    public init(colors: [Color], center: UnitPoint, startRadius: CGFloat, endRadius: CGFloat) {
        self.init(gradient: Gradient(colors: colors), center: center, startRadius: startRadius, endRadius: endRadius)
    }
    public init(stops: [Gradient.Stop], center: UnitPoint, startRadius: CGFloat, endRadius: CGFloat) {
        self.init(gradient: Gradient(stops: stops), center: center, startRadius: startRadius, endRadius: endRadius)
    }
    public func _paint(_ e: EnvironmentValues) -> _Paint {
        g.paint(.radial(c.point, r0, r1), e)
    }
}

public struct EllipticalGradient: ShapeStyle {
    let g: Gradient, c: UnitPoint, r0: CGFloat, r1: CGFloat
    public init(
        colors: [Color], center: UnitPoint = .center, startRadiusFraction: CGFloat = 0, endRadiusFraction: CGFloat = 0.5
    ) {
        self.init(
            gradient: Gradient(colors: colors), center: center, startRadiusFraction: startRadiusFraction,
            endRadiusFraction: endRadiusFraction)
    }
    public init(
        gradient: Gradient, center: UnitPoint = .center, startRadiusFraction: CGFloat = 0,
        endRadiusFraction: CGFloat = 0.5
    ) {
        g = gradient
        c = center
        r0 = startRadiusFraction
        r1 = endRadiusFraction
    }
    public func _paint(_ e: EnvironmentValues) -> _Paint {
        g.paint(.elliptical(c.point, r0, r1), e)
    }
}

public struct AngularGradient: ShapeStyle {
    let g: Gradient, c: UnitPoint, s: Angle, t: Angle
    public init(gradient: Gradient, center: UnitPoint, startAngle: Angle, endAngle: Angle) {
        g = gradient
        c = center
        s = startAngle
        t = endAngle
    }
    public init(gradient: Gradient, center: UnitPoint, angle: Angle = .zero) {
        self.init(gradient: gradient, center: center, startAngle: angle, endAngle: angle + .degrees(360))
    }
    public init(colors: [Color], center: UnitPoint, startAngle: Angle, endAngle: Angle) {
        self.init(gradient: Gradient(colors: colors), center: center, startAngle: startAngle, endAngle: endAngle)
    }
    public init(colors: [Color], center: UnitPoint, angle: Angle = .zero) {
        self.init(gradient: Gradient(colors: colors), center: center, angle: angle)
    }
    public func _paint(_ e: EnvironmentValues) -> _Paint {
        g.paint(.angular(c.point, s.radians, t.radians), e)
    }
}

extension LinearGradient: View {
    public var body: Never { fatalError() }
    public func _build(_ c: _BuildContext) -> [LayoutElement] {
        [FillElement(c, paint: paint(c.env), shape: nil)]
    }
}

extension RadialGradient: View {
    public var body: Never { fatalError() }
    public func _build(_ c: _BuildContext) -> [LayoutElement] {
        [FillElement(c, paint: paint(c.env), shape: nil)]
    }
}

extension AngularGradient: View {
    public var body: Never { fatalError() }
    public func _build(_ c: _BuildContext) -> [LayoutElement] {
        [FillElement(c, paint: paint(c.env), shape: nil)]
    }
}

extension EllipticalGradient: View {
    public var body: Never { fatalError() }
    public func _build(_ c: _BuildContext) -> [LayoutElement] {
        [FillElement(c, paint: paint(c.env), shape: nil)]
    }
}

public struct MeshGradient: ShapeStyle {
    let colors: [Color], columns: Int
    public init(
        width: Int, height: Int, points: [SIMD2<Float>], colors: [Color], background: Color = .clear,
        smoothsColors: Bool = true
    ) {
        self.colors = colors
        columns = width
    }
    public func _paint(_ e: EnvironmentValues) -> _Paint {
        Gradient(colors: colors).paint(.grid(columns: columns), e)
    }
}

extension MeshGradient: View {
    public var body: Never { fatalError() }
    public func _build(_ c: _BuildContext) -> [LayoutElement] {
        [FillElement(c, paint: paint(c.env), shape: nil)]
    }
}
