/// How the values of managed objects are kept, and how properties see them.
///
/// Numbers are kept as `NSNumber`, and what a relation leads to as a list of objects.
enum ManagedValue {
    static func kept(_ value: Any?, for property: NSPropertyDescription?) -> Any? {
        guard let value = NamedValue.plain(value) else { return nil }
        if property is NSRelationshipDescription {
            if let one = value as? NSManagedObject { return [one] }
            return (NamedValue.members(of: value) ?? []).compactMap { $0 as? NSManagedObject }
        }
        if let number = number(value) { return number }
        // An enum with numbers behind it.
        if let raw = value as? any RawRepresentable, !(value is any OptionSet),
            (property as? NSAttributeDescription)?.attributeType != .transformableAttributeType
        {
            return number(raw.rawValue) ?? raw.rawValue
        }
        if let set = value as? any OptionSet { return number(set.rawValue) ?? value }
        return value
    }
    private static func number(_ value: Any) -> NSNumber? {
        if let decimal = value as? Decimal, type(of: value) == Decimal.self { return NSDecimalNumber(decimal: decimal) }
        return value as? NSNumber
    }

    static func given<T>(_ value: Any?, of property: NSPropertyDescription?, as type: T.Type) -> T {
        if let relation = property as? NSRelationshipDescription {
            let objects = value as? [NSManagedObject] ?? []
            if let many = T.self as? any ManyObjects.Type { return many.holding(objects) as! T }
            return (relation.isToMany ? NSSet(array: objects) as Any? : objects.first as Any?) as! T
        }
        if let value = value as? T { return value }
        if let number = value as? NSNumber, let found = give(number, as: T.self) { return found }
        if value == nil, let none = Any?.none as? T { return none }
        if value == nil, let empty = empty(T.self) as? T { return empty }
        fatalError("\(property?.name ?? "A property") holds \(value ?? "nothing"), which is not a \(T.self).")
    }
    private static func give<T>(_ number: NSNumber, as type: T.Type) -> T? {
        if let decimal = number as? NSDecimalNumber, let value = decimal.decimalValue as? T { return value }
        if T.self == NSDecimalNumber.self || T.self == NSDecimalNumber?.self {
            return NSDecimalNumber(decimal: number.decimalValue) as? T
        }
        if let kind = T.self as? any BinaryInteger.Type {
            return kind.init(truncatingIfNeeded: number.int64Value) as? T
        }
        if let kind = T.self as? any BinaryFloatingPoint.Type { return kind.init(number.doubleValue) as? T }
        func raw<R: RawRepresentable>(_ kind: R.Type) -> Any? {
            give(number, as: R.RawValue.self).flatMap { R(rawValue: $0) }
        }
        guard let kind = T.self as? any RawRepresentable.Type else { return nil }
        return raw(kind) as? T
    }
    /// What a property that is not optional says before it has a value.
    private static func empty<T>(_ type: T.Type) -> Any? {
        switch type {
        case is String.Type: ""
        case is Bool.Type: false
        case is Date.Type: Date(timeIntervalSinceReferenceDate: 0)
        case is Data.Type: Data()
        default: give(0, as: type)
        }
    }
}

/// The types that a property for many objects can have.
private protocol ManyObjects { static func holding(_ objects: [NSManagedObject]) -> Any }
extension Set: ManyObjects {
    static func holding(_ objects: [NSManagedObject]) -> Any { Set(objects.compactMap { $0 as? Element }) }
}
extension Array: ManyObjects {
    static func holding(_ objects: [NSManagedObject]) -> Any { objects.compactMap { $0 as? Element } }
}
extension NSSet: ManyObjects {
    static func holding(_ objects: [NSManagedObject]) -> Any { NSMutableSet(array: objects) }
}
extension NSOrderedSet: ManyObjects {
    static func holding(_ objects: [NSManagedObject]) -> Any { NSMutableOrderedSet(array: objects) }
}
extension Optional: ManyObjects where Wrapped: ManyObjects {
    static func holding(_ objects: [NSManagedObject]) -> Any { Wrapped.holding(objects) }
}
