public struct ProgressViewStyleConfiguration {
    public typealias Label = PrimitiveButtonStyleConfiguration.Label
    public let fractionCompleted: Double?
    public var label: Label?, currentValueLabel: Label?
}

@MainActor @preconcurrency public protocol ProgressViewStyle {
    associatedtype Body: View
    typealias Configuration = ProgressViewStyleConfiguration
    @ViewBuilder func makeBody(configuration: Configuration) -> Body
}

public struct LinearProgressViewStyle: ProgressViewStyle {
    var t: Color?
    nonisolated public init() {}
    nonisolated public init(tint: Color) { t = tint }
    public func makeBody(configuration c: Configuration) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            c.label
            Built { x in
                [
                    ComponentElement(x) {
                        ProgressBar()
                    } _: { bar in
                        bar.value = c.fractionCompleted ?? 0.3
                        if let t { bar.appearance.tint = t.rgba(x.env) }
                    }
                ]
            }
            c.currentValueLabel?.font(.caption).foregroundStyle(.secondary)
        }
    }
}

public struct CircularProgressViewStyle: ProgressViewStyle {
    var t: Color?
    nonisolated public init() {}
    nonisolated public init(tint: Color) { t = tint }
    public func makeBody(configuration c: Configuration) -> some View {
        VStack(spacing: 6.7) {
            Built { x in
                let k: CGFloat =
                    x.env.controlSize == .large || x.env.controlSize == .extraLarge
                    ? 37 : x.env.controlSize == .small || x.env.controlSize == .mini ? 16 : 20
                return [
                    ComponentElement(x) {
                        ActivityIndicator()
                    } _: { spinner in
                        spinner.side = k
                        spinner.color = (t ?? x.env.f.tint ?? .gray).rgba(x.env)
                    }
                ]
            }
            c.label?.foregroundStyle(.secondary)
        }
    }
}

extension ProgressViewStyle where Self == LinearProgressViewStyle { public static var linear: Self { .init() } }

extension ProgressViewStyle where Self == CircularProgressViewStyle { public static var circular: Self { .init() } }

public struct ProgressView<Label: View, CurrentValueLabel: View>: _Primitive {
    let f: Double?, l: Label?, v: CurrentValueLabel?
    /// The time it shows, if it goes on by itself.
    var time: (range: ClosedRange<Date>, countsDown: Bool)?
    public func _build(_ c: _BuildContext) -> [LayoutElement] {
        if let time {
            return c.build(
                TimelineView(.animation(paused: Date() > time.range.upperBound)) { timeline in
                    let length = time.range.upperBound.timeIntervalSince(time.range.lowerBound)
                    let past = min(
                        1, max(0, timeline.date.timeIntervalSince(time.range.lowerBound) / max(length, 0.001)))
                    ProgressView(f: time.countsDown ? 1 - past : past, l: l, v: v)
                })
        }
        let k = ProgressViewStyleConfiguration(
            fractionCompleted: f, label: l.map { .init(v: AnyView($0)) },
            currentValueLabel: v.map { .init(v: AnyView($0)) })
        if let s = c.env.f.progressStyle { return make(s, k, c) }
        return f == nil ? make(CircularProgressViewStyle(), k, c) : make(LinearProgressViewStyle(), k, c)
    }
    private func make<S: ProgressViewStyle>(_ s: S, _ k: ProgressViewStyleConfiguration, _ c: _BuildContext)
        -> [LayoutElement]
    {
        c.build(s.makeBody(configuration: k))
    }
}

extension ProgressView where Label == EmptyView, CurrentValueLabel == EmptyView {
    public init() {
        f = nil
        l = nil
        v = nil
    }
    public init<N: BinaryFloatingPoint>(value: N?, total: N = 1) {
        f = value.map { Double($0 / total) }
        l = nil
        v = nil
    }
}

extension ProgressView where Label == EmptyView, CurrentValueLabel == EmptyView {
    /// Shows how far the work is when the view is drawn. Foundation's `Progress` tells nobody that it changed.
    public init(_ progress: Progress) {
        f = progress.isIndeterminate ? nil : progress.fractionCompleted
        l = nil
        v = nil
    }
}

extension ProgressView where CurrentValueLabel == EmptyView {
    public init(@ViewBuilder label: () -> Label) {
        f = nil
        l = label()
        v = nil
    }
    public init<N: BinaryFloatingPoint>(value: N?, total: N = 1, @ViewBuilder label: () -> Label) {
        f = value.map { Double($0 / total) }
        l = label()
        v = nil
    }
}

extension ProgressView {
    public init<N: BinaryFloatingPoint>(
        value: N?, total: N = 1, @ViewBuilder label: () -> Label,
        @ViewBuilder currentValueLabel: () -> CurrentValueLabel
    ) {
        f = value.map { Double($0 / total) }
        l = label()
        v = currentValueLabel()
    }
}

extension ProgressView {
    public init(
        timerInterval range: ClosedRange<Date>, countsDown: Bool = true, @ViewBuilder label: () -> Label,
        @ViewBuilder currentValueLabel: () -> CurrentValueLabel
    ) { self.init(f: nil, l: label(), v: currentValueLabel(), time: (range, countsDown)) }
}

/// The time that is left, or has passed.
public struct DefaultDateProgressLabel: View {
    let range: ClosedRange<Date>, countsDown: Bool
    public var body: some View { Text(timerInterval: range, countsDown: countsDown) }
}
extension ProgressView where CurrentValueLabel == DefaultDateProgressLabel {
    public init(timerInterval range: ClosedRange<Date>, countsDown: Bool = true, @ViewBuilder label: () -> Label) {
        self.init(
            f: nil, l: label(), v: DefaultDateProgressLabel(range: range, countsDown: countsDown),
            time: (range, countsDown))
    }
}
extension ProgressView where Label == EmptyView, CurrentValueLabel == DefaultDateProgressLabel {
    public init(timerInterval range: ClosedRange<Date>, countsDown: Bool = true) {
        self.init(
            f: nil, l: nil, v: DefaultDateProgressLabel(range: range, countsDown: countsDown), time: (range, countsDown)
        )
    }
}

extension ProgressView where Label == Text, CurrentValueLabel == EmptyView {
    public init(_ k: LocalizedStringKey) {
        f = nil
        l = Text(k)
        v = nil
    }
    @_disfavoredOverload public init<S: StringProtocol>(_ s: S) {
        f = nil
        l = Text(s)
        v = nil
    }
    public init<N: BinaryFloatingPoint>(_ k: LocalizedStringKey, value: N?, total: N = 1) {
        f = value.map { Double($0 / total) }
        l = Text(k)
        v = nil
    }
}

extension View {
    public func progressViewStyle<S: ProgressViewStyle>(_ s: S) -> some View { env { $0.f.progressStyle = s } }
}
