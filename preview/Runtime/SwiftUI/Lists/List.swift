public struct List<SelectionValue, Content: View>: _Primitive {
    var core: ListCore<Content>
    /// Whether something is selected. Setting it to false selects nothing.
    var isChosen: Binding<Bool>?
    public func _build(_ x: _BuildContext) -> [LayoutElement] {
        guard let isChosen, let next = x.env.nextColumn, let stack = x.env.f.stack else { return x.build(core) }
        stack.flags.append((x.node.id, isChosen, next.build))
        var core = core
        core.opensNext = true
        return x.build(core)
    }
}

extension List where SelectionValue == Never {
    public init(@ViewBuilder content: () -> Content) { core = .init(c: content(), form: false) }
    public init<D: RandomAccessCollection, R: View>(_ d: D, @ViewBuilder rowContent: @escaping (D.Element) -> R)
    where Content == ForEach<D, D.Element.ID, R>, D.Element: Identifiable {
        core = .init(c: ForEach(d, content: rowContent), form: false)
    }
    public init<D: RandomAccessCollection, I: Hashable, R: View>(
        _ d: D, id: KeyPath<D.Element, I>, @ViewBuilder rowContent: @escaping (D.Element) -> R
    ) where Content == ForEach<D, I, R> { core = .init(c: ForEach(d, id: id, content: rowContent), form: false) }
    public init<R: View>(_ d: Range<Int>, @ViewBuilder rowContent: @escaping (Int) -> R)
    where Content == ForEach<Range<Int>, Int, R> { core = .init(c: ForEach(d, content: rowContent), form: false) }
    public init<D: MutableCollection & RandomAccessCollection, R: View>(
        _ d: Binding<D>, @ViewBuilder rowContent: @escaping (Binding<D.Element>) -> R
    )
    where Content == ForEach<LazyMapSequence<D.Indices, Binding<D.Element>>, D.Element.ID, R>, D.Element: Identifiable {
        core = .init(c: ForEach(d, content: rowContent), form: false)
    }
    public init<D: MutableCollection & RandomAccessCollection, R: View>(
        _ d: Binding<D>, editActions: EditActions<D>, @ViewBuilder rowContent: @escaping (Binding<D.Element>) -> R
    )
    where Content == ForEach<LazyMapSequence<D.Indices, Binding<D.Element>>, D.Element.ID, R>, D.Element: Identifiable {
        core = .init(c: ForEach(d, editActions: editActions, content: rowContent), form: false)
    }
    public init<D: RandomAccessCollection, R: View>(
        _ d: D, children: KeyPath<D.Element, D?>, @ViewBuilder rowContent: @escaping (D.Element) -> R
    ) where Content == OutlineGroup<D, D.Element.ID, R>, D.Element: Identifiable {
        core = .init(c: OutlineGroup(d, children: children, content: rowContent), form: false)
    }
}

extension List where SelectionValue: Hashable {
    public init(selection s: Binding<SelectionValue?>, @ViewBuilder content: () -> Content) {
        core = .init(
            c: content(), form: false, pick: { if let v = $0.base as? SelectionValue { s.wrappedValue = v } },
            picked: { s.wrappedValue.map { AnyHashable($0) } == $0 })
        isChosen = Binding(get: { s.wrappedValue != nil }, set: { if !$0 { s.wrappedValue = nil } })
    }
    public init(selection s: Binding<Set<SelectionValue>>, @ViewBuilder content: () -> Content) {
        core = .init(
            c: content(), form: false,
            pick: {
                if let v = $0.base as? SelectionValue {
                    if !s.wrappedValue.insert(v).inserted { s.wrappedValue.remove(v) }
                }
            },
            picked: { h in (h.base as? SelectionValue).map { s.wrappedValue.contains($0) } ?? false })
    }
    public init<D: RandomAccessCollection, R: View>(
        _ d: D, selection s: Binding<SelectionValue?>, @ViewBuilder rowContent: @escaping (D.Element) -> R
    ) where Content == ForEach<D, D.Element.ID, R>, D.Element: Identifiable {
        self.init(selection: s) { ForEach(d, content: rowContent) }
    }
    public init<D: RandomAccessCollection, I: Hashable, R: View>(
        _ d: D, id: KeyPath<D.Element, I>, selection s: Binding<SelectionValue?>,
        @ViewBuilder rowContent: @escaping (D.Element) -> R
    ) where Content == ForEach<D, I, R> { self.init(selection: s) { ForEach(d, id: id, content: rowContent) } }
    public init<R: View>(
        _ d: Range<Int>, selection s: Binding<SelectionValue?>, @ViewBuilder rowContent: @escaping (Int) -> R
    ) where Content == ForEach<Range<Int>, Int, R> { self.init(selection: s) { ForEach(d, content: rowContent) } }
    public init<D: RandomAccessCollection, R: View>(
        _ d: D, selection s: Binding<Set<SelectionValue>>, @ViewBuilder rowContent: @escaping (D.Element) -> R
    ) where Content == ForEach<D, D.Element.ID, R>, D.Element: Identifiable {
        self.init(selection: s) { ForEach(d, content: rowContent) }
    }
    public init<D: RandomAccessCollection, I: Hashable, R: View>(
        _ d: D, id: KeyPath<D.Element, I>, selection s: Binding<Set<SelectionValue>>,
        @ViewBuilder rowContent: @escaping (D.Element) -> R
    ) where Content == ForEach<D, I, R> { self.init(selection: s) { ForEach(d, id: id, content: rowContent) } }
    public init<D: MutableCollection & RandomAccessCollection, R: View>(
        _ d: Binding<D>, editActions: EditActions<D>, selection s: Binding<SelectionValue?>,
        @ViewBuilder rowContent: @escaping (Binding<D.Element>) -> R
    )
    where Content == ForEach<LazyMapSequence<D.Indices, Binding<D.Element>>, D.Element.ID, R>, D.Element: Identifiable {
        self.init(selection: s) { ForEach(d, editActions: editActions, content: rowContent) }
    }
    public init<D: MutableCollection & RandomAccessCollection, R: View>(
        _ d: Binding<D>, editActions: EditActions<D>, selection s: Binding<Set<SelectionValue>>,
        @ViewBuilder rowContent: @escaping (Binding<D.Element>) -> R
    )
    where Content == ForEach<LazyMapSequence<D.Indices, Binding<D.Element>>, D.Element.ID, R>, D.Element: Identifiable {
        self.init(selection: s) { ForEach(d, editActions: editActions, content: rowContent) }
    }
}
