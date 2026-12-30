public struct ColorPicker<Label: View>: View {
    let l: Label, b: Binding<Color>
    public init(selection: Binding<Color>, supportsOpacity: Bool = true, @ViewBuilder label: () -> Label) {
        b = selection
        l = label()
    }
    public var body: some View {
        Built { x in
            x.env.f.labelsHidden
                ? x.build(well)
                : x.build(
                    HStack {
                        l
                        Spacer(minLength: 8)
                        well
                    }, 1)
        }
    }
    private var well: some View {
        Circle().fill(b.wrappedValue).frame(width: 18, height: 18).padding(5).overlay {
            Circle().strokeBorder(
                AngularGradient(colors: [.red, .yellow, .green, .cyan, .blue, .purple, .red], center: .center),
                lineWidth: 3)
        }.overlay { Built { c in [colorArea(c, b)] } }
    }
}

extension ColorPicker where Label == Text {
    public init(_ k: LocalizedStringKey, selection: Binding<Color>, supportsOpacity: Bool = true) {
        self.init(selection: selection) { Text(k) }
    }
}

/// The page's own color picker, over the circle that shows the value.
@MainActor private func colorArea(_ c: _BuildContext, _ b: Binding<Color>) -> LayoutElement {
    ComponentElement(c) {
        PagePicker()
    } _: { picker in
        let color = b.wrappedValue.rgba(c.env)
        picker.kind = .color
        picker.value = String(format: "#%02x%02x%02x", Int(color.r * 255), Int(color.g * 255), Int(color.b * 255))
        picker.changed = {
            if let v = UInt32($0.dropFirst(), radix: 16) { b.wrappedValue = Color(k: .rgba(RGBA(hex: v))) }
        }
    }
}
