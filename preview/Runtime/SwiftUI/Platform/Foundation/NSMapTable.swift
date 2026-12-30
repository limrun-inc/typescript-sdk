/// Finds objects by their keys. It either keeps the objects, or forgets those that nothing else keeps.
public final class NSMapTable<Key: AnyObject, Value: AnyObject>: NSObject {
    private struct Entry {
        let key: Key
        var kept: Value?
        weak var value: Value?
    }
    private let keeps: Bool
    private var entries: [AnyHashable: Entry] = [:]
    private init(keeps: Bool) { self.keeps = keeps }
    public class func strongToWeakObjects() -> NSMapTable<Key, Value> { NSMapTable(keeps: false) }
    public class func strongToStrongObjects() -> NSMapTable<Key, Value> { NSMapTable(keeps: true) }

    /// Texts and numbers are equal when they say the same, and other objects when they are the same.
    private func id(_ key: Key) -> AnyHashable {
        (key as? NSObject).map(AnyHashable.init) ?? AnyHashable(ObjectIdentifier(key))
    }
    private var living: [Entry] { entries.values.filter { $0.value != nil } }
    public var count: Int { living.count }
    public func object(forKey key: Key?) -> Value? { key.flatMap { entries[id($0)]?.value } }
    public func setObject(_ value: Value?, forKey key: Key?) {
        guard let key else { return }
        entries[id(key)] = value.map { Entry(key: key, kept: keeps ? $0 : nil, value: $0) }
    }
    public func removeObject(forKey key: Key?) { if let key { entries[id(key)] = nil } }
    public func removeAllObjects() { entries = [:] }
    public func keyEnumerator() -> NSEnumerator { NSArray(array: living.map(\.key)).objectEnumerator() }
    public func objectEnumerator() -> NSEnumerator? { NSArray(array: living.compactMap(\.value)).objectEnumerator() }
}
