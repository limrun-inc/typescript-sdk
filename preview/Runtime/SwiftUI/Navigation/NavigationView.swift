/// What apps used before `NavigationStack` and `NavigationSplitView`: a stack with its first view, or a split view if it
/// has several and there is room for them.
public struct NavigationView<Content: View>: _Primitive {
    let content: Content
    public init(@ViewBuilder content: () -> Content) { self.content = content() }
    public func _build(_ x: _BuildContext) -> [LayoutElement] {
        let columns = (content as? any _HasParts)?.parts.map { AnyView($0) } ?? [AnyView(content)]
        guard columns.count > 1, x.env.horizontalSizeClass == .regular, !x.env.navigationViewIsStack else {
            return x.build(NavigationStack { columns[0] }, 0)
        }
        return columns.count == 2
            ? x.build(
                NavigationSplitView {
                    columns[0]
                } detail: {
                    columns[1]
                }, 1)
            : x.build(
                NavigationSplitView {
                    columns[0]
                } content: {
                    columns[1]
                } detail: {
                    columns[2]
                }, 2)
    }
}

public protocol NavigationViewStyle {}
public struct StackNavigationViewStyle: NavigationViewStyle { public init() {} }
public struct ColumnNavigationViewStyle: NavigationViewStyle {}
public struct DoubleColumnNavigationViewStyle: NavigationViewStyle { public init() {} }
public struct DefaultNavigationViewStyle: NavigationViewStyle { public init() {} }
extension NavigationViewStyle where Self == StackNavigationViewStyle { public static var stack: Self { Self() } }
extension NavigationViewStyle where Self == ColumnNavigationViewStyle { public static var columns: Self { Self() } }
extension NavigationViewStyle where Self == DefaultNavigationViewStyle { public static var automatic: Self { Self() } }

private struct NavigationViewIsStackKey: EnvironmentKey { static let defaultValue = false }
extension EnvironmentValues {
    fileprivate var navigationViewIsStack: Bool {
        get { self[NavigationViewIsStackKey.self] }
        set { self[NavigationViewIsStackKey.self] = newValue }
    }
}
extension View {
    public func navigationViewStyle<S: NavigationViewStyle>(_ style: S) -> some View {
        environment(\.navigationViewIsStack, style is StackNavigationViewStyle)
    }
}
