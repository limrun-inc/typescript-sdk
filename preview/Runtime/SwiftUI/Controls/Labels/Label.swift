public struct Label<Title: View, Icon: View>: _Primitive {
    let t: Title, i: Icon
    public init(@ViewBuilder title: () -> Title, @ViewBuilder icon: () -> Icon) {
        t = title()
        i = icon()
    }
    public func _build(_ c: _BuildContext) -> [LayoutElement] { make(c.env.f.labelStyle, c) }
    private func make<S: LabelStyle>(_ s: S, _ c: _BuildContext) -> [LayoutElement] {
        c.build(s.makeBody(configuration: .init(title: .init(v: AnyView(t)), icon: .init(v: AnyView(i)))))
    }
}

extension Label where Title == Text, Icon == Image {
    public init(_ k: LocalizedStringKey, systemImage: String) {
        self.init {
            Text(k)
        } icon: {
            Image(systemName: systemImage)
        }
    }
    @_disfavoredOverload public init(_ title: LocalizedStringResource, systemImage: String) {
        self.init {
            Text(title)
        } icon: {
            Image(systemName: systemImage)
        }
    }
    @_disfavoredOverload public init<S: StringProtocol>(_ s: S, systemImage: String) {
        self.init {
            Text(s)
        } icon: {
            Image(systemName: systemImage)
        }
    }
    @_disfavoredOverload public init<S: StringProtocol>(_ s: S, image: String) {
        self.init {
            Text(s)
        } icon: {
            Image(image)
        }
    }
    public init(_ k: LocalizedStringKey, image: String) {
        self.init {
            Text(k)
        } icon: {
            Image(image)
        }
    }
    @_disfavoredOverload public init(_ r: LocalizedStringResource, image: String) {
        self.init {
            Text(r)
        } icon: {
            Image(image)
        }
    }
    public init(_ k: LocalizedStringKey, image: ImageResource) {
        self.init {
            Text(k)
        } icon: {
            Image(image)
        }
    }
}
