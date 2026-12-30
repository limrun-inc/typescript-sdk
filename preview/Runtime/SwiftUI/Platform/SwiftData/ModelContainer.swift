/// Keeps models for as long as the page is open.
public final class ModelContainer: Equatable, @unchecked Sendable {
    let store: ModelStore
    public let schema: Schema, configurations: Set<ModelConfiguration>
    public let migrationPlan: (any SchemaMigrationPlan.Type)?
    private(set) lazy var main: ModelContext = {
        let context = ModelContext(self)
        context.autosaveEnabled = true
        return context
    }()
    @MainActor public var mainContext: ModelContext { main }

    public init(
        for schema: Schema, migrationPlan: (any SchemaMigrationPlan.Type)? = nil, configurations: [ModelConfiguration]
    ) throws {
        (self.schema, self.migrationPlan, self.configurations) = (schema, migrationPlan, Set(configurations))
        store = .at(configurations.first ?? ModelConfiguration())
    }
    @_disfavoredOverload public convenience init(
        for schema: Schema, migrationPlan: (any SchemaMigrationPlan.Type)? = nil,
        configurations: ModelConfiguration...
    ) throws { try self.init(for: schema, migrationPlan: migrationPlan, configurations: configurations) }
    public convenience init(
        for types: any PersistentModel.Type..., migrationPlan: (any SchemaMigrationPlan.Type)? = nil,
        configurations: ModelConfiguration...
    ) throws { try self.init(for: Schema(types), migrationPlan: migrationPlan, configurations: configurations) }

    public static func == (a: ModelContainer, b: ModelContainer) -> Bool { a === b }
    public func deleteAllData() { store.models = [:] }
    public func erase() throws { store.models = [:] }

    nonisolated(unsafe) private static var made: [[ObjectIdentifier]: ModelContainer] = [:]
    /// What `.modelContainer(for:)` gives. It runs with every render, so the container has to be found again.
    static func shared(
        _ types: [any PersistentModel.Type], _ autosaves: Bool, _ onSetup: (Result<ModelContainer, any Error>) -> Void
    ) -> ModelContainer {
        let key = types.map { ObjectIdentifier($0) }
        if let known = made[key] { return known }
        let new = try! ModelContainer(for: Schema(types), configurations: [])
        new.main.autosaveEnabled = autosaves
        made[key] = new
        onSetup(.success(new))
        return new
    }
}

public struct ModelConfiguration: Hashable, Sendable {
    public struct GroupContainer: Hashable, Sendable {
        let name: String
        public static let automatic = Self(name: "automatic"), none = Self(name: "none")
        public static func identifier(_ name: String) -> Self { .init(name: name) }
    }
    public struct CloudKitDatabase: Hashable, Sendable {
        let name: String
        public static let automatic = Self(name: "automatic"), none = Self(name: "none")
        public static func `private`(_ name: String) -> Self { .init(name: name) }
    }
    public var name: String, isStoredInMemoryOnly: Bool, allowsSave: Bool, url: URL
    public init(
        _ name: String? = nil, schema: Schema? = nil, isStoredInMemoryOnly: Bool = false, allowsSave: Bool = true,
        groupContainer: GroupContainer = .automatic, cloudKitDatabase: CloudKitDatabase = .automatic
    ) {
        self.name = name ?? "default"
        (self.isStoredInMemoryOnly, self.allowsSave) = (isStoredInMemoryOnly, allowsSave)
        url =
            isStoredInMemoryOnly
            ? URL(fileURLWithPath: "/dev/null")
            : .applicationSupportDirectory.appendingPathComponent(self.name + ".store")
    }
    public init(
        _ name: String? = nil, schema: Schema? = nil, url: URL, allowsSave: Bool = true,
        cloudKitDatabase: CloudKitDatabase = .automatic
    ) {
        self.init(name, schema: schema, isStoredInMemoryOnly: false, allowsSave: allowsSave)
        self.url = url
    }
    @_disfavoredOverload public init(for types: any PersistentModel.Type..., isStoredInMemoryOnly: Bool = false) {
        self.init(isStoredInMemoryOnly: isStoredInMemoryOnly)
    }
}

public final class Schema: @unchecked Sendable {
    public struct Version: Hashable, Comparable, Sendable {
        public let major: Int, minor: Int, patch: Int
        public init(_ major: Int, _ minor: Int, _ patch: Int) {
            (self.major, self.minor, self.patch) = (major, minor, patch)
        }
        public static func < (a: Self, b: Self) -> Bool {
            (a.major, a.minor, a.patch) < (b.major, b.minor, b.patch)
        }
    }
    public enum Relationship { public enum DeleteRule: Sendable { case noAction, nullify, cascade, deny } }
    let types: [any PersistentModel.Type]
    public let version: Version
    public init(_ types: [any PersistentModel.Type], version: Version = Version(1, 0, 0)) {
        (self.types, self.version) = (types, version)
    }
    public convenience init(_ types: any PersistentModel.Type..., version: Version = Version(1, 0, 0)) {
        self.init(types, version: version)
    }
    public convenience init(versionedSchema: any VersionedSchema.Type) {
        self.init(versionedSchema.models, version: versionedSchema.versionIdentifier)
    }
}
public protocol VersionedSchema {
    static var models: [any PersistentModel.Type] { get }
    static var versionIdentifier: Schema.Version { get }
}
/// Never runs, because a page starts without old data.
public protocol SchemaMigrationPlan {
    static var schemas: [any VersionedSchema.Type] { get }
    static var stages: [MigrationStage] { get }
}
public enum MigrationStage {
    case lightweight(fromVersion: any VersionedSchema.Type, toVersion: any VersionedSchema.Type)
    case custom(
        fromVersion: any VersionedSchema.Type, toVersion: any VersionedSchema.Type,
        willMigrate: ((ModelContext) throws -> Void)?, didMigrate: ((ModelContext) throws -> Void)?)
}

public protocol ModelExecutor: AnyObject, Sendable { var modelContext: ModelContext { get } }
public final class DefaultSerialModelExecutor: ModelExecutor, @unchecked Sendable {
    public let modelContext: ModelContext
    public init(modelContext: ModelContext) { self.modelContext = modelContext }
}
/// An actor marked `@ModelActor`. The compiler adds what it has to have.
public protocol ModelActor: Actor {
    nonisolated var modelContainer: ModelContainer { get }
    nonisolated var modelExecutor: any ModelExecutor { get }
}
extension ModelActor {
    public var modelContext: ModelContext { modelExecutor.modelContext }
    public subscript<T: PersistentModel>(id: PersistentIdentifier, as type: T.Type) -> T? {
        modelContext.registeredModel(for: id)
    }
}
