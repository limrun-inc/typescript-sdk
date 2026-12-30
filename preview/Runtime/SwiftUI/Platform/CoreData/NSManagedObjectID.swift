/// Which object it is, in every context.
open class NSManagedObjectID: NSObject, NSFetchRequestResult, @unchecked Sendable {
    public let entity: NSEntityDescription
    public internal(set) var isTemporaryID = true
    public internal(set) weak var persistentStore: NSPersistentStore?
    private let number: Int
    nonisolated(unsafe) private static var last = 0
    init(_ entity: NSEntityDescription) {
        Self.last += 1
        (self.entity, number) = (entity, Self.last)
    }
    open func uriRepresentation() -> URL {
        URL(string: "x-coredata://preview/\(entity.name ?? "")/\(isTemporaryID ? "t" : "p")\(number)")!
    }
    open override var description: String { "0x\(String(number, radix: 16)) <\(uriRepresentation())>" }
}
