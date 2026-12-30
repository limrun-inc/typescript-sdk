/// What a context reads from and saves to: the store, or another context.
protocol RowSource: AnyObject {
    func row(_ id: NSManagedObjectID) -> [String: Any]?
    func ids(of entities: [NSEntityDescription]) -> [NSManagedObjectID]
    func take(_ changes: SavedChanges, from context: NSManagedObjectContext) throws
}
struct SavedChanges {
    var inserted: [(id: NSManagedObjectID, row: [String: Any])] = []
    /// Only the values that changed.
    var updated: [(id: NSManagedObjectID, row: [String: Any?])] = []
    var deleted: [NSManagedObjectID] = []
}

/// Objects of its own for what is stored. Changes stay here until `save()`.
open class NSManagedObjectContext: NSObject, @unchecked Sendable {
    public enum ConcurrencyType: UInt, Sendable {
        case confinementConcurrencyType, privateQueueConcurrencyType, mainQueueConcurrencyType
    }
    public enum ScheduledTaskType: Sendable { case immediate, enqueued }

    public let concurrencyType: ConcurrencyType
    public var persistentStoreCoordinator: NSPersistentStoreCoordinator? {
        get { store ?? parent?.persistentStoreCoordinator }
        set {
            store = newValue
            newValue?.attach(self)
        }
    }
    private var store: NSPersistentStoreCoordinator?
    public var parent: NSManagedObjectContext? { didSet { parent?.children.append(Weak(self)) } }
    public var name: String?, transactionAuthor: String?, userInfo = NSMutableDictionary()
    public var mergePolicy: Any = NSMergePolicy.error
    public var automaticallyMergesChangesFromParent = false, retainsRegisteredObjects = false
    public var shouldDeleteInaccessibleFaults = true, propagatesDeletesAtEndOfEvent = true, stalenessInterval = -1.0
    public var undoManager: UndoManager?
    private var children: [Weak] = []
    private var source: (any RowSource)? { parent ?? store }

    private var objects: [NSManagedObjectID: NSManagedObject] = [:]
    private var inserted = Ordered(), updated = Ordered(), deleted = Ordered()
    /// What was deleted and has not told the objects it is related to.
    private var leaving: [NSManagedObject] = []
    /// What changed since the last notification.
    private var event = Event()
    private var isWaiting = false, hasDropped = false
    /// Goes up with every change, so that `@FetchRequest` knows when to read again.
    private(set) var version = 0
    /// How views show changes that nobody animates, as the last `@FetchRequest` wants it.
    var animation: Animation?

    public init(concurrencyType: ConcurrencyType) { self.concurrencyType = concurrencyType }
    public convenience init(_ concurrencyType: ConcurrencyType) { self.init(concurrencyType: concurrencyType) }
    public convenience override init() { self.init(concurrencyType: .mainQueueConcurrencyType) }

    var model: NSManagedObjectModel? { persistentStoreCoordinator?.managedObjectModel }
    func entity(named name: String) -> NSEntityDescription {
        guard let entity = model?.entitiesByName[name] else {
            fatalError("Could not locate an entity named '\(name)' in this model.")
        }
        return entity
    }

    // MARK: Changes

    /// Also true after an object was inserted and deleted again.
    open var hasChanges: Bool {
        hasDropped || !inserted.all.isEmpty || !updated.all.isEmpty || !deleted.all.isEmpty
    }
    open var insertedObjects: Set<NSManagedObject> { Set(inserted.all) }
    open var updatedObjects: Set<NSManagedObject> { Set(updated.all) }
    open var deletedObjects: Set<NSManagedObject> { Set(deleted.all) }
    open var registeredObjects: Set<NSManagedObject> { Set(objects.values) }

    func changed(_ object: NSManagedObject) {
        if !object.isInserted, !object.isDeleted { updated.add(object) }
        if !object.isInserted { event.updated.add(object) }
        touch()
    }
    private func touch() {
        version += 1
        if _currentAnimation == nil, let animation { _pendingAnimation = animation }
        _invalidate()
        guard !isWaiting else { return }
        isWaiting = true
        DispatchQueue.main.async { [weak self] in
            self?.isWaiting = false
            self?.processPendingChanges()
        }
    }

