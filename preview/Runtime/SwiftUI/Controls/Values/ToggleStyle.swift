public struct ToggleStyleConfiguration {
    public typealias Label = PrimitiveButtonStyleConfiguration.Label
    public let label: Label
    @Binding public var isOn: Bool
    public var isMixed: Bool { false }
    init(label: Label, b: Binding<Bool>) {
        self.label = label
        _isOn = b
    }
}

@MainActor @preconcurrency public protocol ToggleStyle {
    associatedtype Body: View
    typealias Configuration = ToggleStyleConfiguration
    @ViewBuilder func makeBody(configuration: Configuration) -> Body
}

public struct SwitchToggleStyle: ToggleStyle {
    var t: Color?
    nonisolated public init() {}
    nonisolated public init(tint: Color) { t = tint }
    public func makeBody(configuration c: Configuration) -> some View {
        let t = t
        return Built { x in
            let name = x.build(c.label, 2).map(\.spokenText).joined(separator: " ")
            let knob = Built { y in
                [
                    ComponentElement(y) {
                        Switch()
                    } _: { control in
                        control.isOn = c.isOn
                        control.onColor = (t ?? y.env.f.tint)?.rgba(y.env)
                        control.label = name
                        control.changed = { c.isOn = $0 }
                    }
                ]
            }
            return x.env.f.labelsHidden
                ? x.build(knob)
                : x.build(
                    HStack {
                        c.label
                        Spacer(minLength: 8)
                        knob.frame(height: x.env.f.inRow ? 20 : 28)
                    }, 1)
        }
    }
}

public struct ButtonToggleStyle: ToggleStyle {
    nonisolated public init() {}
    public func makeBody(configuration c: Configuration) -> some View {
        Tappable({ c.isOn.toggle() }) {
            c.label.foregroundStyle(Color.accentColor).padding(.horizontal, 12).padding(.vertical, 7).background(
                Color.accentColor.opacity(c.isOn ? 0.2 : 0), in: Capsule())
        }
    }
}

extension ToggleStyle where Self == SwitchToggleStyle {
    public static var `switch`: Self { .init() }
    public static var automatic: Self { .init() }
}

extension ToggleStyle where Self == ButtonToggleStyle { public static var button: Self { .init() } }

extension View {
    public func toggleStyle<S: ToggleStyle>(_ s: S) -> some View { env { $0.f.toggleStyle = s } }
}
