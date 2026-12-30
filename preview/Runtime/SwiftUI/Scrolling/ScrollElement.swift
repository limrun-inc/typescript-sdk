extension Components.ScrollView: Keeps {
    var kept: String? { offset == .zero ? nil : KeptValue.text(offset) }
}

final class ScrollElement: LayoutElement {
    private let node: StateNode
    let axes: Axis.Set, st: ScrollBox
    private let view: Components.ScrollView
    var bg: Color?
    /// Who wants to know about the place, the phase and the view that is shown.
    var onGeometry: [(ScrollGeometry) -> Void] = [],
        onPhase: [(ScrollPhase, ScrollPhase, ScrollPhaseChangeContext) -> Void] = [],
        follow: (anchor: UnitPoint?, report: (ScrollPosition) -> Void)?
    /// Where the app wants it to go.
    var wanted: ScrollPosition?
    private var sides = EdgeInsets(), targets: [(id: AnyHashable?, rect: CGRect)] = []
    private var top: CGFloat = 0, bottom: CGFloat = 0, content = CGSize.zero, title: LayoutElement?,
        titleH: CGFloat = 0,
        outer = CGRect.zero
    init(_ c: _BuildContext, _ a: Axis.Set, _ st: ScrollBox, _ k: LayoutElement) {
        axes = a
        node = c.node
        self.st = st
        view = c.slot(100, Components.ScrollView()).v
        super.init(c)
        kids = [k]
        st.id = domID
    }
    override func passedH(_ a: HorizontalAlignment, _ s: CGSize) -> CGFloat? { nil }
    override func passedV(_ a: VerticalAlignment, _ s: CGSize) -> CGFloat? { nil }
    private var v: Bool { axes.contains(.vertical) }
    private var hz: Bool { axes.contains(.horizontal) }
    private var m: EdgeInsets { env.f.scrollContentMargins }
    private func inner(_ p: Proposal) -> Proposal {
        Proposal(
            width: hz ? nil : p.width.map { max(0, $0 - m.w) }, height: v ? nil : p.height.map { max(0, $0 - m.h) })
    }
    override func compute(_ p: Proposal) -> CGSize {
        let s = kids[0].measure(inner(p))
        return CGSize(
            width: hz ? p.width ?? s.width : max(s.width + m.w, 0), height: v ? p.height ?? s.height : s.height + m.h)
    }
    override func arrange(_ p: Proposal) {
        let safe = SafeArea.current
        outer = frame
        // A full-width scroller keeps its indicators at the screen edge.
        if v, !hz,
            frame.width >= safe.rect.width - 0.5 || abs(frame.midX - safe.rect.midX) < 0.5 && env.f.nav?.scroller == nil
        {
            outer.origin.x = min(outer.minX, safe.rect.minX)
            outer.size.width = max(outer.width, safe.rect.width)
        }
        outer = safe.expand(outer, v && hz ? [.vertical] : v ? .all : hz ? [.horizontal] : [])
        top = frame.minY - outer.minY + m.top
        bottom = outer.maxY - frame.maxY + m.bottom
        if let n = env.f.nav, v, n.scroller == nil, frame.minY <= safe.rect.minY + 0.5, n.hostsTitle {
            n.scroller = self
            title = n.largeTitle
            titleH = title?.measure(Proposal(width: safe.rect.width, height: nil)).height ?? 0
        }
        st.size = CGSize(width: frame.width, height: frame.height)
        st.axis = v ? .vertical : .horizontal
        let q = inner(Proposal(frame.size))
        let s = kids[0].measure(q)
        /// How far content that does not fill the view moves towards the anchor.
        let short = env.f.scrollAnchors.short
        let y0 = outer.minY + top + titleH + max(0, frame.height - m.h - titleH - s.height) * (short?.y ?? 0)
        title?.layout(
            CGRect(x: safe.rect.minX, y: outer.minY + top, width: safe.rect.width, height: titleH),
            Proposal(width: safe.rect.width, height: titleH))
        let x =
            hz
            ? frame.minX + m.leading + max(0, frame.width - m.w - s.width) * (short?.x ?? 0)
            : frame.minX + m.leading + (frame.width - m.w - s.width) / 2
        // Content shorter than a horizontal scroller is centred on the cross axis.
        let y = v ? y0 : frame.minY + m.top + (frame.height - m.h - s.height) / 2
        SafeArea.current = SafeArea(container: CGRect(x: -1e6, y: -1e6, width: 3e6, height: 3e6), insets: .init())
        let space = GeometryProxy.spaces["_scroll"]
        GeometryProxy.spaces["_scroll"] = GeometryProxy.scrolled(frame, by: GeometryProxy.scrollers)
        GeometryProxy.scrollers.append(st)
        kids[0].layout(CGRect(x: x, y: y, width: s.width, height: s.height), q)
        GeometryProxy.scrollers.removeLast()
        GeometryProxy.spaces["_scroll"] = space
        SafeArea.current = safe
        sides = EdgeInsets(
            top: v ? top + titleH : 0, leading: hz ? frame.minX - outer.minX + m.leading : 0, bottom: v ? bottom : 0,
            trailing: hz ? outer.maxX - frame.maxX + m.trailing : 0)
        targets = []
        if env.scrollBehavior != nil || follow != nil { findTargets(kids[0]) }
        content = CGSize(
            width: hz ? max(s.width + m.w + outer.width - frame.width, 0) : outer.width,
            height: v ? top + titleH + s.height + bottom : outer.height)
    }
    override func emit(_ d: LayerSpec, _ o: CGPoint) {
        let (view, st, nav, titleH) = (view, st, env.f.nav, titleH)
        view.appearance = Appearance(env)
        view.contentSize = content
        view.isEnabled = !env.f.scrollDisabled
        (view.scrollsAcross, view.scrollsDown) = (hz, v)
        view.isPaging = env.scrollBehavior is PagingScrollTargetBehavior
        view.anchors = (env.f.scrollAnchors.start?.point, env.f.scrollAnchors.change?.point)
        view.endsEditing = env.f.scrollEndsEditing
        view.showsIndicators = env.f.indicators
        // Only vertical scrollers bounce when everything fits.
        view.alwaysBounces = env.f.scrollBounces ?? v
        view.indicatorInsets = (top, bottom)
        view.clipsContent = env.f.scrollClips
        let slack = content.height - outer.height
        let behavior = env.scrollBehavior
        view.target =
            behavior == nil || view.isPaging ? nil : { [unowned self] in choose(behavior!, $0, speed: $1, from: $2) }
        let (hears, onPhase, follow) = (onGeometry, onPhase, follow)
        view.phaseChanged = { [unowned self] old, new, speed in
            let context = ScrollPhaseChangeContext(
                geometry: geometry(view.offset), velocity: CGVector(dx: speed.x / 1000, dy: speed.y / 1000))
            for f in onPhase { f(ScrollPhase(old), ScrollPhase(new), context) }
        }
        let isTitled = nav?.scroller === self
        view.scrolled = { [unowned self] p in
            let moved = st.offset != p.y || st.across != p.x
            (st.across, st.offset) = (p.x, p.y)
            for f in hears { f(geometry(p)) }
            if let follow, moved, view.phase != .animating { follow.report(shown(at: p, follow.anchor)) }
            if isTitled { nav?.scrolled(p.y > max(4, titleH - 14), p.y > 2, atEnd: slack - p.y < 4) }
            if st.tracked, moved { _invalidate() }
        }
        view.refresh = env.f.refresh.map { r in
            {
                Task { @MainActor in
                    await r.f()
                    view.endRefreshing()
                }
            }
        }
        scrollToKept(slack)
        if !hears.isEmpty {
            Session.shared.afterCommit.append { [self] in for f in hears { f(geometry(view.offset)) } }
        }
        if let wanted {
            let isAnimated = Session.shared.transaction != nil
            Session.shared.afterCommit.append { [self] in go(to: wanted, isAnimated) }
        }
        let n = box(d, o, rect: outer)
        n.component = view
        title?.emit(n, outer.origin)
        kids[0].emitAnchored(n, outer.origin)
    }
    func flash() { view.flashIndicator() }

