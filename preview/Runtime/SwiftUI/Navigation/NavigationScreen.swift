final class NavScreen: LayoutElement {
    let info: NavInfo, root: Bool, main: LayoutElement
    var bar: [(LayoutElement, CGFloat)] = [], bottom: LayoutElement?, covered = false,
        inline: LayoutElement?
    /// The search field while it is not below the title, the scopes, and the list of suggestions over the screen.
    var field: LayoutElement?, place = SearchPlace.title, scopes: LayoutElement?, suggestions: LayoutElement?
    private var isSearching: Bool { info.isSearching && place != .title }
    private var shown: LayoutElement { suggestions ?? main }
    private var barBottom: CGFloat = 0
    /// Tabs at the top of a tablet stand where a small title would.
    private var sharesRow = false
    init(_ c: _BuildContext, _ i: NavInfo, _ m: LayoutElement, root: Bool) {
        info = i
        main = m
        self.root = root
        super.init(c, 6)
        kids = [m]
    }
    override func arrange(_ p: Proposal) {
        let base = SafeArea.current
        var s = base
        s.container = frame
        let hide = info.hidden
        let device = Session.shared.device
        sharesRow = base.tabBar > 0
        let barY = base.insets.top - base.tabBar + device.barTop + base.barGap
        if !hide {
            // While someone searches, the field takes the place of the bar, or nothing does if the field is below.
            let bar: CGFloat = isSearching && place == .bottom ? 0 : 54
            s.insets.top = barY + bar + (scopes == nil ? 0 : SearchScopes.height)
            s.barGap = 0
            s.tabBar = 0
            barBottom = s.insets.top
        }
        if let field, place == .bottom {
            let height: CGFloat = 48
            let edge: CGFloat = 28
            let area = CGRect(
                x: frame.minX + edge, y: frame.maxY - edge - height, width: frame.width - 2 * edge, height: height)
            field.layout(area, Proposal(area.size))
            s.insets.bottom = max(s.insets.bottom, edge + height + 8)
        }
        if let bottom {
            s.insets.bottom = max(s.insets.bottom, 34)
            let side = max(20, s.insets.leading - 24)
            let z = bottom.measure(Proposal(width: frame.width - 2 * side, height: nil))
            bottom.layout(
                CGRect(
                    x: frame.minX + side, y: frame.maxY - s.insets.bottom - z.height + 6,
                    width: frame.width - 2 * side, height: z.height),
                Proposal(width: frame.width - 2 * side, height: z.height))
            s.insets.bottom += z.height + 4
        }
        func run() {
            SafeArea.current = s
            let r = s.rect
            let z = shown.measure(Proposal(r.size))
            shown.layout(
                CGRect(x: r.midX - z.width / 2, y: r.midY - z.height / 2, width: z.width, height: z.height),
                Proposal(r.size))
        }
        // What a GeometryReader holds is known only once it has its place.
        if mayScroll(shown) { run() }
        if info.scroller == nil, !hide, let t = info.largeTitle {
            // Nothing scrolls under the title, so it takes its own space.
            let r = s.rect
            let z = t.measure(Proposal(width: r.width, height: nil))
            t.layout(
                CGRect(x: r.minX, y: r.minY, width: r.width, height: z.height),
                Proposal(width: r.width, height: z.height))
            s.insets.top += z.height
            info.hostsTitle = false
        }
        if info.scroller == nil { run() }
        SafeArea.current = base
        let y = frame.minY + barY
        // Beside the camera, the bar reaches further out than the content.
        let side = device.isPad ? 10 : max(16, base.insets.leading - 24)
        let margin = Session.shared.device.margin
        let across = frame.width - 2 * margin
        if let field, place == .bar {
            field.layout(
                CGRect(x: frame.minX + margin, y: y, width: across, height: 44), Proposal(width: across, height: 44))
        }
        scopes?.layout(
            CGRect(
                x: frame.minX + margin, y: y + (place == .bar ? 54 : 0), width: across, height: SearchScopes.height),
            Proposal(width: across, height: SearchScopes.height))
        for (e, at) in bar {
            let z = e.measure(Proposal(width: nil, height: 44))
            e.layout(
                CGRect(
                    x: at < 0 ? frame.minX + side : at > 0 ? frame.maxX - side - z.width : frame.midX - z.width / 2,
                    y: y + 22 - z.height / 2, width: z.width, height: z.height), Proposal(width: nil, height: 44))
        }
        if let inline {
            let l = bar.filter { $0.1 < 0 }.map { $0.0.frame.maxX }.max() ?? frame.minX + side
            let r = bar.filter { $0.1 > 0 }.map { $0.0.frame.minX }.min() ?? frame.maxX - side
            let half = min(frame.midX - l, r - frame.midX) - 8
            let z = inline.measure(Proposal(width: max(60, half * 2), height: 44))
            inline.layout(
                CGRect(x: frame.midX - z.width / 2, y: y + 22 - z.height / 2, width: z.width, height: z.height),
                Proposal(z))
        }
    }
    override func emit(_ d: LayerSpec, _ o: CGPoint) {
        let timing = Session.shared.transaction?.timing
        let isOnGlass = env.f.surface?.isGlass == true
        let isSidebar = env.f.listStyle == .sidebar
        let paper = isSidebar ? Color.sidebar : .systemBackground
        let n = box(d, o, isOnGlass ? .none : .fill(.rectangle, .color(paper.rgba(env))))
        n.look.clip = .rectangle
        n.timing = timing
        if covered {
            n.look.transform.shift.width = -0.3
            n.look.isHidden = true
        }
        if !root {
            n.enter = { $0.transform.shift.width = 1 }
            n.exit = n.enter
        }
        shown.emitAnchored(n, frame.origin)
        field?.emit(n, frame.origin)
        scopes?.emit(n, frame.origin)
        if info.hidden { return }
        if info.scroller == nil { info.largeTitle?.emit(n, frame.origin) }
        // Content fades out under the bar once it scrolls beneath it.
        let isGrouped = !isSidebar && ((info.scroller?.env.f.inList ?? false) || listBG)
        let color = (isGrouped ? Color.groupedBackground : paper).rgba(env)
        let shade = box(
            n, frame.origin,
            .fill(
                .rectangle,
                .gradient(
                    GradientFill(
                        .linear(CGPoint(x: 0.5, y: 0), CGPoint(x: 0.5, y: 1)),
                        [.init(color, 0.35), .init(color.faded(0), 1)]))),
            slot: 1,
            rect: CGRect(x: frame.minX, y: frame.minY, width: frame.width, height: barBottom))
        shade.touchability = .off
        shade.timing = timing
        let fill = barFill
        shade.look.opacity = info.st.under && !isOnGlass && fill == nil ? 1 : 0
        if let fill {
            // The title without the search field.
            let title =
                info.st.past ? 0 : info.largeTitle?.kids.dropLast(info.hasFieldInTitle ? 1 : 0).first?.frame.height ?? 0
            let back = box(
                n, frame.origin, .fill(.rectangle, .color(.clear)), slot: 30,
                rect: CGRect(x: frame.minX, y: frame.minY, width: frame.width, height: barBottom + title))
            back.look.contents = fill
            back.touchability = .off
            back.timing = timing
        }
        for b in bar { b.0.emit(n, frame.origin) }
        if let inline {
            let show = !sharesRow && (info.largeTitle == nil || info.st.past)
            let t = inline.box(n, frame.origin, slot: 29)
            t.look.opacity = show ? 1 : 0
            t.touchability = show ? .normal : .off
            t.timing = timing
            inline.emit(t, inline.frame.origin)
        }
        bottom?.emit(n, frame.origin)
    }
    /// What the app put behind the bar. It covers a large title too.
    private var barFill: Contents? {
        guard info.barFillVisibility != .hidden, !isSearching, info.barFill != nil || info.barScheme != nil,
            info.st.under || info.barFill != nil && info.barFillVisibility == .visible
        else { return nil }
        var env = env
        if let scheme = info.barScheme { env.f.scheme = scheme }
        var paint = (info.barFill ?? AnyShapeStyle(.bar)).paint(env)
        // Only the first color of a gradient shows.
        if case .gradient(let fill) = paint, let first = fill.stops.first { paint = .color(first.color) }
        return paint.contents(in: .rectangle, env)
    }
    private var listBG: Bool {
        func f(_ e: LayoutElement, _ k: Int) -> Bool {
            if let l = e as? ListBodyElement { return l.style != .plain }
            return k < 8 && e.kids.contains { f($0, k + 1) }
        }
        return info.scroller.map { f($0, 0) } ?? false
    }
}

