extension View {
    public func ignoresSafeArea(_ r: SafeAreaRegions = .all, edges: Edge.Set = .all) -> some View {
        // The keyboard takes no room here, so there is nothing to ignore of it.
        wrap { IgnoreSafeElement($0, r.contains(.container) ? edges : [], $1) }
    }

    public func edgesIgnoringSafeArea(_ e: Edge.Set) -> some View { ignoresSafeArea(edges: e) }

    public func safeAreaPadding(_ i: EdgeInsets) -> some View { wrap { SafePaddingElement($0, i, $1) } }

    public func safeAreaPadding(_ e: Edge.Set = .all, _ v: CGFloat? = nil) -> some View {
        safeAreaPadding(e.insets(v ?? 16))
    }

    public func safeAreaPadding(_ v: CGFloat) -> some View { safeAreaPadding(.all, v) }

    public func safeAreaInset<V: View>(
        edge: VerticalEdge, alignment: HorizontalAlignment = .center, spacing: CGFloat? = nil,
        @ViewBuilder content: () -> V
    ) -> some View {
        let v = content()
        return wrap { c, e in SafeInsetElement(c, e, c.one(v, 1), edge, alignment, spacing ?? 0) }
    }

    public func safeAreaBar<V: View>(
        edge: VerticalEdge, alignment: HorizontalAlignment = .center, spacing: CGFloat? = nil,
        @ViewBuilder content: () -> V
    ) -> some View { safeAreaInset(edge: edge, alignment: alignment, spacing: spacing, content: content) }

    public func containerRelativeFrame(_ a: Axis.Set, alignment: Alignment = .center) -> some View {
        wrap { c, e in RelativeElement(c, a, alignment, e) { length, _ in length } }
    }

    public func containerRelativeFrame(
        _ a: Axis.Set, alignment: Alignment = .center, _ length: @escaping (CGFloat, Axis) -> CGFloat
    ) -> some View { wrap { c, e in RelativeElement(c, a, alignment, e, length) } }

    public func containerRelativeFrame(
        _ a: Axis.Set, count: Int, span: Int = 1, spacing: CGFloat, alignment: Alignment = .center
    ) -> some View {
        containerRelativeFrame(a, alignment: alignment) { length, _ in
            (length - spacing * CGFloat(count - 1)) / CGFloat(count) * CGFloat(span) + spacing * CGFloat(span - 1)
        }
    }
}
