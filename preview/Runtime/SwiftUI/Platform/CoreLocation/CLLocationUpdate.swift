/// One thing that is known about where the phone is. Here it is that nobody may know.
public struct CLLocationUpdate: Sendable {
    public enum LiveConfiguration: Int, Sendable {
        case `default`, automotiveNavigation, otherNavigation, fitness, airborne
    }
    public var location: CLLocation? { nil }
    public var isStationary: Bool { false }
    public var stationary: Bool { false }
    public let authorizationDenied = true, authorizationDeniedGlobally = false, authorizationRestricted = false,
        authorizationRequestInProgress = false, insufficientlyInUse = false, locationUnavailable = false,
        accuracyLimited = false, serviceSessionRequired = false

    public struct Updates: AsyncSequence, Sendable {
        public struct AsyncIterator: AsyncIteratorProtocol {
            private var isFirst = true
            init() {}
            /// After the refusal nothing changes any more, so the next one never comes.
            public mutating func next() async throws -> CLLocationUpdate? {
                if !isFirst { try await Task.sleep(for: .seconds(1_000_000)) }
                isFirst = false
                return CLLocationUpdate()
            }
        }
        public func makeAsyncIterator() -> AsyncIterator { AsyncIterator() }
    }
    public static func liveUpdates(_ configuration: LiveConfiguration = .default) -> Updates { Updates() }
}
public final class CLServiceSession: NSObject, @unchecked Sendable {
    public enum AuthorizationRequirement: Int, Sendable { case none, whenInUse, always }
    public init(authorization: AuthorizationRequirement, fullAccuracyPurposeKey: String? = nil) {
        if authorization != .none { CLLocationManager().requestWhenInUseAuthorization() }
    }
    public func invalidate() {}
}
