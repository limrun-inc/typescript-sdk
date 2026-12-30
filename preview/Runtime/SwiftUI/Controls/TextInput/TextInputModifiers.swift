extension View {
    public func textFieldStyle(_ s: _FieldStyle) -> some View { env { $0.f.fieldStyle = s.k } }

    public func textFieldStyle(_ s: RoundedBorderTextFieldStyle) -> some View { env { $0.f.fieldStyle = .rounded } }

    public func textFieldStyle(_ s: PlainTextFieldStyle) -> some View { env { $0.f.fieldStyle = .plain } }

    public func onSubmit(of t: SubmitTriggers = .text, _ f: @escaping () -> Void) -> some View {
        nav { n, _ in if t.contains(.search) { n.searchSubmitted.append(f) } }
            .env { if t.contains(.text) { $0.f.submit.append(f) } }
    }

    public func submitLabel(_ l: SubmitLabel) -> some View { env { $0.f.submitLabel = l } }

    public func keyboardType(_ k: UIKeyboardType) -> some View { env { $0.f.keyboard = k } }

    public func textInputAutocapitalization(_ a: TextInputAutocapitalization?) -> some View {
        env { $0.f.autocap = a?.on ?? true }
    }

    public func autocapitalization(_ a: UITextAutocapitalizationType) -> some View { env { $0.f.autocap = a != .none } }

    public func autocorrectionDisabled(_ d: Bool = true) -> some View { env { $0.f.autocorrect = !d } }

    public func disableAutocorrection(_ d: Bool?) -> some View { autocorrectionDisabled(d ?? true) }

    public func textContentType(_ t: UITextContentType?) -> some View { env { $0.f.contentType = t?.s ?? "" } }

    public func focused(_ b: FocusState<Bool>.Binding) -> some View {
        env { $0.f.focus = ({ b.wrappedValue }, { b.wrappedValue = $0 }) }
    }

    public func focused<V: Hashable>(_ b: FocusState<V>.Binding, equals v: V) -> some View {
        env {
            $0.f.focus = (
                { b.wrappedValue == v },
                { if $0 { b.wrappedValue = v } else if b.wrappedValue == v { b.wrappedValue = b.empty } }
            )
        }
    }
}
