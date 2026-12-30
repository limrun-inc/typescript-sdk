@MainActor @preconcurrency public protocol View {
    associatedtype Body: View
    @ViewBuilder @MainActor @preconcurrency var body: Body { get }
    @MainActor func _build(_ ctx: _BuildContext) -> [LayoutElement]
}

extension Never: View { public var body: Never { fatalError() } }

/// Views the library draws itself.
public protocol _Primitive: View where Body == Never {}

extension _Primitive { public var body: Never { fatalError("\(Self.self) has no body") } }

extension View {
    public func _build(_ ctx: _BuildContext) -> [LayoutElement] {
        connect(self, ctx)
        return ctx.build(body)
    }
}
