/// Values that are looked up by name, as Core Data, predicates and sort descriptors do.
enum NamedValue {
    /// What a path such as `list.items.@count` leads to.
    static func at(_ path: String, of object: Any?) -> Any? {
        var names = path.split(separator: ".").map(String.init)[...]
        var value = plain(object)
        while let name = names.popFirst() {
            guard let object = value else { return nil }
            if name == "self" || name == "SELF" { continue }
            if let all = members(of: object) {
                if name == "@count" { return all.count }
                if name.hasPrefix("@") {
                    let inside = names.joined(separator: ".")
                    return summary(name, inside.isEmpty ? all : all.compactMap { at(inside, of: $0) })
                }
                let rest = ([name] + names).joined(separator: ".")
                return all.flatMap { member -> [Any] in
                    let found = at(rest, of: member)
                    return found.map { members(of: $0) ?? [$0] } ?? []
                }
            }
            value = plain(one(name, of: object))
        }
        return value
    }

    private static func one(_ name: String, of object: Any) -> Any? {
        if let object = object as? NSManagedObject { return object.value(forKey: name) }
        if let texts = object as? [String: Any] { return texts[name] }
        if let texts = object as? NSDictionary { return texts.object(forKey: name) }
        if let text = object as? String {
            switch name {
            case "length": return text.utf16.count
            case "lowercaseString": return text.lowercased()
            case "uppercaseString": return text.uppercased()
            default: return nil
            }
        }
        var mirror: Mirror? = Mirror(reflecting: object)
        while let level = mirror {
            if let found = level.children.first(where: { $0.label == name || $0.label == "_" + name }) {
                return (found.value as? any WrapsKept)?.inside ?? found.value
            }
            mirror = level.superclassMirror
        }
        return nil
    }

    /// For `@sum`, `@max` and the like.
    static func summary(_ name: String, _ values: [Any]) -> Any? {
        let numbers = values.compactMap { ($0 as? NSNumber)?.doubleValue }
        switch name {
        case "@count": return values.count
        case "@sum":
            let sum = numbers.reduce(0, +)
            return Int64(exactly: sum).map { NSNumber(value: $0) } ?? NSNumber(value: sum)
        case "@avg": return numbers.isEmpty ? nil : numbers.reduce(0, +) / Double(numbers.count)
        case "@min": return values.min { order($0, $1) == .orderedAscending }
        case "@max": return values.max { order($0, $1) == .orderedAscending }
        case "@distinctUnionOfObjects":
            return values.reduce(into: [Any]()) { all, value in
                if !all.contains(where: { isSame($0, value) }) { all.append(value) }
            }
        case "@unionOfObjects": return values
        default: return nil
        }
    }

    /// Without optionals around it, and nil for `NSNull`.
    static func plain(_ value: Any?) -> Any? {
        guard var value, !(value is NSNull) else { return nil }
        while let inside = value as? any OptionalValue {
            guard let next = inside.held, !(next is NSNull) else { return nil }
            value = next
        }
        return value
    }

    /// What is in a list or set, or nil for anything else.
    static func members(of value: Any) -> [Any]? {
        switch value {
        case is String, is NSDictionary, is Data: nil
        case let set as NSSet: set.allObjects
        case let set as NSOrderedSet: set.array
        case let list as NSArray: list.map { $0 }
        case let list as [Any]: list
        case let all as any Collection where !(value is any StringProtocol): all.map { $0 as Any }
        default: nil
        }
    }

    static func isSame(_ a: Any?, _ b: Any?) -> Bool {
        guard let a = plain(a), let b = plain(b) else { return plain(a) == nil && plain(b) == nil }
        if let a = a as? NSNumber, let b = b as? NSNumber { return a.compare(b) == .orderedSame }
        if let a = a as? NSManagedObject { return a === b as? NSManagedObject || a.objectID == b as? NSManagedObjectID }
        if let b = b as? NSManagedObject { return b.objectID == a as? NSManagedObjectID }
        if let a = members(of: a), let b = members(of: b) {
            return a.count == b.count && a.allSatisfy { one in b.contains { isSame(one, $0) } }
        }
        if let a = a as? AnyHashable, let b = b as? AnyHashable { return a == b }
        return (a as AnyObject) === (b as AnyObject)
    }

    /// Nothing comes before something, as in a database. Nil if the two cannot be put in order.
    static func order(_ a: Any?, _ b: Any?) -> ComparisonResult? {
        switch (plain(a), plain(b)) {
        case (nil, nil): return .orderedSame
        case (nil, _): return .orderedAscending
        case (_, nil): return .orderedDescending
        case (let a?, let b?):
            if let a = a as? NSNumber, let b = b as? NSNumber { return a.compare(b) }
            func compare<T: Comparable>(_ a: T) -> ComparisonResult? {
                guard let b = b as? T else { return nil }
                return a < b ? .orderedAscending : b < a ? .orderedDescending : .orderedSame
            }
            return (a as? any Comparable).flatMap { compare($0) }
        }
    }
}

private protocol OptionalValue { var held: Any? { get } }
extension Optional: OptionalValue { var held: Any? { map { $0 as Any } } }
