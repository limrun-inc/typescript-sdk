/// One of the views that somebody handed to a container, such as a card of a carousel.
/// It is built already, and built again if the container shows it with another font or color, for example.
public struct Subview: _Primitive, Identifiable {
    public struct ID: Hashable, @unchecked Sendable { let place: Int, tag: AnyHashable? }
    let element: LayoutElement, environment: EnvironmentValues
    public nonisolated let id: ID
    init(_ element: LayoutElement, in environment: EnvironmentValues) {
        (self.element, self.environment) = (element, environment)
        id = ID(place: element.domID, tag: element.traits.tag)
    }
    public var containerValues: ContainerValues { element.traits.container }
    public func _build(_ ctx: _BuildContext) -> [LayoutElement] {
        guard !ctx.env.looksLike(environment), let new = element.again?(ctx.env) else { return [element] }
        new.traits = element.traits
        return [new]
    }
}

public struct SubviewsCollection: RandomAccessCollection, View {
    let views: [Subview]
    init(_ elements: [LayoutElement], in environment: EnvironmentValues) {
        views = elements.map { Subview($0, in: environment) }
    }
    public nonisolated var startIndex: Int { 0 }
    public nonisolated var endIndex: Int { views.count }
    public nonisolated subscript(index: Int) -> Subview { views[index] }
    public nonisolated subscript(bounds: Range<Int>) -> SubviewsCollectionSlice { .init(base: self, bounds: bounds) }
    public var body: some View { ForEach(self) { $0 } }
}
public struct SubviewsCollectionSlice: RandomAccessCollection, View {
    let base: SubviewsCollection, bounds: Range<Int>
    public nonisolated var startIndex: Int { bounds.lowerBound }
    public nonisolated var endIndex: Int { bounds.upperBound }
    public nonisolated subscript(index: Int) -> Subview { base[index] }
    public nonisolated subscript(bounds: Range<Int>) -> SubviewsCollectionSlice { .init(base: base, bounds: bounds) }
    public var body: some View { ForEach(self) { $0 } }
}

/// A `Section` that somebody handed to a container. Views outside of one come as a section without a header.
public struct SectionConfiguration: Identifiable {
    public struct ID: Hashable, Sendable { let place: Int }
    /// What an element is in its section.
    enum Part { case header, content, footer }
    public let id: ID, containerValues: ContainerValues
    public let header: SubviewsCollection, content: SubviewsCollection, footer: SubviewsCollection

    @MainActor init(_ elements: [LayoutElement], in environment: EnvironmentValues) {
        func those(_ part: Part) -> SubviewsCollection {
            SubviewsCollection(elements.filter { ($0.traits.sectionPart?.part ?? .content) == part }, in: environment)
        }
        (header, content, footer) = (those(.header), those(.content), those(.footer))
        id = ID(place: elements[0].traits.sectionPart?.section ?? elements[0].domID)
        containerValues = elements[0].traits.container
    }
}
public struct SectionCollection: RandomAccessCollection {
    let sections: [SectionConfiguration]
    @MainActor init(_ elements: [LayoutElement], in environment: EnvironmentValues) {
        var groups: [[LayoutElement]] = []
        for e in elements {
            if let last = groups.last?.last, last.traits.sectionPart?.section == e.traits.sectionPart?.section {
                groups[groups.count - 1].append(e)
            } else {
                groups.append([e])
            }
        }
        sections = groups.map { SectionConfiguration($0, in: environment) }
    }
    public var startIndex: Int { 0 }
    public var endIndex: Int { sections.count }
    public subscript(index: Int) -> SectionConfiguration { sections[index] }
}

