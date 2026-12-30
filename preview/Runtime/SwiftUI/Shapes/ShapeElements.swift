extension _BuildContext {
    /// A shape as it is at this moment of an animation.
    func moving(_ shape: any Shape, _ slot: Int) -> any Shape { animated(shape, slot: slot) }
}

final class FillElement: LayoutElement {
    let paint: Paint, shape: (any Shape)?
    var evenOdd = false
    init(_ c: _BuildContext, paint: Paint, shape: (any Shape)?, slot: Int = 0) {
        self.paint = paint
        self.shape = shape.map { c.moving($0, slot) }
        super.init(c, slot)
    }
    override func compute(_ p: Proposal) -> CGSize {
        shape?.sizeThatFits(p) ?? CGSize(width: p.width ?? 10, height: p.height ?? 10)
    }
    override func emit(_ d: LayerSpec, _ o: CGPoint) {
        let (silhouette, area) =
            shape?.silhouette(frame.size, evenOdd: evenOdd) ?? (.rectangle, CGRect(origin: .zero, size: frame.size))
        let n = box(
            d, o, paint.contents(in: silhouette, env), rect: area.offsetBy(dx: frame.minX, dy: frame.minY))
        if case .image = paint { n.look.clip = silhouette }
    }
}

final class StrokeElement: LayoutElement {
    let paint: Paint, shape: any Shape, st: StrokeStyle, inner: Bool
    init(_ c: _BuildContext, _ p: Paint, _ s: any Shape, _ st: StrokeStyle, _ inner: Bool, slot: Int) {
        paint = p
        shape = c.moving(s, slot)
        self.st = st
        self.inner = inner
        super.init(c, slot)
    }
    override func compute(_ p: Proposal) -> CGSize { shape.sizeThatFits(p) }
    override func emit(_ d: LayerSpec, _ o: CGPoint) {
        guard frame.width > 0 || frame.height > 0 else { return }
        var pen = st.pen
        let all = CGRect(origin: .zero, size: frame.size)
        let n: LayerSpec
        if shape is any Trimmed || shape._radii(frame.size) == nil {
            if let t = shape as? any Trimmed {
                pen.start = Double(t.a.clamp(0, 1))
                pen.end = max(pen.start, Double(t.b.clamp(0, 1)))
            }
            let half = inner ? st.lineWidth / 2 : 0
            let outline = shape.path(in: all.insetBy(dx: half, dy: half)).outline
            n = box(d, o, .stroke(.outline(outline, evenOdd: false), paint.fill, pen))
        } else {
            let (silhouette, area) = shape.silhouette(frame.size)
            pen.isInside = inner
            n = box(d, o, .stroke(silhouette, paint.fill, pen), rect: area.offsetBy(dx: frame.minX, dy: frame.minY))
        }
    }
}

extension Shape {
    /// What the shape looks like in a box of this size, and which part of the box it takes.
    @MainActor func silhouette(_ size: CGSize, evenOdd: Bool = false) -> (Silhouette, CGRect) {
        let all = CGRect(origin: .zero, size: size)
        if let t = self as? any Trimmed, t.b - t.a < 1 {
            let part = path(in: all).outline.flattened().trimmed(from: t.a.clamp(0, 1), to: t.b.clamp(0, 1))
            return (.outline(Outline(part), evenOdd: evenOdd), all)
        }
        if let circle = (self as? AnyShape)?.s as? Circle ?? self as? Circle {
            let d = min(size.width, size.height)
            let area = CGRect(x: all.midX - d / 2, y: all.midY - d / 2, width: d, height: d)
                .insetBy(dx: circle._inset, dy: circle._inset)
            return (.rounded(Corners(area.width / 2), isSmooth: false), area)
        }
        guard let q = _radii(size) else { return (.outline(path(in: all).outline, evenOdd: evenOdd), all) }
        let area = all.insetBy(dx: _inset, dy: _inset)
        // Capsules and circles are exactly round. Only smaller corners are smooth.
        let isRound = q.allSatisfy { $0 >= min(area.width, area.height) / 2 - 0.5 }
        return (.rounded(Corners(q[0], q[1], q[2], q[3]), isSmooth: !isRound), area)
    }
}

extension StrokeStyle {
    var pen: Stroke {
        var pen = Stroke(width: lineWidth)
        pen.cap = lineCap == .butt ? .butt : lineCap == .round ? .round : .square
        pen.join = lineJoin == .miter ? .miter : lineJoin == .round ? .round : .bevel
        pen.miterLimit = miterLimit
        pen.dash = dash
        pen.phase = dashPhase
        return pen
    }
}

extension Path {
    var outline: Outline {
        Outline(
            e.map {
                switch $0 {
                case .move(let p): .move(p)
                case .line(let p): .line(p)
                case .quadCurve(let p, let c): .quad(p, control: c)
                case .curve(let p, let a, let b): .cubic(a, b, p)
                case .closeSubpath: .close
                }
            })
    }
}
