/// A set of objects that does not keep them.
public final class NSHashTable<Element: AnyObject>: NSObject {
    private struct Entry { weak var object: Element? }
    private var entries: [ObjectIdentifier: Entry] = [:]

    public class func weakObjects() -> NSHashTable<Element> { NSHashTable() }

    /// The objects that still exist.
    public var allObjects: [Element] { entries.values.compactMap(\.object) }
    public var count: Int { allObjects.count }
    public var anyObject: Element? { allObjects.first }
    public func add(_ object: Element?) {
        guard let object else { return }
        entries = entries.filter { $0.value.object != nil }
        entries[ObjectIdentifier(object)] = Entry(object: object)
    }
    public func remove(_ object: Element?) {
        if let object { entries[ObjectIdentifier(object)] = nil }
    }
    public func contains(_ object: Element?) -> Bool {
        object.map { entries[ObjectIdentifier($0)]?.object === $0 } ?? false
    }
    public func removeAllObjects() { entries = [:] }
}
