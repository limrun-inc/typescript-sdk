public struct ForegroundStyle: ShapeStyle {
    public init() {}
    public func _paint(_ e: EnvironmentValues) -> _Paint { .init(p: e.f.foreground ?? .color(Color.primary.rgba(e))) }
}

public struct BackgroundStyle: ShapeStyle {
    public init() {}
    public func _paint(_ e: EnvironmentValues) -> _Paint { .init(p: .color(Color.systemBackground.rgba(e))) }
}

public struct TintShapeStyle: ShapeStyle {
    public init() {}
    public func _paint(_ e: EnvironmentValues) -> _Paint { .init(p: .color(Color.accentColor.rgba(e))) }
}

public struct SeparatorShapeStyle: ShapeStyle {
    public init() {}
    public func _paint(_ e: EnvironmentValues) -> _Paint { .init(p: .color(Color.separator.rgba(e))) }
}

public struct PlaceholderTextShapeStyle: ShapeStyle {
    public init() {}
    public func _paint(_ e: EnvironmentValues) -> _Paint { .init(p: .color(Color.placeholder.rgba(e))) }
}

public struct FillShapeStyle: ShapeStyle {
    public init() {}
    public func _paint(_ e: EnvironmentValues) -> _Paint { .init(p: .color(Color.fill.rgba(e))) }
}

public struct HierarchicalShapeStyle: ShapeStyle {
    let n: Int
    public static let primary = Self(n: 0), secondary = Self(n: 1), tertiary = Self(n: 2), quaternary = Self(n: 3),
        quinary = Self(n: 4)
    public func _paint(_ e: EnvironmentValues) -> _Paint {
        if let f = e.f.foreground { return .init(p: n == 0 ? f : .level(f, [1, 0.5, 0.25, 0.2, 0.15][n])) }
        if n == 0 { return .init(p: .color(Color.primary.rgba(e))) }
        var c = Color.secondary.rgba(e)
        c.a = [1, 0.6, 0.3, 0.18, 0.12][n]
        return .init(p: .color(c))
    }
}

public struct _LevelStyle<S: ShapeStyle>: ShapeStyle {
    let s: S, o: Double
    public func _paint(_ e: EnvironmentValues) -> _Paint { .init(p: .level(s.paint(e), o)) }
}
