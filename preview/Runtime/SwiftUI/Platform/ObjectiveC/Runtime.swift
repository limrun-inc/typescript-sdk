// The few functions of the Objective-C runtime that Swift code calls.

public enum objc_AssociationPolicy: UInt, Sendable {
    case OBJC_ASSOCIATION_ASSIGN = 0, OBJC_ASSOCIATION_RETAIN_NONATOMIC = 1, OBJC_ASSOCIATION_COPY_NONATOMIC = 3,
        OBJC_ASSOCIATION_RETAIN = 0x301, OBJC_ASSOCIATION_COPY = 0x303
}

/// What was attached to objects. An object does not say when it goes away, so what it leaves is found later.
private enum Attached {
    struct Entry {
        weak var owner: AnyObject?
        var values: [UnsafeRawPointer: Any] = [:]
    }
    nonisolated(unsafe) static var entries: [ObjectIdentifier: Entry] = [:]
    nonisolated(unsafe) static var limit = 64

    static func entry(_ owner: AnyObject) -> Entry {
        // Another object may have been at this address before.
        if let old = entries[ObjectIdentifier(owner)], old.owner === owner { return old }
        return Entry(owner: owner)
    }
    static func sweep() {
        guard entries.count > limit else { return }
        entries = entries.filter { $0.value.owner != nil }
        limit = max(64, entries.count * 2)
    }
}
public func objc_setAssociatedObject(
    _ object: Any, _ key: UnsafeRawPointer, _ value: Any?, _ policy: objc_AssociationPolicy
) {
    let owner = object as AnyObject
    var entry = Attached.entry(owner)
    entry.values[key] = value
    Attached.entries[ObjectIdentifier(owner)] = entry
    Attached.sweep()
}
public func objc_getAssociatedObject(_ object: Any, _ key: UnsafeRawPointer) -> Any? {
    Attached.entry(object as AnyObject).values[key]
}
public func objc_removeAssociatedObjects(_ object: Any) {
    Attached.entries[ObjectIdentifier(object as AnyObject)] = nil
}
public func objc_sync_enter(_ object: Any) -> Int32 { 0 }
public func objc_sync_exit(_ object: Any) -> Int32 { 0 }

/// Swift does not tell how large an object is, so this is only the least it can be.
public func class_getInstanceSize(_ type: AnyClass?) -> Int { type == nil ? 0 : 2 * MemoryLayout<Int>.size }

public func autoreleasepool<R>(invoking body: () throws -> R) rethrows -> R { try body() }
