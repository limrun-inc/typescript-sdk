/// What a fetch can give.
public protocol NSFetchRequestResult: NSObjectProtocol {}
extension NSDictionary: NSFetchRequestResult {}
extension NSNumber: NSFetchRequestResult {}

public struct NSFetchRequestResultType: OptionSet, Sendable {
    public let rawValue: UInt
    public init(rawValue: UInt) { self.rawValue = rawValue }
    public static let managedObjectResultType: Self = [], managedObjectIDResultType = Self(rawValue: 1),
        dictionaryResultType = Self(rawValue: 2), countResultType = Self(rawValue: 4)
}

open class NSPersistentStoreRequest: NSObject {
    public var affectedStores: [NSPersistentStore]?
    func run(in context: NSManagedObjectContext) throws -> NSPersistentStoreResult { NSPersistentStoreResult() }
}
open class NSPersistentStoreResult: NSObject {}

open class NSFetchRequest<ResultType>: NSPersistentStoreRequest {
    public var entityName: String? { didSet { entity = nil } }
    public var entity: NSEntityDescription?
    /// The class that made the request with `fetchRequest()`.
    var type: NSManagedObject.Type?
    public var predicate: NSPredicate?, sortDescriptors: [NSSortDescriptor]?
    public var fetchLimit = 0, fetchOffset = 0, fetchBatchSize = 0
    public var resultType: NSFetchRequestResultType = .managedObjectResultType
    public var includesSubentities = true, includesPendingChanges = true, includesPropertyValues = true
    public var returnsObjectsAsFaults = true, returnsDistinctResults = false, shouldRefreshRefetchedObjects = false
    public var propertiesToFetch: [Any]?, propertiesToGroupBy: [Any]?, havingPredicate: NSPredicate?
    public var relationshipKeyPathsForPrefetching: [String]?
    public override init() {}
    public init(entityName: String) { self.entityName = entityName }

    open func execute() throws -> [ResultType] {
        guard let context = NSManagedObjectContext.current else {
            fatalError("execute() needs a context. Use its perform(_:).")
        }
        return try context.fetch(self)
    }
    override func run(in context: NSManagedObjectContext) throws -> NSPersistentStoreResult {
        NSAsynchronousFetchResult(self, try context.fetch(self))
    }

    /// The objects that fit, sorted and cut.
    func match(in context: NSManagedObjectContext) -> [NSManagedObject] {
        guard context.model != nil else { return [] }
        guard
            let entity = entityName.map(context.entity(named:)) ?? entity
                ?? type.flatMap({ type in context.model?.entities.first { $0.belongs(to: type) } })
        else { fatalError("A fetch request must have an entity.") }
        var all = context.all(of: includesSubentities ? entity.family : [entity], pending: includesPendingChanges)
        if let predicate { all = all.filter(predicate.evaluate) }
        all = NSSortDescriptor.sort(all, by: sortDescriptors ?? [])
        if fetchOffset > 0 { all.removeFirst(min(fetchOffset, all.count)) }
        return fetchLimit > 0 ? Array(all.prefix(fetchLimit)) : all
    }
    func find(in context: NSManagedObjectContext) -> [Any] {
        let all = match(in: context)
        if resultType.contains(.countResultType) { return [NSNumber(value: all.count)] }
        if resultType.contains(.managedObjectIDResultType) { return all.map(\.objectID) }
        return resultType.contains(.dictionaryResultType) ? dictionaries(all) : all
    }

    private func dictionaries(_ all: [NSManagedObject]) -> [NSDictionary] {
        let wanted: [Any] = propertiesToFetch ?? all.first.map { Array($0.entity.attributesByName.keys) } ?? []
        func name(_ property: Any) -> String { property as? String ?? (property as? NSPropertyDescription)?.name ?? "" }
        func row(_ group: [NSManagedObject]) -> NSDictionary {
            let row = NSMutableDictionary()
            for property in wanted {
                let value: Any?
                if let property = property as? NSExpressionDescription {
                    value = property.expression.flatMap { $0.over(group) }
                } else {
                    value = group.first?.value(forKeyPath: name(property))
                }
                if let value { row[name(property)] = value }
            }
            return row
        }
        var rows: [NSDictionary]
        if let keys = propertiesToGroupBy?.map(name), !keys.isEmpty {
            var groups: [(key: [Any?], objects: [NSManagedObject])] = []
            for object in all {
                let key = keys.map { object.value(forKeyPath: $0) }
                if let known = groups.firstIndex(where: { zip($0.key, key).allSatisfy(NamedValue.isSame) }) {
                    groups[known].objects.append(object)
                } else {
                    groups.append((key, [object]))
                }
            }
            rows = groups.map { row($0.objects) }
            if let havingPredicate { rows = rows.filter(havingPredicate.evaluate) }
        } else if !wanted.isEmpty,
            wanted.allSatisfy({ ($0 as? NSExpressionDescription)?.expression?.isSummary == true })
        {
            rows = [row(all)]
        } else {
            rows = all.map { row([$0]) }
        }
        if returnsDistinctResults {
            rows = rows.reduce(into: []) { all, row in if !all.contains(row) { all.append(row) } }
        }
        return rows
    }
}
extension NSExpression {
    /// Whether it makes one value out of many objects.
    fileprivate var isSummary: Bool { ["sum:", "count:", "min:", "max:", "average:"].contains(function) }
    fileprivate func over(_ objects: [NSManagedObject]) -> Any? {
        guard isSummary, let inside = arguments?.first else { return objects.first.flatMap { value($0, [:]) } }
        let name = function == "average:" ? "@avg" : "@" + function.dropLast()
        return NamedValue.summary(name, objects.compactMap { inside.value($0, [:]) })
    }
}
public final class NSAsynchronousFetchResult<ResultType>: NSPersistentStoreResult {
    public let fetchRequest: NSFetchRequest<ResultType>, finalResult: [ResultType]?
    init(_ request: NSFetchRequest<ResultType>, _ result: [ResultType]) {
        (fetchRequest, finalResult) = (request, result)
    }
}
public final class NSAsynchronousFetchRequest<ResultType>: NSPersistentStoreRequest {
    public let fetchRequest: NSFetchRequest<ResultType>,
        completionBlock: ((NSAsynchronousFetchResult<ResultType>) -> Void)?
    public var estimatedResultCount = 0
    public init(
        fetchRequest: NSFetchRequest<ResultType>, completionBlock: ((NSAsynchronousFetchResult<ResultType>) -> Void)?
    ) { (self.fetchRequest, self.completionBlock) = (fetchRequest, completionBlock) }
    override func run(in context: NSManagedObjectContext) throws -> NSPersistentStoreResult {
        let result = NSAsynchronousFetchResult(fetchRequest, try context.fetch(fetchRequest))
        if let completionBlock { DispatchQueue.main.async { completionBlock(result) } }
        return result
    }
}
