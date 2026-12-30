public struct TextField<Label: View>: _Primitive {
    let t: Binding<String>, p: Text, multi: Bool
    var commit: (() -> Void)?
    init(_ t: Binding<String>, _ p: Text, _ multi: Bool = false, _ commit: (() -> Void)? = nil) {
        self.t = t
        self.p = p
        self.multi = multi
        self.commit = commit
    }
    public func _build(_ c: _BuildContext) -> [LayoutElement] { field(c, t, p.plain, "text", multi, commit) }
}

@MainActor func field(
    _ c: _BuildContext, _ t: Binding<String>, _ p: String, _ kind: String, _ multi: Bool, _ commit: (() -> Void)? = nil
) -> [LayoutElement] {
    let rounded = c.env.f.fieldStyle == .rounded || c.env.f.menu != nil
    let core = Built { x in [InputElement(x, t, p, kind: kind, multi: multi)] }.env {
        if let commit { $0.f.submit.append(commit) }
        if $0.f.menu != nil { $0.f.foreground = nil }
    }
    let font = c.env.resolvedFont
    let height = max(34, (font.height + 8).rounded(.up))
    return rounded
        ? c.build(
            core.padding(.horizontal, 7).padding(.vertical, (height - font.line) / 2).background(
                Color.systemBackground, in: RoundedRectangle(cornerRadius: 6)
            ).overlay { RoundedRectangle(cornerRadius: 6).strokeBorder(Color.fill, lineWidth: 0.5) }) : c.build(core, 1)
}

extension TextField where Label == Text {
    public init(_ k: LocalizedStringKey, text: Binding<String>) { self.init(text, Text(k)) }
    @_disfavoredOverload public init<S: StringProtocol>(_ s: S, text: Binding<String>) { self.init(text, Text(s)) }
    public init(_ k: LocalizedStringKey, text: Binding<String>, prompt: Text?) { self.init(text, prompt ?? Text(k)) }
    @_disfavoredOverload public init<S: StringProtocol>(_ s: S, text: Binding<String>, prompt: Text?) {
        self.init(text, prompt ?? Text(s))
    }
    public init(_ k: LocalizedStringKey, text: Binding<String>, prompt: Text? = nil, axis: Axis) {
        self.init(text, prompt ?? Text(k), axis == .vertical)
    }
    @_disfavoredOverload public init<S: StringProtocol>(_ s: S, text: Binding<String>, prompt: Text? = nil, axis: Axis)
    { self.init(text, prompt ?? Text(s), axis == .vertical) }
    public init(_ k: LocalizedStringKey, text: Binding<String>, onCommit: @escaping () -> Void) {
        self.init(text, Text(k), false, onCommit)
    }
    public init(
        _ k: LocalizedStringKey, text: Binding<String>, onEditingChanged: @escaping (Bool) -> Void,
        onCommit: @escaping () -> Void = {}
    ) { self.init(text, Text(k), false, onCommit) }
    @_disfavoredOverload public init<S: StringProtocol>(_ s: S, text: Binding<String>, onCommit: @escaping () -> Void) {
        self.init(text, Text(s), false, onCommit)
    }
    @_disfavoredOverload public init<S: StringProtocol>(
        _ s: S, text: Binding<String>, onEditingChanged: @escaping (Bool) -> Void,
        onCommit: @escaping () -> Void = {}
    ) { self.init(text, Text(s), false, onCommit) }
    public init<F: ParseableFormatStyle>(
        _ k: LocalizedStringKey, value: Binding<F.FormatInput>, format: F, prompt: Text? = nil
    ) where F.FormatOutput == String { self.init(formatted(value, format), prompt ?? Text(k)) }
    public init<F: ParseableFormatStyle>(
        _ k: LocalizedStringKey, value v: Binding<F.FormatInput?>, format f: F, prompt: Text? = nil
    ) where F.FormatOutput == String {
        self.init(
            Binding(
                get: { v.wrappedValue.map { f.localized.format($0) } ?? "" },
                set: { v.wrappedValue = try? f.localized.parseStrategy.parse($0) }), prompt ?? Text(k))
    }
    public init<T>(_ k: LocalizedStringKey, value v: Binding<T>, formatter: Formatter) {
        self.init(
            Binding(
                get: { formatter.string(for: v.wrappedValue) ?? "" },
                set: { s in
                    if let n = formatter as? NumberFormatter, let x = n.number(from: s) {
                        if let t = x as? T {
                            v.wrappedValue = t
                        } else if let t = x.doubleValue as? T {
                            v.wrappedValue = t
                        } else if let t = x.intValue as? T {
                            v.wrappedValue = t
                        }
                    }
                }), Text(k))
    }
}

extension TextField {
    public init(text: Binding<String>, prompt: Text? = nil, @ViewBuilder label: () -> Label) {
        self.init(text, prompt ?? (label() as? Text) ?? Text(""))
    }
    public init(text: Binding<String>, prompt: Text? = nil, axis: Axis, @ViewBuilder label: () -> Label) {
        self.init(text, prompt ?? (label() as? Text) ?? Text(""), axis == .vertical)
    }
}

func formatted<F: ParseableFormatStyle>(_ v: Binding<F.FormatInput>, _ f: F) -> Binding<String>
where F.FormatOutput == String {
    Binding(
        get: { f.localized.format(v.wrappedValue) },
        set: { if let x = try? f.localized.parseStrategy.parse($0) { v.wrappedValue = x } })
}

public struct SecureField<Label: View>: _Primitive {
    let t: Binding<String>, p: Text
    var commit: (() -> Void)?
    public func _build(_ c: _BuildContext) -> [LayoutElement] { field(c, t, p.plain, "password", false, commit) }
}

extension SecureField where Label == Text {
    public init(_ k: LocalizedStringKey, text: Binding<String>, onCommit: @escaping () -> Void) {
        (t, p, commit) = (text, Text(k), onCommit)
    }
    public init(_ k: LocalizedStringKey, text: Binding<String>, prompt: Text? = nil) {
        t = text
        p = prompt ?? Text(k)
    }
    @_disfavoredOverload public init<S: StringProtocol>(_ s: S, text: Binding<String>, prompt: Text? = nil) {
        t = text
        p = prompt ?? Text(s)
    }
}

public struct TextEditor: _Primitive {
    let t: Binding<String>
    public init(text: Binding<String>) { t = text }
    public func _build(_ c: _BuildContext) -> [LayoutElement] {
        c.build(
            Built { x in [InputElement(x, t, "", fill: true)] }.background(
                c.env.f.scrollBackgroundHidden ? Color.clear : Color.systemBackground))
    }
}
