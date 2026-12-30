public struct ToolbarPlacement: Sendable {
    let n: Int
    public static let automatic = Self(n: 0), navigationBar = Self(n: 1), tabBar = Self(n: 2), bottomBar = Self(n: 3),
        windowToolbar = Self(n: 1)
}

public struct ToolbarTitleDisplayMode: Sendable {
    let n: Int
    public static let automatic = Self(n: 0), inline = Self(n: 1), large = Self(n: 2), inlineLarge = Self(n: 2)
}

public struct ToolbarRole: Sendable {
    public static let automatic = Self(), editor = Self(), browser = Self(), navigationStack = Self()
}
