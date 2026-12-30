public struct GridItem: Sendable {
    public enum Size: Sendable {
        case fixed(CGFloat), flexible(minimum: CGFloat = 10, maximum: CGFloat = .infinity), adaptive(
            minimum: CGFloat, maximum: CGFloat = .infinity)
    }
    public var size: Size, spacing: CGFloat?, alignment: Alignment?
    public init(_ s: Size = .flexible(), spacing: CGFloat? = nil, alignment: Alignment? = nil) {
        size = s
        self.spacing = spacing
        self.alignment = alignment
    }
}

final class LazyGridElement: LayoutElement {
    let axis: Axis, items: [GridItem], gap: CGFloat, a: Alignment
    init(_ c: _BuildContext, _ axis: Axis, _ items: [GridItem], _ gap: CGFloat?, _ a: Alignment, _ k: [LayoutElement]) {
        self.axis = axis
        self.items = items
        self.gap = gap ?? k.first.map { EdgeKind.gap($0.edge(false), $0.edge(true)) } ?? 8
        self.a = a
        super.init(c)
        kids = k
    }
    private func tracks(_ total: CGFloat) -> [(CGFloat, CGFloat, Alignment?)] {
        var left = total - items.dropLast().reduce(0) { $0 + ($1.spacing ?? 8) }
        for i in items { if case .fixed(let f) = i.size { left -= f } }
        var flex = items.filter { if case .fixed = $0.size { false } else { true } }.count
        var out: [(CGFloat, CGFloat, Alignment?)] = []
        var x: CGFloat = 0
        for i in items {
            let sp = i.spacing ?? 8
            switch i.size {
            case .fixed(let f):
                out.append((x, f, i.alignment))
                x += f + sp
            case .flexible(let lo, let hi):
                let w = max(0, left / CGFloat(flex)).clamp(lo, hi)
                left -= w
                flex -= 1
                out.append((x, w, i.alignment))
                x += w + sp
            case .adaptive(let lo, let hi):
                let room = max(lo, left / CGFloat(flex))
                left -= room
                flex -= 1
                let n = max(1, Int((room + sp) / (max(1, lo) + sp)))
                let w = ((room - CGFloat(n - 1) * sp) / CGFloat(n)).clamp(nil, hi)
                for _ in 0..<n {
                    out.append((x, w, i.alignment))
                    x += w + sp
                }
            }
        }
        return out
    }
    private func run(_ p: Proposal, _ put: ((LayoutElement, CGRect, Alignment, Proposal) -> Void)? = nil) -> CGSize {
        let v = axis == .vertical
        let t = tracks((v ? p.width : p.height) ?? CGFloat(items.count) * 100)
        var m: CGFloat = 0
        var i = 0
        let cross = (t.last?.0 ?? 0) + (t.last?.1 ?? 0)
        func full(_ e: LayoutElement) {
            let q = v ? Proposal(width: cross, height: nil) : Proposal(width: nil, height: cross)
            let s = e.measure(q)
            if m > 0 { m += gap }
            put?(
                e,
                v
                    ? CGRect(x: 0, y: m, width: cross, height: s.height)
                    : CGRect(x: m, y: 0, width: s.width, height: cross), .leading, q)
            m += v ? s.height : s.width
        }
        func cells(_ k: ArraySlice<LayoutElement>) {
            var i = k.startIndex
            while i < k.endIndex {
                let row = Array(k[i..<min(i + t.count, k.endIndex)])
                let qs = row.indices.map {
                    v ? Proposal(width: t[$0].1, height: nil) : Proposal(width: nil, height: t[$0].1)
                }
                let h =
                    row.indices.map { v ? row[$0].measure(qs[$0]).height : row[$0].measure(qs[$0]).width }.max() ?? 0
                if m > 0 { m += gap }
                for j in row.indices {
                    put?(
                        row[j],
                        v
                            ? CGRect(x: t[j].0, y: m, width: t[j].1, height: h)
                            : CGRect(x: m, y: t[j].0, width: h, height: t[j].1), t[j].2 ?? a, qs[j])
                }
                m += h
                i += t.count
            }
        }
        while i < kids.count {
            if let s = kids[i] as? SectionElement {
                if let h = s.header { full(h) }
                cells(s.rows[...])
                if let f = s.footer { full(f) }
                i += 1
                continue
            }
            var j = i
            while j < kids.count, !(kids[j] is SectionElement) { j += 1 }
            cells(kids[i..<j])
            i = j
        }
        return v ? CGSize(width: cross, height: m) : CGSize(width: m, height: cross)
    }
    override func compute(_ p: Proposal) -> CGSize {
        let s = run(p)
        return axis == .vertical
            ? CGSize(width: max(s.width, p.width.map { $0.isFinite ? $0 : 0 } ?? 0), height: s.height) : s
    }
    override func arrange(_ p: Proposal) {
        let s = run(Proposal(frame.size))
        let ox = axis == .vertical ? frame.minX + (frame.width - s.width) * a.horizontal.frac : frame.minX
        _ = run(Proposal(frame.size)) { e, r, a, q in
            let z = e.measure(q)
            self.place(e, z, in: r.offsetBy(dx: ox, dy: self.frame.minY), a, q)
        }
    }
}

public struct LazyVGrid<Content: View>: _Primitive {
    let i: [GridItem], a: HorizontalAlignment, s: CGFloat?, c: Content
    public init(
        columns: [GridItem], alignment: HorizontalAlignment = .center, spacing: CGFloat? = nil,
        pinnedViews: PinnedScrollableViews = .init(), @ViewBuilder content: () -> Content
    ) {
        i = columns
        a = alignment
        s = spacing
        c = content()
    }
    public func _build(_ x: _BuildContext) -> [LayoutElement] {
        [
            LazyGridElement(
                x, .vertical, i, s, Alignment(horizontal: a, vertical: .center), x.build(c) { $0.f.axis = nil })
        ]
    }
}

public struct LazyHGrid<Content: View>: _Primitive {
    let i: [GridItem], a: VerticalAlignment, s: CGFloat?, c: Content
    public init(
        rows: [GridItem], alignment: VerticalAlignment = .center, spacing: CGFloat? = nil,
        pinnedViews: PinnedScrollableViews = .init(), @ViewBuilder content: () -> Content
    ) {
        i = rows
        a = alignment
        s = spacing
        c = content()
    }
    public func _build(_ x: _BuildContext) -> [LayoutElement] {
        [
            LazyGridElement(
                x, .horizontal, i, s, Alignment(horizontal: .center, vertical: a), x.build(c) { $0.f.axis = nil })
        ]
    }
}
