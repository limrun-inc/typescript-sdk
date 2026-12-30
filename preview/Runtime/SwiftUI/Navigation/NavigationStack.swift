public struct NavigationStack<Root: View>: _Primitive {
    let r: Root
    var path: Binding<[AnyHashable]>?
    /// Set in the sidebar of a split view, which shows the opened screens elsewhere.
    private var links: NavStack?
    init(links: NavStack, @ViewBuilder root: () -> Root) {
        r = root()
        self.links = links
    }
    public init(@ViewBuilder root: () -> Root) { r = root() }
    public init(path: Binding<NavigationPath>, @ViewBuilder root: () -> Root) {
        r = root()
        self.path = Binding(get: { path.wrappedValue.a }, set: { path.wrappedValue.a = $0 })
    }
    public init<D: MutableCollection & RandomAccessCollection & RangeReplaceableCollection>(
        path: Binding<D>, @ViewBuilder root: () -> Root
    ) where D.Element: Hashable {
        r = root()
        self.path = Binding(
            get: { path.wrappedValue.map { AnyHashable($0) } },
            set: { path.wrappedValue = D($0.compactMap { $0.base as? D.Element }) })
    }
    public func _build(_ x: _BuildContext) -> [LayoutElement] { [NavElement(x, screens(x))] }

    func screens(_ x: _BuildContext) -> [NavScreen] {
        let s = links ?? x.slot(0, NavStack()).v
        s.path = path
        s.flags = []
        var screens = [screen(x.child(.at(1), NavStack.self), s, depth: 0) { $0.build(r) }]
        for (i, v) in s.values.enumerated() {
            screens.append(
                screen(x.child(.at(10 + i), NavStack.self), s, depth: i + 1) { c in
                    guard let f = s.dests[ObjectIdentifier(type(of: v.base))] else {
                        Host.warn("No .navigationDestination(for: \(type(of: v.base)).self) is registered")
                        return c.build(
                            Image(systemName: "exclamationmark.triangle").font(.largeTitle).foregroundStyle(.yellow))
                    }
                    return f(v.base, c)
                })
        }
        var d = s.values.count
        for id in s.links {
            d += 1
            screens.append(
                screen(x.child(.id(AnyHashable(id)), NavStack.self, name: "link\(d)"), s, depth: d) { c in
                    s.linkViews[id]?(c) ?? []
                })
        }
        var seen = Set<Int>()
        var i = 0
        while i < s.flags.count {
            let f = s.flags[i]
            i += 1
            if f.1.wrappedValue, seen.insert(f.0).inserted {
                d += 1
                let place = x.child(.id(AnyHashable("f\(f.0)")), NavStack.self, name: "flag\(d)")
                screens.append(screen(place, s, depth: d, f.2))
            }
        }
        for (i, k) in screens.enumerated() { k.covered = i < screens.count - 1 }
        return screens
    }
}

public enum NavigationBarItem { public enum TitleDisplayMode: Sendable { case automatic, inline, large } }
