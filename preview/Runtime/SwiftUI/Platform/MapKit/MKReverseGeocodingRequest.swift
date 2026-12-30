/// Finds nothing, as on a phone without a network: names of places need a service.
public final class MKReverseGeocodingRequest: NSObject, @unchecked Sendable {
    public let location: CLLocation, isLoading = false
    public var preferredLocale: Locale?
    public private(set) var isCancelled = false
    public init?(location: CLLocation) {
        guard CLLocationCoordinate2DIsValid(location.coordinate) else { return nil }
        self.location = location
    }
    public var mapItems: [MKMapItem] { get async throws { throw MKError(.serverFailure) } }
    public func getMapItems(completionHandler f: @escaping ([MKMapItem]?, (any Error)?) -> Void) {
        _later(0) { f(nil, MKError(.serverFailure)) }
    }
    public func cancel() { isCancelled = true }
}
public final class MKGeocodingRequest: NSObject, @unchecked Sendable {
    public let addressString: String, isLoading = false
    public var region: MKCoordinateRegion?, preferredLocale: Locale?
    public private(set) var isCancelled = false
    public init?(addressString: String) {
        guard !addressString.isEmpty else { return nil }
        self.addressString = addressString
    }
    public var mapItems: [MKMapItem] { get async throws { throw MKError(.placemarkNotFound) } }
    public func getMapItems(completionHandler f: @escaping ([MKMapItem]?, (any Error)?) -> Void) {
        _later(0) { f(nil, MKError(.placemarkNotFound)) }
    }
    public func cancel() { isCancelled = true }
}
/// The parts of an address, which only a service knows.
public final class MKAddressRepresentations: NSObject, @unchecked Sendable {
    public enum ContextStyle: Int, Sendable { case automatic, short, full }
    public let cityName: String? = nil, cityWithContext: String? = nil, regionName: String? = nil
    public func cityWithContext(_ style: ContextStyle) -> String? { nil }
    public func fullAddress(includingRegion: Bool, singleLine: Bool) -> String? { nil }
}
public final class MKAddressFilter: NSObject, @unchecked Sendable {
    public struct Options: OptionSet, Sendable {
        public let rawValue: UInt
        public init(rawValue: UInt) { self.rawValue = rawValue }
        public static let country = Self(rawValue: 1), administrativeArea = Self(rawValue: 2),
            subAdministrativeArea = Self(rawValue: 4), locality = Self(rawValue: 8), subLocality = Self(rawValue: 16),
            postalCode = Self(rawValue: 32)
    }
    private let included: Options
    public static let includingAll = MKAddressFilter(including: Options(rawValue: 63))
    public static let excludingAll = MKAddressFilter(including: [])
    public init(including options: Options) { included = options }
    public init(excluding options: Options) { included = Options(rawValue: 63).subtracting(options) }
    public func includes(_ options: Options) -> Bool { included.isSuperset(of: options) }
    public func excludes(_ options: Options) -> Bool { !includes(options) }
}
