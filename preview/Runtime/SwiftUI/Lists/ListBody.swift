final class ListBodyElement: LayoutElement {
    struct Sec { var header: LayoutElement?, rows: [RowElement], footer: LayoutElement? }
    let secs: [Sec], style: ListStyleKind
    /// The place that is kept free for something dragged: before a row, or after the last one.
    struct Gap: Equatable { var section: Int, row: Int }
    private let gap: Binding<Gap?>
    private var gapFrame: CGRect?
    init(_ c: _BuildContext, _ s: [Sec], _ st: ListStyleKind, _ gap: Binding<Gap?>) {
        secs = s
        self.gap = gap
        style = st
        super.init(c, 3)
        kids = s.flatMap { [$0.header, $0.footer].compactMap { $0 } + $0.rows }
    }
    private var side: CGFloat { style.side }
    private var inset: CGFloat { style.rowInset }
    /// The space between two sections of a grouped list.
    private static func gap(after hasFooter: Bool, before hasHeader: Bool) -> CGFloat {
        switch (hasFooter, hasHeader) {
        case (true, true): 16.4
        case (true, false): 23.3
        case (false, true): 27.7
        case (false, false): 35.7
        }
    }
    private func run(_ w: CGFloat, _ put: ((LayoutElement, CGRect) -> Void)? = nil) -> CGFloat {
        // Under a large title sections start higher, and right away without a header or a search field.
        let isTitled =
            env.f.nav.map { $0.largeTitle != nil && !$0.hasFieldInTitle } == true && secs.first?.header == nil
        let isBare = env.f.nav.map { $0.title != nil && $0.largeTitle == nil } != false && secs.first?.header == nil
        gapFrame = nil
        var y: CGFloat = style == .plain || style.isInColumn || isTitled ? 0 : isBare ? 35 : 10
        for (i, s) in secs.enumerated() {
            if i > 0, style != .plain {
                y +=
                    env.f.listSectionSpacing.gaps.map { s.header == nil ? $0.plain : $0.beforeHeader }
                    ?? Self.gap(after: secs[i - 1].footer != nil, before: s.header != nil)
            }
            if let h = s.header {
                let x = side + inset
                let z = h.measure(Proposal(width: w - 2 * x, height: nil))
                y += style == .plain ? 10 : 0
                put?(h, CGRect(x: x, y: y, width: z.width, height: z.height))
                y += z.height + (style == .plain ? 8 : 10)
            }
            func open(_ j: Int) {
                guard gap.wrappedValue == Gap(section: i, row: j) else { return }
                let height = env.defaultMinListRowHeight
                gapFrame = CGRect(x: side, y: y, width: w - 2 * side, height: height)
                y += height
            }
            for (j, r) in s.rows.enumerated() {
                open(j)
                if j > 0 { y += env.f.listRowSpacing }
                let z = r.measure(Proposal(width: w - 2 * side, height: nil))
                put?(r, CGRect(x: side, y: y, width: w - 2 * side, height: z.height))
                y += z.height
            }
            open(s.rows.count)
            if let f = s.footer {
                let x = side + inset
                let z = f.measure(Proposal(width: w - 2 * x, height: nil))
                y += 8
                put?(f, CGRect(x: x, y: y, width: z.width, height: z.height))
                y += z.height
            }
        }
        return y + (style == .plain ? 0 : 20)
    }
    override func compute(_ p: Proposal) -> CGSize {
        let w = p.width ?? 320
        return CGSize(width: w, height: run(w))
    }
    override func arrange(_ p: Proposal) {
        _ = run(frame.width) { e, r in
            let q = r.offsetBy(dx: self.frame.minX, dy: self.frame.minY)
            e.layout(q, Proposal(q.size))
        }
    }
    override func emit(_ d: LayerSpec, _ o: CGPoint) {
        var (d, o) = (d, o)
        if secs.contains(where: { $0.rows.contains { $0.traits.insertion != nil } }) {
            let around = box(d, o, slot: 28)
            around.touchability = .solid
            around.react = { $0.drop = self.dropTarget }
            (d, o) = (around, frame.origin)
        }
        for (i, s) in secs.enumerated() {
            s.header?.emitAnchored(d, o)
            s.footer?.emitAnchored(d, o)
            var host = d
            var org = o
            let isGrouped = style != .plain && !style.isInColumn
            let isApart = env.f.listRowSpacing > 0
            /// A card behind some rows, which are drawn in it.
            func card(_ rows: ArraySlice<RowElement>, _ id: Int) {
                guard isGrouped, let f = rows.first?.frame, let l = rows.last?.frame else { return }
                var r = CGRect(x: f.minX, y: f.minY, width: f.width, height: l.maxY - f.minY)
                if !isApart, let hole, gap.wrappedValue?.section == i { r = r.union(hole) }
                let shape = side > 0 ? Silhouette.rounded(min(26, r.height / 2)) : .rectangle
                let group = LayerSpec(id, r.offsetBy(dx: -o.x, dy: -o.y))
                group.timing = env.f.animation?.timing
                group.look.clip = shape
                if !rows.allSatisfy({ !$0.bg.isEmpty }) {
                    group.look.contents = .fill(shape, .color(Color.cell.rgba(env)))
                }
                d.add(group)
                host = group
                org = r.origin
            }
            let hole = gapFrame?.offsetBy(dx: frame.minX, dy: frame.minY)
            if !isApart { card(s.rows[...], extra(i)) }
            for (j, r) in s.rows.enumerated() {
                if isApart { card(s.rows[j...j], r.extra(0)) }
                r.emitAnchored(host, org)
                if isApart, isGrouped { continue }
                if style != .sidebar, j < s.rows.count - 1 || style == .plain || style == .column,
                    !r.traits.hideSeparator,
                    !(j + 1 < s.rows.count && s.rows[j + 1].traits.hideSeparator && r.traits.hideSeparator)
                {
                    let x = r.separatorStart
                    let line = r.box(
                        host, org, .fill(.rectangle, .color((r.traits.separatorTint ?? .rowSeparator).rgba(env))),
                        slot: 30,
                        rect: CGRect(
                            x: x, y: r.frame.maxY - 1, width: max(0, (r.separatorEnd ?? r.frame.maxX - inset) - x),
                            height: 1))
                    line.touchability = .off
                }
            }
            if isGrouped, !isApart, let hole, gap.wrappedValue?.section == i {
                box(host, org, .fill(.rectangle, .color(Color.groupedBackground.rgba(env))), slot: 29, rect: hole)
                    .touchability = .off
            }
        }
    }

    // MARK: Dropping

    /// The gap for something at a place: before the row there, once it is past the middle of what lies between.
    private func gap(at p: CGPoint, for cargo: Any) -> Gap? {
        let y = p.y + frame.minY
        if let gapFrame, gapFrame.offsetBy(dx: 0, dy: frame.minY).insetBy(dx: 0, dy: -1).minY <= y,
            y <= gapFrame.maxY + frame.minY
        {
            return gap.wrappedValue
        }
        for (i, s) in secs.enumerated() {
            guard let j = s.rows.firstIndex(where: { $0.frame.minY <= y && y < $0.frame.maxY }) else { continue }
            guard s.rows[j].traits.insertion?.0.accepts(cargo) == true else { return nil }
            return Gap(section: i, row: y < s.rows[j].frame.midY ? j : j + 1)
        }
        return gap.wrappedValue
    }
    private var dropTarget: DropTarget {
        let gap = gap
        return DropTarget(
            accepts: { cargo in
                self.secs.contains { $0.rows.contains { $0.traits.insertion?.0.accepts(cargo) == true } }
            },
            moved: { cargo, place in
                let new = self.gap(at: place, for: cargo)
                if new != gap.wrappedValue { withAnimation(.snappy(duration: 0.3)) { gap.wrappedValue = new } }
                return new == nil ? .refuses : .copies
            },
            left: { if gap.wrappedValue != nil { withAnimation(.snappy(duration: 0.3)) { gap.wrappedValue = nil } } },
            dropped: { cargo, place in
                let there = self.gap(at: place, for: cargo)
                withAnimation { gap.wrappedValue = nil }
                guard let there else { return }
                let rows = self.secs[there.section].rows
                let isLast = there.row == rows.count
                guard let (insertion, index) = rows[isLast ? there.row - 1 : there.row].traits.insertion else { return }
                withAnimation { insertion.insert(cargo, isLast ? index + 1 : index) }
            })
    }
}

