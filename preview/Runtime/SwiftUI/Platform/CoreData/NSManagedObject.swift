/// An object of an entity. The compiler writes `@NSManaged` properties as calls of `_managed` and `_setManaged`.
open class NSManagedObject: NSObject, NSFetchRequestResult, ObservableObject {
    public let entity: NSEntityDescription
    public internal(set) var objectID: NSManagedObjectID
    public internal(set) weak var managedObjectContext: NSManagedObjectContext?
    public internal(set) var isInserted = false, isDeleted = false
    /// The values as last saved, as long as something differs.
    private(set) var before: [String: Any]?
    private var values: [String: Any] = [:], changed = Set<String>()
    /// Its values are read when someone asks for the first one.
    public private(set) var isFault = false

    public required init(entity: NSEntityDescription, insertInto context: NSManagedObjectContext?) {
        self.entity = entity
        objectID = NSManagedObjectID(entity)
        super.init()
        for case let attribute as NSAttributeDescription in entity.properties {
            values[attribute.name] = ManagedValue.kept(attribute.defaultValue, for: attribute)
        }
        context?.insert(self)
    }
    public convenience init(context: NSManagedObjectContext) {
        guard let entity = context.model?.entities.first(where: { $0.belongs(to: Self.self) }) else {
            fatalError("An NSManagedObject of class '\(Self.self)' must have a valid NSEntityDescription.")
        }
        self.init(entity: entity, insertInto: context)
    }
    open class func entity() -> NSEntityDescription {
        guard let entity = NSEntityDescription.known.last(where: { $0.belongs(to: self) }) else {
            fatalError("No NSEntityDescriptions in any model claim the NSManagedObject subclass '\(self)'.")
        }
        return entity
    }
    /// The classes of a model have one of their own, which comes first.
    @_disfavoredOverload open class func fetchRequest() -> NSFetchRequest<any NSFetchRequestResult> {
        let request = NSFetchRequest<any NSFetchRequestResult>()
        request.type = self
        return request
    }

    // MARK: Values

    open var isUpdated: Bool { before != nil && !isInserted && !isDeleted }
    open var hasChanges: Bool { isInserted || isDeleted || before != nil }
    open var hasPersistentChangedValues: Bool { !changedValues().isEmpty }

    func load() {
        guard isFault, let context = managedObjectContext else { return }
        isFault = false
        values = context.values(objectID)
        awakeFromFetch()
    }
    /// Its values are read again when someone asks.
    func becomeFault() { (isFault, before, changed, values) = (true, nil, [], [:]) }

    /// It belongs to no context any more and has nothing to say.
    func empty() { (isFault, before, changed, values) = (false, nil, [], [:]) }

    /// `primitiveName` stands for `name`, without the methods that come with a change.
    private func property(_ key: String) -> NSPropertyDescription? {
        if let found = entity.property(key) { return found }
        guard key.hasPrefix("primitive"), let first = key.dropFirst(9).first else { return nil }
        let rest = key.dropFirst(10)
        return entity.property(first.lowercased() + rest) ?? entity.property(String(first) + rest)
    }
    public func _managed<T>(_ key: String) -> T {
        load()
        let property = property(key)
        return ManagedValue.given(values[property?.name ?? key], of: property, as: T.self)
    }
    public func _setManaged<T>(_ key: String, _ value: T) { setValue(value, forKey: key) }

    func kept(_ key: String) -> Any? {
        load()
        return values[key]
    }
    func objects(_ key: String) -> [NSManagedObject] { kept(key) as? [NSManagedObject] ?? [] }

    /// Changes one value, and nothing on the other side of a relation.
    func put(_ value: Any?, _ key: String) {
        load()
        objectWillChange.send()
        if before == nil { before = values }
        values[key] = value
        changed.insert(key)
        managedObjectContext?.changed(self)
    }
    func putBack() {
        guard let before else { return }
        objectWillChange.send()
        (values, self.before, changed) = (before, nil, [])
    }
    func saved() { (before, changed, isInserted) = (nil, [], false) }
    /// The values with objects replaced by what tells which ones they are.
    var row: [String: Any] {
        load()
        return values.mapValues { ($0 as? [NSManagedObject])?.map(\.objectID) ?? $0 }
    }
    var changedRow: [String: Any?] {
        let row = row
        return Dictionary(uniqueKeysWithValues: changed.map { ($0, row[$0]) })
    }

    open func value(forKey key: String) -> Any? {
        load()
        guard let property = property(key) else {
            if key == "objectID" { return objectID }
            // A property that the class works out by itself has no name to be found by.
            if values[key] == nil { Host.warn("\(entity.name ?? "The entity") has no attribute named \(key)") }
            return values[key]
        }
        guard let relation = property as? NSRelationshipDescription else { return values[property.name] }
        let objects = objects(relation.name)
        if !relation.isToMany { return objects.first }
        return relation.isOrdered ? NSOrderedSet(array: objects) : NSSet(array: objects)
    }
    open func setValue(_ value: Any?, forKey key: String) {
        let property = property(key)
        let name = property?.name ?? key
        let new = ManagedValue.kept(value, for: property)
        guard let relation = property as? NSRelationshipDescription else { return put(new, name) }
        relate(relation, to: new as? [NSManagedObject] ?? [])
    }
    /// The other side of a relation changes with this one.
    func relate(_ relation: NSRelationshipDescription, to new: [NSManagedObject]) {
        let old = objects(relation.name)
        put(new, relation.name)
        guard let inverse = relation.inverseRelationship else { return }
        for object in old where !new.contains(object) {
            object.put(object.objects(inverse.name).filter { $0 !== self }, inverse.name)
        }
        for object in new where !old.contains(object) {
            let held = object.objects(inverse.name)
            if !inverse.isToMany {
                for other in held where other !== self {
                    other.put(other.objects(relation.name).filter { $0 !== object }, relation.name)
                }
            }
            object.put(inverse.isToMany ? held + [self] : [self], inverse.name)
        }
    }
    /// What the methods `addToItems(_:)` and `removeFromItems(_:)` of a relation do.
    public func _add(_ key: String, _ value: Any, at index: Int? = nil) {
        guard let relation = property(key) as? NSRelationshipDescription else { return }
        let new = ManagedValue.kept(value, for: relation) as? [NSManagedObject] ?? []
        var all = objects(key)
        let missing = new.filter { !all.contains($0) }
        all.insert(contentsOf: missing, at: min(index ?? all.count, all.count))
        relate(relation, to: all)
    }
    public func _remove(_ key: String, _ value: Any) {
        guard let relation = property(key) as? NSRelationshipDescription else { return }
        let old = ManagedValue.kept(value, for: relation) as? [NSManagedObject] ?? []
        relate(relation, to: objects(key).filter { !old.contains($0) })
    }
    public func _remove(_ key: String, at index: Int) { _remove(key, objects(key)[index]) }
    public func _replace(_ key: String, at index: Int, with value: NSManagedObject) {
        _remove(key, at: index)
        _add(key, value, at: index)
    }

