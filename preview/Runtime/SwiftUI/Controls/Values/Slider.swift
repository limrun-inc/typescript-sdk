public struct Slider<Label: View, ValueLabel: View>: View {
    let get: () -> Double, set: (Double) -> Void, label: Label?, lo: ValueLabel?, hi: ValueLabel?, edit: (Bool) -> Void
    init<N: BinaryFloatingPoint>(
        _ b: Binding<N>, _ r: ClosedRange<N>, _ step: N?, _ label: Label?, _ lo: ValueLabel?, _ hi: ValueLabel?,
        _ e: @escaping (Bool) -> Void
    ) where N.Stride: BinaryFloatingPoint {
        let a = Double(r.lowerBound)
        let w = Double(r.upperBound) - a
        get = { w > 0 ? (Double(b.wrappedValue) - a) / w : 0 }
        self.label = label
        self.lo = lo
        self.hi = hi
        edit = e
        set = {
            var v = a + min(1, max(0, $0)) * w
            if let step {
                let s = Double(step)
                v = min(a + w, a + ((v - a) / s).rounded() * s)
            }
            b.wrappedValue = N(v)
        }
    }
    public init<N: BinaryFloatingPoint>(
        value: Binding<N>, in r: ClosedRange<N> = 0...1, @ViewBuilder label: () -> Label,
        @ViewBuilder minimumValueLabel: () -> ValueLabel, @ViewBuilder maximumValueLabel: () -> ValueLabel,
        onEditingChanged: @escaping (Bool) -> Void = { _ in }
    ) where N.Stride: BinaryFloatingPoint {
        self.init(value, r, nil, label(), minimumValueLabel(), maximumValueLabel(), onEditingChanged)
    }
    public init<N: BinaryFloatingPoint>(
        value: Binding<N>, in r: ClosedRange<N>, step: N.Stride, @ViewBuilder label: () -> Label,
        @ViewBuilder minimumValueLabel: () -> ValueLabel, @ViewBuilder maximumValueLabel: () -> ValueLabel,
        onEditingChanged: @escaping (Bool) -> Void = { _ in }
    ) where N.Stride: BinaryFloatingPoint {
        self.init(value, r, N(step), label(), minimumValueLabel(), maximumValueLabel(), onEditingChanged)
    }
    // The order that these took before iOS 15.
    public init<N: BinaryFloatingPoint>(
        value: Binding<N>, in r: ClosedRange<N> = 0...1, onEditingChanged: @escaping (Bool) -> Void = { _ in },
        minimumValueLabel: ValueLabel, maximumValueLabel: ValueLabel, @ViewBuilder label: () -> Label
    ) where N.Stride: BinaryFloatingPoint {
        self.init(value, r, nil, label(), minimumValueLabel, maximumValueLabel, onEditingChanged)
    }
    public init<N: BinaryFloatingPoint>(
        value: Binding<N>, in r: ClosedRange<N>, step: N.Stride, onEditingChanged: @escaping (Bool) -> Void = { _ in },
        minimumValueLabel: ValueLabel, maximumValueLabel: ValueLabel, @ViewBuilder label: () -> Label
    ) where N.Stride: BinaryFloatingPoint {
        self.init(value, r, N(step), label(), minimumValueLabel, maximumValueLabel, onEditingChanged)
    }
    public var body: some View {
        Built { c in
            let name = label.map { c.build($0, 1).map(\.spokenText).joined(separator: " ") } ?? ""
            return c.build(
                HStack(spacing: 8) {
                    lo
                    track(name)
                    hi
                })
        }
    }
    private func track(_ name: String) -> some View {
        Built { c in
            [
                ComponentElement(c) {
                    Components.Slider()
                } _: { slider in
                    slider.value = get()
                    slider.label = name
                    slider.changed = set
                    slider.edited = edit
                }
            ]
        }
    }
}

extension Slider where Label == EmptyView, ValueLabel == EmptyView {
    public init<N: BinaryFloatingPoint>(
        value: Binding<N>, in r: ClosedRange<N> = 0...1, onEditingChanged: @escaping (Bool) -> Void = { _ in }
    ) where N.Stride: BinaryFloatingPoint { self.init(value, r, nil, nil, nil, nil, onEditingChanged) }
    public init<N: BinaryFloatingPoint>(
        value: Binding<N>, in r: ClosedRange<N>, step: N.Stride, onEditingChanged: @escaping (Bool) -> Void = { _ in }
    ) where N.Stride: BinaryFloatingPoint { self.init(value, r, N(step), nil, nil, nil, onEditingChanged) }
}

extension Slider where ValueLabel == EmptyView {
    public init<N: BinaryFloatingPoint>(
        value: Binding<N>, in r: ClosedRange<N> = 0...1, @ViewBuilder label: () -> Label,
        onEditingChanged: @escaping (Bool) -> Void = { _ in }
    ) where N.Stride: BinaryFloatingPoint { self.init(value, r, nil, label(), nil, nil, onEditingChanged) }
    public init<N: BinaryFloatingPoint>(
        value: Binding<N>, in r: ClosedRange<N>, step: N.Stride, @ViewBuilder label: () -> Label,
        onEditingChanged: @escaping (Bool) -> Void = { _ in }
    ) where N.Stride: BinaryFloatingPoint { self.init(value, r, N(step), label(), nil, nil, onEditingChanged) }
}
