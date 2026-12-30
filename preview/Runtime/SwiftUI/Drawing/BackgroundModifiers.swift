// `_closure` catches a closure after the modifier, which could otherwise be the view, the style or the shape. With one
// more overload that seems to fit, the compiler takes twice as long for each `onChange` that follows.

extension View {
    @_disfavoredOverload public func background<V: View>(
        _ v: V, alignment: Alignment = .center, _closure: (Never) -> Never = { $0 }
    ) -> some View {
        background(alignment: alignment) { v }
    }

    public func background<V: View>(alignment: Alignment = .center, @ViewBuilder content: () -> V) -> some View {
        let v = content()
        return wrap { c, e in DecorationElement(c, main: e, decor: c.build(v, 1), over: false, alignment) }
    }

    public func background<S: ShapeStyle>(
        _ s: S, ignoresSafeAreaEdges e: Edge.Set = .all, _closure: (Never) -> Never = { $0 }
    ) -> some View {
        wrap { c, k in
            DecorationElement(
                c, main: k, decor: [FillElement(c, paint: s.paint(c.env), shape: nil, slot: 3)], over: false, .center,
                bleed: e)
        }
    }

    public func background(ignoresSafeAreaEdges e: Edge.Set = .all) -> some View {
        background(BackgroundStyle(), ignoresSafeAreaEdges: e)
    }

    public func background<S: ShapeStyle, T: Shape>(_ s: S, in t: T, fillStyle: FillStyle = FillStyle()) -> some View {
        wrap { c, k in
            DecorationElement(
                c, main: k, decor: [FillElement(c, paint: s.paint(c.env), shape: t, slot: 3)], over: false, .center)
        }
    }

    public func background<T: Shape>(
        in t: T, fillStyle: FillStyle = FillStyle(), _closure: (Never) -> Never = { $0 }
    ) -> some View {
        background(BackgroundStyle(), in: t)
    }

    @_disfavoredOverload public func overlay<V: View>(
        _ v: V, alignment: Alignment = .center, _closure: (Never) -> Never = { $0 }
    ) -> some View {
        overlay(alignment: alignment) { v }
    }

    public func overlay<V: View>(alignment: Alignment = .center, @ViewBuilder content: () -> V) -> some View {
        let v = content()
        return wrap { c, e in DecorationElement(c, main: e, decor: c.build(v, 1), over: true, alignment) }
    }

    public func overlay<S: ShapeStyle>(
        _ s: S, ignoresSafeAreaEdges e: Edge.Set = .all, _closure: (Never) -> Never = { $0 }
    ) -> some View {
        wrap { c, k in
            DecorationElement(
                c, main: k, decor: [FillElement(c, paint: s.paint(c.env), shape: nil, slot: 3)], over: true, .center,
                bleed: e)
        }
    }

    public func overlay<S: ShapeStyle, T: Shape>(_ s: S, in t: T, fillStyle: FillStyle = FillStyle()) -> some View {
        wrap { c, k in
            DecorationElement(
                c, main: k, decor: [FillElement(c, paint: s.paint(c.env), shape: t, slot: 3)], over: true, .center)
        }
    }

    public func containerBackground<S: ShapeStyle>(_ s: S, for p: ContainerBackgroundPlacement) -> some View {
        background(s)
    }

    public func border<S: ShapeStyle>(_ s: S, width: CGFloat = 1) -> some View {
        overlay { Rectangle().strokeBorder(s, lineWidth: width) }
    }

    public func cornerRadius(_ r: CGFloat, antialiased: Bool = true) -> some View {
        clipShape(RoundedRectangle(cornerRadius: r))
    }

    public func clipShape<S: Shape>(_ s: S, style: FillStyle = FillStyle()) -> some View {
        wrap { c, e in
            let s = c.moving(s, 0)
            return EffectElement(c, e) {
                let (shape, area) = s.silhouette($0.frame.size, evenOdd: style.isEOFilled)
                // A clip covers the whole layer, so an inset one becomes an outline.
                $1.clip =
                    area.size == $0.frame.size
                    ? shape
                    : .outline(
                        s.path(in: CGRect(origin: .zero, size: $0.frame.size)).outline, evenOdd: style.isEOFilled)
            }
        }
    }

    public func clipped(antialiased: Bool = false) -> some View { fx { $1.clip = .rectangle } }

    public func mask<V: View>(alignment: Alignment = .center, @ViewBuilder _ m: () -> V) -> some View {
        let v = m()
        return wrap { c, e in MaskElement(c, e, c.one(v, 1), alignment) }
    }

    public func mask<V: View>(_ v: V, _closure: (Never) -> Never = { $0 }) -> some View { mask { v } }

    public func glassEffect(_ g: Glass = .regular) -> some View { glassEffect(g, in: Capsule()) }

    public func glassEffect<S: Shape>(_ g: Glass = .regular, in s: S) -> some View {
        wrap { c, e in GlassElement(c, e, g, s) }
    }

    public func foregroundStyle<S: ShapeStyle>(_ s: S) -> some View { env { $0.f.foreground = s.paint($0) } }

    public func foregroundStyle<A: ShapeStyle, B: ShapeStyle>(_ a: A, _ b: B) -> some View { foregroundStyle(a) }

    public func foregroundStyle<A: ShapeStyle, B: ShapeStyle, C: ShapeStyle>(_ a: A, _ b: B, _ c: C) -> some View {
        foregroundStyle(a)
    }

    public func foregroundColor(_ c: Color?) -> some View { env { $0.f.foreground = c?.paint($0) } }

    public func tint(_ c: Color?) -> some View { env { $0.f.tint = c } }

    public func tint<S: ShapeStyle>(_ s: S?) -> some View {
        env { if case .color(let c)? = s?.paint($0) { $0.f.tint = Color(k: .rgba(c)) } }
    }

    public func accentColor(_ c: Color?) -> some View { tint(c) }
}
