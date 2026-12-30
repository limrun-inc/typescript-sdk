public struct _ShapeView<S: Shape>: _Primitive {
    enum Layer { case fill(any ShapeStyle, Bool), stroke(any ShapeStyle, StrokeStyle, Bool) }
    let shape: S
    var layers: [Layer]
    public func _build(_ c: _BuildContext) -> [LayoutElement] {
        let e = layers.enumerated().map { i, l -> LayoutElement in
            switch l {
            case .fill(let p, let eo):
                let f = FillElement(c, paint: p.paint(c.env), shape: shape, slot: i * 2)
                f.evenOdd = eo
                return f
            case .stroke(let p, let st, let inner):
                return StrokeElement(c, p.paint(c.env), shape, st, inner, slot: i * 2)
            }
        }
        return e.count == 1 ? e : [ZElement(c, .center, e, slot: 30)]
    }
    public func fill<P: ShapeStyle>(_ p: P) -> Self {
        var s = self
        s.layers.append(.fill(p, false))
        return s
    }
    public func stroke<P: ShapeStyle>(_ p: P, lineWidth: CGFloat = 1) -> Self {
        var s = self
        s.layers.append(.stroke(p, StrokeStyle(lineWidth: lineWidth), false))
        return s
    }
    public func stroke<P: ShapeStyle>(_ p: P, style: StrokeStyle) -> Self {
        var s = self
        s.layers.append(.stroke(p, style, false))
        return s
    }
}

extension _ShapeView where S: InsettableShape {
    public func strokeBorder<P: ShapeStyle>(_ p: P, lineWidth: CGFloat = 1) -> Self {
        var s = self
        s.layers.append(.stroke(p, StrokeStyle(lineWidth: lineWidth), true))
        return s
    }
}
