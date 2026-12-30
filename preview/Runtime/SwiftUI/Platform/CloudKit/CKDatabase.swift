public final class CKDatabase: NSObject, @unchecked Sendable {
    public enum Scope: Int, Sendable { case `public` = 1, `private`, shared }
    public let databaseScope: Scope
    init(_ scope: Scope) { databaseScope = scope }

    public typealias Found = [(CKRecord.ID, Result<CKRecord, any Error>)]
    public func record(for id: CKRecord.ID) async throws -> CKRecord { throw CKError(.notAuthenticated) }
    public func records(for ids: [CKRecord.ID], desiredKeys: [CKRecord.FieldKey]? = nil) async throws
        -> [CKRecord.ID: Result<CKRecord, any Error>]
    { throw CKError(.notAuthenticated) }
    public func records(
        matching query: CKQuery, inZoneWith zoneID: CKRecordZone.ID? = nil, desiredKeys: [CKRecord.FieldKey]? = nil,
        resultsLimit: Int = CKQueryOperation.maximumResults
    ) async throws -> (matchResults: Found, queryCursor: CKQueryOperation.Cursor?) { throw CKError(.notAuthenticated) }
    public func records(
        continuingMatchFrom cursor: CKQueryOperation.Cursor, desiredKeys: [CKRecord.FieldKey]? = nil,
        resultsLimit: Int = CKQueryOperation.maximumResults
    ) async throws -> (matchResults: Found, queryCursor: CKQueryOperation.Cursor?) { throw CKError(.notAuthenticated) }
    @discardableResult public func save(_ record: CKRecord) async throws -> CKRecord {
        throw CKError(.notAuthenticated)
    }
    @discardableResult public func save(_ zone: CKRecordZone) async throws -> CKRecordZone {
        throw CKError(.notAuthenticated)
    }
    @discardableResult public func save(_ subscription: CKSubscription) async throws -> CKSubscription {
        throw CKError(.notAuthenticated)
    }
    @discardableResult public func deleteRecord(withID id: CKRecord.ID) async throws -> CKRecord.ID {
        throw CKError(.notAuthenticated)
    }
    @discardableResult public func modifyRecords(
        saving: [CKRecord], deleting: [CKRecord.ID],
        savePolicy: CKModifyRecordsOperation.RecordSavePolicy = .ifServerRecordUnchanged, atomically: Bool = true
    ) async throws -> (
        saveResults: [CKRecord.ID: Result<CKRecord, any Error>], deleteResults: [CKRecord.ID: Result<Void, any Error>]
    ) { throw CKError(.notAuthenticated) }
    public func allRecordZones() async throws -> [CKRecordZone] { throw CKError(.notAuthenticated) }
    public func allSubscriptions() async throws -> [CKSubscription] { throw CKError(.notAuthenticated) }

    public func fetch(withRecordID id: CKRecord.ID, completionHandler f: @escaping (CKRecord?, (any Error)?) -> Void) {
        refuse(f)
    }
    public func perform(
        _ query: CKQuery, inZoneWith zoneID: CKRecordZone.ID?,
        completionHandler f: @escaping ([CKRecord]?, (any Error)?) -> Void
    ) { refuse(f) }
    public func save(_ record: CKRecord, completionHandler f: @escaping (CKRecord?, (any Error)?) -> Void) { refuse(f) }
    public func save(_ sub: CKSubscription, completionHandler f: @escaping (CKSubscription?, (any Error)?) -> Void) {
        refuse(f)
    }
    public func delete(
        withRecordID id: CKRecord.ID, completionHandler f: @escaping (CKRecord.ID?, (any Error)?) -> Void
    ) { refuse(f) }
    public func fetchAllSubscriptions(completionHandler f: @escaping ([CKSubscription]?, (any Error)?) -> Void) {
        refuse(f)
    }
    public func add(_ operation: CKOperation) { operation.refuse() }
    private func refuse<T>(_ f: @escaping (T?, (any Error)?) -> Void) {
        _later(0) { f(nil, CKError(.notAuthenticated)) }
    }
}

public final class CKQuery: NSObject, @unchecked Sendable {
    public let recordType: CKRecord.RecordType, predicate: NSPredicate
    public var sortDescriptors: [NSSortDescriptor]?
    public init(recordType: CKRecord.RecordType, predicate: NSPredicate) {
        (self.recordType, self.predicate) = (recordType, predicate)
    }
}

