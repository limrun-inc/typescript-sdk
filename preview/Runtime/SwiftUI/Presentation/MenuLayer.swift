@MainActor func menuLayer(
    _ c: _BuildContext, at: Ref<CGRect>, close: @escaping () -> Void,
    _ make: @escaping (_BuildContext) -> [LayoutElement]
)
    -> Presentation
{
    Presentation(ctx: c) { c in
        var x = c.child(.at(0), MenuScope.self)
        x.env = c.env.presented
        x.env.f.menu = MenuScope(.menu, close)
        x.env.f.axis = .vertical
        let rows = make(x)
        let body = StackElement(
            x, .vertical, h: .leading, spacing: 0,
            rows.map { e in
                if let s = e as? SectionElement {
                    return StackElement(s.context(x), .vertical, h: .leading, spacing: 0, s.rows, slot: 3)
                }
                return e
            }, slot: 2)
        let f = FrameElement(x, 250, nil, .leading, body, slot: 4)
        let pad = PaddingElement(x, EdgeInsets(top: 8, leading: 0, bottom: 8, trailing: 0), f, slot: 5)
        let p = PresentationElement(c, pad, .menu)
        var r = CGRect.zero
        var up = false
        p.put = { p in
            let z = pad.measure(.unspecified)
            let a = at.v
            let s = Session.shared.insets
            let left = min(
                max(12 + s.leading, a.midX > p.frame.midX ? a.maxX - z.width : a.minX),
                p.frame.width - z.width - 12 - s.trailing)
            up = a.maxY + 8 + z.height > p.frame.height - s.bottom
            r = CGRect(
                x: left, y: max(s.top, up ? a.minY - 8 - z.height : a.maxY + 8), width: z.width, height: z.height)
            pad.layout(r, .unspecified)
        }
        p.draw = { p, d, o in
            p.scrim(d, o, isDark: false, close)
            let n = p.show(d, o, r, x.env, .thick, .rounded(28))
            // It grows out of the corner next to what opened it.
            n.look.transform.anchor = CGPoint(x: at.v.midX > p.frame.midX ? 1 : 0, y: up ? 1 : 0)
            // It is gone before what the choice changes has moved far.
            n.exitTiming = .easeOut(0.15)
            n.enter = {
                $0.transform.scale = CGSize(width: 0.3, height: 0.3)
                $0.opacity = 0
            }
            n.exit = {
                $0.transform.scale = CGSize(width: 0.6, height: 0.6)
                $0.opacity = 0
            }
            pad.emit(n, r.origin)
        }
        return p
    }
}
