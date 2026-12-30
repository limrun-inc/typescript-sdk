extension View {
    public func listStyle(_ s: _ListStyle) -> some View { env { $0.f.listStyle = s.k } }

    public func listStyle(_ s: InsetGroupedListStyle) -> some View { env { $0.f.listStyle = .insetGrouped } }

    public func listStyle(_ s: GroupedListStyle) -> some View { env { $0.f.listStyle = .grouped } }

    public func listStyle(_ s: PlainListStyle) -> some View { env { $0.f.listStyle = .plain } }

    public func listRowInsets(_ i: EdgeInsets?) -> some View { trait { $0.rowInsets = i } }

    public func listRowBackground<V: View>(_ v: V?) -> some View {
        trait { t in if let v { t.rowBackground = { $0.build(v) } } }
    }

    public func listRowSpacing(_ v: CGFloat?) -> some View { env { $0.f.listRowSpacing = v ?? 0 } }

    public func listSectionSpacing(_ v: CGFloat) -> some View { listSectionSpacing(.custom(v)) }

    public func listSectionSpacing(_ v: ListSectionSpacing) -> some View { env { $0.f.listSectionSpacing = v } }

    public func listRowSeparatorTint(_ c: Color?, edges: VerticalEdge.Set = .all) -> some View {
        trait { $0.separatorTint = c }
    }

    public func listRowSeparator(_ v: Visibility, edges: VerticalEdge.Set = .all) -> some View {
        trait { $0.hideSeparator = v == .hidden }
    }

    public func badge(_ n: Int) -> some View { trait { $0.badge = n == 0 ? nil : "\(n)" } }

    public func badge(_ s: String?) -> some View { trait { $0.badge = s } }

    public func badge(_ t: Text?) -> some View { trait { $0.badge = t?.plain } }

    public func deleteDisabled(_ d: Bool) -> some View { trait { if d { $0.delete = nil } } }

    public func moveDisabled(_ d: Bool) -> some View { trait { if d { $0.move = nil } } }

    public func swipeActions<C: View>(
        edge: HorizontalEdge = .trailing, allowsFullSwipe: Bool = true, @ViewBuilder content: () -> C
    ) -> some View {
        let v = content()
        return trait { $0.swipe.append((edge, allowsFullSwipe, { $0.build(v) })) }
    }
}
