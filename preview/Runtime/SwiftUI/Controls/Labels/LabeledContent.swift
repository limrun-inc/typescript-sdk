public struct LabeledContent<Label: View, Content: View>: _Primitive {
    let l: Label, c: Content
    public init(@ViewBuilder content: () -> Content, @ViewBuilder label: () -> Label) {
        l = label()
        c = content()
    }
    public func _build(_ x: _BuildContext) -> [LayoutElement] { make(x.env.labeledContentStyle, x) }
    private func make<S: LabeledContentStyle>(_ style: S, _ x: _BuildContext) -> [LayoutElement] {
        let parts = LabeledContentStyleConfiguration(label: .init(v: AnyView(l)), content: .init(v: AnyView(c)))
        // What a style shows has the plain style again.
        return x.build(style.makeBody(configuration: parts).labeledContentStyle(.automatic))
    }
}

/// A label and its value at the two ends of a row. With very large text the value goes below, but only in lists.
struct LabeledRow<Label: View, Value: View>: View {
    let label: Label, value: Value
    /// Around a value that is below its label.
    var valuePadding = EdgeInsets()
    var body: some View {
        Built { x in
            x.env.f.inRow && x.env.dynamicTypeSize.isAccessibilitySize
                ? x.build(
                    VStack(alignment: .leading, spacing: 3.33) {
                        label
                        value.padding(valuePadding)
                    })
                : x.build(
                    HStack {
                        label
                        Spacer(minLength: 8)
                        value.multilineTextAlignment(.trailing)
                    }, 1)
        }
    }
}

extension LabeledContent
where Label == LabeledContentStyleConfiguration.Label, Content == LabeledContentStyleConfiguration.Content {
    public init(_ configuration: LabeledContentStyleConfiguration) {
        self.init {
            configuration.content
        } label: {
            configuration.label
        }
    }
}

extension LabeledContent where Label == Text {
    public init(_ k: LocalizedStringKey, @ViewBuilder content: () -> Content) {
        self.init(content: content) { Text(k) }
    }
    @_disfavoredOverload public init<S: StringProtocol>(_ s: S, @ViewBuilder content: () -> Content) {
        self.init(content: content) { Text(s) }
    }
}

extension LabeledContent where Label == Text, Content == Text {
    public init<S: StringProtocol>(_ k: LocalizedStringKey, value: S) {
        self.init {
            Text(value)
        } label: {
            Text(k)
        }
    }
    @_disfavoredOverload public init<A: StringProtocol, B: StringProtocol>(_ s: A, value: B) {
        self.init {
            Text(value)
        } label: {
            Text(s)
        }
    }
    public init<F: FormatStyle>(_ k: LocalizedStringKey, value: F.FormatInput, format: F)
    where F.FormatInput: Equatable, F.FormatOutput == String {
        self.init {
            Text(value, format: format)
        } label: {
            Text(k)
        }
    }
}