    open func insert(_ object: NSManagedObject) {
        guard object.managedObjectContext == nil else { return }
        object.managedObjectContext = self
        object.isInserted = true
        objects[object.objectID] = object
        inserted.add(object)
        event.inserted.add(object)
        touch()
        object.awakeFromInsert()
    }
    open func delete(_ object: NSManagedObject) {
        guard object.managedObjectContext === self, !object.isDeleted else { return }
        object.prepareForDeletion()
        object.objectWillChange.send()
        object.isDeleted = true
        updated.remove(object)
        if object.isInserted {
            inserted.remove(object)
            hasDropped = true
        } else {
            deleted.add(object)
        }
        event.deleted.add(object)
        leaving.append(object)
        touch()
    }
    /// Deleting has its effect on related objects here: at the end of the event, before a fetch and before a save.
    open func processPendingChanges() {
        while let object = leaving.popLast() {
            for case let relation as NSRelationshipDescription in object.entity.properties {
                let others = object.objects(relation.name).filter { !$0.isDeleted }
                switch relation.deleteRule {
                case .cascadeDeleteRule: others.forEach(delete)
                case .nullifyDeleteRule:
                    guard let inverse = relation.inverseRelationship else { continue }
                    for other in others {
                        other.put(other.objects(inverse.name).filter { $0 !== object }, inverse.name)
                    }
                case .denyDeleteRule, .noActionDeleteRule: continue
                }
            }
            if object.isInserted { forget(object) }
        }
        if event.isEmpty { return }
        let info = event.info(self)
        event = Event()
        post(.NSManagedObjectContextObjectsDidChange, info)
    }
    private func forget(_ object: NSManagedObject) {
        objects[object.objectID] = nil
        object.managedObjectContext = nil
        (object.isInserted, object.isDeleted) = (false, false)
    }
    private func post(_ name: Notification.Name, _ info: [AnyHashable: Any]? = nil) {
        NotificationCenter.default.post(name: name, object: self, userInfo: info)
    }

    // MARK: Saving

    open func save() throws {
        processPendingChanges()
        guard hasChanges else { return }
        post(.NSManagedObjectContextWillSave)
        let all = inserted.all + updated.all + deleted.all
        for object in all { object.willSave() }
        processPendingChanges()
        try validate()
        var changes = SavedChanges()
        for object in inserted.all { changes.inserted.append((object.objectID, object.row)) }
        for object in updated.all { changes.updated.append((object.objectID, object.changedRow)) }
        changes.deleted = deleted.all.map(\.objectID)
        let info = Event(inserted: inserted, updated: updated, deleted: deleted).info(self)
        let gone = deleted.all
        // Others hear of a save after this one is through with it.
        guard let source else {
            throw NSError(domain: NSCocoaErrorDomain, code: 134070)
        }
        try source.take(changes, from: self)
        for object in inserted.all + updated.all { object.saved() }
        (inserted, updated, deleted, hasDropped) = (Ordered(), Ordered(), Ordered(), false)
        for object in all { object.didSave() }
        gone.forEach(forget)
        touch()
        post(.NSManagedObjectContextDidSave, info)
    }
    private func validate() throws {
        var errors: [NSError] = []
        func check(_ body: () throws -> Void) { do { try body() } catch { errors.append(error as NSError) } }
        for object in inserted.all { check(object.validateForInsert) }
        for object in updated.all { check(object.validateForUpdate) }
        for object in deleted.all { check(object.validateForDelete) }
        if errors.count == 1 { throw errors[0] }
        if errors.isEmpty { return }
        throw NSError(
            domain: NSCocoaErrorDomain, code: NSValidationMultipleErrorsError,
            userInfo: [NSLocalizedDescriptionKey: "Multiple validation errors occurred.", NSDetailedErrorsKey: errors])
    }
    /// An object whose unique value was taken: what it says is in the older one now.
    func replaced(_ ids: [NSManagedObjectID]) {
        for id in ids {
            guard let object = objects[id] else { continue }
            inserted.remove(object)
            forget(object)
            object.empty()
        }
        for object in objects.values where !object.isInserted && !object.isDeleted { object.becomeFault() }
    }