    /// The part of the view that no bar and no margin covers.
    private var container: CGSize { CGSize(width: outer.width - sides.w, height: outer.height - sides.h) }
    private func geometry(_ offset: CGPoint) -> ScrollGeometry {
        ScrollGeometry(
            contentOffset: CGPoint(x: offset.x - sides.leading, y: offset.y - sides.top),
            contentSize: CGSize(width: content.width - sides.w, height: content.height - sides.h),
            contentInsets: sides, containerSize: container)
    }

    private func inContent(_ rect: CGRect) -> CGRect {
        rect.offsetBy(dx: -outer.minX - sides.leading, dy: -outer.minY - sides.top)
    }
    private func find(_ id: AnyHashable, in e: LayoutElement) -> CGRect? {
        if e.traits.scrollID == id { return inContent(e.frame) }
        for kid in e.kids { if let rect = find(id, in: kid) { return rect } }
        return nil
    }

    private func findTargets(_ e: LayoutElement) {
        func add(_ e: LayoutElement) {
            targets.append((e.traits.scrollID, inContent(e.frame)))
        }
        if e.traits.isScrollTarget { return add(e) }
        guard e.traits.scrollTargets else { return e.kids.forEach(findTargets) }
        var layout = e
        while !(layout is StackElement), layout.kids.count == 1 { layout = layout.kids[0] }
        layout.kids.forEach(add)
    }

