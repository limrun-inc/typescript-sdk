public protocol ShapeStyle: Sendable { func _paint(_ e: EnvironmentValues) -> _Paint }

extension ShapeStyle { func paint(_ e: EnvironmentValues) -> Paint { _paint(e).p } }

public struct AnyShapeStyle: ShapeStyle {
    let s: any ShapeStyle
    public init<S: ShapeStyle>(_ s: S) { self.s = s }
    public func _paint(_ e: EnvironmentValues) -> _Paint { s._paint(e) }
}

extension ShapeStyle {
    public var secondary: some ShapeStyle { _LevelStyle(s: self, o: 0.5) }
    public var tertiary: some ShapeStyle { _LevelStyle(s: self, o: 0.25) }
    public var quaternary: some ShapeStyle { _LevelStyle(s: self, o: 0.2) }
    public func opacity(_ o: Double) -> some ShapeStyle { _LevelStyle(s: self, o: o) }
    public func shadow(_ s: ShadowStyle) -> Self { self }
}

extension ShapeStyle where Self == AnyShapeStyle {
    public static func opacity(_ o: Double) -> AnyShapeStyle { AnyShapeStyle(_LevelStyle(s: ForegroundStyle(), o: o)) }
}

extension ShapeStyle where Self == HierarchicalShapeStyle {
    public static var primary: Self { .primary }
    public static var secondary: Self { .secondary }
    public static var tertiary: Self { .tertiary }
    public static var quaternary: Self { .quaternary }
    public static var quinary: Self { .quinary }
}

extension ShapeStyle where Self == ForegroundStyle { public static var foreground: Self { .init() } }

extension ShapeStyle where Self == BackgroundStyle { public static var background: Self { .init() } }

extension ShapeStyle where Self == TintShapeStyle { public static var tint: Self { .init() } }

extension ShapeStyle where Self == SeparatorShapeStyle { public static var separator: Self { .init() } }

extension ShapeStyle where Self == PlaceholderTextShapeStyle { public static var placeholder: Self { .init() } }

extension ShapeStyle where Self == FillShapeStyle { public static var fill: Self { .init() } }

extension ShapeStyle where Self == Color {
    public static var red: Color { .red }
    public static var orange: Color { .orange }
    public static var yellow: Color { .yellow }
    public static var green: Color { .green }
    public static var mint: Color { .mint }
    public static var teal: Color { .teal }
    public static var cyan: Color { .cyan }
    public static var blue: Color { .blue }
    public static var indigo: Color { .indigo }
    public static var purple: Color { .purple }
    public static var pink: Color { .pink }
    public static var brown: Color { .brown }
    public static var gray: Color { .gray }
    public static var white: Color { .white }
    public static var black: Color { .black }
    public static var clear: Color { .clear }
    public static var accentColor: Color { .accentColor }
}

extension ShapeStyle where Self == Material {
    public static var ultraThinMaterial: Material { .ultraThinMaterial }
    public static var thinMaterial: Material { .thinMaterial }
    public static var regularMaterial: Material { .regularMaterial }
    public static var thickMaterial: Material { .thickMaterial }
    public static var ultraThickMaterial: Material { .ultraThickMaterial }
    public static var bar: Material { .bar }
}

extension ShapeStyle where Self == LinearGradient {
    public static func linearGradient(_ g: Gradient, startPoint: UnitPoint, endPoint: UnitPoint) -> Self {
        .init(gradient: g, startPoint: startPoint, endPoint: endPoint)
    }
    public static func linearGradient(colors: [Color], startPoint: UnitPoint, endPoint: UnitPoint) -> Self {
        .init(colors: colors, startPoint: startPoint, endPoint: endPoint)
    }
    public static func linearGradient(stops: [Gradient.Stop], startPoint: UnitPoint, endPoint: UnitPoint) -> Self {
        .init(stops: stops, startPoint: startPoint, endPoint: endPoint)
    }
}

extension ShapeStyle where Self == RadialGradient {
    public static func radialGradient(colors: [Color], center: UnitPoint, startRadius: CGFloat, endRadius: CGFloat)
        -> Self
    { .init(colors: colors, center: center, startRadius: startRadius, endRadius: endRadius) }
}

extension ShapeStyle where Self == AngularGradient {
    public static func angularGradient(colors: [Color], center: UnitPoint, startAngle: Angle, endAngle: Angle) -> Self {
        .init(colors: colors, center: center, startAngle: startAngle, endAngle: endAngle)
    }
}

extension String { func ifEmpty(_ s: String) -> String { isEmpty ? s : self } }

extension View {}
