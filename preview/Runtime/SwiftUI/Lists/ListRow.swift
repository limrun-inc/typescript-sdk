@MainActor final class RowScope { var buttons: [(() -> Void, LayoutElement)] = [] }

/// Sizes of the buttons behind a row. Specs/Lists/Rows.md has the measurements.
enum SwipeAction {
    static let width: CGFloat = 72, height: CGFloat = 44, gap: CGFloat = 10
}

/// One list row: insets, separator, tap target, swipe actions.
final class RowElement: LayoutElement {
    let ins: EdgeInsets, scope: RowScope, minH: CGFloat
    var acc: LayoutElement?, bg: [LayoutElement] = [], actions: [(LayoutElement, HorizontalEdge)] = [],
        slide: Binding<CGFloat>,
        /// Where the row was when a finger took it.
        from: Ref<CGFloat?>, minus: LayoutElement?, selected = false, style = ListStyleKind.insetGrouped
    init(_ c: _BuildContext, _ e: LayoutElement, _ scope: RowScope, _ minH: CGFloat, _ ins: EdgeInsets) {
        self.scope = scope
        self.minH = minH
        self.ins = e.traits.rowInsets ?? ins
        slide = c.local(3, 0)
        from = c.slot(5, CGFloat?.none)
        super.init(c)
        adopt(e)
        traits.swipe = e.traits.swipe
        traits.drag?.isInRow = true
    }
    private var accW: CGFloat { acc?.measure(.unspecified).width ?? 0 }
    private var lead: CGFloat { minus == nil ? 0 : 38 }
    private func inner(_ w: CGFloat) -> Proposal { Proposal(width: max(0, w - ins.w - accW - lead), height: nil) }
    override func compute(_ p: Proposal) -> CGSize {
        let w = p.width ?? 320
        return CGSize(
            width: w, height: max(traits.rowInsets == nil ? minH : 0, kids[0].measure(inner(w)).height + ins.h))
    }
    var actionsWidth: CGFloat {
        actions.isEmpty ? 0 : CGFloat(actions.count) * (SwipeAction.width + SwipeAction.gap) + SwipeAction.gap
    }
    override func arrange(_ p: Proposal) {
        let q = inner(frame.width)
        let s = kids[0].measure(q)
        let r = CGRect(
            x: frame.minX + ins.leading + lead, y: frame.minY + ins.top, width: q.width!, height: frame.height - ins.h)
        kids[0].layout(CGRect(x: r.minX, y: r.midY - s.height / 2, width: s.width, height: s.height), q)
        if let acc {
            let z = acc.measure(.unspecified)
            acc.layout(
                CGRect(
                    x: frame.maxX - ins.trailing - z.width, y: frame.midY - z.height / 2, width: z.width,
                    height: z.height), .unspecified)
        }
        if let minus {
            minus.layout(
                CGRect(x: frame.minX + ins.leading, y: frame.midY - 12, width: 24, height: 24),
                Proposal(width: 24, height: 24))
        }
        for b in bg { place(b, b.measure(Proposal(frame.size)), in: frame, .center, Proposal(frame.size)) }
        for (i, a) in actions.enumerated() {
            let z = CGSize(width: SwipeAction.width, height: max(0, min(frame.height - 8, SwipeAction.height)))
            a.0.layout(
                CGRect(
                    x: frame.maxX - CGFloat(i + 1) * (SwipeAction.width + SwipeAction.gap),
                    y: frame.midY - z.height / 2, width: z.width, height: z.height),
                Proposal(z))
        }
    }
    /// Where the separator under this row starts: where the app says, or else at its first text.
    var separatorStart: CGFloat {
        guide(.listRowSeparatorLeading) ?? first { $0 is TextElement ? $0.frame.minX : nil } ?? kids[0].frame.minX
    }
    /// Where it ends, if the app says so.
    var separatorEnd: CGFloat? { guide(.listRowSeparatorTrailing) }

    private func guide(_ alignment: HorizontalAlignment) -> CGFloat? {
        first { e in
            e.traits.hGuides.first { $0.0 == alignment }.map { e.frame.minX + $0.1(e.dims(e.frame.size)) }
        }
    }
    /// The first answer that a part of the content gives, in reading order and from the inside out.
    private func first(_ answer: (LayoutElement) -> CGFloat?) -> CGFloat? {
        func find(_ e: LayoutElement) -> CGFloat? {
            if e is Native { return nil }
            for k in e.kids { if let x = find(k) { return x } }
            return answer(e)
        }
        return find(kids[0])
    }
    override func emit(_ d: LayerSpec, _ o: CGPoint) {
        for b in bg { b.emitAnchored(d, o) }
        let slide = slide
        let isOpen = slide.wrappedValue != 0
        if isOpen { for a in actions { a.0.emitAnchored(d, o) } }
        let n = box(d, o)
        n.touchability = .solid
        n.look.transform.move.width = slide.wrappedValue
        if selected {
            n.look.contents =
                style == .sidebar && Session.shared.device.isPad
                ? .fill(.capsule, .color(Color.accentColor.rgba(env)))
                : .fill(style.isInColumn ? .capsule : .rectangle, .color(Color.fill.rgba(env)))
        } else if isOpen, bg.isEmpty, style != .plain, !style.isInColumn {
            n.look.contents = .fill(.rounded(26), .color(Color.cell.rgba(env)))
        }
        if let drag = traits.drag {
            drag.attach(to: n, plate: (style == .plain ? Color.systemBackground : .cell).rgba(env))
            if drag.isAway { n.look.opacity = 0.5 }
        }
        // A row with one button is that button.
        if scope.buttons.count == 1 {
            let (action, element) = scope.buttons[0]
            (element as? ButtonElement)?.isPressedOutside = true
            n.semantics = Semantics(.button)
            n.semantics?.isEnabled = element.env.isEnabled
            n.pressedLook = { $0.contents = .fill(.rectangle, .color(RGBA(hex: 0x787880, 0.18))) }
            n.recognizers.append(
                .tap {
                    if isOpen { withAnimation(.snappy) { slide.wrappedValue = 0 } } else { action() }
                })
        }
        if !actions.isEmpty { n.recognizers.append(swipe()) }
        kids[0].emitAnchored(n, frame.origin)
        acc?.emit(n, frame.origin)
        minus?.emit(n, frame.origin)
    }
    private func swipe() -> Recognizer {
        let (w, slide, from) = (actionsWidth, slide, from)
        return Recognizer(
            .drag(distance: 12, .horizontal),
            changed: { d in
                let base = from.v ?? slide.wrappedValue
                from.v = base
                let x = base + d.translation.width
                slide.wrappedValue = x < -w ? -w - (-(x + w)) / 3 : min(0, x)
            },
            ended: { d in
                let v = DragGesture.Value(location: d.location, startLocation: d.start, velocity: d.velocity)
                let x = (from.v ?? 0) + v.predictedEndTranslation.width
                withAnimation(.snappy) { slide.wrappedValue = x < -w / 2 ? -w : 0 }
            },
            reset: { from.v = nil })
    }
}
