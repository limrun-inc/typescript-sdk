@MainActor @preconcurrency public protocol ToolbarContent {
    associatedtype Body: ToolbarContent
    @ToolbarContentBuilder var body: Body { get }
    func _items(_ c: _BuildContext, _ n: NavInfoBox)
}

extension Never: ToolbarContent {}

extension ToolbarContent {
    public func _items(_ c: _BuildContext, _ n: NavInfoBox) {
        connect(self, c)
        body._items(c.child(.at(0), Body.self), n)
    }
    /// Without the background, its neighbours do not share their glass with it either.
    public func sharedBackgroundVisibility(_ v: Visibility) -> some ToolbarContent {
        _ToolbarGlass(content: self, isShown: v != .hidden)
    }
}

struct _ToolbarGlass<Content: ToolbarContent>: ToolbarContent {
    let content: Content, isShown: Bool
    var body: Never { fatalError() }
    func _items(_ c: _BuildContext, _ n: NavInfoBox) {
        let first = n.n.items.count
        content._items(c, n)
        for i in first..<n.n.items.count { n.n.items[i].hasGlass = isShown }
    }
}

public struct _ToolbarTuple: ToolbarContent {
    let a: [any ToolbarContent]
    public var body: Never { fatalError() }
    public func _items(_ x: _BuildContext, _ n: NavInfoBox) {
        for (i, t) in a.enumerated() {
            func go<T: ToolbarContent>(_ t: T) { t._items(x.child(.at(i), T.self), n) }
            go(t)
        }
    }
}

extension Optional: ToolbarContent where Wrapped: ToolbarContent {
    public var body: Never { fatalError() }
    public func _items(_ c: _BuildContext, _ n: NavInfoBox) { self?._items(c, n) }
}

struct _ToolbarView<V: View>: ToolbarContent {
    let v: V
    var body: Never { fatalError() }
    func _items(_ x: _BuildContext, _ n: NavInfoBox) {
        let v = v
        n.n.items.append(BarItem(placement: .automatic, context: x) { $0.build(v) })
    }
}

@resultBuilder @MainActor @preconcurrency public enum ToolbarContentBuilder {
    public static func buildExpression<T: ToolbarContent>(_ t: T) -> T { t }
    public static func buildBlock() -> _ToolbarTuple { .init(a: []) }
    public static func buildBlock<T: ToolbarContent>(_ t: T) -> T { t }
    @_disfavoredOverload public static func buildBlock<each T: ToolbarContent>(_ t: repeat each T) -> _ToolbarTuple {
        var a: [any ToolbarContent] = []
        repeat a.append(each t)
        return .init(a: a)
    }
    public static func buildIf<T: ToolbarContent>(_ t: T?) -> T? { t }
    public static func buildEither<T: ToolbarContent>(first t: T) -> _ToolbarTuple { .init(a: [t]) }
    public static func buildEither<T: ToolbarContent>(second t: T) -> _ToolbarTuple { .init(a: [t]) }
    public static func buildLimitedAvailability<T: ToolbarContent>(_ t: T) -> _ToolbarTuple { .init(a: [t]) }
}
