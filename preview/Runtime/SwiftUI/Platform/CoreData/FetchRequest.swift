/// What a fetch request in a view remembers between renders.
private final class LiveFetch<Result> {
    var descriptors: [NSSortDescriptor]?, predicate: NSPredicate?, typed: Any?
    var hasPredicate = false
    var context: NSManagedObjectContext?
    private var last: (key: String, all: [Result])?

    /// Reads again only if something changed, because a view asks with every frame of an animation.
    func all(_ start: NSFetchRequest<Result>) -> [Result] {
        guard let context, context.model != nil else { return [] }
        context.processPendingChanges()
        let request = start.copied()
        if let descriptors { request.sortDescriptors = descriptors }
        if hasPredicate { request.predicate = predicate }
        let sorting = (request.sortDescriptors ?? []).map {
            "\($0.key ?? $0.keyPath.map { "\($0.hashValue)" } ?? "")\($0.ascending)"
        }
        let key =
            "\(ObjectIdentifier(context)) \(context.version) \(request.predicate?.predicateFormat ?? "") \(sorting)"
            + " \(request.fetchLimit) \(request.fetchOffset)"
        // A descriptor that compares with code cannot be told from another.
        let isKnown = (request.sortDescriptors ?? []).allSatisfy { $0.key != nil || $0.keyPath != nil }
        if isKnown, let last, last.key == key { return last.all }
        let all = (try? context.fetch(request)) ?? []
        last = (key, all)
        return all
    }
}
extension NSFetchRequest {
    fileprivate func copied() -> NSFetchRequest<ResultType> {
        let new = NSFetchRequest<ResultType>()
        (new.entityName, new.entity, new.type) = (entityName, entity, type)
        if entityName == nil { new.entity = entity }
        (new.predicate, new.sortDescriptors) = (predicate, sortDescriptors)
        (new.fetchLimit, new.fetchOffset, new.fetchBatchSize) = (fetchLimit, fetchOffset, fetchBatchSize)
        (new.resultType, new.includesSubentities) = (resultType, includesSubentities)
        (new.includesPendingChanges, new.propertiesToFetch) = (includesPendingChanges, propertiesToFetch)
        return new
    }
}

/// The objects of a Core Data entity that a view shows.
@MainActor @preconcurrency @propertyWrapper
public struct FetchRequest<Result: NSFetchRequestResult>: DynamicProperty, GraphConnected {
    public struct Configuration {
        public var nsSortDescriptors: [NSSortDescriptor], nsPredicate: NSPredicate?
        fileprivate var typed: Any?
    }
    private let start: NSFetchRequest<Result>, animation: Animation?
    private let live = Ref(LiveFetch<Result>()), typed: Any?

    private init(_ request: NSFetchRequest<Result>, _ animation: Animation?, typed: Any? = nil) {
        (start, self.animation, self.typed) = (request, animation, typed)
    }
    public init(fetchRequest: NSFetchRequest<Result>, animation: Animation? = nil) {
        self.init(fetchRequest, animation)
    }
    public init(fetchRequest: NSFetchRequest<Result>, transaction: Transaction) {
        self.init(fetchRequest, transaction.animation)
    }
    public init(
        entity: NSEntityDescription, sortDescriptors: [NSSortDescriptor], predicate: NSPredicate? = nil,
        animation: Animation? = nil
    ) {
        let request = NSFetchRequest<Result>()
        (request.entity, request.sortDescriptors, request.predicate) = (entity, sortDescriptors, predicate)
        self.init(request, animation)
    }
    public init(
        sortDescriptors: [NSSortDescriptor], predicate: NSPredicate? = nil, animation: Animation? = nil
    ) where Result: NSManagedObject {
        let request = NSFetchRequest<Result>()
        (request.type, request.sortDescriptors, request.predicate) = (Result.self, sortDescriptors, predicate)
        self.init(request, animation)
    }
    @_disfavoredOverload public init(
        sortDescriptors: [SortDescriptor<Result>], predicate: NSPredicate? = nil, animation: Animation? = nil
    ) where Result: NSManagedObject {
        let request = NSFetchRequest<Result>()
        (request.type, request.predicate) = (Result.self, predicate)
        request.sortDescriptors = sortDescriptors.map { NSSortDescriptor($0) }
        self.init(request, animation, typed: sortDescriptors)
    }

    public var wrappedValue: FetchedResults<Result> {
        FetchedResults(all: live.v.all(start), configuration: projectedValue)
    }
    public var projectedValue: Binding<Configuration> {
        let live = live
        let start = start
        let typed = typed
        return Binding(
            get: {
                Configuration(
                    nsSortDescriptors: live.v.descriptors ?? start.sortDescriptors ?? [],
                    nsPredicate: live.v.hasPredicate ? live.v.predicate : start.predicate,
                    typed: live.v.typed ?? typed)
            },
            set: {
                (live.v.descriptors, live.v.predicate, live.v.hasPredicate) = (
                    $0.nsSortDescriptors, $0.nsPredicate, true
                )
                live.v.typed = $0.typed
                _invalidate()
            })
    }
    func connect(_ ctx: _BuildContext, _ slot: Int) {
        if let known = ctx.node.slots[slot] as? LiveFetch<Result> {
            live.v = known
        } else {
            ctx.node.slots[slot] = live.v
        }
        live.v.context = ctx.env.managedObjectContext
        live.v.context?.animation = animation
    }
}
extension FetchRequest.Configuration where Result: NSManagedObject {
    public var sortDescriptors: [SortDescriptor<Result>] {
        get { typed as? [SortDescriptor<Result>] ?? [] }
        set {
            typed = newValue
            nsSortDescriptors = newValue.map { NSSortDescriptor($0) }
        }
    }
}

