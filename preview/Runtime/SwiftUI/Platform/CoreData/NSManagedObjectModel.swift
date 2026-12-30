/// The entities an app stores. The compiler writes one for every `.xcdatamodeld` file: see DataModel in the compiler.
open class NSManagedObjectModel: NSObject {
    /// Swift would not call `didSet` from an initializer.
    public var entities: [NSEntityDescription] {
        get { all }
        set {
            all = newValue
            for entity in newValue { entity.managedObjectModel = self }
            NSEntityDescription.known += newValue
        }
    }
    private var all: [NSEntityDescription] = []
    open var entitiesByName: [String: NSEntityDescription] {
        Dictionary(entities.map { ($0.name ?? "", $0) }) { a, _ in a }
    }
    public var versionIdentifiers: Set<AnyHashable> = []
    public override init() {}
    /// - Parameter url: What `Bundle` gives for `Name.momd`. Only the name counts.
    public convenience init?(contentsOf url: URL) {
        guard let made = Self.named(url.deletingPathExtension().lastPathComponent) else { return nil }
        self.init()
        entities = made.entities
    }
    open class func mergedModel(from bundles: [Bundle]?) -> NSManagedObjectModel? {
        let all = NSManagedObjectModel()
        all.entities = _dataModels.keys.sorted().compactMap(named).flatMap(\.entities)
        return all
    }

    nonisolated(unsafe) private static var made: [String: NSManagedObjectModel] = [:]
    static func named(_ name: String) -> NSManagedObjectModel? {
        if let known = made[name] { return known }
        let new = _dataModels[name]?()
        made[name] = new
        return new
    }
}
/// The models of the app by the names of their files. The start of the app fills it in.
nonisolated(unsafe) public var _dataModels: [String: () -> NSManagedObjectModel] = [:]

open class NSEntityDescription: NSObject {
    public var name: String?, managedObjectClassName: String! = "NSManagedObject", isAbstract = false
    public internal(set) weak var managedObjectModel: NSManagedObjectModel!
    public private(set) weak var superentity: NSEntityDescription?
    public var subentities: [NSEntityDescription] = [] {
        didSet { for entity in subentities { entity.superentity = self } }
    }
    /// Lists of names of attributes. No two objects may have the same values for all of a list.
    public var uniquenessConstraints: [[Any]] = []
    public var userInfo: [AnyHashable: Any]?, versionHashModifier: String?, renamingIdentifier: String?
    public var indexes: [NSFetchIndexDescription] = []
    private var own: [NSPropertyDescription] = []
    public var properties: [NSPropertyDescription] {
        get { (superentity?.properties ?? []) + own }
        set {
            own = newValue
            for property in newValue { property.entity = self }
        }
    }
    var type: NSManagedObject.Type = NSManagedObject.self
    public override init() {}

    open var propertiesByName: [String: NSPropertyDescription] {
        Dictionary(properties.map { ($0.name, $0) }) { a, _ in a }
    }
    open var attributesByName: [String: NSAttributeDescription] {
        propertiesByName.compactMapValues { $0 as? NSAttributeDescription }
    }
    open var relationshipsByName: [String: NSRelationshipDescription] {
        propertiesByName.compactMapValues { $0 as? NSRelationshipDescription }
    }
    func property(_ name: String) -> NSPropertyDescription? {
        own.first { $0.name == name } ?? superentity?.property(name)
    }
    open func isKindOf(entity other: NSEntityDescription) -> Bool {
        self === other || superentity?.isKindOf(entity: other) ?? false
    }
    /// This one and all that inherit from it.
    var family: [NSEntityDescription] { [self] + subentities.flatMap(\.family) }
    var constraints: [[String]] {
        uniquenessConstraints.map { $0.compactMap { $0 as? String ?? ($0 as? NSPropertyDescription)?.name } }
            + (superentity?.constraints ?? [])
    }

    open class func entity(forEntityName name: String, in context: NSManagedObjectContext) -> NSEntityDescription? {
        context.model?.entitiesByName[name]
    }
    open class func insertNewObject(
        forEntityName name: String, into context: NSManagedObjectContext
    ) -> NSManagedObject {
        let entity = context.entity(named: name)
        return entity.objectClass.init(entity: entity, insertInto: context)
    }

    // MARK: Classes

    nonisolated(unsafe) static var known: [NSEntityDescription] = []
    /// A model made in code only knows the name of the class.
    var objectClass: NSManagedObject.Type {
        if type != NSManagedObject.self { return type }
        guard let name = managedObjectClassName, name != "NSManagedObject" else { return type }
        // `@objc(Item)` lets a class be called Item without its module, which all apps here share.
        let found = NSClassFromString(name) ?? NSClassFromString("PreviewedApp." + name)
        type = found as? NSManagedObject.Type ?? type
        return type
    }
    func belongs(to other: NSManagedObject.Type) -> Bool {
        if type != NSManagedObject.self { return type == other }
        return managedObjectClassName?.split(separator: ".").last.map(String.init) == "\(other)"
    }
}

open class NSPropertyDescription: NSObject {
    public var name = "", isOptional = true, isTransient = false
    public internal(set) weak var entity: NSEntityDescription!
    public var userInfo: [AnyHashable: Any]?, isIndexedBySpotlight = false, versionHashModifier: String?
    public var renamingIdentifier: String?
    public override init() {}
}

