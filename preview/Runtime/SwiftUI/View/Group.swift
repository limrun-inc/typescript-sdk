public struct Group<Content> { let content: Content }

extension Group: View where Content: View {
    public var body: Never { fatalError() }
    public init(@ViewBuilder content: () -> Content) { self.content = content() }
    public func _build(_ ctx: _BuildContext) -> [LayoutElement] { ctx.build(content) }
}

/// Wraps a closure as a view; the library's own composition helper.
struct Built: _Primitive {
    let f: (_BuildContext) -> [LayoutElement]
    init(_ f: @escaping (_BuildContext) -> [LayoutElement]) { self.f = f }
    func _build(_ ctx: _BuildContext) -> [LayoutElement] { f(ctx) }
}
