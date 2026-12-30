final class TabElement: LayoutElement {
    let pick: Int, bar: LayoutElement?
    private let place = TabBar.Place.here
    init(_ c: _BuildContext, _ k: [LayoutElement], _ p: Int, _ b: LayoutElement?) {
        pick = p
        bar = b
        super.init(c, 7)
        kids = k
    }
    override func compute(_ p: Proposal) -> CGSize { CGSize(width: p.width ?? 390, height: p.height ?? 700) }
    override func arrange(_ p: Proposal) {
        let s = SafeArea.current
        let f = s.expand(frame)
        for k in kids {
            var t = SafeArea(
                container: f,
                insets: EdgeInsets(
                    top: frame.minY - f.minY, leading: frame.minX - f.minX, bottom: f.maxY - frame.maxY,
                    trailing: f.maxX - frame.maxX))
            if bar != nil {
                switch place {
                case .bottom: t.insets.bottom = max(83, t.insets.bottom)
                case .low: t.insets.bottom += 44
                case .top:
                    t.tabBar = 64
                    t.insets.top += 64
                }
            }
            t.barGap = s.barGap
            SafeArea.current = t
            let r = t.rect
            let z = k.measure(Proposal(r.size))
            k.layout(
                CGRect(x: r.midX - z.width / 2, y: r.midY - z.height / 2, width: z.width, height: z.height),
                Proposal(r.size))
        }
        SafeArea.current = s
        if let bar {
            let p = Proposal(width: f.width - 42, height: nil)
            let z = bar.measure(p)
            let y =
                switch place {
                case .bottom: f.maxY - 21 - z.height
                case .low: frame.maxY - z.height
                case .top: frame.minY
                }
            bar.layout(CGRect(x: f.midX - z.width / 2, y: y, width: z.width, height: z.height), p)
        }
    }
    override func emit(_ d: LayerSpec, _ o: CGPoint) {
        for (i, k) in kids.enumerated() {
            let n = k.box(d, o, slot: 28, rect: CGRect(origin: o, size: .zero))
            n.look.isHidden = i != pick
            n.timing = nil
            k.emitAnchored(n, o)
        }
        bar?.emit(d, o)
    }
}