    open func value(forKeyPath path: String) -> Any? { NamedValue.at(path, of: self) }
    open func setValuesForKeys(_ all: [String: Any]) { for (key, value) in all { setValue(value, forKey: key) } }
    open func dictionaryWithValues(forKeys keys: [String]) -> [String: Any] {
        Dictionary(uniqueKeysWithValues: keys.map { ($0, value(forKey: $0) ?? NSNull()) })
    }
    open func primitiveValue(forKey key: String) -> Any? { value(forKey: key) }
    open func setPrimitiveValue(_ value: Any?, forKey key: String) { setValue(value, forKey: key) }
    open func mutableSetValue(forKey key: String) -> NSMutableSet { RelatedObjects(self, key) }
    open func objectIDs(forRelationshipNamed key: String) -> [NSManagedObjectID] { objects(key).map(\.objectID) }
    open func hasFault(forRelationshipNamed key: String) -> Bool { isFault }
    open func willAccessValue(forKey key: String?) {}
    open func didAccessValue(forKey key: String?) {}

    /// Only what differs from the last save.
    open func changedValues() -> [String: Any] {
        let old = before ?? [:]
        return changed.reduce(into: [:]) { all, key in
            if isInserted || !NamedValue.isSame(old[key], values[key]) { all[key] = value(forKey: key) ?? NSNull() }
        }
    }
    open func changedValuesForCurrentEvent() -> [String: Any] { changedValues() }
    open func committedValues(forKeys keys: [String]?) -> [String: Any] {
        load()
        let saved = isInserted ? [:] : before ?? values
        return (keys ?? Array(entity.propertiesByName.keys)).reduce(into: [:]) { $0[$1] = saved[$1] ?? NSNull() }
    }

    // MARK: What classes override

    open func awakeFromInsert() {}
    open func awakeFromFetch() {}
    open func prepareForDeletion() {}
    open func willSave() {}
    open func didSave() {}
    open func willTurnIntoFault() {}
    open func didTurnIntoFault() {}
    open func validateForInsert() throws { try validateValues() }
    open func validateForUpdate() throws { try validateValues() }
    open func validateForDelete() throws {
        for case let relation as NSRelationshipDescription in entity.properties
        where relation.deleteRule == .denyDeleteRule && objects(relation.name).contains(where: { !$0.isDeleted }) {
            throw NSError.invalid(
                NSValidationRelationshipDeniedDeleteError, "Items cannot be deleted from \(relation.name).", self,
                relation.name)
        }
    }
    private func validateValues() throws {
        for property in entity.properties where !property.isOptional && !property.isTransient {
            let isMissing =
                property is NSRelationshipDescription ? objects(property.name).isEmpty : kept(property.name) == nil
            guard isMissing else { continue }
            throw NSError.invalid(
                NSValidationMissingMandatoryPropertyError, "\(property.name) is a required value.", self, property.name)
        }
    }

    open override var description: String {
        load()
        let data = values.sorted { $0.key < $1.key }.map { key, value in
            "\(key) = \((value as? [NSManagedObject])?.map(\.objectID.description).description ?? "\(value)")"
        }
        return
            "<\(type(of: self))> (entity: \(entity.name ?? ""); id: \(objectID); data: {\(data.joined(separator: "; "))})"
    }
}
public let NSManagedObjectValidationError = 1550
public let NSValidationMultipleErrorsError = 1560
public let NSValidationMissingMandatoryPropertyError = 1570
public let NSValidationRelationshipDeniedDeleteError = 1600
public let NSManagedObjectReferentialIntegrityError = 133000
public let NSManagedObjectConstraintMergeError = 133021
public let NSManagedObjectConstraintValidationError = 1551
public let NSManagedObjectMergeError = 133020
public let NSValidationObjectErrorKey = "NSValidationErrorObject"
public let NSValidationKeyErrorKey = "NSValidationErrorKey"
public let NSValidationValueErrorKey = "NSValidationErrorValue"
public let NSDetailedErrorsKey = "NSDetailedErrors"
extension NSError {
    static func invalid(_ code: Int, _ text: String, _ object: NSManagedObject, _ key: String) -> NSError {
        NSError(
            domain: NSCocoaErrorDomain, code: code,
            userInfo: [
                NSLocalizedDescriptionKey: text, NSValidationObjectErrorKey: object, NSValidationKeyErrorKey: key,
                NSValidationValueErrorKey: object.value(forKey: key) ?? NSNull(),
            ])
    }
}
