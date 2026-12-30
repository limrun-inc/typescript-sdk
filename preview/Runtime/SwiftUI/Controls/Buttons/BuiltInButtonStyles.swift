public struct DefaultButtonStyle: PrimitiveButtonStyle {
    var fillsRow = true
    nonisolated public init() {}
    public func makeBody(configuration c: Configuration) -> some View {
        Built { x in
            let disabled = !x.env.isEnabled
            let tool = x.env.f.toolbar
            if tool, c.role == .confirm {
                return x.build(BorderedProminentButtonStyle().makeBody(configuration: c), 1)
            }
            // A list row keeps its own colour for custom labels, but tints plain text buttons.
            return x.build(
                Tappable(fillsRow: fillsRow, c.action) {
                    c.label.env { e in
                        if disabled {
                            e.f.foreground = .color(Color.placeholder.rgba(e))
                        } else if e.f.foreground == nil || e.f.inRow {
                            e.f.foreground =
                                c.role == .destructive && !tool
                                ? .color(Color.red.rgba(e))
                                : tool
                                    ? e.f.foreground ?? .color((e.f.tint ?? .primary).rgba(e))
                                    : e.f.foreground ?? .color(Color.accentColor.rgba(e))
                        }
                    }
                })
        }
    }
}

public struct PlainButtonStyle: PrimitiveButtonStyle {
    nonisolated public init() {}
    public func makeBody(configuration c: Configuration) -> some View {
        Tappable(hasGaps: true, c.action) { c.label.fxDisabled() }
    }
}

public struct BorderlessButtonStyle: PrimitiveButtonStyle {
    nonisolated public init() {}
    public func makeBody(configuration c: Configuration) -> some View {
        var style = DefaultButtonStyle()
        style.fillsRow = false
        return style.makeBody(configuration: c)
    }
}

public struct BorderedButtonStyle: PrimitiveButtonStyle {
    var prominent = false, glass = false
    nonisolated public init() {}
    init(prominent: Bool, glass: Bool = false) {
        self.prominent = prominent
        self.glass = glass
    }
    public func makeBody(configuration c: Configuration) -> some View {
        let me = self
        return Built { x in
            let e = x.env
            let red = c.role == .destructive
            let off = !e.isEnabled
            let tint = red ? Color.red : Color.accentColor
            if e.f.toolbar, me.prominent {
                // The bar puts the glass around it.
                var button = Tappable(c.action) {
                    c.label.env {
                        if !off { $0.f.font = .system(.body, weight: .semibold) }
                        $0.f.foreground = .color((off ? .placeholder : Color.white).rgba($0))
                    }
                }
                button.isProminent = true
                if !off { button.barFill = tint.rgba(e) }
                return x.build(button, 2)
            }
            var pad: (CGFloat, CGFloat) =
                switch e.controlSize {
                case .mini, .small: (10, 5)
                case .regular: (12, 7)
                case .large, .extraLarge: (20, 15)
                }
            pad.0 += 2 * CGFloat(max(0, e.dynamicTypeSize.step - DynamicTypeSize.xxxLarge.step))
            let font: Font = e.f.font ?? (e.controlSize == .small || e.controlSize == .mini ? .subheadline : .body)
            let fg: Color =
                off ? .placeholder : me.prominent ? .white : me.glass && e.f.tint == nil && !red ? .primary : tint
            let label = c.label.env {
                $0.f.font = font
                $0.f.foreground = $0.f.foreground != nil && !off && me.prominent ? $0.f.foreground : .color(fg.rgba($0))
            }.padding(.vertical, pad.1).padding(.horizontal, e.f.buttonShape.isCircle ? pad.1 : pad.0)
            let shape = e.f.buttonShape.shape(e.controlSize)
            if me.glass {
                return x.build(
                    Tappable(c.action) {
                        label.glassEffect(me.prominent && !off ? .regular.tint(tint) : .regular, in: shape)
                    }, 1)
            }
            return x.build(
                Tappable(c.action) {
                    label.background(
                        off
                            ? Color.fill3
                            : me.prominent
                                ? tint : e.f.tint == nil && !red ? Color.accentColor.opacity(0.15) : tint.opacity(0.15),
                        in: shape)
                })
        }
    }
}

public struct BorderedProminentButtonStyle: PrimitiveButtonStyle {
    nonisolated public init() {}
    public func makeBody(configuration c: Configuration) -> some View {
        BorderedButtonStyle(prominent: true).makeBody(configuration: c)
    }
}

public struct GlassButtonStyle: PrimitiveButtonStyle {
    nonisolated public init() {}
    public func makeBody(configuration c: Configuration) -> some View {
        BorderedButtonStyle(prominent: false, glass: true).makeBody(configuration: c)
    }
}

public struct GlassProminentButtonStyle: PrimitiveButtonStyle {
    nonisolated public init() {}
    public func makeBody(configuration c: Configuration) -> some View {
        BorderedButtonStyle(prominent: true, glass: true).makeBody(configuration: c)
    }
}
