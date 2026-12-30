extension View {
    public func matchedTransitionSource(id: some Hashable, in ns: Namespace.ID) -> some View { ignored() }

    public func navigationTransition(_ t: some NavigationTransition) -> some View { ignored() }
}

public protocol NavigationTransition: Sendable {}
public struct AutomaticNavigationTransition: NavigationTransition { public init() {} }
public struct ZoomNavigationTransition: NavigationTransition {
    public init(sourceID: some Hashable, in namespace: Namespace.ID) {}
}
extension NavigationTransition where Self == AutomaticNavigationTransition {
    public static var automatic: Self { Self() }
}
extension NavigationTransition where Self == ZoomNavigationTransition {
    public static func zoom(sourceID: some Hashable, in namespace: Namespace.ID) -> Self {
        Self(sourceID: sourceID, in: namespace)
    }
}