public struct FetchedResults<Result: NSFetchRequestResult>: RandomAccessCollection {
    fileprivate let all: [Result], configuration: Binding<FetchRequest<Result>.Configuration>
    public var startIndex: Int { 0 }
    public var endIndex: Int { all.count }
    public subscript(position: Int) -> Result { all[position] }
    public var nsPredicate: NSPredicate? {
        get { configuration.wrappedValue.nsPredicate }
        nonmutating set { configuration.wrappedValue.nsPredicate = newValue }
    }
    public var nsSortDescriptors: [NSSortDescriptor] {
        get { configuration.wrappedValue.nsSortDescriptors }
        nonmutating set { configuration.wrappedValue.nsSortDescriptors = newValue }
    }
}
extension FetchedResults where Result: NSManagedObject {
    public var sortDescriptors: [SortDescriptor<Result>] {
        get { configuration.wrappedValue.sortDescriptors }
        nonmutating set { configuration.wrappedValue.sortDescriptors = newValue }
    }
}

/// The same in sections. The objects have to be sorted by what makes the sections.
@MainActor @preconcurrency @propertyWrapper
public struct SectionedFetchRequest<SectionIdentifier: Hashable, Result: NSFetchRequestResult>: DynamicProperty,
    GraphConnected
{
    private let request: FetchRequest<Result>, section: Ref<KeyPath<Result, SectionIdentifier>>
    public init(
        fetchRequest: NSFetchRequest<Result>, sectionIdentifier: KeyPath<Result, SectionIdentifier>,
        animation: Animation? = nil
    ) { (request, section) = (.init(fetchRequest: fetchRequest, animation: animation), Ref(sectionIdentifier)) }
    public init(
        entity: NSEntityDescription, sectionIdentifier: KeyPath<Result, SectionIdentifier>,
        sortDescriptors: [NSSortDescriptor], predicate: NSPredicate? = nil, animation: Animation? = nil
    ) {
        request = .init(entity: entity, sortDescriptors: sortDescriptors, predicate: predicate, animation: animation)
        section = Ref(sectionIdentifier)
    }
    public init(
        sectionIdentifier: KeyPath<Result, SectionIdentifier>, sortDescriptors: [NSSortDescriptor],
        predicate: NSPredicate? = nil, animation: Animation? = nil
    ) where Result: NSManagedObject {
        request = .init(sortDescriptors: sortDescriptors, predicate: predicate, animation: animation)
        section = Ref(sectionIdentifier)
    }
    @_disfavoredOverload public init(
        sectionIdentifier: KeyPath<Result, SectionIdentifier>, sortDescriptors: [SortDescriptor<Result>],
        predicate: NSPredicate? = nil, animation: Animation? = nil
    ) where Result: NSManagedObject {
        request = .init(sortDescriptors: sortDescriptors, predicate: predicate, animation: animation)
        section = Ref(sectionIdentifier)
    }
    public var wrappedValue: SectionedFetchResults<SectionIdentifier, Result> {
        .init(request.wrappedValue, section)
    }
    func connect(_ ctx: _BuildContext, _ slot: Int) {
        request.connect(ctx, slot)
        // Far from the slots of other properties.
        let key = slot + 1_000_000
        if let known = ctx.node.slots[key] as? Ref<KeyPath<Result, SectionIdentifier>> {
            section.v = known.v
        }
        ctx.node.slots[key] = section
    }
}
public struct SectionedFetchResults<SectionIdentifier: Hashable, Result: NSFetchRequestResult>: RandomAccessCollection {
    public struct Section: Identifiable, RandomAccessCollection {
        public let id: SectionIdentifier
        fileprivate var all: [Result]
        public var startIndex: Int { 0 }
        public var endIndex: Int { all.count }
        public subscript(position: Int) -> Result { all[position] }
    }
    private let results: FetchedResults<Result>, path: Ref<KeyPath<Result, SectionIdentifier>>, sections: [Section]
    fileprivate init(_ results: FetchedResults<Result>, _ path: Ref<KeyPath<Result, SectionIdentifier>>) {
        (self.results, self.path) = (results, path)
        var sections: [Section] = []
        for object in results {
            let id = object[keyPath: path.v]
            if sections.last?.id == id {
                sections[sections.count - 1].all.append(object)
            } else {
                sections.append(Section(id: id, all: [object]))
            }
        }
        self.sections = sections
    }
    public var startIndex: Int { 0 }
    public var endIndex: Int { sections.count }
    public subscript(position: Int) -> Section { sections[position] }
    public var sectionIdentifier: KeyPath<Result, SectionIdentifier> {
        get { path.v }
        nonmutating set {
            path.v = newValue
            _invalidate()
        }
    }
    public var nsPredicate: NSPredicate? {
        get { results.nsPredicate }
        nonmutating set { results.nsPredicate = newValue }
    }
    public var nsSortDescriptors: [NSSortDescriptor] {
        get { results.nsSortDescriptors }
        nonmutating set { results.nsSortDescriptors = newValue }
    }
}
extension SectionedFetchResults where Result: NSManagedObject {
    public var sortDescriptors: [SortDescriptor<Result>] {
        get { results.sortDescriptors }
        nonmutating set { results.sortDescriptors = newValue }
    }
}

private struct ManagedObjectContextKey: EnvironmentKey {
    /// Views outside of any container find nothing.
    nonisolated(unsafe) static let defaultValue = NSManagedObjectContext(concurrencyType: .mainQueueConcurrencyType)
}
extension EnvironmentValues {
    public var managedObjectContext: NSManagedObjectContext {
        get { self[ManagedObjectContextKey.self] }
        set { self[ManagedObjectContextKey.self] = newValue }
    }
}
