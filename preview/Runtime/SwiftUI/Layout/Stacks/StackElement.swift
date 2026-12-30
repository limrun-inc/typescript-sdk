final class StackElement: LayoutElement {
    override func edge(_ top: Bool) -> EdgeKind {
        let k = kids.filter { !$0.traits.spacer }
        if axis == .vertical { return (top ? k.first : k.last)?.edge(top) ?? .box }
        var best = EdgeKind.symbol
        for e in k {
            switch e.edge(top) {
            case .box: return .box
            case .text(let size, let leading):
                if case .text(let largest, _) = best, largest >= size { break }
                best = .text(size, leading: leading)
            case .symbol: break
            }
        }
        return k.isEmpty ? .box : best
    }
    let axis: Axis, h: HorizontalAlignment, v: VerticalAlignment, spacing: CGFloat?
    init(
        _ c: _BuildContext, _ axis: Axis, h: HorizontalAlignment = .center, v: VerticalAlignment = .center,
        spacing: CGFloat?,
        _ kids: [LayoutElement], slot: Int = 0
    ) {
        self.axis = axis
        self.h = h
        self.v = v
        self.spacing = spacing
        super.init(c, slot)
        self.kids = kids
    }
    private func major(_ s: CGSize) -> CGFloat { axis == .horizontal ? s.width : s.height }
    private func prop(_ m: CGFloat?, _ p: Proposal) -> Proposal {
        axis == .horizontal ? Proposal(width: m, height: p.height) : Proposal(width: p.width, height: m)
    }
    private func gap(_ i: Int) -> CGFloat {
        if i == 0 { return 0 }
        if let spacing { return spacing }
        if kids[i].traits.spacer || kids[i - 1].traits.spacer { return 0 }
        return axis == .horizontal ? 8 : EdgeKind.gap(kids[i - 1].edge(false), kids[i].edge(true))
    }
    private func solve(_ p: Proposal) -> [(CGSize, Proposal)] {
        let n = kids.count
        guard let total = axis == .horizontal ? p.width : p.height, total.isFinite || kids.count == 1 else {
            let m: CGFloat? = (axis == .horizontal ? p.width : p.height) == nil ? nil : .infinity
            return kids.map {
                let q = prop(m, p)
                return ($0.measure(q), q)
            }
        }
        var left = total - (0..<n).reduce(0) { $0 + gap($1) }
        var out = [(CGSize, Proposal)](repeating: (.zero, .zero), count: n)
        let lows = kids.map { major($0.measure(prop(0, p))) }
        let flex = kids.indices.map { major(kids[$0].measure(prop(.infinity, p))) - lows[$0] }
        let groups = Dictionary(grouping: kids.indices) {
            kids[$0].traits.spacer ? -.infinity : kids[$0].traits.priority
        }  // Spacers take what the rest leaves over.
        .sorted { $0.key > $1.key }
        var reserved = lows.reduce(0, +)
        for (_, idx) in groups {
            for i in idx { reserved -= lows[i] }
            let order = idx.sorted { flex[$0] == flex[$1] ? $0 < $1 : flex[$0] < flex[$1] }
            for (k, i) in order.enumerated() {
                let q = prop(max(0, (left - reserved) / CGFloat(order.count - k)), p)
                let s = kids[i].measure(q)
                out[i] = (s, q)
                left -= major(s)
            }
        }
        return out
    }
    override func compute(_ p: Proposal) -> CGSize {
        if kids.isEmpty { return .zero }
        let s = solve(p)
        var m: CGFloat = 0
        var before: CGFloat = 0
        var after: CGFloat = 0
        for (i, k) in kids.enumerated() {
            m += major(s[i].0) + gap(i)
            if k.traits.spacer { continue }
            let g = axis == .horizontal ? k.vGuide(v, s[i].0) : k.hGuide(h, s[i].0)
            before = max(before, g)
            after = max(after, (axis == .horizontal ? s[i].0.height : s[i].0.width) - g)
        }
        return axis == .horizontal ? CGSize(width: m, height: before + after) : CGSize(width: before + after, height: m)
    }
    override func arrange(_ p: Proposal) {
        let s = solve(p)
        var line: CGFloat = 0
        for (i, k) in kids.enumerated() where !k.traits.spacer {
            line = max(line, axis == .horizontal ? k.vGuide(v, s[i].0) : k.hGuide(h, s[i].0))
        }
        var m = axis == .horizontal ? frame.minX : frame.minY
        for (i, k) in kids.enumerated() {
            m += gap(i)
            let z = s[i].0
            let r =
                axis == .horizontal
                ? CGRect(x: m, y: frame.minY + line - k.vGuide(v, z), width: z.width, height: z.height)
                : CGRect(x: frame.minX + line - k.hGuide(h, z), y: m, width: z.width, height: z.height)
            k.layout(r, s[i].1)
            m += major(z)
        }
    }
    override func passedV(_ a: VerticalAlignment, _ s: CGSize) -> CGFloat? {
        guard kids.count > 1 else { return super.passedV(a, s) }
        guard a != .top, a != .center, a != .bottom else { return nil }
        let sizes = solve(Proposal(s)).map(\.0)
        if axis == .horizontal {
            let line = kids.indices.map { kids[$0].vGuide(v, sizes[$0]) }.max() ?? 0
            let g = kids.indices.compactMap { i in
                kids[i].explicitV(a, sizes[i]).map { line - kids[i].vGuide(v, sizes[i]) + $0 }
            }
            return a == .firstTextBaseline ? g.min() : g.max()
        }
        var y: CGFloat = 0
        var found: CGFloat?
        for i in kids.indices {
            y += gap(i)
            if let g = kids[i].explicitV(a, sizes[i]) {
                found = y + g
                if a == .firstTextBaseline { return found }
            }
            y += sizes[i].height
        }
        return found
    }
}
