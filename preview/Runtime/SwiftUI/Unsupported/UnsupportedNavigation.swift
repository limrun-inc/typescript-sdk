extension View {
    public func navigationSplitViewStyle<S: NavigationSplitViewStyle>(_ s: S) -> some View { ignored() }

    public func toolbarRole(_ r: ToolbarRole) -> some View { ignored() }

    public func indexViewStyle<S: IndexViewStyle>(_ s: S) -> some View { ignored() }

    public func tabBarMinimizeBehavior(_ b: TabBarMinimizeBehavior) -> some View { ignored() }

    public func tabViewBottomAccessory<V: View>(@ViewBuilder content: () -> V) -> some View { ignored() }
}

public protocol NavigationSplitViewStyle {}
public struct AutomaticNavigationSplitViewStyle: NavigationSplitViewStyle { public init() {} }
public struct BalancedNavigationSplitViewStyle: NavigationSplitViewStyle { public init() {} }
public struct ProminentDetailNavigationSplitViewStyle: NavigationSplitViewStyle { public init() {} }
extension NavigationSplitViewStyle where Self == AutomaticNavigationSplitViewStyle {
    public static var automatic: Self { Self() }
}
extension NavigationSplitViewStyle where Self == BalancedNavigationSplitViewStyle {
    public static var balanced: Self { Self() }
}
extension NavigationSplitViewStyle where Self == ProminentDetailNavigationSplitViewStyle {
    public static var prominentDetail: Self { Self() }
}

public protocol IndexViewStyle {}
public struct PageIndexViewStyle: IndexViewStyle {
    public struct BackgroundDisplayMode: Sendable {
        public static let automatic = Self(), interactive = Self(), always = Self(), never = Self()
    }
    public init(backgroundDisplayMode: BackgroundDisplayMode = .automatic) {}
}
extension IndexViewStyle where Self == PageIndexViewStyle {
    public static var page: Self { Self() }
    public static func page(backgroundDisplayMode: PageIndexViewStyle.BackgroundDisplayMode) -> Self { Self() }
}
