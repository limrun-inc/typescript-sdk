public struct PinnedScrollableViews: OptionSet, Sendable {
    public let rawValue: Int
    public init(rawValue: Int) { self.rawValue = rawValue }
    public static let sectionHeaders = Self(rawValue: 1), sectionFooters = Self(rawValue: 2)
}

public struct LazyVStack<Content: View>: _Primitive {
    let v: VStack<Content>
    public init(
        alignment: HorizontalAlignment = .center, spacing: CGFloat? = nil, pinnedViews: PinnedScrollableViews = .init(),
        @ViewBuilder content: () -> Content
    ) { v = VStack(alignment: alignment, spacing: spacing, content: content) }
    // Lazy stacks fill the width they are offered.
    public func _build(_ x: _BuildContext) -> [LayoutElement] {
        let e = FlexFrameElement(x, slot: 1)
        e.maxW = .infinity
        e.passesGuides = false
        e.a = Alignment(horizontal: v.a, vertical: .top)
        e.adopt(x.one(v))
        return [e]
    }
}

public struct LazyHStack<Content: View>: _Primitive {
    let v: HStack<Content>
    public init(
        alignment: VerticalAlignment = .center, spacing: CGFloat? = nil, pinnedViews: PinnedScrollableViews = .init(),
        @ViewBuilder content: () -> Content
    ) { v = HStack(alignment: alignment, spacing: spacing, content: content) }
    public func _build(_ x: _BuildContext) -> [LayoutElement] { x.build(v) }
}
