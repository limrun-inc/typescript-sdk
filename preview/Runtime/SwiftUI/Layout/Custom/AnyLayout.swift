public struct HStackLayout: Sendable {
    let a: VerticalAlignment, s: CGFloat?
    public init(alignment: VerticalAlignment = .center, spacing: CGFloat? = nil) {
        a = alignment
        s = spacing
    }
}

public struct VStackLayout: Sendable {
    let a: HorizontalAlignment, s: CGFloat?
    public init(alignment: HorizontalAlignment = .center, spacing: CGFloat? = nil) {
        a = alignment
        s = spacing
    }
}

public struct ZStackLayout: Sendable {
    let a: Alignment
    public init(alignment: Alignment = .center) { a = alignment }
}

public struct AnyLayout {
    let make: @MainActor (_BuildContext, any View) -> [LayoutElement]
    public init(_ l: HStackLayout) {
        make = { c, v in
            [
                StackElement(
                    c, .horizontal, v: l.a, spacing: l.s,
                    {
                        var x = c
                        x.env.f.axis = .horizontal
                        return _open(v, x, 0)
                    }())
            ]
        }
    }
    public init(_ l: VStackLayout) {
        make = { c, v in
            [
                StackElement(
                    c, .vertical, h: l.a, spacing: l.s,
                    {
                        var x = c
                        x.env.f.axis = .vertical
                        return _open(v, x, 0)
                    }())
            ]
        }
    }
    public init(_ l: ZStackLayout) { make = { c, v in [ZElement(c, l.a, _open(v, c, 0))] } }
    public init<L: Layout>(_ l: L) { make = { c, v in [CustomLayoutElement(c, l, _open(v, c, 0))] } }
    @MainActor public func callAsFunction<V: View>(@ViewBuilder _ c: () -> V) -> some View {
        let v = c()
        let m = make
        return Built { m($0, v) }
    }
}
