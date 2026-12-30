/// Behaves as on a phone that is not signed in to iCloud: whoever asks for records is turned down.
public final class CKContainer: NSObject, @unchecked Sendable {
    public let containerIdentifier: String?
    public init(identifier: String) { containerIdentifier = identifier }
    private override init() { containerIdentifier = Bundle.main.bundleIdentifier.map { "iCloud." + $0 } }
    private static let main = CKContainer()
    public static func `default`() -> CKContainer { main }

    public let publicCloudDatabase = CKDatabase(.public), privateCloudDatabase = CKDatabase(.private),
        sharedCloudDatabase = CKDatabase(.shared)
    public func database(with scope: CKDatabase.Scope) -> CKDatabase {
        switch scope {
        case .public: publicCloudDatabase
        case .private: privateCloudDatabase
        case .shared: sharedCloudDatabase
        }
    }
    public func accountStatus() async throws -> CKAccountStatus { .noAccount }
    public func accountStatus(completionHandler f: @escaping @Sendable (CKAccountStatus, (any Error)?) -> Void) {
        _later(0) { f(.noAccount, nil) }
    }
    public func userRecordID() async throws -> CKRecord.ID { throw CKError(.notAuthenticated) }
    public func fetchUserRecordID(completionHandler f: @escaping @Sendable (CKRecord.ID?, (any Error)?) -> Void) {
        _later(0) { f(nil, CKError(.notAuthenticated)) }
    }
    public func add(_ operation: CKOperation) { operation.refuse() }
}
public enum CKAccountStatus: Int, Sendable {
    case couldNotDetermine, available, restricted, noAccount, temporarilyUnavailable
}
extension NSNotification.Name {
    public static let CKAccountChanged = Self("CKAccountChanged")
}

public struct CKError: Error, Hashable, Sendable, LocalizedError, CustomNSError {
    public enum Code: Int, Sendable {
        case internalError = 1, partialFailure, networkUnavailable, networkFailure, badContainer, serviceUnavailable,
            requestRateLimited, missingEntitlement, notAuthenticated, permissionFailure, unknownItem, invalidArguments,
            resultsTruncated, serverRecordChanged, serverRejectedRequest, assetFileNotFound, assetFileModified,
            incompatibleVersion, constraintViolation, operationCancelled, changeTokenExpired, batchRequestFailed,
            zoneBusy, badDatabase, quotaExceeded, zoneNotFound, limitExceeded, userDeletedZone, tooManyParticipants,
            alreadyShared, referenceViolation, managedAccountRestricted, participantMayNeedVerification,
            serverResponseLost, assetNotAvailable, accountTemporarilyUnavailable
    }
    public static let internalError = Code.internalError, partialFailure = Code.partialFailure,
        networkUnavailable = Code.networkUnavailable, networkFailure = Code.networkFailure,
        notAuthenticated = Code.notAuthenticated, permissionFailure = Code.permissionFailure,
        unknownItem = Code.unknownItem, serverRecordChanged = Code.serverRecordChanged,
        serverRejectedRequest = Code.serverRejectedRequest, quotaExceeded = Code.quotaExceeded,
        zoneNotFound = Code.zoneNotFound, limitExceeded = Code.limitExceeded,
        serviceUnavailable = Code.serviceUnavailable, requestRateLimited = Code.requestRateLimited,
        zoneBusy = Code.zoneBusy, operationCancelled = Code.operationCancelled,
        changeTokenExpired = Code.changeTokenExpired
    public let code: Code
    public init(_ code: Code) { self.code = code }
    public static var errorDomain: String { CKErrorDomain }
    public var errorCode: Int { code.rawValue }
    public var errorDescription: String? { "This request requires an authenticated account" }
    public var partialErrorsByItemID: [AnyHashable: any Error]? { nil }
    public var retryAfterSeconds: Double? { nil }
    public var serverRecord: CKRecord? { nil }
    public var clientRecord: CKRecord? { nil }
    public var ancestorRecord: CKRecord? { nil }
}
public let CKErrorDomain = "CKErrorDomain"
