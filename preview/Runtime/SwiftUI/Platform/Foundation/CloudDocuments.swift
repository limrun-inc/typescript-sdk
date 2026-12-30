/// Behaves as on a device without an iCloud account.
extension FileManager {
    public var ubiquityIdentityToken: (any NSObjectProtocol)? { nil }
    public func url(forUbiquityContainerIdentifier identifier: String?) -> URL? { nil }
    public func isUbiquitousItem(at url: URL) -> Bool { false }
    public func startDownloadingUbiquitousItem(at url: URL) throws { throw CocoaError(.ubiquitousFileUnavailable) }
}
