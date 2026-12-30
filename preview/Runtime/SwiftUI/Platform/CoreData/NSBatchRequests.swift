// Requests that change what is stored without any objects. Contexts hear of it with `mergeChanges`.

public enum NSBatchDeleteRequestResultType: UInt, Sendable {
    case resultTypeStatusOnly, resultTypeObjectIDs, resultTypeCount
}
public enum NSBatchInsertRequestResultType: UInt, Sendable { case statusOnly, objectIDs, count }
public enum NSBatchUpdateRequestResultType: UInt, Sendable {
    case statusOnlyResultType, updatedObjectIDsResultType, updatedObjectsCountResultType
}
public final class NSBatchDeleteResult: NSPersistentStoreResult {
    public let result: Any?, resultType: NSBatchDeleteRequestResultType
    init(_ ids: [NSManagedObjectID], _ type: NSBatchDeleteRequestResultType) {
        resultType = type
        result = type == .resultTypeObjectIDs ? ids : type == .resultTypeCount ? ids.count : true
    }
}
public final class NSBatchInsertResult: NSPersistentStoreResult {
    public let result: Any?, resultType: NSBatchInsertRequestResultType
    init(_ ids: [NSManagedObjectID], _ type: NSBatchInsertRequestResultType) {
        resultType = type
        result = type == .objectIDs ? ids : type == .count ? ids.count : true
    }
}
public final class NSBatchUpdateResult: NSPersistentStoreResult {
    public let result: Any?, resultType: NSBatchUpdateRequestResultType
    init(_ ids: [NSManagedObjectID], _ type: NSBatchUpdateRequestResultType) {
        resultType = type
        result = type == .updatedObjectIDsResultType ? ids : type == .updatedObjectsCountResultType ? ids.count : true
    }
}

extension NSManagedObjectContext {
    /// A context that sees only what is stored.
    fileprivate func besides() -> NSManagedObjectContext {
        let context = NSManagedObjectContext(concurrencyType: .privateQueueConcurrencyType)
        context.persistentStoreCoordinator = persistentStoreCoordinator
        context.mergePolicy = mergePolicy
        return context
    }
}

open class NSBatchDeleteRequest: NSPersistentStoreRequest {
    public var resultType = NSBatchDeleteRequestResultType.resultTypeStatusOnly
    public let fetchRequest: NSFetchRequest<any NSFetchRequestResult>
    private let ids: [NSManagedObjectID]?
    public init(fetchRequest: NSFetchRequest<any NSFetchRequestResult>) {
        (self.fetchRequest, ids) = (fetchRequest, nil)
    }
    public init(objectIDs: [NSManagedObjectID]) { (fetchRequest, ids) = (NSFetchRequest(), objectIDs) }
    override func run(in context: NSManagedObjectContext) throws -> NSPersistentStoreResult {
        let ids = ids ?? fetchRequest.match(in: context.besides()).map(\.objectID)
        context.persistentStoreCoordinator?.delete(ids)
        return NSBatchDeleteResult(ids, resultType)
    }
}

open class NSBatchInsertRequest: NSPersistentStoreRequest {
    public var resultType = NSBatchInsertRequestResultType.statusOnly
    public let entityName: String
    private let next: (NSManagedObject) -> Bool
    private init(_ name: String, _ next: @escaping (NSManagedObject) -> Bool) { (entityName, self.next) = (name, next) }
    public convenience init(entityName: String, objects: [[String: Any]]) {
        var rest = objects[...]
        self.init(entityName) { object in
            guard let row = rest.popFirst() else { return true }
            object.setValuesForKeys(row)
            return false
        }
    }
    public convenience init(entity: NSEntityDescription, objects: [[String: Any]]) {
        self.init(entityName: entity.name ?? "", objects: objects)
    }
    /// - Parameter handler: Fills in one object at a time, and says true when there are no more.
    public convenience init(
        entity: NSEntityDescription, managedObjectHandler handler: @escaping (NSManagedObject) -> Bool
    ) {
        self.init(entity.name ?? "", handler)
    }
    public convenience init(entityName: String, managedObjectHandler handler: @escaping (NSManagedObject) -> Bool) {
        self.init(entityName, handler)
    }
    public convenience init(
        entity: NSEntityDescription, dictionaryHandler handler: @escaping (NSMutableDictionary) -> Bool
    ) { self.init(entityName: entity.name ?? "", dictionaryHandler: handler) }
    public convenience init(entityName: String, dictionaryHandler handler: @escaping (NSMutableDictionary) -> Bool) {
        self.init(entityName) { object in
            let row = NSMutableDictionary()
            if handler(row) { return true }
            for (key, value) in row { if let key = key as? String { object.setValue(value, forKey: key) } }
            return false
        }
    }
    override func run(in context: NSManagedObjectContext) throws -> NSPersistentStoreResult {
        let besides = context.besides()
        var all: [NSManagedObject] = []
        while true {
            let object = NSEntityDescription.insertNewObject(forEntityName: entityName, into: besides)
            if next(object) {
                besides.delete(object)
                break
            }
            all.append(object)
        }
        try besides.save()
        return NSBatchInsertResult(all.filter { $0.managedObjectContext != nil }.map(\.objectID), resultType)
    }
}

open class NSBatchUpdateRequest: NSPersistentStoreRequest {
    public var resultType = NSBatchUpdateRequestResultType.statusOnlyResultType
    public let entityName: String
    public var predicate: NSPredicate?, propertiesToUpdate: [AnyHashable: Any]?, includesSubentities = true
    public init(entityName: String) { self.entityName = entityName }
    public convenience init(entity: NSEntityDescription) { self.init(entityName: entity.name ?? "") }
    override func run(in context: NSManagedObjectContext) throws -> NSPersistentStoreResult {
        let besides = context.besides()
        let request = NSFetchRequest<NSManagedObject>(entityName: entityName)
        (request.predicate, request.includesSubentities) = (predicate, includesSubentities)
        let all = try besides.fetch(request)
        for object in all {
            for (key, value) in propertiesToUpdate ?? [:] {
                guard let name = key as? String ?? (key.base as? NSPropertyDescription)?.name else { continue }
                object.setValue((value as? NSExpression).map { $0.value(object, [:]) as Any } ?? value, forKey: name)
            }
        }
        try besides.save()
        return NSBatchUpdateResult(all.map(\.objectID), resultType)
    }
}
