extension View {
    func fxDisabled() -> some View {
        let me = self
        return Built { c in c.env.isEnabled ? c.build(me) : c.build(me.opacity(0.5), 1) }
    }

    public func buttonStyle<S: PrimitiveButtonStyle>(_ s: S) -> some View { env { $0.f.buttonStyle = s } }

    public func buttonStyle<S: ButtonStyle>(_ s: S) -> some View { env { $0.f.buttonStyle = PressableStyle(s: s) } }

    public func controlSize(_ s: ControlSize) -> some View { env { $0.f.control = s } }

    public func labelsHidden() -> some View { env { $0.f.labelsHidden = true } }
}
