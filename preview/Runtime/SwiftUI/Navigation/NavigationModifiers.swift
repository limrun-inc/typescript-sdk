extension View {
    func nav(_ f: @escaping (NavInfo, _BuildContext) -> Void) -> some View {
        let me = self
        return Built { c in
            let e = c.build(me)
            if let n = c.env.f.nav { f(n, c.child(.at(70), NavInfo.self)) }
            return e
        }
    }

    public func navigationTitle(_ k: LocalizedStringKey) -> some View { nav { n, _ in n.title = Text(k) } }

    public func navigationTitle(_ t: Text) -> some View { nav { n, _ in n.title = t } }

    @_disfavoredOverload public func navigationTitle<S: StringProtocol>(_ s: S) -> some View {
        nav { n, _ in n.title = Text(s) }
    }

    public func navigationTitle(_ b: Binding<String>) -> some View {
        nav { n, _ in n.title = Text(verbatim: b.wrappedValue) }
    }

    public func navigationSubtitle<S: StringProtocol>(_ s: S) -> some View { nav { n, _ in n.subtitle = Text(s) } }

    public func navigationBarTitle(_ k: LocalizedStringKey) -> some View { navigationTitle(k) }

    public func navigationBarTitle(_ k: LocalizedStringKey, displayMode: NavigationBarItem.TitleDisplayMode)
        -> some View
    { navigationTitle(k).navigationBarTitleDisplayMode(displayMode) }

    public func navigationBarTitle(_ t: Text) -> some View { navigationTitle(t) }

    public func navigationBarTitle(_ t: Text, displayMode: NavigationBarItem.TitleDisplayMode) -> some View {
        navigationTitle(t).navigationBarTitleDisplayMode(displayMode)
    }

    @_disfavoredOverload public func navigationBarTitle<S: StringProtocol>(_ s: S) -> some View { navigationTitle(s) }

    @_disfavoredOverload public func navigationBarTitle<S: StringProtocol>(
        _ s: S, displayMode: NavigationBarItem.TitleDisplayMode
    ) -> some View { navigationTitle(s).navigationBarTitleDisplayMode(displayMode) }

    public func navigationBarItems<L: View, T: View>(leading: L, trailing: T) -> some View {
        toolbar {
            ToolbarItem(placement: .topBarLeading) { leading }
            ToolbarItem(placement: .topBarTrailing) { trailing }
        }
    }

    public func navigationBarItems<L: View>(leading: L) -> some View {
        toolbar { ToolbarItem(placement: .topBarLeading) { leading } }
    }

    public func navigationBarItems<T: View>(trailing: T) -> some View {
        toolbar { ToolbarItem(placement: .topBarTrailing) { trailing } }
    }

    public func navigationBarTitleDisplayMode(_ m: NavigationBarItem.TitleDisplayMode) -> some View {
        nav { n, _ in if m != .automatic { n.inline = m == .inline } }
    }

    public func toolbarTitleDisplayMode(_ m: ToolbarTitleDisplayMode) -> some View {
        nav { n, _ in if m.n != 0 { n.inline = m.n == 1 } }
    }

    public func navigationBarBackButtonHidden(_ h: Bool = true) -> some View { nav { n, _ in n.backHidden = h } }

    public func navigationBarHidden(_ h: Bool) -> some View { nav { n, _ in n.barHidden = h } }

    public func toolbar<T: ToolbarContent>(@ToolbarContentBuilder content: () -> T) -> some View {
        let t = content()
        return nav { n, c in t._items(c, NavInfoBox(n: n)) }
    }

    @_disfavoredOverload public func toolbar<V: View>(@ViewBuilder content: () -> V) -> some View {
        let t = _ToolbarView(v: content())
        return nav { n, c in t._items(c, NavInfoBox(n: n)) }
    }

    public func toolbar(_ v: Visibility, for p: ToolbarPlacement...) -> some View {
        nav { n, _ in
            if v == .hidden {
                if p.contains(where: { $0.n == 1 }) || p.isEmpty { n.barHidden = true }
                if p.contains(where: { $0.n == 2 }) { n.tabHidden = true }
            }
        }
    }

    /// iOS colors the bar at the top, and leaves the glass of the bars at the bottom as it is.
    public func toolbarBackground<S: ShapeStyle>(_ s: S, for p: ToolbarPlacement...) -> some View {
        nav { n, _ in if p.isTop { n.barFill = AnyShapeStyle(s) } }
    }

    public func toolbarBackground(_ v: Visibility, for p: ToolbarPlacement...) -> some View {
        nav { n, _ in if p.isTop { n.barFillVisibility = v } }
    }

    public func toolbarBackgroundVisibility(_ v: Visibility, for p: ToolbarPlacement...) -> some View {
        nav { n, _ in if p.isTop { n.barFillVisibility = v } }
    }

    public func toolbarColorScheme(_ s: ColorScheme?, for p: ToolbarPlacement...) -> some View {
        nav { n, _ in if p.isTop { n.barScheme = s } }
    }

    public func toolbarVisibility(_ v: Visibility, for p: ToolbarPlacement...) -> some View {
        nav { n, _ in
            if v == .hidden {
                if p.contains(where: { $0.n == 1 }) { n.barHidden = true }
                if p.contains(where: { $0.n == 2 }) { n.tabHidden = true }
            }
        }
    }

    public func navigationDestination<D: Hashable, V: View>(for t: D.Type, @ViewBuilder destination: @escaping (D) -> V)
        -> some View
    {
        let me = self
        return Built { c in
            c.env.f.stack?.dests[ObjectIdentifier(t)] = { v, x in (v as? D).map { x.build(destination($0)) } ?? [] }
            return c.build(me)
        }
    }

    public func navigationDestination<V: View>(isPresented b: Binding<Bool>, @ViewBuilder destination: () -> V)
        -> some View
    {
        let me = self
        let v = destination()
        return Built { c in
            c.env.f.stack?.flags.append((c.node.id, b, { $0.build(v) }))
            return c.build(me)
        }
    }

    public func navigationDestination<D: Hashable, V: View>(
        item b: Binding<D?>, @ViewBuilder destination: @escaping (D) -> V
    ) -> some View {
        let me = self
        return Built { c in
            let last = c.slot(0, b.wrappedValue)
            if b.wrappedValue != nil { last.v = b.wrappedValue }
            c.env.f.stack?.flags.append(
                (
                    c.node.id, Binding(get: { b.wrappedValue != nil }, set: { if !$0 { b.wrappedValue = nil } }),
                    { x in last.v.map { x.build(destination($0)) } ?? [] }
                ))
            return c.build(me)
        }
    }
}

extension [ToolbarPlacement] { fileprivate var isTop: Bool { isEmpty || contains { $0.n < 2 } } }
