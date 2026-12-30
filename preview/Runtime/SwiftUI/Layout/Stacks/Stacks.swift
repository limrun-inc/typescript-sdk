public struct HStack<Content: View>: _Primitive {
    let a: VerticalAlignment, s: CGFloat?, c: Content
    nonisolated public init(
        alignment: VerticalAlignment = .center, spacing: CGFloat? = nil, @ViewBuilder content: () -> Content
    ) {
        a = alignment
        s = spacing
        c = _call(content)
    }
    public func _build(_ x: _BuildContext) -> [LayoutElement] {
        [StackElement(x, .horizontal, v: a, spacing: s, x.build(c) { $0.f.axis = .horizontal })]
    }
}

public struct VStack<Content: View>: _Primitive {
    let a: HorizontalAlignment, s: CGFloat?, c: Content
    nonisolated public init(
        alignment: HorizontalAlignment = .center, spacing: CGFloat? = nil, @ViewBuilder content: () -> Content
    ) {
        a = alignment
        s = spacing
        c = _call(content)
    }
    public func _build(_ x: _BuildContext) -> [LayoutElement] {
        [StackElement(x, .vertical, h: a, spacing: s, x.build(c) { $0.f.axis = .vertical })]
    }
}

public struct ZStack<Content: View>: _Primitive {
    let a: Alignment, c: Content
    nonisolated public init(alignment: Alignment = .center, @ViewBuilder content: () -> Content) {
        a = alignment
        c = _call(content)
    }
    public func _build(_ x: _BuildContext) -> [LayoutElement] { [ZElement(x, a, x.build(c) { $0.f.axis = nil })] }
}

/// Evaluates a content closure from a nonisolated initializer. The page has one thread.
func _call<T>(_ f: () -> T) -> T { f() }
