/// What `mutableSetValue(forKey:)` gives: adding to it adds to the relation.
final class RelatedObjects: NSMutableSet, @unchecked Sendable {
    private let owner: NSManagedObject, key: String
    init(_ owner: NSManagedObject, _ key: String) {
        (self.owner, self.key) = (owner, key)
        super.init(capacity: 0)
    }
    required init(capacity: Int) { fatalError() }
    required init?(coder: NSCoder) { fatalError() }
    override var count: Int { owner.objects(key).count }
    override func member(_ object: Any) -> Any? {
        (object as? NSManagedObject).flatMap { owner.objects(key).contains($0) ? $0 : nil }
    }
    override func objectEnumerator() -> NSEnumerator { NSArray(array: owner.objects(key)).objectEnumerator() }
    override func add(_ object: Any) { owner._add(key, object) }
    override func remove(_ object: Any) { owner._remove(key, object) }
}
