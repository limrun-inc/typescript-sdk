public struct Form<Content: View>: _Primitive {
    let c: Content
    public init(@ViewBuilder content: () -> Content) { c = content() }
    public func _build(_ x: _BuildContext) -> [LayoutElement] { x.build(ListCore(c: c, form: true)) }
}
