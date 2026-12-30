final class SheetInfo {
    var detents: Set<PresentationDetent> = [.large], sel: Binding<PresentationDetent>?, indicator: Bool?,
        noDismiss = false,
        bg: ((_BuildContext) -> [LayoutElement])?, radius: CGFloat = 38
}

struct SheetKey: EnvironmentKey { static var defaultValue: SheetInfo? { nil } }

@MainActor func sheetLayer(
    _ c: _BuildContext, full: Bool, close: @escaping () -> Void, _ make: @escaping (_BuildContext) -> [LayoutElement]
) -> Presentation {
    Presentation(ctx: c, dimsTint: !full && !Session.shared.device.isLow) { c in
        let device = Session.shared.device
        // A phone on its side has no room for less than everything, and a tablet has room for more than a sheet.
        let full = full || device.isLow
        let isCard = !full && device.isPad
        let info = SheetInfo()
        let drag = c.local(4, CGFloat(0))
        let chosen = c.slot(6, PresentationDetent?.none)
        var x = c.child(.at(0), SheetInfo.self)
        x.env = c.env.presented
        x.env.f.elevated = !full
        if isCard { x.env.f.hSize = .compact }
        x.env[SheetKey.self] = info
        let surface = Surface()
        x.env.f.surface = surface
        x.env.f.dismiss = DismissAction(f: close, presented: true)
        let k = make(x)
        let main = k.count == 1 ? k[0] : ZElement(x, .center, k, slot: 11)
        let bg = info.bg?(x.child(.at(9), SheetInfo.self))
        let p = PresentationElement(c, main, .dialog)
        let sorted = info.detents.sorted {
            let (screen, insets) = (Session.shared.screen.height, Session.shared.insets)
            return $0.height(on: screen, insets) < $1.height(on: screen, insets)
        }
        let now =
            info.sel?.wrappedValue ?? chosen.v.flatMap { info.detents.contains($0) ? $0 : nil } ?? sorted.first
            ?? .large
        var panel = CGRect.zero
        let card = CGSize(width: 580, height: min(660, Session.shared.screen.height - 64))
        @MainActor func height(_ d: PresentationDetent, _ f: CGRect) -> CGFloat {
            isCard ? d.height(ofCard: card.height) : full ? f.height : d.height(on: f.height, Session.shared.insets)
        }
        // Specs/Presentation/Sheet.md has the measurements.
        let isGlass = !now.isLarge && !full
        surface.isGlass = isGlass
        let margin: CGFloat = 8
        p.put = { p in
            let h = height(now, p.frame)
            let i = Session.shared.insets
            panel =
                isCard
                ? CGRect(
                    x: (p.frame.width - card.width) / 2, y: (p.frame.height + card.height) / 2 - h, width: card.width,
                    height: h)
                : CGRect(x: 0, y: p.frame.height - h, width: p.frame.width, height: h)
            SafeArea.current = SafeArea(
                container: panel,
                insets: isCard
                    ? EdgeInsets()
                    : EdgeInsets(
                        top: full ? i.top : 0, leading: i.leading, bottom: i.bottom, trailing: i.trailing),
                barGap: full ? 0 : isCard ? 10 : isGlass ? 17.5 : 16)
            let r = SafeArea.current.rect
            let z = main.measure(Proposal(r.size))
            main.layout(
                CGRect(x: r.midX - z.width / 2, y: r.midY - z.height / 2, width: z.width, height: z.height),
                Proposal(r.size))
            bg?.forEach { $0.layout(panel, Proposal(panel.size)) }
        }
        p.draw = { p, d, o in
            if !full { p.scrim(d, o, isDark: true, info.noDismiss ? nil : close) }
            let r = info.radius
            let paper = full ? Color.systemBackground : Color(0xFFFFFF, 0x1C1C1E)
            let n = p.show(
                d, o, panel, x.env, isGlass ? .thick : .opaque(paper.rgba(x.env)),
                full
                    ? .rectangle
                    : isCard
                        ? .rounded(r)
                        : isGlass
                            ? .rounded(Corners(r, r, 50, 50), isSmooth: true)
                            : .rounded(Corners(r, r, 0, 0), isSmooth: true))
            let scale = isGlass && !isCard ? (panel.width - 2 * margin) / panel.width : 1
            n.look.transform.anchor = CGPoint(x: 0.5, y: 1)
            n.look.transform.scale = CGSize(width: scale, height: scale)
            n.look.transform.move.height = drag.wrappedValue - (isGlass && !isCard ? margin : 0)
            let below = isCard ? p.frame.height - panel.maxY : 0
            n.enter = {
                $0.transform.shift.height = 1
                $0.transform.move.height += below
            }
            n.exit = n.enter
            bg?.forEach { $0.emit(n, panel.origin) }
            main.emitAnchored(n, panel.origin)
            if !full {
                let g = p.box(
                    n, panel.origin, slot: 2,
                    rect: CGRect(x: panel.midX - 80, y: panel.minY, width: 160, height: 24))
                if info.indicator ?? (info.detents.count > 1) {
                    p.box(
                        g, CGPoint(x: panel.midX - 80, y: panel.minY),
                        .fill(.capsule, .color(Color.placeholder.rgba(x.env))), slot: 3,
                        rect: CGRect(x: panel.midX - 18, y: panel.minY + 5, width: 36, height: 5))
                }
                g.touchability = .solid
                g.recognizers = [
                    GestureSpec(
                        .drag(2),
                        {
                            let v = DragGesture.Value($0)
                            drag.wrappedValue =
                                v.translation.height < 0
                                ? (sorted.last == now ? v.translation.height / 8 : v.translation.height)
                                : v.translation.height
                        },
                        {
                            let v = DragGesture.Value($0)
                            let want = panel.height - v.predictedEndTranslation.height
                            withAnimation(.snappy) { drag.wrappedValue = 0 }
                            if !info.noDismiss, want < height(sorted.first ?? .large, p.frame) * 0.6 {
                                close()
                                return
                            }
                            if let best = sorted.min(by: {
                                abs(height($0, p.frame) - want) < abs(height($1, p.frame) - want)
                            }) {
                                withAnimation(.snappy) {
                                    chosen.v = best
                                    info.sel?.wrappedValue = best
                                    _invalidate()
                                }
                            }
                        }
                    )
                    .recognizer
                ]
            }
        }
        return p
    }
}
