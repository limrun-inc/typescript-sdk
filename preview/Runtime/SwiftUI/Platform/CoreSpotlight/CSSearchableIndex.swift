public let CSSearchableItemActionType = "com.apple.corespotlightitem"
public let CSSearchableItemActivityIdentifier = "kCSSearchableItemActivityIdentifier"
public let CSQueryContinuationActionType = "com.apple.corespotlightquery"
public let CSSearchQueryString = "kCSSearchQueryString"

public final class CSSearchableItemAttributeSet: NSObject, @unchecked Sendable {
    public let contentType: String
    public var title: String?, displayName: String?, contentDescription: String?, textContent: String?,
        identifier: String?, relatedUniqueIdentifier: String?, domainIdentifier: String?, keywords: [String]?,
        thumbnailData: Data?, thumbnailURL: URL?, contentURL: URL?, path: String?, authorNames: [String]?,
        contentCreationDate: Date?, contentModificationDate: Date?, lastUsedDate: Date?, startDate: Date?,
        endDate: Date?, dueDate: Date?, latitude: NSNumber?, longitude: NSNumber?, rating: NSNumber?,
        phoneNumbers: [String]?, emailAddresses: [String]?
    public init(contentType: UTType) { self.contentType = contentType.identifier }
    public init(itemContentType: String) { contentType = itemContentType }
}
public final class CSSearchableItem: NSObject, @unchecked Sendable {
    public var uniqueIdentifier: String, domainIdentifier: String?, expirationDate: Date!,
        attributeSet: CSSearchableItemAttributeSet
    public init(uniqueIdentifier: String?, domainIdentifier: String?, attributeSet: CSSearchableItemAttributeSet) {
        self.uniqueIdentifier = uniqueIdentifier ?? UUID().uuidString
        (self.domainIdentifier, self.attributeSet) = (domainIdentifier, attributeSet)
    }
}
/// Behaves as on a device without search: a page has no list of apps to search from.
public final class CSSearchableIndex: NSObject, @unchecked Sendable {
    private static let shared = CSSearchableIndex(name: "")
    public static func `default`() -> CSSearchableIndex { shared }
    public static func isIndexingAvailable() -> Bool { false }
    public weak var indexDelegate: (any CSSearchableIndexDelegate)?
    public init(name: String) {}

    public typealias Done = (@Sendable ((any Error)?) -> Void)?
    private func refuse(_ f: Done) { if let f { _later(0) { f(CSIndexError(.indexingUnsupported)) } } }
    public func indexSearchableItems(_ items: [CSSearchableItem]) async throws {
        throw CSIndexError(.indexingUnsupported)
    }
    public func deleteSearchableItems(withIdentifiers ids: [String]) async throws {
        throw CSIndexError(.indexingUnsupported)
    }
    public func deleteSearchableItems(withDomainIdentifiers ids: [String]) async throws {
        throw CSIndexError(.indexingUnsupported)
    }
    public func deleteAllSearchableItems() async throws { throw CSIndexError(.indexingUnsupported) }
    @_disfavoredOverload public func indexSearchableItems(_ items: [CSSearchableItem], completionHandler: Done = nil) {
        refuse(completionHandler)
    }
    @_disfavoredOverload public func deleteSearchableItems(
        withIdentifiers ids: [String], completionHandler: Done = nil
    ) { refuse(completionHandler) }
    @_disfavoredOverload public func deleteSearchableItems(
        withDomainIdentifiers ids: [String], completionHandler: Done = nil
    ) { refuse(completionHandler) }
    @_disfavoredOverload public func deleteAllSearchableItems(completionHandler: Done = nil) {
        refuse(completionHandler)
    }
}
public protocol CSSearchableIndexDelegate: NSObjectProtocol {
    func searchableIndex(
        _ index: CSSearchableIndex, reindexAllSearchableItemsWithAcknowledgementHandler done: @escaping () -> Void)
    func searchableIndex(
        _ index: CSSearchableIndex, reindexSearchableItemsWithIdentifiers ids: [String],
        acknowledgementHandler done: @escaping () -> Void)
}
public struct CSIndexError: Error, Hashable, Sendable {
    public enum Code: Int, Sendable {
        case unknownError = -1, indexUnavailableError = -1000, invalidItemError = -1001, invalidClientStateError =
            -1002,
            remoteConnectionError = -1003, quotaExceeded = -1004, indexingUnsupported = -1005
    }
    public let code: Code
    public init(_ code: Code) { self.code = code }
}
