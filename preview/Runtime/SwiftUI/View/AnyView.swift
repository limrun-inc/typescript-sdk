public struct AnyView: _Primitive {
    let v: any View
    public init<V: View>(_ v: V) { self.v = v }
    public init<V: View>(erasing v: V) { self.v = v }
    public init?(_fromValue value: Any) {
        guard let view = value as? any View else { return nil }
        v = view
    }
    public func _build(_ ctx: _BuildContext) -> [LayoutElement] { _open(v, ctx, 0) }
}
