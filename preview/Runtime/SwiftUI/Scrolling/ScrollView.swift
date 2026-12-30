public struct ScrollView<Content: View>: _Primitive {
    let a: Axis.Set, c: Content
    public init(_ a: Axis.Set = .vertical, showsIndicators: Bool = true, @ViewBuilder content: () -> Content) {
        self.a = a
        c = content()
    }
    public func _build(_ x: _BuildContext) -> [LayoutElement] {
        let ax: Axis = a.contains(.vertical) ? .vertical : .horizontal
        return [
            scroll(x, a) { y in
                var y = y
                y.env.f.axis = ax
                let k = y.build(c)
                return k.count == 1 ? k[0] : StackElement(y, ax, spacing: nil, k, slot: 2)
            }
        ]
    }
}
