public struct LabelStyleConfiguration {
    public struct Part: _Primitive {
        let v: AnyView
        public func _build(_ c: _BuildContext) -> [LayoutElement] { c.build(v) }
    }
    public typealias Title = Part
    public typealias Icon = Part
    public let title: Part, icon: Part
}

@MainActor @preconcurrency public protocol LabelStyle {
    associatedtype Body: View
    typealias Configuration = LabelStyleConfiguration
    @ViewBuilder func makeBody(configuration: Configuration) -> Body
}

public struct TitleAndIconLabelStyle: LabelStyle {
    nonisolated public init() {}
    public func makeBody(configuration c: Configuration) -> some View {
        Built { x in
            // List rows line their titles up past a fixed icon column.
            x.env.f.inRow
                ? x.build(
                    HStack(spacing: 12) {
                        c.icon.env { $0.f.foreground = $0.f.foreground ?? .color(Color.accentColor.rgba($0)) }
                            .dynamicTypeSize(...DynamicTypeSize.xxxLarge)
                            .frame(width: Font.TextStyle.body.scaled(24, x.env.dynamicTypeSize) + 4)
                        c.title
                    })
                : x.build(
                    HStack(spacing: 6) {
                        c.icon
                        c.title
                    }, 1)
        }
    }
}

public struct DefaultLabelStyle: LabelStyle {
    nonisolated public init() {}
    public func makeBody(configuration c: Configuration) -> some View {
        Built { x in
            x.env.f.toolbar
                ? x.build(NamedIcon(label: c)) : x.build(TitleAndIconLabelStyle().makeBody(configuration: c), 1)
        }
    }
}

public struct IconOnlyLabelStyle: LabelStyle {
    nonisolated public init() {}
    public func makeBody(configuration c: Configuration) -> some View { NamedIcon(label: c) }
}

/// An icon shown without its title, which still names it for screen readers.
private struct NamedIcon: _Primitive {
    let label: LabelStyleConfiguration

    func _build(_ c: _BuildContext) -> [LayoutElement] {
        let name = c.build(label.title, 1).map(\.spokenText).joined(separator: " ")
        return c.build(
            label.icon.semantics {
                $0.role = .image
                $0.label = name
            })
    }
}

public struct TitleOnlyLabelStyle: LabelStyle {
    nonisolated public init() {}
    public func makeBody(configuration c: Configuration) -> some View { c.title }
}

extension LabelStyle where Self == DefaultLabelStyle { public static var automatic: Self { .init() } }

extension LabelStyle where Self == TitleAndIconLabelStyle { public static var titleAndIcon: Self { .init() } }

extension LabelStyle where Self == IconOnlyLabelStyle { public static var iconOnly: Self { .init() } }

extension LabelStyle where Self == TitleOnlyLabelStyle { public static var titleOnly: Self { .init() } }

extension View {
    public func labelStyle<S: LabelStyle>(_ s: S) -> some View { env { $0.f.labelStyle = s } }
}
