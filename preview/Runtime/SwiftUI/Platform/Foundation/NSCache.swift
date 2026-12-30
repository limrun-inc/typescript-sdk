public protocol NSCacheDelegate: AnyObject {
    func cache(_ cache: NSCache<AnyObject, AnyObject>, willEvictObject obj: Any)
}
public protocol NSDiscardableContent {
    func beginContentAccess() -> Bool
    func endContentAccess()
    func discardContentIfPossible()
    func isContentDiscarded() -> Bool
}

open class NSCache<K: AnyObject, V: AnyObject>: NSObject, @unchecked Sendable {
    /// Keys from Foundation can be equal without being the same object.
    private struct Key: Hashable {
        let key: AnyObject
        static func == (a: Key, b: Key) -> Bool {
            a.key === b.key || (a.key as? NSObject).map { $0.isEqual(b.key) } ?? false
        }
        func hash(into h: inout Hasher) {
            if let object = key as? NSObject { h.combine(object.hash) } else { h.combine(ObjectIdentifier(key)) }
        }
    }
    private var kept: [Key: (value: V, cost: Int)] = [:], order: [Key] = [], cost = 0
    /// No limit if zero.
    public var countLimit = 0 { didSet { trim() } }
    public var totalCostLimit = 0 { didSet { trim() } }
    public var name = "", evictsObjectsWithDiscardedContent = true
    public weak var delegate: (any NSCacheDelegate)?

    open func object(forKey k: K) -> V? { kept[Key(key: k)]?.value }
    open func setObject(_ v: V, forKey k: K) { setObject(v, forKey: k, cost: 0) }
    open func setObject(_ v: V, forKey k: K, cost new: Int) {
        removeObject(forKey: k)
        kept[Key(key: k)] = (v, new)
        order.append(Key(key: k))
        cost += new
        trim()
    }
    open func removeObject(forKey k: K) { remove(Key(key: k)) }
    open func removeAllObjects() { (kept, order, cost) = ([:], [], 0) }
    private func remove(_ key: Key) {
        guard let old = kept.removeValue(forKey: key) else { return }
        cost -= old.cost
        order.removeAll { $0 == key }
    }
    private func trim() {
        while !order.isEmpty,
            (countLimit > 0 && kept.count > countLimit) || (totalCostLimit > 0 && cost > totalCostLimit)
        {
            remove(order[0])
        }
    }
}
