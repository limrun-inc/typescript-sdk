public struct PrimitiveButtonStyleConfiguration {
    public struct Label: _Primitive {
        let v: AnyView
        public func _build(_ c: _BuildContext) -> [LayoutElement] { c.build(v) }
    }
    public let role: ButtonRole?, label: Label
    let action: () -> Void
    public func trigger() { action() }
}

public struct ButtonStyleConfiguration {
    public typealias Label = PrimitiveButtonStyleConfiguration.Label
    public let role: ButtonRole?, label: Label, isPressed: Bool
}

@MainActor @preconcurrency public protocol PrimitiveButtonStyle {
    associatedtype Body: View
    typealias Configuration = PrimitiveButtonStyleConfiguration
    @ViewBuilder func makeBody(configuration: Configuration) -> Body
}

@MainActor @preconcurrency public protocol ButtonStyle {
    associatedtype Body: View
    typealias Configuration = ButtonStyleConfiguration
    @ViewBuilder func makeBody(configuration: Configuration) -> Body
}

struct PressableStyle<S: ButtonStyle>: PrimitiveButtonStyle {
    let s: S
    func makeBody(configuration c: Configuration) -> some View {
        let s = s
        return Built { x in
            connect(s, x)
            let p = x.local(0, false)
            return x.build(
                Tappable(dim: false, hasGaps: true, press: p, c.action) {
                    s.makeBody(configuration: .init(role: c.role, label: c.label, isPressed: p.wrappedValue))
                })
        }
    }
}

extension PrimitiveButtonStyle where Self == DefaultButtonStyle { public static var automatic: Self { .init() } }

extension PrimitiveButtonStyle where Self == PlainButtonStyle { public static var plain: Self { .init() } }

extension PrimitiveButtonStyle where Self == BorderlessButtonStyle { public static var borderless: Self { .init() } }

extension PrimitiveButtonStyle where Self == BorderedButtonStyle { public static var bordered: Self { .init() } }

extension PrimitiveButtonStyle where Self == BorderedProminentButtonStyle {
    public static var borderedProminent: Self { .init() }
}

extension PrimitiveButtonStyle where Self == GlassButtonStyle { public static var glass: Self { .init() } }

extension PrimitiveButtonStyle where Self == GlassProminentButtonStyle {
    public static var glassProminent: Self { .init() }
}

extension ButtonBorderShape {
    func shape(_ size: ControlSize) -> AnyShape {
        switch kind {
        case .capsule: AnyShape(Capsule())
        case .circle: AnyShape(Circle())
        case .rounded(let radius):
            AnyShape(
                RoundedRectangle(
                    cornerRadius: radius
                        ?? {
                            switch size {
                            case .mini, .small: 5
                            case .regular: 7
                            case .large, .extraLarge: 16
                            }
                        }()))
        }
    }
}

extension View {
    public func buttonBorderShape(_ s: ButtonBorderShape) -> some View { env { $0.f.buttonShape = s } }
}