    /// Lets the app's behavior choose where to stop.
    private func choose(
        _ behavior: any ScrollTargetBehavior, _ rest: CGPoint, speed: CGPoint, from: CGPoint
    ) -> CGPoint {
        var target = ScrollTarget(rect: CGRect(origin: rest, size: container))
        behavior.updateTarget(
            &target,
            context: ScrollTargetBehaviorContext(
                originalTarget: ScrollTarget(rect: CGRect(origin: from, size: container)),
                velocity: CGVector(dx: speed.x / 1000, dy: speed.y / 1000), contentSize: geometry(.zero).contentSize,
                containerSize: container, axes: axes, released: view.offset, targets: targets.map(\.rect),
                environment: env))
        guard let anchor = target.anchor else { return target.rect.origin }
        return start(of: target.rect, anchor)
    }
    /// The offset that puts a point of a view at the same point of the container.
    private func start(of rect: CGRect, _ anchor: UnitPoint) -> CGPoint {
        CGPoint(
            x: rect.minX + (rect.width - container.width) * anchor.x,
            y: rect.minY + (rect.height - container.height) * anchor.y)
    }
    /// The view closest to the anchor, or that someone scrolled if the app did not say which views count.
    private func shown(at offset: CGPoint, _ anchor: UnitPoint?) -> ScrollPosition {
        func distance(_ rect: CGRect) -> CGFloat {
            let place = start(of: rect, anchor ?? .topLeading)
            return (hz ? abs(place.x - offset.x) : 0) + (v ? abs(place.y - offset.y) : 0)
        }
        let id = targets.filter { $0.id != nil }.min { distance($0.rect) < distance($1.rect) }?.id
        return id.map { ScrollPosition(shown: $0) } ?? .user
    }
    private func go(to position: ScrollPosition, _ isAnimated: Bool) {
        var place = view.offset
        if let id = position.id {
            guard let rect = find(id, in: kids[0]) else { return }
            let to = start(of: rect, position.anchor ?? follow?.anchor ?? .topLeading)
            if hz { place.x = to.x }
            if v { place.y = to.y }
        }
        switch position.edge {
        case .top: place.y = 0
        case .bottom: place.y = .greatestFiniteMagnitude
        case .leading: place.x = 0
        case .trailing: place.x = .greatestFiniteMagnitude
        case nil: break
        }
        if let x = position.x { place.x = x }
        if let y = position.y { place.y = y }
        if place != view.offset { view.scroll(to: place, isAnimated: isAnimated) }
    }

    /// Goes to where the last build of the app was, once there is enough to scroll that far.
    private func scrollToKept(_ slack: CGFloat) {
        guard let text = node.kept?.has(100, for: node), let place = KeptValue.value(text, as: CGPoint.self),
            !v || slack >= place.y - 1
        else { return }
        _ = node.kept?.take(100, for: node)
        Session.shared.afterCommit.append { [view] in view.scroll(to: place, isAnimated: false) }
    }
}

@MainActor func scroll(_ c: _BuildContext, _ a: Axis.Set, _ make: (_BuildContext) -> LayoutElement) -> ScrollElement {
    let st = c.slot(20, ScrollBox()).v
    var x = c
    if a.contains(.vertical) { x.env.f.geoScroll = st }
    let e = ScrollElement(c, a, st, make(x))
    return e
}

@MainActor func findScroll(_ e: LayoutElement) -> ScrollElement? {
    if let s = e as? ScrollElement { return s }
    for k in e.kids { if let s = findScroll(k) { return s } }
    return nil
}
