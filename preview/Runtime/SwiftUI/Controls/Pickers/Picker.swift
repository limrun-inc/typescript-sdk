public struct Picker<Label: View, SelectionValue: Hashable, Content: View>: _Primitive {
    let l: Label, b: Binding<SelectionValue>, c: Content
    public init(
        selection: Binding<SelectionValue>, @ViewBuilder content: () -> Content, @ViewBuilder label: () -> Label
    ) {
        l = label()
        b = selection
        c = content()
    }
    public init(selection: Binding<SelectionValue>, label: Label, @ViewBuilder content: () -> Content) {
        self.init(selection: selection, content: content) { label }
    }
    private func options(_ x: _BuildContext, _ slot: Int, _ f: @escaping (inout EnvironmentValues) -> Void = { _ in })
        -> [LayoutElement]
    {
        var out: [LayoutElement] = []
        func add(_ e: LayoutElement) {
            if let s = e as? SectionElement { s.rows.forEach(add) } else if e.traits.tag != nil { out.append(e) }
        }
        x.build(c, slot, env: f).forEach(add)
        return out
    }
    private func choose(_ e: LayoutElement) {
        if let t = e.traits.tag {
            if let v = t.base as? SelectionValue {
                b.wrappedValue = v
            } else if let v = t.base as? SelectionValue.Type {
                _ = v
            } else if t == AnyHashable("\u{0}nil"), let n = Optional<Any>.none as? SelectionValue {
                b.wrappedValue = n
            } else if let v = lift(t) {
                b.wrappedValue = v
            }
        }
    }
    private func lift(_ t: AnyHashable) -> SelectionValue? {
        (SelectionValue.self as? any _FromPlain.Type)?._from(t.base) as? SelectionValue
    }
    public func _build(_ x: _BuildContext) -> [LayoutElement] {
        let sel = plainHash(b.wrappedValue)
        var kind = x.env.f.pickerStyle
        if kind == .automatic || kind == .navigationLink { kind = .menu }
        if let m = x.env.f.menu {
            return options(
                x, 3,
                {
                    $0.f.menu = nil
                    $0.f.labelStyle = MenuLabelStyle()
                }
            ).enumerated().flatMap { i, e in
                x.child(.at(500 + i), LayoutElement.self).build(
                    MenuRow(
                        scope: m, role: nil, action: { choose(e) }, label: RawPicker(e: e), check: e.traits.tag == sel))
            }
        }
        switch kind {
        case .segmented:
            let o = options(x, 3) {
                $0.f.font = .system(size: 13, weight: .medium)
                $0.f.lineLimit = 1
                $0.f.labelStyle = TitleOnlyLabelStyle()
                $0.f.foreground = .color(Color.primary.rgba($0))
                $0.f.inRow = false
            }
            let selected = o.firstIndex { $0.traits.tag == sel }
            @MainActor func embolden(_ e: LayoutElement) {
                (e as? TextElement)?.setWeight(.semibold)
                e.kids.forEach(embolden)
            }
            if let selected { embolden(o[selected]) }
            let e = ComponentElement(x, o) {
                SegmentedControl()
            } _: { control in
                control.count = o.count
                control.selected = selected
                control.labelWidth = o.map { $0.measure(.unspecified).width }.max() ?? 0
                control.changed = { choose(o[$0]) }
            }
            e.place = { $0.segment($1, of: $2) }
            return [e]
        case .inline:
            let rows = options(x, 3).enumerated().flatMap { i, e in
                x.child(.at(500 + i), LayoutElement.self).build(
                    Tappable(fillsRow: true, { choose(e) }) {
                        HStack {
                            RawPicker(e: e)
                            Spacer()
                            if e.traits.tag == sel {
                                Image(systemName: "checkmark").foregroundStyle(Color.accentColor).fontWeight(.semibold)
                            }
                        }
                    })
            }
            // In a form the choices are a section of their own, with the label above.
            guard x.env.f.inForm, !x.env.f.inSection else { return rows }
            let header = x.build(l, 1) {
                $0.f.font = .headline
                $0.f.foreground = .color(Color.secondary.rgba($0))
                $0.f.inRow = false
            }
            return [SectionElement(x, header.first, rows, nil)]
        case .wheel:
            let o = options(x, 3) {
                $0.f.font = .system(size: 21)
                $0.f.lineLimit = 1
                $0.f.foreground = .color(Color.primary.rgba($0))
            }
            let e = ComponentElement(x, o) {
                WheelPicker()
            } _: { wheel in
                wheel.count = o.count
                wheel.selected = o.firstIndex { $0.traits.tag == sel } ?? 0
                wheel.changed = { choose(o[$0]) }
            }
            e.place = { _, _, size in CGRect(x: 0, y: 0, width: size.width, height: WheelPicker.rowHeight) }
            return [e]
        default:
            let inRow = x.env.f.inRow || x.env.f.inForm
            let o = options(x, 3) {
                $0.f.lineLimit = 1
                $0.f.foreground = .color((inRow && $0.f.tint == nil ? Color.secondary : .accentColor).rgba($0))
                $0.f.inRow = false
            }
            let now = o.first { $0.traits.tag == sel }
            let me = self
            let menu = Menu {
                Built { me._build($0) }
            } label: {
                HStack(spacing: 4) {
                    if let now { RawPicker(e: now) }
                    Image(systemName: "chevron.up.chevron.down")
                        .font(.system(size: 11, weight: .medium, with: .body)).frame(width: 12.4)
                }.foregroundStyle(inRow && x.env.f.tint == nil ? AnyShapeStyle(Color.secondary) : AnyShapeStyle(.tint))
            }
            guard inRow else {
                // Its text has one size, whatever font is around it.
                let inBar = x.env.f.toolbar
                return x.build(
                    menu.font(.body).padding(.horizontal, inBar ? 0 : 12).padding(.vertical, inBar ? 0 : 7), 1)
            }
            if x.env.f.labelsHidden { return x.build(menu, 1) }
            return x.build(
                LabeledRow(
                    label: l, value: menu, valuePadding: EdgeInsets(top: 7, leading: 12, bottom: 7, trailing: 12)))
        }
    }
}

protocol _FromPlain { static func _from(_ v: Any) -> Any? }

extension Optional: _FromPlain { static func _from(_ v: Any) -> Any? { (v as? Wrapped).map { Optional.some($0) } } }

struct RawPicker: _Primitive {
    let e: LayoutElement
    func _build(_ c: _BuildContext) -> [LayoutElement] {
        let z = ZElement(c, .center, [e])
        z.traits.tag = nil
        return [z]
    }
}

extension Picker where Label == Text {
    public init(_ k: LocalizedStringKey, selection: Binding<SelectionValue>, @ViewBuilder content: () -> Content) {
        self.init(selection: selection, content: content) { Text(k) }
    }
    @_disfavoredOverload public init<S: StringProtocol>(
        _ s: S, selection: Binding<SelectionValue>, @ViewBuilder content: () -> Content
    ) {
        self.init(selection: selection, content: content) { Text(s) }
    }
}

extension Picker where Label == SwiftUI.Label<Text, Image> {
    public init(
        _ k: LocalizedStringKey, systemImage: String, selection: Binding<SelectionValue>,
        @ViewBuilder content: () -> Content
    ) {
        self.init(selection: selection, content: content) { SwiftUI.Label(k, systemImage: systemImage) }
    }
}
