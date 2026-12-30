open class NSPersistentStoreDescription: NSObject {
    public var type = NSSQLiteStoreType, configuration: String?, url: URL?, isReadOnly = false, timeout = 240.0
    public var shouldAddStoreAsynchronously = false, shouldMigrateStoreAutomatically = true
    public var shouldInferMappingModelAutomatically = true
    public var cloudKitContainerOptions: NSPersistentCloudKitContainerOptions?
    public private(set) var options: [String: NSObject] = [:]
    public override init() {}
    public init(url: URL) { self.url = url }
    open func setOption(_ option: NSObject?, forKey key: String) { options[key] = option }
    /// Settings of a database, which there is none of.
    open func setValue(_ value: NSObject?, forPragmaNamed name: String) {}
}

/// A model with a store and a context for views.
open class NSPersistentContainer: NSObject, @unchecked Sendable {
    public let name: String, managedObjectModel: NSManagedObjectModel
    public let viewContext = NSManagedObjectContext(concurrencyType: .mainQueueConcurrencyType)
    public let persistentStoreCoordinator: NSPersistentStoreCoordinator
    public var persistentStoreDescriptions: [NSPersistentStoreDescription]

    public convenience init(name: String) {
        let model = NSManagedObjectModel.named(name)
        if model == nil { Host.warn("There is no Core Data model named \(name)") }
        self.init(name: name, managedObjectModel: model ?? NSManagedObjectModel())
    }
    public init(name: String, managedObjectModel: NSManagedObjectModel) {
        (self.name, self.managedObjectModel) = (name, managedObjectModel)
        persistentStoreCoordinator = NSPersistentStoreCoordinator(managedObjectModel: managedObjectModel)
        persistentStoreDescriptions = [
            NSPersistentStoreDescription(
                url: Self.defaultDirectoryURL().appendingPathComponent(name + ".sqlite"))
        ]
        super.init()
        viewContext.persistentStoreCoordinator = persistentStoreCoordinator
    }
    open class func defaultDirectoryURL() -> URL {
        FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask).first
            ?? URL(fileURLWithPath: "/")
    }
    open func loadPersistentStores(
        completionHandler: @escaping (NSPersistentStoreDescription, (any Error)?) -> Void
    ) {
        for description in persistentStoreDescriptions {
            persistentStoreCoordinator.addPersistentStore(with: description, completionHandler: completionHandler)
        }
    }
    open func newBackgroundContext() -> NSManagedObjectContext {
        let context = NSManagedObjectContext(concurrencyType: .privateQueueConcurrencyType)
        context.persistentStoreCoordinator = persistentStoreCoordinator
        return context
    }
    open func performBackgroundTask(_ block: @escaping (NSManagedObjectContext) -> Void) {
        let context = newBackgroundContext()
        context.perform { block(context) }
    }
    open func performBackgroundTask<T>(
        _ block: @escaping (NSManagedObjectContext) throws -> T
    ) async rethrows -> T { try block(newBackgroundContext()) }
}

/// Stores as any other container. Nothing goes to iCloud.
open class NSPersistentCloudKitContainer: NSPersistentContainer, @unchecked Sendable {
    /// How a sync went. Apps listen for these, and none ever comes.
    public final class Event: NSObject, @unchecked Sendable {
        public enum EventType: Int, Sendable { case setup, `import`, export }
        public let identifier = UUID(), storeIdentifier = "", type = EventType.setup, startDate = Date(),
            endDate: Date? = nil, succeeded = false, error: (any Error)? = nil
        override init() {}
    }
    public static let eventChangedNotification = Notification.Name(
        "NSPersistentCloudKitContainer.eventChangedNotification")
    public static let eventNotificationUserInfoKey = "event"
    open func initializeCloudKitSchema(options: Int = 0) throws {}
}
open class NSPersistentCloudKitContainerOptions: NSObject {
    public let containerIdentifier: String
    public init(containerIdentifier: String) { self.containerIdentifier = containerIdentifier }
}