struct ListCore<C: View>: _Primitive {
    let c: C, form: Bool
    var pick: ((AnyHashable) -> Void)?, picked: ((AnyHashable) -> Bool)?
    /// On a phone, choosing a row in a column of a split view opens the next column.
    var opensNext = false
    func _build(_ x: _BuildContext) -> [LayoutElement] {
        let style = form && x.env.f.listStyle == .plain ? .insetGrouped : x.env.f.listStyle
        let editing = x.env.editMode?.wrappedValue.isEditing ?? false
        let e = scroll(x, .vertical) { y in
            let rows = y.build(c, 1) {
                $0.f.inList = true
                $0.f.listStyle = style
                $0.f.inForm = form
                $0.f.inRow = true
                $0.f.axis = nil
            }
            var secs: [ListBodyElement.Sec] = []
            var n = 0
            let inset = style.rowInset
            @MainActor func row(_ e: LayoutElement) -> RowElement {
                n += 1
                let sc = RowScope()
                collect(e, sc)
                let rc = _BuildContext(
                    node: y.child(.id(AnyHashable([AnyHashable("row"), AnyHashable(e.domID)])), RowElement.self).node,
                    env: y.env)
                let r = RowElement(
                    rc, e, sc, rc.env.defaultMinListRowHeight,
                    EdgeInsets(top: 15, leading: inset, bottom: 15, trailing: inset))
                r.style = style
                if e.traits.anchor {
                    e.traits.anchor = false
                    r.traits.anchor = true
                    for (k, v) in Session.shared.scrollTargets where v == e.domID {
                        Session.shared.scrollTargets[k] = r.domID
                    }
                }
                if let b = e.traits.rowBackground { r.bg = b(rc.child(.at(1), RowElement.self)) }
                let badge = e.traits.badge
                let dis = e.traits.disclosure || opensNext && e.traits.tag != nil
                if badge != nil || dis {
                    r.acc = rc.one(
                        HStack(spacing: 12) {
                            if let badge { Text(badge).foregroundStyle(.secondary) }
                            if dis {
                                Image(systemName: "chevron.right")
                                    .font(.system(size: 13, weight: .semibold, with: .body)).foregroundStyle(.tertiary)
                            }
                        }.padding(.leading, badge == nil ? 12 : 10), 2)
                }
                if let del = e.traits.delete {
                    if editing {
                        r.minus = rc.one(
                            Tappable({ withAnimation { del() } }) {
                                Image(systemName: "minus.circle.fill").font(.system(size: 20)).foregroundStyle(.red)
                            }, 4)
                    }
                    if e.traits.swipe.isEmpty {
                        r.actions = [
                            (
                                rc.one(
                                    MenuRow(
                                        scope: MenuScope(.swipe) { r.slide.wrappedValue = 0 }, role: .destructive,
                                        action: { withAnimation { del() } },
                                        label: Image(systemName: "trash.fill").accessibilityLabel("Delete")), 5),
                                .trailing
                            )
                        ]
                    }
                }
                var k = 0
                for s in e.traits.swipe where s.0 == .trailing {
                    var sc = rc.child(.at(40 + k), MenuScope.self)
                    sc.env.f.menu = MenuScope(.swipe) { withAnimation { r.slide.wrappedValue = 0 } }
                    for a in s.2(sc) {
                        r.actions.append((a, .trailing))
                        k += 1
                    }
                }
                if let pick, let t = e.traits.tag, sc.buttons.isEmpty {
                    r.selected = picked?(t) ?? false
                    if r.selected, style == .sidebar {
                        texts(e).forEach { $0.standOut(onTint: Session.shared.device.isPad) }
                    }
                    sc.buttons.append(({ if opensNext { withAnimation(.nav) { pick(t) } } else { pick(t) } }, r))
                }
                return r
            }
            var loose: [RowElement] = []
            @MainActor func flush() {
                if !loose.isEmpty {
                    secs.append(.init(header: nil, rows: loose, footer: nil))
                    loose = []
                }
            }
            for e in rows {
                if let s = e as? SectionElement {
                    flush()
                    secs.append(.init(header: s.header, rows: s.rows.map(row), footer: s.footer))
                } else {
                    loose.append(row(e))
                }
            }
            flush()
            return ListBodyElement(y, secs, style, y.local(70, nil))
        }
        let bg =
            x.env.f.scrollBackgroundHidden || style == .sidebar
            ? nil : style == .plain || style == .column ? Color.systemBackground : Color.groupedBackground
        return [
            DecorationElement(
                x, main: GreedyElement(x, e),
                decor: bg.map { [ListBackgroundElement(x, $0)] } ?? [],
                over: false,
                .center, bleed: .all)
        ]
    }
    private func collect(_ e: LayoutElement, _ s: RowScope) {
        if let b = e as? ButtonElement, b.fillsRow {
            s.buttons.append((b.env.isEnabled ? b.action : {}, b))
        } else if e is InputElement || e is ButtonElement {
            s.buttons += [({}, e), ({}, e)]
        } else {
            e.kids.forEach { collect($0, s) }
        }
    }
}

/// The color behind a list. On the glass of a half open sheet there is none.
final class ListBackgroundElement: LayoutElement {
    let color: Color
    init(_ c: _BuildContext, _ color: Color) {
        self.color = color
        super.init(c, 4)
    }
    override func compute(_ p: Proposal) -> CGSize { CGSize(width: p.width ?? 10, height: p.height ?? 10) }
    override func emit(_ d: LayerSpec, _ o: CGPoint) {
        // Whether the sheet is half open is known only after its content was built.
        box(d, o, env.f.surface?.isGlass == true ? .none : .fill(.rectangle, .color(color.rgba(env))))
    }
}

/// Takes all the space offered, as lists do.
final class GreedyElement: LayoutElement {
    init(_ c: _BuildContext, _ e: LayoutElement) {
        super.init(c, 5)
        kids = [e]
    }
    override func compute(_ p: Proposal) -> CGSize {
        let s = p.width == nil || p.height == nil ? kids[0].measure(p) : .zero
        return CGSize(width: p.width ?? s.width, height: p.height ?? s.height)
    }
}
