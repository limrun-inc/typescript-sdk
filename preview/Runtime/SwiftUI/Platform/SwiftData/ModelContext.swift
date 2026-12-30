/// The models of a file. All of its contexts share them, so that changes show everywhere before they are saved.
final class ModelStore {
    nonisolated(unsafe) private static var files: [URL: ModelStore] = [:]
    /// Containers of the same file have the same models.
    static func at(_ place: ModelConfiguration) -> ModelStore {
        if place.isStoredInMemoryOnly { return ModelStore() }
        if let known = files[place.url] { return known }
        let new = ModelStore()
        files[place.url] = new
        return new
    }
    var models: [ObjectIdentifier: [any PersistentModel]] = [:]
    func remove(_ m: any PersistentModel) { models[ObjectIdentifier(type(of: m))]?.removeAll { $0 === m } }
    func add(_ m: any PersistentModel) { models[ObjectIdentifier(type(of: m)), default: []].append(m) }
}

public final class ModelContext: Equatable, @unchecked Sendable {
    public let container: ModelContainer
    public var autosaveEnabled = false
    private var undo: [() -> Void] = [], inserted: [any PersistentModel] = [], deleted: [any PersistentModel] = []
    private(set) var isUndoing = false
    private var savesSoon = false
    public init(_ container: ModelContainer) { self.container = container }
    public static func == (a: ModelContext, b: ModelContext) -> Bool { a === b }

    public var hasChanges: Bool { !undo.isEmpty }
    public var insertedModelsArray: [any PersistentModel] { inserted }
    public var deletedModelsArray: [any PersistentModel] { deleted }

    func changed(_ back: @escaping () -> Void) {
        undo.append(back)
        _invalidate()
        guard autosaveEnabled, !savesSoon else { return }
        savesSoon = true
        DispatchQueue.main.async { [weak self] in
            self?.savesSoon = false
            try? self?.save()
        }
    }

    public func insert<T: PersistentModel>(_ model: T) { insert(any: model) }
    func insert(any model: any PersistentModel) {
        guard model._state.context == nil else { return }
        let store = container.store
        model._state.context = self
        model._state.isDeleted = false
        store.add(model)
        inserted.append(model)
        changed {
            store.remove(model)
            model._state.context = nil
        }
        ModelField.link(model)
        for field in ModelField.all(type(of: model)) { for other in field.models(model) { insert(any: other) } }
    }

    public func delete<T: PersistentModel>(_ model: T) { delete(any: model) }
    private func delete(any model: any PersistentModel) {
        guard model._state.context != nil, !model._state.isDeleted else { return }
        let store = container.store
        store.remove(model)
        model._state.isDeleted = true
        deleted.append(model)
        changed {
            store.add(model)
            model._state.isDeleted = false
        }
        for field in ModelField.all(type(of: model)) where field.rule == .cascade {
            for other in field.models(model) { delete(any: other) }
        }
    }
    public func delete<T: PersistentModel>(
        model: T.Type, where predicate: Predicate<T>? = nil, includeSubclasses: Bool = true
    ) throws { for m in try fetch(FetchDescriptor(predicate: predicate)) { delete(m) } }