    open func rollback() {
        for object in inserted.all { forget(object) }
        for object in deleted.all { object.isDeleted = false }
        for object in objects.values { object.putBack() }
        (inserted, updated, deleted, leaving, hasDropped) = (Ordered(), Ordered(), Ordered(), [], false)
        touch()
    }
    open func reset() {
        rollback()
        objects.values.forEach(forget)
        event = Event()
    }
    /// Nothing is remembered to undo one step at a time.
    open func undo() { undoManager?.undo() }
    open func redo() { undoManager?.redo() }

    // MARK: Reading

    open func registeredObject(for id: NSManagedObjectID) -> NSManagedObject? { objects[id] }
    open func object(with id: NSManagedObjectID) -> NSManagedObject {
        if let known = objects[id] { return known }
        let object = id.entity.objectClass.init(entity: id.entity, insertInto: nil)
        object.objectID = id
        object.managedObjectContext = self
        object.becomeFault()
        objects[id] = object
        return object
    }
    open func existingObject(with id: NSManagedObjectID) throws -> NSManagedObject {
        if let known = objects[id], !known.isDeleted { return known }
        guard objects[id] == nil, source?.row(id) != nil else {
            throw NSError(
                domain: NSCocoaErrorDomain, code: NSManagedObjectReferentialIntegrityError,
                userInfo: [NSLocalizedDescriptionKey: "The object no longer exists."])
        }
        return object(with: id)
    }
    /// Values as this context's own objects have them.
    func values(_ id: NSManagedObjectID) -> [String: Any] {
        (source?.row(id) ?? [:]).mapValues { ($0 as? [NSManagedObjectID])?.map(object(with:)) ?? $0 }
    }
    /// The objects of some entities, with what has not been saved.
    func all(of entities: [NSEntityDescription], pending: Bool) -> [NSManagedObject] {
        let saved = (source?.ids(of: entities) ?? []).map(object(with:))
        guard pending else { return saved }
        return saved.filter { !$0.isDeleted }
            + inserted.all.filter { object in entities.contains { $0 === object.entity } }
    }

    open func fetch<T>(_ request: NSFetchRequest<T>) throws -> [T] {
        processPendingChanges()
        let found = request.find(in: self)
        guard let all = found as? [T] else {
            fatalError("The fetch gives \(found.first.map { "\(type(of: $0))" } ?? "nothing"), and not \(T.self).")
        }
        return all
    }
    open func count<T>(for request: NSFetchRequest<T>) throws -> Int {
        processPendingChanges()
        return request.match(in: self).count
    }
    @discardableResult open func execute(_ request: NSPersistentStoreRequest) throws -> NSPersistentStoreResult {
        try request.run(in: self)
    }

    open func refresh(_ object: NSManagedObject, mergeChanges keep: Bool) {
        if object.isInserted || object.isDeleted || (keep && object.hasChanges) { return }
        object.objectWillChange.send()
        updated.remove(object)
        object.becomeFault()
        event.refreshed.add(object)
        touch()
    }
    open func refreshAllObjects() { for object in objects.values { refresh(object, mergeChanges: true) } }
    open func obtainPermanentIDs(for objects: [NSManagedObject]) throws {
        for object in objects { object.objectID.isTemporaryID = false }
    }
    open func assign(_ object: Any, to store: NSPersistentStore) {}
    open func detectConflicts(for object: NSManagedObject) {}
    open func setQueryGenerationFrom(_ token: NSQueryGenerationToken?) throws {}

    // MARK: Changes from elsewhere

