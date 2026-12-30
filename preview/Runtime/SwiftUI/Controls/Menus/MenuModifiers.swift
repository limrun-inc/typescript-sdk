extension View {
    public func contextMenu<C: View>(@ViewBuilder menuItems: () -> C) -> some View {
        let m = menuItems()
        return wrap { c, e in
            let open = c.local(0, false)
            let at = c.slot(1, CGRect.zero)
            let x = EffectElement(c, e)
            x.onLayout = { at.v = $0.frame.offsetBy(dx: 0, dy: -($0.env.f.geoScroll?.offset ?? 0)) }
            let show = { withAnimation(.snappy(duration: 0.25)) { open.wrappedValue = true } }
            x.setup = { d, _ in
                let press = Recognizer(.press(seconds: 0.5, distance: 10), ended: { _ in show() })
                press.takesFinger = true
                d.recognizers = [press]
                d.touchability = .solid
                d.react = { $0.menuRequested = show }
            }
            if open.wrappedValue {
                Session.shared.presentations.append(
                    menuLayer(
                        c.child(.at(60), C.self), at: at,
                        close: { withAnimation(.easeOut(duration: 0.15)) { open.wrappedValue = false } }
                    ) { $0.build(m) })
            }
            return x
        }
    }

    public func contextMenu<C: View, P: View>(@ViewBuilder menuItems: () -> C, @ViewBuilder preview: () -> P)
        -> some View
    { contextMenu(menuItems: menuItems) }
}
