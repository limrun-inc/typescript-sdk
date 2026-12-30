public final class CKRecord: NSObject, @unchecked Sendable {
    public typealias RecordType = String
    public typealias FieldKey = String
    public final class ID: NSObject, @unchecked Sendable {
        public let recordName: String, zoneID: CKRecordZone.ID
        public init(recordName: String = UUID().uuidString, zoneID: CKRecordZone.ID = .default) {
            (self.recordName, self.zoneID) = (recordName, zoneID)
        }
        public override func isEqual(_ object: Any?) -> Bool {
            (object as? ID).map { $0.recordName == recordName && $0.zoneID == zoneID } ?? false
        }
        public override var hash: Int { recordName.hashValue }
    }
    public enum ReferenceAction: UInt, Sendable { case none, deleteSelf }
    public final class Reference: NSObject, @unchecked Sendable {
        public let recordID: ID, action: ReferenceAction
        public init(recordID: ID, action: ReferenceAction) { (self.recordID, self.action) = (recordID, action) }
        public convenience init(record: CKRecord, action: ReferenceAction) {
            self.init(recordID: record.recordID, action: action)
        }
        public override func isEqual(_ object: Any?) -> Bool { (object as? Reference)?.recordID == recordID }
        public override var hash: Int { recordID.hash }
    }

    public let recordType: RecordType, recordID: ID
    // A record gets these when it was saved, and nothing is saved here.
    public let creationDate: Date? = nil, modificationDate: Date? = nil, creatorUserRecordID: ID? = nil,
        lastModifiedUserRecordID: ID? = nil, recordChangeTag: String? = nil
    public var parent: Reference?
    private var values: [FieldKey: any CKRecordValueProtocol] = [:], changed = Set<FieldKey>()
    public init(recordType: RecordType, recordID: ID = ID()) {
        (self.recordType, self.recordID) = (recordType, recordID)
    }
    public subscript(key: FieldKey) -> (any CKRecordValueProtocol)? {
        get { values[key] }
        set {
            values[key] = newValue
            changed.insert(key)
        }
    }
    public subscript<T: CKRecordValueProtocol>(key: FieldKey) -> T? {
        get { values[key] as? T }
        set { self[key] = newValue as (any CKRecordValueProtocol)? }
    }
    public func object(forKey key: FieldKey) -> (any CKRecordValueProtocol)? { values[key] }
    public func setObject(_ value: (any CKRecordValueProtocol)?, forKey key: FieldKey) { self[key] = value }
    public func setValue(_ value: Any?, forKey key: String) { self[key] = value as? any CKRecordValueProtocol }
    public func value(forKey key: String) -> Any? { values[key] }
    public func allKeys() -> [FieldKey] { Array(values.keys) }
    public func changedKeys() -> [FieldKey] { Array(changed) }
    public var encryptedValues: CKRecord { self }
}
/// What a field of a record can hold.
public protocol CKRecordValueProtocol {}
public typealias CKRecordValue = CKRecordValueProtocol
extension String: CKRecordValueProtocol {}
extension Int: CKRecordValueProtocol {}
extension Int64: CKRecordValueProtocol {}
extension Double: CKRecordValueProtocol {}
extension Float: CKRecordValueProtocol {}
extension Bool: CKRecordValueProtocol {}
extension Date: CKRecordValueProtocol {}
extension Data: CKRecordValueProtocol {}
extension Array: CKRecordValueProtocol where Element: CKRecordValueProtocol {}
extension NSString: CKRecordValueProtocol {}
extension NSNumber: CKRecordValueProtocol {}
extension NSDate: CKRecordValueProtocol {}
extension NSData: CKRecordValueProtocol {}
extension NSArray: CKRecordValueProtocol {}
extension CLLocation: CKRecordValueProtocol {}
extension CKRecord.Reference: CKRecordValueProtocol {}
public final class CKAsset: NSObject, CKRecordValueProtocol, @unchecked Sendable {
    public let fileURL: URL?
    public init(fileURL: URL) { self.fileURL = fileURL }
}

public final class CKRecordZone: NSObject, @unchecked Sendable {
    public final class ID: NSObject, @unchecked Sendable {
        public static let `default` = ID(zoneName: defaultZoneName)
        public static let defaultZoneName = "_defaultZone"
        public let zoneName: String, ownerName: String
        public init(zoneName: String = defaultZoneName, ownerName: String = CKCurrentUserDefaultName) {
            (self.zoneName, self.ownerName) = (zoneName, ownerName)
        }
        public override func isEqual(_ object: Any?) -> Bool {
            (object as? ID).map { $0.zoneName == zoneName && $0.ownerName == ownerName } ?? false
        }
        public override var hash: Int { zoneName.hashValue }
    }
    public let zoneID: ID
    public init(zoneID: ID) { self.zoneID = zoneID }
    public convenience init(zoneName: String) { self.init(zoneID: ID(zoneName: zoneName)) }
    public static func `default`() -> CKRecordZone { CKRecordZone(zoneID: .default) }
}
public let CKCurrentUserDefaultName = "__defaultOwner__"