    /// Reads again what another context saved. What was changed here too stays as it is.
    func merge(inserted: [NSManagedObjectID], updated: [NSManagedObjectID], deleted: [NSManagedObjectID]) {
        for id in deleted {
            guard let object = objects[id] else { continue }
            object.objectWillChange.send()
            event.deleted.add(object)
            self.updated.remove(object)
            self.deleted.remove(object)
            forget(object)
        }
        for id in updated where objects[id].map({ !$0.hasChanges }) ?? false {
            let object = objects[id]!
            object.objectWillChange.send()
            object.becomeFault()
            event.updated.add(object)
        }
        for id in inserted { event.inserted.add(object(with: id)) }
        touch()
    }
    func tellChildren(_ changes: SavedChanges, except source: NSManagedObjectContext) {
        Self.tell(children, changes, except: source)
    }
    static func tell(_ contexts: [Weak], _ changes: SavedChanges, except source: NSManagedObjectContext) {
        for context in contexts.compactMap(\.context)
        where context !== source && context.automaticallyMergesChangesFromParent {
            DispatchQueue.main.async {
                context.merge(
                    inserted: changes.inserted.map(\.id), updated: changes.updated.map(\.id), deleted: changes.deleted)
            }
        }
    }
    open func mergeChanges(fromContextDidSave note: Notification) {
        Self.mergeChanges(fromRemoteContextSave: note.userInfo ?? [:], into: [self])
    }
    open class func mergeChanges(fromRemoteContextSave changes: [AnyHashable: Any], into all: [NSManagedObjectContext])
    {
        func ids(_ key: String) -> [NSManagedObjectID] {
            changes[key].flatMap(NamedValue.members)?.compactMap {
                $0 as? NSManagedObjectID ?? ($0 as? NSManagedObject)?.objectID
            } ?? []
        }
        for context in all {
            context.merge(
                inserted: ids(NSInsertedObjectsKey), updated: ids(NSUpdatedObjectsKey) + ids(NSRefreshedObjectsKey),
                deleted: ids(NSDeletedObjectsKey))
        }
    }

    // MARK: Queues. A page has one thread, so a background context works on it too, a moment later.

    /// The context whose code is running, which `NSFetchRequest.execute()` asks.
    nonisolated(unsafe) static var current: NSManagedObjectContext?
    open func perform(_ block: @escaping () -> Void) {
        DispatchQueue.main.async { self.performAndWait(block) }
    }
    open func performAndWait<T>(_ block: () throws -> T) rethrows -> T {
        let around = Self.current
        Self.current = self
        defer { Self.current = around }
        return try block()
    }
    open func perform<T>(
        schedule: ScheduledTaskType = .immediate, _ block: @escaping () throws -> T
    ) async rethrows -> T { try performAndWait(block) }

    /// Objects in the order they came, each of them once.
    struct Ordered {
        private(set) var all: [NSManagedObject] = []
        private var known = Set<ObjectIdentifier>()
        mutating func add(_ object: NSManagedObject) {
            if known.insert(ObjectIdentifier(object)).inserted { all.append(object) }
        }
        mutating func remove(_ object: NSManagedObject) {
            if known.remove(ObjectIdentifier(object)) != nil { all.removeAll { $0 === object } }
        }
    }
    struct Weak {
        weak var context: NSManagedObjectContext?
        init(_ context: NSManagedObjectContext) { self.context = context }
    }
    private struct Event {
        var inserted = Ordered(), updated = Ordered(), deleted = Ordered(), refreshed = Ordered()
        var isEmpty: Bool {
            inserted.all.isEmpty && updated.all.isEmpty && deleted.all.isEmpty && refreshed.all.isEmpty
        }
        func info(_ context: NSManagedObjectContext) -> [AnyHashable: Any] {
            var info: [AnyHashable: Any] = ["managedObjectContext": context]
            for (key, list) in [
                (NSInsertedObjectsKey, inserted), (NSUpdatedObjectsKey, updated), (NSDeletedObjectsKey, deleted),
                (NSRefreshedObjectsKey, refreshed),
            ] where !list.all.isEmpty { info[key] = Set(list.all) }
            return info
        }
    }
}