/// Ends with an error as soon as it is given to a database.
open class CKOperation: Operation, @unchecked Sendable {
    public final class Configuration: NSObject, @unchecked Sendable {
        public var timeoutIntervalForRequest = 60.0, timeoutIntervalForResource = 604800.0, allowsCellularAccess = true
        public var qualityOfService = QualityOfService.default
    }
    public var configuration: Configuration! = Configuration()
    /// Tells the app's blocks why there is nothing.
    func fail(_ error: CKError) {}
    final func refuse() { _later(0) { [self] in fail(CKError(.notAuthenticated)) } }
}
open class CKDatabaseOperation: CKOperation, @unchecked Sendable { public var database: CKDatabase? }
public final class CKQueryOperation: CKDatabaseOperation, @unchecked Sendable {
    public final class Cursor: NSObject, @unchecked Sendable { override init() {} }
    public static let maximumResults = 0
    public var query: CKQuery?, cursor: Cursor?, zoneID: CKRecordZone.ID?, resultsLimit = maximumResults,
        desiredKeys: [CKRecord.FieldKey]?
    public var recordFetchedBlock: ((CKRecord) -> Void)?, queryCompletionBlock: ((Cursor?, (any Error)?) -> Void)?
    public var recordMatchedBlock: ((CKRecord.ID, Result<CKRecord, any Error>) -> Void)?,
        queryResultBlock: ((Result<Cursor?, any Error>) -> Void)?
    public init(query: CKQuery) { self.query = query }
    public init(cursor: Cursor) { self.cursor = cursor }
    public override init() {}
    override func fail(_ error: CKError) {
        queryCompletionBlock?(nil, error)
        queryResultBlock?(.failure(error))
    }
}
public final class CKModifyRecordsOperation: CKDatabaseOperation, @unchecked Sendable {
    public enum RecordSavePolicy: Int, Sendable { case ifServerRecordUnchanged, changedKeys, allKeys }
    public var recordsToSave: [CKRecord]?, recordIDsToDelete: [CKRecord.ID]?,
        savePolicy = RecordSavePolicy.ifServerRecordUnchanged, isAtomic = true
    public var modifyRecordsCompletionBlock: (([CKRecord]?, [CKRecord.ID]?, (any Error)?) -> Void)?,
        modifyRecordsResultBlock: ((Result<Void, any Error>) -> Void)?
    public init(recordsToSave: [CKRecord]? = nil, recordIDsToDelete: [CKRecord.ID]? = nil) {
        (self.recordsToSave, self.recordIDsToDelete) = (recordsToSave, recordIDsToDelete)
    }
    override func fail(_ error: CKError) {
        modifyRecordsCompletionBlock?(nil, nil, error)
        modifyRecordsResultBlock?(.failure(error))
    }
}
public final class CKModifySubscriptionsOperation: CKDatabaseOperation, @unchecked Sendable {
    public typealias ID = CKSubscription.ID
    public var modifySubscriptionsCompletionBlock: (([CKSubscription]?, [ID]?, (any Error)?) -> Void)?,
        modifySubscriptionsResultBlock: ((Result<Void, any Error>) -> Void)?
    public init(subscriptionsToSave: [CKSubscription]? = nil, subscriptionIDsToDelete: [ID]? = nil) {}
    override func fail(_ error: CKError) {
        modifySubscriptionsCompletionBlock?(nil, nil, error)
        modifySubscriptionsResultBlock?(.failure(error))
    }
}

open class CKSubscription: NSObject, @unchecked Sendable {
    public typealias ID = String
    public final class NotificationInfo: NSObject, @unchecked Sendable {
        public var alertBody: String?, title: String?, subtitle: String?, soundName: String?, category: String?,
            titleLocalizationKey: String?, titleLocalizationArgs: [CKRecord.FieldKey]?, alertLocalizationKey: String?,
            alertLocalizationArgs: [CKRecord.FieldKey]?, desiredKeys: [CKRecord.FieldKey]?
        public var shouldBadge = false, shouldSendContentAvailable = false, shouldSendMutableContent = false
    }
    public let subscriptionID: ID
    public var notificationInfo: NotificationInfo?
    init(_ id: ID) { subscriptionID = id }
}
public final class CKQuerySubscription: CKSubscription, @unchecked Sendable {
    public struct Options: OptionSet, Sendable {
        public let rawValue: UInt
        public init(rawValue: UInt) { self.rawValue = rawValue }
        public static let firesOnRecordCreation = Self(rawValue: 1), firesOnRecordUpdate = Self(rawValue: 2),
            firesOnRecordDeletion = Self(rawValue: 4), firesOnce = Self(rawValue: 8)
    }
    public let recordType: CKRecord.RecordType?, predicate: NSPredicate, querySubscriptionOptions: Options
    public init(
        recordType: CKRecord.RecordType, predicate: NSPredicate, subscriptionID: ID = UUID().uuidString,
        options: Options = []
    ) {
        (self.recordType, self.predicate, querySubscriptionOptions) = (recordType, predicate, options)
        super.init(subscriptionID)
    }
}
open class CKNotification: NSObject, @unchecked Sendable {
    /// Nobody sends any.
    public init?(fromRemoteNotificationDictionary info: [AnyHashable: Any]) { return nil }
    public let subscriptionID: CKSubscription.ID? = nil, containerIdentifier: String? = nil
}