@MainActor private func mayScroll(_ e: LayoutElement) -> Bool {
    if e is DecorationElement { return mayScroll(e.kids[0]) }
    return e is ScrollElement || e is GeometryElement || e.kids.contains(where: mayScroll)
}

@MainActor private func hasRows(_ e: LayoutElement) -> Bool {
    (e as? ListBodyElement)?.secs.contains { !$0.rows.isEmpty } ?? e.kids.contains(where: hasRows)
}

@MainActor private func holdsStack(_ e: LayoutElement) -> Bool { e is NavElement || e.kids.contains(where: holdsStack) }

final class NavElement: LayoutElement {
    init(_ c: _BuildContext, _ k: [LayoutElement]) {
        super.init(c, 7)
        kids = k
    }
    override func compute(_ p: Proposal) -> CGSize { CGSize(width: p.width ?? 390, height: p.height ?? 700) }
    override func arrange(_ p: Proposal) {
        let s = SafeArea.current
        let f = s.expand(frame)
        for k in kids {
            SafeArea.current = SafeArea(
                container: f,
                insets: EdgeInsets(
                    top: max(0, frame.minY - f.minY), leading: max(0, frame.minX - f.minX),
                    bottom: max(0, f.maxY - frame.maxY), trailing: max(0, f.maxX - frame.maxX)), tabBar: s.tabBar,
                barGap: s.barGap)
            k.layout(f, Proposal(f.size))
        }
        SafeArea.current = s
    }
}

