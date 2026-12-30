/// Keeps the saved values, for as long as the page is open.
open class NSPersistentStoreCoordinator: NSObject, RowSource, @unchecked Sendable {
    public let managedObjectModel: NSManagedObjectModel
    public private(set) var persistentStores: [NSPersistentStore] = []
    public var name: String?
    private var rows: [NSManagedObjectID: [String: Any]] = [:]
    private var order: [ObjectIdentifier: [NSManagedObjectID]] = [:]
    private var contexts: [NSManagedObjectContext.Weak] = []

    public init(managedObjectModel: NSManagedObjectModel) { self.managedObjectModel = managedObjectModel }
    func attach(_ context: NSManagedObjectContext) {
        contexts.removeAll { $0.context == nil || $0.context === context }
        contexts.append(.init(context))
    }

    // MARK: Stores

    @discardableResult open func addPersistentStore(
        ofType type: String, configurationName: String?, at url: URL?, options: [AnyHashable: Any]? = nil
    ) throws -> NSPersistentStore {
        let store = NSPersistentStore(type: type, url: url, options: options, coordinator: self)
        persistentStores.append(store)
        return store
    }
    @discardableResult open func addPersistentStore(
        type: NSPersistentStore.StoreType, configuration: String? = nil, at url: URL,
        options: [AnyHashable: Any]? = nil
    ) throws -> NSPersistentStore {
        try addPersistentStore(ofType: type.rawValue, configurationName: configuration, at: url, options: options)
    }
    open func addPersistentStore(
        with description: NSPersistentStoreDescription,
        completionHandler: @escaping (NSPersistentStoreDescription, (any Error)?) -> Void
    ) {
        _ = try? addPersistentStore(
            ofType: description.type, configurationName: nil, at: description.url, options: description.options)
        completionHandler(description, nil)
    }
    open func remove(_ store: NSPersistentStore) throws {
        persistentStores.removeAll { $0 === store }
        (rows, order) = ([:], [:])
    }
    open func destroyPersistentStore(at url: URL, ofType type: String, options: [AnyHashable: Any]? = nil) throws {
        (rows, order) = ([:], [:])
    }
    open func destroyPersistentStore(
        at url: URL, type: NSPersistentStore.StoreType, options: [AnyHashable: Any]? = nil
    ) throws { try destroyPersistentStore(at: url, ofType: type.rawValue, options: options) }
    open func persistentStore(for url: URL) -> NSPersistentStore? { persistentStores.first { $0.url == url } }
    open func managedObjectID(forURIRepresentation url: URL) -> NSManagedObjectID? {
        rows.keys.first { $0.uriRepresentation() == url }
    }
    open func perform(_ block: @escaping () -> Void) { DispatchQueue.main.async(execute: block) }
    open func performAndWait<T>(_ block: () throws -> T) rethrows -> T { try block() }

    @discardableResult open func execute(
        _ request: NSPersistentStoreRequest, with context: NSManagedObjectContext
    ) throws -> Any { try context.execute(request) }

    // MARK: Values

    func row(_ id: NSManagedObjectID) -> [String: Any]? { rows[id] }
    func ids(of entities: [NSEntityDescription]) -> [NSManagedObjectID] {
        entities.flatMap { order[ObjectIdentifier($0)] ?? [] }
    }
    func take(_ changes: SavedChanges, from context: NSManagedObjectContext) throws {
        var changes = changes
        let twins = try twins(of: changes, context.mergePolicy)
        if !twins.isEmpty {
            func point(_ value: Any) -> Any { (value as? [NSManagedObjectID])?.map { twins[$0]?.old ?? $0 } ?? value }
            for (_, twin) in twins where twin.newWins {
                changes.updated.append((twin.old, twin.row.mapValues { $0 }))
            }
            changes.inserted.removeAll { twins[$0.id] != nil }
            changes.inserted = changes.inserted.map { ($0.id, $0.row.mapValues(point)) }
            changes.updated = changes.updated.map { ($0.id, $0.row.mapValues { $0.map(point) }) }
        }
        let store = persistentStores.first
        for (id, row) in changes.inserted {
            (id.isTemporaryID, id.persistentStore) = (false, store)
            rows[id] = row
            order[ObjectIdentifier(id.entity), default: []].append(id)
        }
        for (id, row) in changes.updated where rows[id] != nil { for (key, value) in row { rows[id]![key] = value } }
        delete(changes.deleted)
        if !twins.isEmpty { context.replaced(Array(twins.keys)) }
        NSManagedObjectContext.tell(contexts, changes, except: context)
    }
    /// What a batch request deletes, or a save. Nothing may point at them afterwards.
    func delete(_ ids: [NSManagedObjectID]) {
        if ids.isEmpty { return }
        let gone = Set(ids)
        for id in ids { rows[id] = nil }
        for entity in Set(ids.map { ObjectIdentifier($0.entity) }) { order[entity]?.removeAll(where: gone.contains) }
        for (id, row) in rows {
            for (key, value) in row {
                guard let held = value as? [NSManagedObjectID], held.contains(where: gone.contains) else { continue }
                rows[id]![key] = held.filter { !gone.contains($0) }
            }
        }
    }

