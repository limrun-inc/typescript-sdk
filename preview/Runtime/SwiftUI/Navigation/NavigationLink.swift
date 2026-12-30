public struct NavigationLink<Label: View, Destination: View>: _Primitive {
    let l: Label, d: Destination?, v: AnyHashable?, on: Binding<Bool>?
    public init(@ViewBuilder destination: () -> Destination, @ViewBuilder label: () -> Label) {
        l = label()
        d = destination()
        v = nil
        on = nil
    }
    public init(destination: Destination, @ViewBuilder label: () -> Label) {
        l = label()
        d = destination
        v = nil
        on = nil
    }
    public init(destination: Destination, isActive: Binding<Bool>, @ViewBuilder label: () -> Label) {
        l = label()
        d = destination
        v = nil
        on = isActive
    }
    public init<V: Hashable>(destination: Destination, tag: V, selection: Binding<V?>, @ViewBuilder label: () -> Label)
    {
        self.init(
            destination: destination,
            isActive: Binding(
                get: { selection.wrappedValue == tag },
                set: {
                    if $0 {
                        selection.wrappedValue = tag
                    } else if selection.wrappedValue == tag {
                        selection.wrappedValue = nil
                    }
                }),
            label: label)
    }
    public func _build(_ x: _BuildContext) -> [LayoutElement] {
        guard let s = x.env.f.stack else { return x.build(l.opacity(0.6)) }
        let id = x.node.id
        let row = x.env.f.inRow
        if let d { s.linkViews[id] = { $0.build(d) } }
        if let on, let d { s.flags.append((id, on, { $0.build(d) })) }
        let go = {
            if d == nil || on == nil { x.slot(2, OpenedScreen()).v.opened(s) }
            if let v {
                s.push(v)
            } else if let on {
                withAnimation(.nav) { on.wrappedValue = true }
            } else if d != nil {
                s.pushLink(id)
            }
        }
        if let depth = x.node.kept?.has(2, for: x.node), depth == "\(s.count)" {
            _ = x.node.kept?.take(2, for: x.node)
            x.slot(2, OpenedScreen()).v.opened(s)
            if let v { s.values.append(v) } else if d != nil { s.links.append(id) }
            _invalidate()
        }
        let e: [LayoutElement] =
            row
            ? x.build(Tappable(dim: false, fillsRow: true, go) { l.frame(maxWidth: .infinity, alignment: .leading) })
            : x.build(Button(action: { go() }) { l }, 1)
        if row, let f = e.first { f.traits.disclosure = true }
        return e
    }
}

extension NavigationLink where Destination == Never {
    public init<P: Hashable>(value: P?, @ViewBuilder label: () -> Label) {
        l = label()
        d = nil
        v = value.map { AnyHashable($0) }
        on = nil
    }
}

extension NavigationLink where Destination == Never, Label == Text {
    public init<P: Hashable>(_ k: LocalizedStringKey, value: P?) {
        l = Text(k)
        d = nil
        v = value.map { AnyHashable($0) }
        on = nil
    }
    @_disfavoredOverload public init<S: StringProtocol, P: Hashable>(_ s: S, value: P?) {
        l = Text(s)
        d = nil
        v = value.map { AnyHashable($0) }
        on = nil
    }
}

extension NavigationLink where Label == Text {
    public init(_ k: LocalizedStringKey, @ViewBuilder destination: () -> Destination) {
        l = Text(k)
        d = destination()
        v = nil
        on = nil
    }
    public init(_ k: LocalizedStringKey, destination: Destination) {
        l = Text(k)
        d = destination
        v = nil
        on = nil
    }
    @_disfavoredOverload public init<S: StringProtocol>(_ s: S, @ViewBuilder destination: () -> Destination) {
        l = Text(s)
        d = destination()
        v = nil
        on = nil
    }
    @_disfavoredOverload public init<S: StringProtocol>(_ s: S, destination: Destination) {
        l = Text(s)
        d = destination
        v = nil
        on = nil
    }
}
