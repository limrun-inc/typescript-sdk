public struct Stepper<Label: View>: View {
    let l: Label, up: (() -> Void)?, down: (() -> Void)?
    public init(
        @ViewBuilder label: () -> Label, onIncrement: (() -> Void)?, onDecrement: (() -> Void)?,
        onEditingChanged: @escaping (Bool) -> Void = { _ in }
    ) {
        l = label()
        up = onIncrement
        down = onDecrement
    }
    public init<V: Strideable>(
        value: Binding<V>, step: V.Stride = 1, @ViewBuilder label: () -> Label,
        onEditingChanged: @escaping (Bool) -> Void = { _ in }
    ) {
        self.init(
            label: label, onIncrement: { value.wrappedValue = value.wrappedValue.advanced(by: step) },
            onDecrement: { value.wrappedValue = value.wrappedValue.advanced(by: -step) })
    }
    public init<V: Strideable>(
        value v: Binding<V>, in r: ClosedRange<V>, step: V.Stride = 1, @ViewBuilder label: () -> Label,
        onEditingChanged: @escaping (Bool) -> Void = { _ in }
    ) {
        self.init(
            label: label,
            onIncrement: v.wrappedValue < r.upperBound
                ? { v.wrappedValue = min(r.upperBound, v.wrappedValue.advanced(by: step)) } : nil,
            onDecrement: v.wrappedValue > r.lowerBound
                ? { v.wrappedValue = max(r.lowerBound, v.wrappedValue.advanced(by: -step)) } : nil)
    }
    public init<V: Strideable>(
        value: Binding<V>, step: V.Stride = 1, onEditingChanged: @escaping (Bool) -> Void,
        @ViewBuilder label: () -> Label
    ) { self.init(value: value, step: step, label: label, onEditingChanged: onEditingChanged) }
    public init<V: Strideable>(
        value: Binding<V>, in r: ClosedRange<V>, step: V.Stride = 1, onEditingChanged: @escaping (Bool) -> Void,
        @ViewBuilder label: () -> Label
    ) { self.init(value: value, in: r, step: step, label: label, onEditingChanged: onEditingChanged) }
    public init(
        onIncrement: (() -> Void)?, onDecrement: (() -> Void)?, onEditingChanged: @escaping (Bool) -> Void = { _ in },
        @ViewBuilder label: () -> Label
    ) { self.init(label: label, onIncrement: onIncrement, onDecrement: onDecrement) }
    public var body: some View {
        Built { c in
            let ctl = Built { x in
                [
                    ComponentElement(x) {
                        Components.Stepper()
                    } _: { stepper in
                        stepper.increase = up
                        stepper.decrease = down
                    }
                ]
            }
            return c.env.f.labelsHidden
                ? c.build(ctl)
                : c.build(
                    HStack {
                        l
                        Spacer(minLength: 8)
                        ctl
                    }, 1)
        }
    }
}

extension Stepper where Label == Text {
    public init(_ k: LocalizedStringKey, onIncrement: (() -> Void)?, onDecrement: (() -> Void)?) {
        self.init(label: { Text(k) }, onIncrement: onIncrement, onDecrement: onDecrement)
    }
    public init<V: Strideable>(_ k: LocalizedStringKey, value: Binding<V>, step: V.Stride = 1) {
        self.init(value: value, step: step) { Text(k) }
    }
    public init<V: Strideable>(_ k: LocalizedStringKey, value: Binding<V>, in r: ClosedRange<V>, step: V.Stride = 1) {
        self.init(value: value, in: r, step: step) { Text(k) }
    }
    @_disfavoredOverload public init<S: StringProtocol, V: Strideable>(
        _ s: S, value: Binding<V>, in r: ClosedRange<V>, step: V.Stride = 1
    ) { self.init(value: value, in: r, step: step) { Text(s) } }
}