/// The piece of glass around neighbours in a toolbar.
@MainActor private func bar(_ c: _BuildContext, _ e: LayoutElement, slot: Int) -> LayoutElement {
    ComponentElement(c, [e], slot: slot) {
        GlassPanel()
    } _: { _ in
    }
}

@MainActor func screen(_ x: _BuildContext, _ stack: NavStack, depth: Int, _ make: (_BuildContext) -> [LayoutElement])
    -> NavScreen
{
    let info = NavInfo(x.slot(0, NavState()).v)
    let root = depth == 0
    info.editMode = x.local(1, EditMode.inactive)
    var c = x.child(.at(1), NavScreen.self)
    c.env.f.nav = info
    c.env.f.stack = stack
    if !root { c.env.f.dismiss = DismissAction(f: { stack.pop(to: depth - 1) }, presented: true) }
    let k = make(c)
    let main = k.count == 1 ? k[0] : ZElement(c, .center, k, slot: 11)
    let s = NavScreen(x, info, main, root: root)
    if info.barHidden { info.hidden = true }
    let device = Session.shared.device
    let isBelow =
        info.search?.placement.isInTitle == false && !x.env.f.isInTab && !device.isPad && !device.isLow
        && !info.items.contains { $0.0.k == .bottom }
    info.followSearch()
    s.place = isBelow ? .bottom : info.isSearching && !device.isPad ? .bar : .title
    let isSearching = info.isSearching && info.search != nil
    if root, info.title == nil, info.items.isEmpty, info.search == nil || isBelow, !isSearching { info.hidden = true }
    // A stack inside this one has the bar, and the button with it.
    let toggle = root && !holdsStack(main) ? x.env[SidebarToggleKey.self] : nil
    if toggle != nil, !info.barHidden { info.hidden = false }
    let isSidebar = x.env.f.listStyle == .sidebar
    // A screen that does not say how large its title is does as the one below it.
    let isInline = info.inline ?? (root ? isSidebar : stack.hasInlineTitle)
    stack.hasInlineTitle = isInline
    let large = !isInline && info.title != nil && !Session.shared.device.isLow
    /// Texts in bars grow less than others.
    func limitText(_ e: inout EnvironmentValues) { e.dynamicTypeSize = min(max(e.dynamicTypeSize, .large), .xxLarge) }
    func tool(_ e: inout EnvironmentValues) {
        limitText(&e)
        e.f.toolbar = true
        e.f.nav = info
        e.f.stack = stack
        e.f.font = .system(.body, weight: .medium)
        e.f.inRow = false
        e.f.inList = false
        e.f.axis = .horizontal
        e.f.dismiss = c.env.f.dismiss
        e.f.lineLimit = 1
        if let scheme = info.barScheme { e.f.scheme = scheme }
    }
    func group(_ i: Int, _ v: [(ToolbarItemPlacement, _BuildContext, (_BuildContext) -> [LayoutElement])])
        -> LayoutElement?
    {
        var out: [LayoutElement] = []
        for (_, ctx, f) in v {
            var y = ctx
            tool(&y.env)
            out += f(y)
        }
        out = out.filter { !($0 is SpacerElement) }
        guard !out.isEmpty else { return nil }
        var z = x.child(.at(10 + i), NavInfo.self)
        tool(&z.env)
        // Icons sit in circles, text in capsules, neighbours share one piece of glass.
        let cells = out.enumerated().map { n, e -> LayoutElement in
            @MainActor func buttons(_ e: LayoutElement) -> [ButtonElement] {
                if let e = e as? ButtonElement { [e] } else { e.kids.flatMap(buttons) }
            }
            // Text that is no button has no space beside it.
            let side: CGFloat = holdsText(e) && !buttons(e).isEmpty ? 12 : 0
            let f = FlexFrameElement(z, slot: 10 + n)
            f.minW = out.count > 1 ? 34 : 36
            f.minH = 36
            f.adopt(
                PaddingElement(
                    z, EdgeInsets(top: 0, leading: side, bottom: 0, trailing: side),
                    e, slot: 20 + n))
            @MainActor func padded(_ e: LayoutElement) -> LayoutElement {
                PaddingElement(z, EdgeInsets(top: 4, leading: 4, bottom: 4, trailing: 4), e, slot: 15 + n)
            }
            // The whole cell is the button, not only the icon in it. iOS leaves a rim of 4 points around it.
            guard let button = buttons(e).first, buttons(e).count == 1 else { return padded(f) }
            button.isPressedOutside = true
            let cell = EffectElement(z, f, slot: 5 + n)
            cell.setup = { d, _ in
                button.makeButton(d)
                d.dimTint(z.env)
            }
            return padded(cell)
        }
        let row = StackElement(z, .horizontal, spacing: 0, cells, slot: 1)
        return bar(z, row, slot: 2)
    }
    func pick(_ k: Set<ToolbarItemPlacement.K>) -> [(
        ToolbarItemPlacement, _BuildContext, (_BuildContext) -> [LayoutElement]
    )] {
        info.items.filter { k.contains($0.0.k) }
    }
    if !root, !info.backHidden {
        var z = x.child(.at(9), NavStack.self)
        tool(&z.env)
        s.bar.append(
            (
                z.one(
                    Tappable({ stack.pop(to: depth - 1) }) {
                        Image(systemName: "chevron.left").font(.system(size: 19, weight: .semibold, with: .body))
                            .foregroundStyle(.primary).losesTint().frame(width: 44, height: 44).glassEffect()
                    }.accessibilityLabel("Back")), -1
            ))
    }
    if let g = group(0, pick([.leading, .cancel])) {
        s.bar.append((g, -1))
        if s.bar.count > 1 {
            let a = s.bar[0].0
            let b = s.bar[1].0
            s.bar = [(StackElement(x, .horizontal, spacing: 12, [a, b], slot: 21), -1)]
        }
    }
    if let toggle {
        var z = x.child(.at(8), NavStack.self)
        tool(&z.env)
        let button = z.one(
            Tappable(toggle.flip) {
                Image(systemName: "sidebar.left").font(.system(size: 19, weight: .medium, with: .body))
                    .foregroundStyle(.primary).losesTint().frame(width: 44, height: 44).glassEffect()
            }.accessibilityLabel("Toggle Sidebar"))
        s.bar.append((button, isSidebar ? 1 : -1))
    }
    if let g = group(1, pick([.trailing, .confirm])) { s.bar.append((g, 1)) }
    let principal = pick([.principal])
    if !principal.isEmpty {
        var out: [LayoutElement] = []
        for (_, ctx, f) in principal {
            var y = ctx
            tool(&y.env)
            y.env.f.toolbar = false
            out += f(y)
        }
        s.bar.append((StackElement(x, .horizontal, spacing: 8, out, slot: 22), 0))
    } else if let t = info.title {
        let sub = info.subtitle
        s.inline = x.one(
            VStack(spacing: 0) {
                t.font(.headline)
                if let sub { sub.font(.caption).foregroundStyle(.secondary) }
            }.lineLimit(1), 3
        ) {
            limitText(&$0)
            $0.f.foreground = nil
            if let scheme = info.barScheme { $0.f.scheme = scheme }
        }
    }
    let bottom = pick([.bottom])
    if !bottom.isEmpty {
        var y = x.child(.at(12), NavElement.self)
        tool(&y.env)
        var out: [LayoutElement] = []
        for (_, ctx, f) in bottom {
            var q = ctx
            tool(&q.env)
            out += f(q)
        }
        s.bottom = StackElement(
            y, .horizontal, spacing: 8,
            out.enumerated().map { n, e in
                e.traits.spacer
                    ? e
                    : bar(
                        y,
                        {
                            let f = FlexFrameElement(y, slot: 10 + n)
                            f.minW = 44
                            f.minH = 44
                            f.adopt(
                                PaddingElement(
                                    y, EdgeInsets(top: 0, leading: 12, bottom: 0, trailing: 12), e, slot: 20 + n))
                            return f
                        }(), slot: n
                    )
            }, slot: 9)
        if out.count == 1 {
            s.bottom = {
                let f = FlexFrameElement(y, slot: 8)
                f.maxW = .infinity
                f.adopt(s.bottom!)
                return f
            }()
        }
    }
    var titleViews: [LayoutElement] = []
    if large, let t = info.title {
        let sub = info.subtitle
        titleViews.append(
            x.one(
                VStack(alignment: .leading, spacing: 0) {
                    t.font(.largeTitle.bold()).lineLimit(1)
                    if let sub { sub.font(.subheadline).foregroundStyle(.secondary) }
                }.padding(.horizontal, Session.shared.device.margin).padding(.top, 3.67).padding(.bottom, 7.33).frame(
                    maxWidth: .infinity, alignment: .leading), 4
            ) { $0.f.minScale = 0.7 })
    }
    if let search = info.search {
        let field = SearchField(search: search, nav: info, place: s.place)
        if s.place == .title {
            info.hasFieldInTitle = true
            titleViews.append(x.one(field.padding(.horizontal, device.margin).padding(.bottom, 5), 5))
        } else {
            s.field = x.one(field, 5)
        }
        if isSearching {
            if let scopes = info.searchScopes, scopes.isShown(search.text.wrappedValue) { s.scopes = x.one(scopes, 6) }
            if let content = info.searchSuggestions, info.st.picked != search.text.wrappedValue {
                let list = x.one(List { content }.listStyle(.plain), 7) {
                    $0.f.nav = nil
                    $0.f.completeSearch = info.complete
                }
                if hasRows(list) { s.suggestions = list }
            }
        }
    }
    if isSearching, s.place != .title {
        // The bar makes room for the search, or for what it finds.
        (s.bar, s.inline, s.bottom, titleViews) = ([], nil, nil, [])
    }
    if !titleViews.isEmpty {
        info.largeTitle = StackElement(x, .vertical, spacing: 0, titleViews, slot: 23)
        if !large { info.largeTitle!.traits.hideSeparator = true }
    }
    if !large, info.largeTitle != nil { info.st.past = true }
    return s
}