/// A context with children is what they read from and save to.
extension NSManagedObjectContext: RowSource {
    func row(_ id: NSManagedObjectID) -> [String: Any]? {
        guard let object = objects[id], object.hasChanges else { return source?.row(id) }
        return object.isDeleted ? nil : object.row
    }
    func ids(of entities: [NSEntityDescription]) -> [NSManagedObjectID] {
        processPendingChanges()
        return all(of: entities, pending: true).map(\.objectID)
    }
    func take(_ changes: SavedChanges, from context: NSManagedObjectContext) throws {
        // All of them have to be there before one can point at another.
        for (id, _) in changes.inserted {
            let object = id.entity.objectClass.init(entity: id.entity, insertInto: nil)
            object.objectID = id
            insert(object)
        }
        func put(_ row: [String: Any?], _ id: NSManagedObjectID) {
            let object = object(with: id)
            for (key, value) in row {
                object.put((value as? [NSManagedObjectID])?.map(self.object(with:)) ?? value, key)
            }
        }
        for (id, row) in changes.inserted { put(row, id) }
        for (id, row) in changes.updated { put(row, id) }
        for id in changes.deleted { delete(object(with: id)) }
        tellChildren(changes, except: context)
    }
}

public typealias NSManagedObjectContextConcurrencyType = NSManagedObjectContext.ConcurrencyType
public final class NSQueryGenerationToken: NSObject, @unchecked Sendable {
    public static let current = NSQueryGenerationToken()
}

public let NSInsertedObjectsKey = "inserted"
public let NSUpdatedObjectsKey = "updated"
public let NSDeletedObjectsKey = "deleted"
public let NSRefreshedObjectsKey = "refreshed"
public let NSInvalidatedObjectsKey = "invalidated"
public let NSInvalidatedAllObjectsKey = "invalidatedAll"
public let NSInsertedObjectIDsKey = "inserted_objectIDs"
public let NSUpdatedObjectIDsKey = "updated_objectIDs"
public let NSDeletedObjectIDsKey = "deleted_objectIDs"
extension Notification.Name {
    public static let NSManagedObjectContextObjectsDidChange = Self("NSObjectsChangedInManagingContextNotification"),
        NSManagedObjectContextWillSave = Self("NSManagingContextWillSaveChangesNotification"),
        NSManagedObjectContextDidSave = Self("NSManagingContextDidSaveChangesNotification"),
        NSPersistentStoreRemoteChange = Self("NSPersistentStoreRemoteChangeNotification"),
        NSPersistentStoreCoordinatorStoresDidChange = Self("NSPersistentStoreCoordinatorStoresDidChangeNotification")
}
extension NSManagedObjectContext {
    public static let didChangeObjectsNotification = Notification.Name.NSManagedObjectContextObjectsDidChange,
        willSaveObjectsNotification = Notification.Name.NSManagedObjectContextWillSave,
        didSaveObjectsNotification = Notification.Name.NSManagedObjectContextDidSave
}
extension NSNotification.Name {
    public static let NSManagedObjectContextDidSaveObjectIDs = Self("NSManagedObjectContextDidSaveObjectIDs")
}

open class NSMergePolicy: NSObject, @unchecked Sendable {
    public enum MergeType: UInt, Sendable {
        case errorMergePolicyType, mergeByPropertyStoreTrumpMergePolicyType, mergeByPropertyObjectTrumpMergePolicyType,
            overwriteMergePolicyType, rollbackMergePolicyType
    }
    public let mergeType: MergeType
    public init(merge type: MergeType) { mergeType = type }
    public static let error = NSMergePolicy(merge: .errorMergePolicyType),
        mergeByPropertyStoreTrump = NSMergePolicy(merge: .mergeByPropertyStoreTrumpMergePolicyType),
        mergeByPropertyObjectTrump = NSMergePolicy(merge: .mergeByPropertyObjectTrumpMergePolicyType),
        overwrite = NSMergePolicy(merge: .overwriteMergePolicyType),
        rollback = NSMergePolicy(merge: .rollbackMergePolicyType)
}
public typealias NSMergePolicyType = NSMergePolicy.MergeType
nonisolated(unsafe) public var NSErrorMergePolicy: Any = NSMergePolicy.error
nonisolated(unsafe) public var NSMergeByPropertyStoreTrumpMergePolicy: Any = NSMergePolicy.mergeByPropertyStoreTrump
nonisolated(unsafe) public var NSMergeByPropertyObjectTrumpMergePolicy: Any = NSMergePolicy.mergeByPropertyObjectTrump
nonisolated(unsafe) public var NSOverwriteMergePolicy: Any = NSMergePolicy.overwrite
nonisolated(unsafe) public var NSRollbackMergePolicy: Any = NSMergePolicy.rollback