public struct TabView<SelectionValue: Hashable, Content: View>: _Primitive {
    let c: Content, sel: Binding<SelectionValue>?
    public init(selection: Binding<SelectionValue>, @ViewBuilder content: () -> Content) {
        c = content()
        sel = selection
    }
    public init(@ViewBuilder content: () -> Content) where SelectionValue == Int {
        c = content()
        sel = nil
    }
    public func _build(_ x: _BuildContext) -> [LayoutElement] {
        let style = x.env[TabStyleKey.self]
        let k = x.build(c) {
            $0.f.nav = nil
            // Pages are part of the screen they are on, while every tab has a navigation of its own.
            if style.n != 1 {
                $0.f.stack = nil
                $0.f.isInTab = true
            }
            $0.f.axis = nil
            $0.f.inList = false
        }
        let own = x.lasting(0, 0)
        let seen = x.slot(1, Set<Int>())
        let now = sel.map { plainHash($0.wrappedValue) }
        let pick =
            now.flatMap { n in k.firstIndex { $0.traits.tag == n } }
            ?? (sel == nil ? min(own.wrappedValue, max(0, k.count - 1)) : 0)
        func choose(_ i: Int) {
            if let sel {
                if let v = k[i].traits.tag?.base as? SelectionValue {
                    sel.wrappedValue = v
                } else if let v = k[i].traits.tag.flatMap({
                    (SelectionValue.self as? any _FromPlain.Type)?._from($0.base)
                }) as? SelectionValue {
                    sel.wrappedValue = v
                }
            } else {
                own.wrappedValue = i
            }
        }
        seen.v.insert(pick)
        // Tabs build on first visit and keep their state afterwards.
        for (i, e) in k.enumerated() where seen.v.contains(i) { fill(e) }
        if style.n == 1 {
            k.forEach(fill)
            return [PageElement(x, k, pick, style.dots, choose)]
        }
        let vis = k.enumerated().map { i, e in
            seen.v.contains(i) ? e : ZElement(x.child(.at(200 + i), TabElement.self), .center, [])
        }
        let hide = pick < k.count && hidesBar(k[pick])
        let items: [(Int, AnyView, String?)] = k.enumerated().compactMap { i, e in
            e.traits.tab.map { t in (i, AnyView(Built { t($0) }), e.traits.badge) }
        }
        let bar = items.isEmpty || hide ? nil : tabBar(x.child(.at(90), TabBar.self), items, pick, choose)
        return [TabElement(x, vis, pick, bar)]
    }
    private func tabBar(
        _ x: _BuildContext, _ items: [(Int, AnyView, String?)], _ pick: Int, _ choose: @escaping (Int) -> Void
    ) -> LayoutElement {
        let place = TabBar.Place.here
        let labels = items.map { i, label, badge in
            x.one(
                label.labelStyle(TabLabel(place: place))
                    .font(.system(size: place.fontSize, weight: i == pick ? .semibold : .medium))
                    .lineLimit(1)
                    .foregroundStyle(i == pick ? AnyShapeStyle(Color.accentColor) : AnyShapeStyle(Color.primary))
                    .frame(maxWidth: .infinity).frame(height: place == .bottom ? 54 : 36)
                    .overlay(alignment: .topTrailing) {
                        if let badge {
                            Text(badge).font(.system(size: 12, weight: .medium)).foregroundStyle(.white)
                                .padding(.horizontal, 5).frame(minWidth: 18, minHeight: 18)
                                .background(.red, in: Capsule()).offset(x: -18, y: 3)
                        }
                    }.losesTint(i == pick), i
            ) {
                $0.f.font = nil
                $0.f.foreground = nil
                $0.f.symbolVariant = .fill
            }
        }
        let e = ComponentElement(x, labels) {
            TabBar()
        } _: { bar in
            bar.place = place
            bar.labels = labels.map(widest)
            bar.selected = items.firstIndex { $0.0 == pick } ?? -1
            bar.chosen = { choose(items[$0].0) }
        }
        e.place = { bar, i, _ in bar.frame(i) }
        return e
    }
    /// How wide a label gets when its tab is selected, which makes it heavier.
    private func widest(_ label: LayoutElement) -> CGFloat {
        func find(_ e: LayoutElement) -> TextElement? {
            (e as? TextElement) ?? e.kids.lazy.compactMap { find($0) }.first
        }
        return find(label)?.width(.semibold) ?? label.measure(.unspecified).width
    }
    private func hidesBar(_ e: LayoutElement) -> Bool {
        if let n = e as? NavElement { return (n.kids.last as? NavScreen)?.info.tabHidden ?? false }
        return e.kids.contains(where: hidesBar)
    }
    private func fill(_ e: LayoutElement) {
        for (i, k) in e.kids.enumerated() {
            if let h = k as? TabHold {
                e.kids[i] = ZElement(h.ctx, .center, h.make(h.ctx.child(.at(1), TabHold.self)), slot: 1)
            } else if k is EffectElement || k is ZElement {
                fill(k)
            }
        }
    }
}

/// Specs/Navigation/TabBar.md has the measurements.
extension TabBar.Place {
    @MainActor fileprivate static var here: Self {
        let device = Session.shared.device
        return device.isPad ? .top : device.isLow ? .low : .bottom
    }
    fileprivate var fontSize: CGFloat {
        switch self {
        case .bottom: 10
        case .low: 12
        case .top: 17
        }
    }
}

struct TabLabel: LabelStyle {
    let place: TabBar.Place
    func makeBody(configuration c: Configuration) -> some View {
        switch place {
        case .bottom:
            VStack(spacing: 2) {
                c.icon.font(.system(size: 19, weight: .medium)).frame(height: 26)
                c.title
            }
        case .low:
            HStack(spacing: 6) {
                c.icon.font(.system(size: 16, weight: .medium)).frame(width: 26)
                c.title
            }
        case .top: c.title
        }
    }
}
