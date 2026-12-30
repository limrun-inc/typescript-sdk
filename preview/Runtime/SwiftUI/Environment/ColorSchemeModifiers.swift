extension View {
    public func preferredColorScheme(_ s: ColorScheme?) -> some View {
        let me = self
        return Built { c in
            if let s { Session.shared.preferredScheme = s }
            return c.build(me) { if let s { $0.f.scheme = s } }
        }
    }

    public func statusBarHidden(_ on: Bool = true) -> some View {
        let me = self
        return Built { c in
            if on { Session.shared.hidesStatusBar = true }
            return c.build(me)
        }
    }

    public func statusBar(hidden: Bool) -> some View { statusBarHidden(hidden) }

    public func colorScheme(_ s: ColorScheme) -> some View { env { $0.f.scheme = s } }
}