    public func fetch<T: PersistentModel>(_ descriptor: FetchDescriptor<T>) throws -> [T] {
        var all = container.store.models[ObjectIdentifier(T.self)] as? [T] ?? []
        if let predicate = descriptor.predicate { all = try all.filter(predicate.evaluate) }
        if !descriptor.sortBy.isEmpty { all.sort(using: descriptor.sortBy) }
        if let skipped = descriptor.fetchOffset { all.removeFirst(min(skipped, all.count)) }
        return descriptor.fetchLimit.map { $0 > 0 ? Array(all.prefix($0)) : all } ?? all
    }
    public func fetch<T: PersistentModel>(_ descriptor: FetchDescriptor<T>, batchSize: Int) throws -> [T] {
        try fetch(descriptor)
    }
    public func fetchCount<T: PersistentModel>(_ descriptor: FetchDescriptor<T>) throws -> Int {
        try fetch(descriptor).count
    }
    public func fetchIdentifiers<T: PersistentModel>(_ descriptor: FetchDescriptor<T>) throws -> [PersistentIdentifier]
    {
        try fetch(descriptor).map(\.persistentModelID)
    }
    public func enumerate<T: PersistentModel>(
        _ descriptor: FetchDescriptor<T>, batchSize: Int = 5000, allowEscapingMutations: Bool = false,
        block: (T) throws -> Void
    ) throws { try fetch(descriptor).forEach(block) }
    public func registeredModel<T: PersistentModel>(for id: PersistentIdentifier) -> T? {
        (container.store.models[ObjectIdentifier(T.self)] as? [T])?.first { $0.persistentModelID == id }
    }
    public func model(for id: PersistentIdentifier) -> any PersistentModel {
        guard let m = container.store.models.values.joined().first(where: { $0._state.id == id.value }) else {
            fatalError("No \(id.entityName) has this identifier.")
        }
        return m
    }

    public func processPendingChanges() {}
    public func transaction(block: () throws -> Void) throws {
        try block()
        try save()
    }
    public func save() throws {
        guard hasChanges else { return }
        for model in inserted where !model._state.isDeleted { merge(model) }
        for model in deleted {
            for field in ModelField.all(type(of: model)) {
                guard let inverse = field.inverse(in: type(of: model)) else { continue }
                for other in field.models(model) { inverse.remove(model, from: other) }
            }
            model._state.context = nil
            model._state.isDeleted = false
        }
        (undo, inserted, deleted) = ([], [], [])
        _invalidate()
    }
    /// Where a unique value is taken, the model that has it already takes over what the new one says.
    private func merge(_ model: any PersistentModel) {
        let fields = ModelField.all(type(of: model))
        let store = container.store
        let others = store.models[ObjectIdentifier(type(of: model))] ?? []
        guard
            let old = others.first(where: { o in o !== model && fields.contains { $0.isUnique && $0.isSame(o, model) } }
            )
        else { return }
        for field in fields where field.target == nil || !field.models(model).isEmpty { field.copy(model, old) }
        store.remove(model)
    }
    public func rollback() {
        isUndoing = true
        while let back = undo.popLast() { back() }
        isUndoing = false
        (inserted, deleted) = ([], [])
        _invalidate()
    }
}

public struct FetchDescriptor<T: PersistentModel> {
    public var predicate: Predicate<T>?, sortBy: [SortDescriptor<T>]
    public var fetchLimit: Int?, fetchOffset: Int?, includePendingChanges = true
    public var propertiesToFetch: [PartialKeyPath<T>] = [], relationshipKeyPathsForPrefetching: [PartialKeyPath<T>] = []
    public init(predicate: Predicate<T>? = nil, sortBy: [SortDescriptor<T>] = []) {
        (self.predicate, self.sortBy) = (predicate, sortBy)
    }
}

/// `#Predicate { … }`, which the compiler turns into a call of this. Nothing has to be translated for a database here.
public func _predicate<T>(_ type: T.Type = T.self, _ test: @escaping (T) throws -> Bool) -> Predicate<T> {
    Predicate<T> { Test(value: $0, test: test) }
}
private struct Test<T>: StandardPredicateExpression, @unchecked Sendable {
    typealias Output = Bool
    let value: PredicateExpressions.Variable<T>, test: (T) throws -> Bool
    func evaluate(_ bindings: PredicateBindings) throws -> Bool { try test(value.evaluate(bindings)) }
    init(value: PredicateExpressions.Variable<T>, test: @escaping (T) throws -> Bool) {
        (self.value, self.test) = (value, test)
    }
    init(from decoder: any Decoder) throws { throw CocoaError(.featureUnsupported) }
    func encode(to encoder: any Encoder) throws { throw CocoaError(.featureUnsupported) }
}
