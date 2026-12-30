public protocol DynamicViewContent: View {
    associatedtype Data: Collection
    var data: Data { get }
}

public struct ForEach<Data: RandomAccessCollection, ID: Hashable, Content> {
    public var data: Data
    let id: (Data.Element) -> ID
    public var content: (Data.Element) -> Content
    var delete: ((IndexSet) -> Void)?
    var move: ((IndexSet, Int) -> Void)?
    var insertion: RowInsertion?
}

/// Takes what is dropped between rows.
struct RowInsertion {
    let accepts: (Any) -> Bool, insert: (Any, Int) -> Void
}

extension ForEach: View where Content: View {
    public var body: Never { fatalError() }
    public func _build(_ ctx: _BuildContext) -> [LayoutElement] {
        var r: [LayoutElement] = []
        var used: [ID: Int] = [:]
        for (i, d) in data.enumerated() {
            let k = id(d)
            let n = used[k, default: 0]
            used[k] = n + 1
            let key: AnyHashable = n == 0 ? AnyHashable(k) : AnyHashable([AnyHashable(k), AnyHashable(n)])
            let kids = ctx.child(.id(key), Content.self).whole(content(d))
            for e in kids {
                if e.traits.scrollID == nil { e.traits.scrollID = AnyHashable(k) }
                if e.traits.tag == nil {
                    e.traits.tag = AnyHashable(k)
                    e.traits.implicitTag = true
                }
                if let delete { e.traits.delete = { delete(IndexSet(integer: i)) } }
                if let move {
                    let count = data.count
                    e.traits.move = { by in
                        let to = by < 0 ? max(0, i + by) : min(count, i + by + 1)
                        move(IndexSet(integer: i), to)
                    }
                }
                e.traits.insertion = insertion.map { ($0, i) } ?? e.traits.insertion
                if Session.shared.scrollTargets[AnyHashable(k)] == nil {
                    Session.shared.scrollTargets[AnyHashable(k)] = e.domID
                    e.traits.anchors.append(AnyHashable(k))
                }
            }
            r += kids
        }
        return r
    }
}

extension ForEach: DynamicViewContent where Content: View {
    public func onDelete(perform f: ((IndexSet) -> Void)?) -> ForEach {
        var c = self
        c.delete = f
        return c
    }
    public func onMove(perform f: ((IndexSet, Int) -> Void)?) -> ForEach {
        var c = self
        c.move = f
        return c
    }
}

extension ForEach where Content: View {
    public init(_ data: Data, id: KeyPath<Data.Element, ID>, @ViewBuilder content: @escaping (Data.Element) -> Content)
    {
        self.init(data: data, id: { $0[keyPath: id] }, content: content)
    }
    public init(_ data: Data, @ViewBuilder content: @escaping (Data.Element) -> Content)
    where Data.Element: Identifiable, ID == Data.Element.ID {
        self.init(data: data, id: { $0.id }, content: content)
    }
    public init(_ data: Range<Int>, @ViewBuilder content: @escaping (Int) -> Content)
    where Data == Range<Int>, ID == Int {
        self.init(data: data, id: { $0 }, content: content)
    }
    public init<C>(_ data: Binding<C>, @ViewBuilder content: @escaping (Binding<C.Element>) -> Content)
    where
        Data == LazyMapSequence<C.Indices, Binding<C.Element>>, C: MutableCollection & RandomAccessCollection,
        C.Element: Identifiable, ID == C.Element.ID
    {
        self.init(data: data.elements, id: { $0.wrappedValue.id }, content: content)
    }
    public init<C>(
        _ data: Binding<C>, id: KeyPath<C.Element, ID>, @ViewBuilder content: @escaping (Binding<C.Element>) -> Content
    )
    where Data == LazyMapSequence<C.Indices, Binding<C.Element>>, C: MutableCollection & RandomAccessCollection {
        self.init(data: data.elements, id: { $0.wrappedValue[keyPath: id] }, content: content)
    }
    public init<C>(
        _ data: Binding<C>, editActions: EditActions<C>, @ViewBuilder content: @escaping (Binding<C.Element>) -> Content
    )
    where
        Data == LazyMapSequence<C.Indices, Binding<C.Element>>, C: MutableCollection & RandomAccessCollection,
        C.Element: Identifiable, ID == C.Element.ID
    {
        self.init(data, content: content)
        delete = editActions.delete.map { delete in { delete(&data.wrappedValue, $0) } }
        move = editActions.move.map { move in { move(&data.wrappedValue, $0, $1) } }
    }
}

/// What a person may do with the rows of a list that has a binding to its data.
public struct EditActions<Data>: ExpressibleByArrayLiteral {
    var delete: ((inout Data, IndexSet) -> Void)?
    var move: ((inout Data, IndexSet, Int) -> Void)?
    init(delete: ((inout Data, IndexSet) -> Void)? = nil, move: ((inout Data, IndexSet, Int) -> Void)? = nil) {
        self.delete = delete
        self.move = move
    }
    public init(arrayLiteral actions: Self...) {
        delete = actions.compactMap(\.delete).first
        move = actions.compactMap(\.move).first
    }
}
extension EditActions where Data: MutableCollection & RangeReplaceableCollection {
    public static var delete: Self { Self(delete: { $0.remove(atOffsets: $1) }) }
    public static var all: Self { [.delete, .move] }
}
extension EditActions where Data: MutableCollection {
    public static var move: Self { Self(move: { $0.move(fromOffsets: $1, toOffset: $2) }) }
}

extension Binding where Value: MutableCollection & RandomAccessCollection {
    var elements: LazyMapSequence<Value.Indices, Binding<Value.Element>> {
        let b = self
        return wrappedValue.indices.lazy.map { i in
            // A row can outlive its element for one render after a removal.
            let last = b.wrappedValue[i]
            return Binding<Value.Element>(
                get: {
                    let c = b.wrappedValue
                    return c.indices.contains(i) ? c[i] : last
                },
                set: { if b.wrappedValue.indices.contains(i) { b.wrappedValue[i] = $0 } })
        }
    }
}
