@resultBuilder @MainActor @preconcurrency public enum ViewBuilder {
    public static func buildExpression<V: View>(_ v: V) -> V { v }
    public static func buildBlock() -> EmptyView { EmptyView() }
    public static func buildBlock<V: View>(_ v: V) -> V { v }
    @_disfavoredOverload
    public static func buildBlock<each V: View>(_ v: repeat each V) -> TupleView<(repeat each V)> {
        var a: [any View] = []
        repeat a.append(each v)
        return TupleView(value: (repeat each v), parts: a)
    }
    public static func buildIf<V: View>(_ v: V?) -> V? { v }
    public static func buildEither<A: View, B: View>(first: A) -> _ConditionalContent<A, B> { .init(s: .a(first)) }
    public static func buildEither<A: View, B: View>(second: B) -> _ConditionalContent<A, B> { .init(s: .b(second)) }
    public static func buildLimitedAvailability<V: View>(_ v: V) -> AnyView { AnyView(v) }
}

/// A view that is several views after one another.
@MainActor protocol _HasParts { var parts: [any View] { get } }
public struct TupleView<T>: _Primitive, _HasParts {
    public var value: T
    let parts: [any View]
    init(value: T, parts: [any View]) { (self.value, self.parts) = (value, parts) }
    /// Takes a tuple of views.
    public init(_ value: T) {
        self.value = value
        parts = Mirror(reflecting: value).children.map { $0.value as? any View ?? EmptyView() }
    }
    public func _build(_ ctx: _BuildContext) -> [LayoutElement] {
        var r: [LayoutElement] = []
        for (i, p) in parts.enumerated() { r += _open(p, ctx, i) }
        return r
    }
}

@MainActor func _open<V: View>(_ v: V, _ c: _BuildContext, _ i: Int) -> [LayoutElement] { c.build(v, i) }

public struct EmptyView: _Primitive {
    nonisolated public init() {}
    public func _build(_ ctx: _BuildContext) -> [LayoutElement] { [] }
}

public struct _ConditionalContent<A: View, B: View>: _Primitive {
    enum S { case a(A), b(B) }
    let s: S
    public func _build(_ ctx: _BuildContext) -> [LayoutElement] {
        switch s {
        case .a(let v): ctx.build(v, 0)
        case .b(let v): ctx.build(v, 1)
        }
    }
}

extension Optional: View where Wrapped: View {
    public var body: Never { fatalError() }
    public func _build(_ ctx: _BuildContext) -> [LayoutElement] { if let v = self { ctx.build(v) } else { [] } }
}