    /// New objects with a unique value that an older one has. The merge policy says which of the two is right.
    private func twins(
        of changes: SavedChanges, _ policy: Any
    ) throws -> [NSManagedObjectID: (old: NSManagedObjectID, row: [String: Any], newWins: Bool)] {
        var found: [NSManagedObjectID: (old: NSManagedObjectID, row: [String: Any], newWins: Bool)] = [:]
        var taken: [String: [[AnyHashable]: NSManagedObjectID]] = [:]
        let deleted = Set(changes.deleted)
        let updated = Dictionary(changes.updated.map { ($0.id, $0.row) }) { $1 }
        func key(_ names: [String], _ row: [String: Any]) -> [AnyHashable]? {
            let values = names.compactMap { row[$0] as? AnyHashable }
            return values.count == names.count ? values : nil
        }
        for (id, row) in changes.inserted {
            for names in id.entity.constraints {
                guard let new = key(names, row) else { continue }
                let list = (id.entity.name ?? "") + ":" + names.joined(separator: ",")
                if taken[list] == nil {
                    var all: [[AnyHashable]: NSManagedObjectID] = [:]
                    for old in ids(of: [id.entity]) where !deleted.contains(old) {
                        var row = rows[old] ?? [:]
                        for (name, value) in updated[old] ?? [:] { row[name] = value }
                        if let known = key(names, row) { all[known] = old }
                    }
                    taken[list] = all
                }
                guard let old = taken[list]![new] else {
                    taken[list]![new] = id
                    continue
                }
                let type = (policy as? NSMergePolicy)?.mergeType ?? .errorMergePolicyType
                if type == .errorMergePolicyType {
                    throw NSError(domain: NSCocoaErrorDomain, code: NSManagedObjectConstraintMergeError)
                }
                let newWins = [.mergeByPropertyObjectTrumpMergePolicyType, .overwriteMergePolicyType].contains(type)
                // A list that the new object leaves empty says nothing.
                found[id] = (old, row.filter { ($0.value as? [NSManagedObjectID])?.isEmpty != true }, newWins)
            }
        }
        return found
    }
}

open class NSPersistentStore: NSObject {
    public struct StoreType: RawRepresentable, Hashable, Sendable {
        public let rawValue: String
        public init(rawValue: String) { self.rawValue = rawValue }
        public static let sqlite = Self(rawValue: NSSQLiteStoreType), binary = Self(rawValue: NSBinaryStoreType),
            inMemory = Self(rawValue: NSInMemoryStoreType)
    }
    public let type: String, options: [AnyHashable: Any]?
    public var url: URL?, identifier: String! = UUID().uuidString, isReadOnly = false, metadata: [String: Any]! = [:]
    public private(set) weak var persistentStoreCoordinator: NSPersistentStoreCoordinator?
    init(type: String, url: URL?, options: [AnyHashable: Any]?, coordinator: NSPersistentStoreCoordinator) {
        (self.type, self.url, self.options, persistentStoreCoordinator) = (type, url, options, coordinator)
    }
}
public let NSSQLiteStoreType = "SQLite"
public let NSBinaryStoreType = "Binary"
public let NSInMemoryStoreType = "InMemory"
public let NSMigratePersistentStoresAutomaticallyOption = "NSMigratePersistentStoresAutomaticallyOption"
public let NSInferMappingModelAutomaticallyOption = "NSInferMappingModelAutomaticallyOption"
public let NSReadOnlyPersistentStoreOption = "NSReadOnlyPersistentStoreOption"
public let NSSQLitePragmasOption = "NSSQLitePragmasOption"
public let NSPersistentHistoryTrackingKey = "NSPersistentHistoryTrackingKey"
public let NSPersistentStoreRemoteChangeNotificationPostOptionKey = "NSPersistentStoreRemoteChangeNotificationOptionKey"
public let NSPersistentStoreFileProtectionKey = "NSPersistentStoreFileProtectionKey"
