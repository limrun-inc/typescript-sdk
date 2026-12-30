public struct _TabStyle: Sendable {
    let n: Int, dots: Bool
    public static let automatic = Self(n: 0, dots: false), page = Self(n: 1, dots: true),
        sidebarAdaptable = Self(n: 0, dots: false), tabBarOnly = Self(n: 0, dots: false)
    public enum Dots: Sendable { case automatic, always, never }
    public static func page(indexDisplayMode: Dots) -> Self { Self(n: 1, dots: indexDisplayMode != .never) }
}

public struct PageTabViewStyle {
    let dots: Bool
    public init(indexDisplayMode: _TabStyle.Dots = .automatic) { dots = indexDisplayMode != .never }
}

struct TabStyleKey: EnvironmentKey { static var defaultValue: _TabStyle { .automatic } }

public struct TabBarMinimizeBehavior: Sendable {
    public static let automatic = Self(), onScrollDown = Self(), onScrollUp = Self(), never = Self()
}