public enum NSAttributeType: UInt, Sendable {
    case undefinedAttributeType = 0, integer16AttributeType = 100, integer32AttributeType = 200,
        integer64AttributeType = 300, decimalAttributeType = 400, doubleAttributeType = 500, floatAttributeType = 600,
        stringAttributeType = 700, booleanAttributeType = 800, dateAttributeType = 900,
        binaryDataAttributeType = 1000, UUIDAttributeType = 1100, URIAttributeType = 1200,
        transformableAttributeType = 1800, objectIDAttributeType = 2000, compositeAttributeType = 2100
}
open class NSAttributeDescription: NSPropertyDescription {
    /// The names that newer code uses for the same types.
    public struct AttributeType: Hashable, Sendable {
        let type: NSAttributeType
        public static let undefined = Self(type: .undefinedAttributeType),
            integer16 = Self(type: .integer16AttributeType), integer32 = Self(type: .integer32AttributeType),
            integer64 = Self(type: .integer64AttributeType), decimal = Self(type: .decimalAttributeType),
            double = Self(type: .doubleAttributeType), float = Self(type: .floatAttributeType),
            string = Self(type: .stringAttributeType), boolean = Self(type: .booleanAttributeType),
            date = Self(type: .dateAttributeType), binaryData = Self(type: .binaryDataAttributeType),
            uuid = Self(type: .UUIDAttributeType), uri = Self(type: .URIAttributeType),
            transformable = Self(type: .transformableAttributeType), objectID = Self(type: .objectIDAttributeType),
            composite = Self(type: .compositeAttributeType)
    }
    public var attributeType = NSAttributeType.undefinedAttributeType, defaultValue: Any?
    public var type: AttributeType {
        get { .init(type: attributeType) }
        set { attributeType = newValue.type }
    }
    public var attributeValueClassName: String?, valueTransformerName: String?
    public var allowsExternalBinaryDataStorage = false, allowsCloudEncryption = false
    public var preservesValueInHistoryOnDeletion = false
}

public enum NSDeleteRule: UInt, Sendable {
    case noActionDeleteRule, nullifyDeleteRule, cascadeDeleteRule, denyDeleteRule
}
open class NSRelationshipDescription: NSPropertyDescription {
    public weak var destinationEntity: NSEntityDescription?, inverseRelationship: NSRelationshipDescription?
    /// 0 is as many as there are.
    public var maxCount = 0, minCount = 0, deleteRule = NSDeleteRule.nullifyDeleteRule, isOrdered = false
    open var isToMany: Bool { maxCount != 1 }
}

/// Indexes only make a database faster.
open class NSFetchIndexDescription: NSObject {
    public var name: String, elements: [NSFetchIndexElementDescription]
    public init(name: String, elements: [NSFetchIndexElementDescription]?) {
        (self.name, self.elements) = (name, elements ?? [])
    }
}
open class NSFetchIndexElementDescription: NSObject {
    public enum CollationType: UInt, Sendable { case binary, rTree }
    public let property: NSPropertyDescription?, collationType: CollationType
    public var isAscending = true
    public init(property: NSPropertyDescription, collationType: CollationType) {
        (self.property, self.collationType) = (property, collationType)
    }
}
/// A value that a fetch works out, such as a sum.
open class NSExpressionDescription: NSPropertyDescription {
    public var expression: NSExpression?, expressionResultType = NSAttributeType.undefinedAttributeType
    public var resultType: NSAttributeDescription.AttributeType {
        get { .init(type: expressionResultType) }
        set { expressionResultType = newValue.type }
    }
}

// MARK: What the compiler writes for a file

public enum _ModelProperty {
    case attribute(_ name: String, _ type: NSAttributeType, isOptional: Bool, value: Any? = nil)
    case relation(
        _ name: String, to: String, inverse: String?, isMany: Bool, isOrdered: Bool, rule: NSDeleteRule,
        isOptional: Bool)
}
public struct _ModelEntity {
    let name: String, type: NSManagedObject.Type, parent: String?, isAbstract: Bool, unique: [[String]]
    let properties: [_ModelProperty]
    public init(
        _ name: String, _ type: NSManagedObject.Type, parent: String? = nil, isAbstract: Bool = false,
        unique: [[String]] = [], _ properties: [_ModelProperty]
    ) {
        (self.name, self.type, self.parent, self.isAbstract) = (name, type, parent, isAbstract)
        (self.unique, self.properties) = (unique, properties)
    }
}
extension NSManagedObjectModel {
    public convenience init(_ all: [_ModelEntity]) {
        self.init()
        var byName: [String: NSEntityDescription] = [:]
        for one in all {
            let entity = NSEntityDescription()
            (entity.name, entity.type, entity.isAbstract) = (one.name, one.type, one.isAbstract)
            (entity.managedObjectClassName, entity.uniquenessConstraints) = ("\(one.type)", one.unique)
            byName[one.name] = entity
        }
        for one in all { one.parent.flatMap { byName[$0] }?.subentities.append(byName[one.name]!) }
        for one in all {
            byName[one.name]!.properties = one.properties.map { property in
                switch property {
                case .attribute(let name, let type, let isOptional, let value):
                    let new = NSAttributeDescription()
                    (new.name, new.attributeType, new.isOptional, new.defaultValue) = (name, type, isOptional, value)
                    return new
                case .relation(let name, let to, _, let isMany, let isOrdered, let rule, let isOptional):
                    let new = NSRelationshipDescription()
                    (new.name, new.destinationEntity, new.maxCount) = (name, byName[to], isMany ? 0 : 1)
                    (new.isOrdered, new.deleteRule, new.isOptional) = (isOrdered, rule, isOptional)
                    return new
                }
            }
        }
        for one in all {
            for case .relation(let name, let to, let inverse?, _, _, _, _) in one.properties {
                (byName[one.name]!.property(name) as? NSRelationshipDescription)?.inverseRelationship =
                    byName[to]?.property(inverse) as? NSRelationshipDescription
            }
        }
        entities = all.map { byName[$0.name]! }
    }
}