/// Builds some views and hands them to a container.
public struct _TakenApart<Base: View, Result: View>: _Primitive {
    let base: Base, result: @MainActor ([LayoutElement], EnvironmentValues) -> Result
    public func _build(_ ctx: _BuildContext) -> [LayoutElement] {
        ctx.build(result(ctx.build(base, 1) { $0.f.isTakenApart = true }, ctx.env))
    }
}
extension Group where Content: View {
    public init<Base: View, Result: View>(
        subviews view: Base, @ViewBuilder transform: @escaping (SubviewsCollection) -> Result
    ) where Content == _TakenApart<Base, Result> {
        content = _TakenApart(base: view) { transform(SubviewsCollection($0, in: $1)) }
    }
    public init<Base: View, Result: View>(
        sections view: Base, @ViewBuilder transform: @escaping (SectionCollection) -> Result
    ) where Content == _TakenApart<Base, Result> {
        content = _TakenApart(base: view) { transform(SectionCollection($0, in: $1)) }
    }
}
extension ForEach where Data == CollectionOfOne<Int>, ID == Int, Content: View {
    public init<Base: View, Row: View>(
        subviews view: Base, @ViewBuilder content: @escaping (Subview) -> Row
    ) where Content == Group<_TakenApart<Base, ForEach<SubviewsCollection, Subview.ID, Row>>> {
        let all = Group(subviews: view) { ForEach<SubviewsCollection, Subview.ID, Row>($0, content: content) }
        self.init(data: CollectionOfOne(0), id: { $0 }, content: { _ in all })
    }
    public init<Base: View, Row: View>(
        sections view: Base, @ViewBuilder content: @escaping (SectionConfiguration) -> Row
    ) where Content == Group<_TakenApart<Base, ForEach<SectionCollection, SectionConfiguration.ID, Row>>> {
        let all = Group(sections: view) {
            ForEach<SectionCollection, SectionConfiguration.ID, Row>($0, content: content)
        }
        self.init(data: CollectionOfOne(0), id: { $0 }, content: { _ in all })
    }
}

/// What a view tells the container it is in.
public protocol ContainerValueKey {
    associatedtype Value
    static var defaultValue: Value { get }
}
public struct ContainerValues {
    private var values: [ObjectIdentifier: Any] = [:]
    public subscript<K: ContainerValueKey>(key: K.Type) -> K.Value {
        get { values[ObjectIdentifier(key)] as? K.Value ?? K.defaultValue }
        set { values[ObjectIdentifier(key)] = newValue }
    }
}
extension View {
    public func containerValue<V>(_ path: WritableKeyPath<ContainerValues, V>, _ value: V) -> some View {
        trait { $0.container[keyPath: path] = value }
    }
}

/// How containers took their content apart before iOS 18. Many packages still do.
public enum _VariadicView {
    @MainActor @preconcurrency public protocol ViewRoot {
        associatedtype Body: View
        @ViewBuilder func body(children: Children) -> Body
    }
    public typealias Root = ViewRoot
    public typealias UnaryViewRoot = ViewRoot
    public typealias MultiViewRoot = ViewRoot

    public struct Children: RandomAccessCollection, View {
        public struct Element: _Primitive, Identifiable {
            let view: Subview
            public nonisolated var id: AnyHashable { AnyHashable(view.id) }
            public func id<ID: Hashable>(as type: ID.Type = ID.self) -> ID? { view.id.tag?.base as? ID }
            public subscript<K: _ViewTraitKey>(key: K.Type) -> K.Value {
                view.element.traits.layout[ObjectIdentifier(key)] as? K.Value ?? K.defaultValue
            }
            public func _build(_ ctx: _BuildContext) -> [LayoutElement] { view._build(ctx) }
        }
        let views: SubviewsCollection
        public nonisolated var startIndex: Int { 0 }
        public nonisolated var endIndex: Int { views.count }
        public nonisolated subscript(index: Int) -> Element { Element(view: views[index]) }
        public var body: some View { views }
    }
    public struct Tree<Root: ViewRoot, Content: View>: View {
        let root: Root, content: Content
        public init(_ root: Root, @ViewBuilder content: () -> Content) {
            self.root = root
            self.content = content()
        }
        public var body: some View { Group(subviews: content) { root.body(children: Children(views: $0)) } }
    }
}
public protocol _ViewTraitKey {
    associatedtype Value
    static var defaultValue: Value { get }
}
extension View {
    public func _trait<K: _ViewTraitKey>(_ key: K.Type, _ value: K.Value) -> some View {
        trait { $0.layout[ObjectIdentifier(key)] = value }
    }
}
