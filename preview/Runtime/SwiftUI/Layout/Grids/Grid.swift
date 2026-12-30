final class GridRowElement: LayoutElement {
    var a: VerticalAlignment?
    init(_ c: _BuildContext, _ a: VerticalAlignment?, _ k: [LayoutElement]) {
        self.a = a
        super.init(c)
        kids = k
    }
}

final class GridElement: LayoutElement {
    let a: Alignment, hs: CGFloat, vs: CGFloat?
    init(_ c: _BuildContext, _ a: Alignment, _ h: CGFloat?, _ v: CGFloat?, _ k: [LayoutElement]) {
        self.a = a
        hs = h ?? 8
        vs = v
        super.init(c)
        kids = k
    }
    private var rows: [[LayoutElement]] { kids.map { ($0 as? GridRowElement)?.kids ?? [$0] } }
    /// The widest gap that two cells above each other want.
    private func gap(_ above: LayoutElement, _ below: LayoutElement) -> CGFloat {
        func cell(_ row: LayoutElement, _ i: Int) -> LayoutElement? {
            guard row is GridRowElement else { return row }
            return i < row.kids.count ? row.kids[i] : nil
        }
        let gaps = (0..<max(above.kids.count, below.kids.count, 1)).compactMap { i in
            cell(above, i).flatMap { a in cell(below, i).map { EdgeKind.gap(a.edge(false), $0.edge(true)) } }
        }
        return gaps.max() ?? 8
    }
    private func run(_ p: Proposal, _ put: ((LayoutElement, CGRect, Alignment, Proposal) -> Void)? = nil) -> CGSize {
        let n = kids.compactMap { ($0 as? GridRowElement)?.kids.reduce(0) { $0 + ($1.traits.columns ?? 1) } }.max() ?? 1
        var ideal = [CGFloat](repeating: 0, count: n)
        var flexible = [Bool](repeating: false, count: n)
        // One cell decides for its whole column.
        var alignments = [HorizontalAlignment?](repeating: nil, count: n)
        for case let r as GridRowElement in kids {
            var c = 0
            for e in r.kids {
                let span = e.traits.columns ?? 1
                if c < n, let own = e.traits.columnAlignment { alignments[c] = own }
                if span == 1, c < n {
                    let w = e.measure(Proposal(width: nil, height: nil)).width
                    ideal[c] = max(ideal[c], w)
                    if e.measure(Proposal(width: 10_000, height: nil)).width > max(w, 5000) { flexible[c] = true }
                }
                c += span
            }
        }
        // A view outside the rows, such as a divider, makes the columns wider if it wants more than they have.
        let wide =
            kids.filter { !($0 is GridRowElement) }
            .map { $0.measure(Proposal(width: p.width, height: nil)).width }.max() ?? 0
        let missing = wide - ideal.reduce(0, +) - CGFloat(n - 1) * hs
        if missing > 0, !flexible.contains(true) { for i in 0..<n { ideal[i] += missing / CGFloat(n) } }
        let room = p.width.map { $0 - CGFloat(n - 1) * hs }
        let sum = ideal.reduce(0, +)
        if let room, room.isFinite {
            let k = flexible.filter { $0 }.count
            if k > 0 {
                let fixed = zip(ideal, flexible).reduce(0) { $0 + ($1.1 ? 0 : $1.0) }
                for i in 0..<n where flexible[i] { ideal[i] = max(0, room - fixed) / CGFloat(k) }
            } else if sum > room {
                var left = room
                var m = n
                for i in (0..<n).sorted(by: { ideal[$0] < ideal[$1] }) {
                    ideal[i] = min(ideal[i], left / CGFloat(m))
                    left -= ideal[i]
                    m -= 1
                }
            }
        }
        let total = ideal.reduce(0, +) + CGFloat(n - 1) * hs
        var y: CGFloat = 0
        for (ri, r) in rows.enumerated() {
            if ri > 0 { y += vs ?? gap(kids[ri - 1], kids[ri]) }
            var c = 0
            var x: CGFloat = 0
            var boxes: [(LayoutElement, CGFloat, CGFloat, HorizontalAlignment)] = []
            if !(kids[ri] is GridRowElement) {
                boxes = [(r[0], 0, total, a.horizontal)]
            } else {
                for e in r {
                    let s = min(e.traits.columns ?? 1, n - c)
                    let w = ideal[c..<max(c, c + s)].reduce(0, +) + CGFloat(max(0, s - 1)) * hs
                    boxes.append((e, x, w, c < n ? alignments[c] ?? a.horizontal : a.horizontal))
                    x += w + hs
                    c += s
                }
            }
            let h = boxes.map { $0.0.measure(Proposal(width: $0.2, height: nil)).height }.max() ?? 0
            for b in boxes {
                put?(
                    b.0, CGRect(x: b.1, y: y, width: b.2, height: h),
                    Alignment(horizontal: b.3, vertical: (kids[ri] as? GridRowElement)?.a ?? a.vertical),
                    Proposal(width: b.2, height: h))
            }
            y += h
        }
        return CGSize(width: total, height: y)
    }
    override func compute(_ p: Proposal) -> CGSize { run(p) }
    override func arrange(_ p: Proposal) {
        _ = run(p) { e, r, a, q in
            self.place(e, e.measure(q), in: r.offsetBy(dx: self.frame.minX, dy: self.frame.minY), a, q)
        }
    }
}

public struct Grid<Content: View>: _Primitive {
    let a: Alignment, h: CGFloat?, v: CGFloat?, c: Content
    public init(
        alignment: Alignment = .center, horizontalSpacing: CGFloat? = nil, verticalSpacing: CGFloat? = nil,
        @ViewBuilder content: () -> Content
    ) {
        a = alignment
        h = horizontalSpacing
        v = verticalSpacing
        c = content()
    }
    public func _build(_ x: _BuildContext) -> [LayoutElement] {
        [GridElement(x, a, h, v, x.build(c) { $0.f.axis = nil })]
    }
}

public struct GridRow<Content: View>: _Primitive {
    let a: VerticalAlignment?, c: Content
    public init(alignment: VerticalAlignment? = nil, @ViewBuilder content: () -> Content) {
        a = alignment
        c = content()
    }
    public func _build(_ x: _BuildContext) -> [LayoutElement] { [GridRowElement(x, a, x.build(c))] }
}
