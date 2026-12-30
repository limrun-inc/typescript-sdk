open class CLPlacemark: NSObject, @unchecked Sendable {
    public let location: CLLocation?
    public var name: String?, thoroughfare: String?, subThoroughfare: String?, locality: String?,
        subLocality: String?, administrativeArea: String?, postalCode: String?, isoCountryCode: String?,
        country: String?
    init(location: CLLocation?) { self.location = location }
}

/// Finds nothing, as on a phone without a network: names of places need a service.
public final class CLGeocoder: NSObject, @unchecked Sendable {
    public typealias CompletionHandler = ([CLPlacemark]?, (any Error)?) -> Void
    public var isGeocoding: Bool { false }
    public func geocodeAddressString(_ address: String) async throws -> [CLPlacemark] { throw CLError(.network) }
    public func reverseGeocodeLocation(_ location: CLLocation) async throws -> [CLPlacemark] { throw CLError(.network) }
    public func geocodeAddressString(_ address: String, completionHandler: @escaping CompletionHandler) {
        _later(0) { completionHandler(nil, CLError(.network)) }
    }
    public func reverseGeocodeLocation(_ location: CLLocation, completionHandler: @escaping CompletionHandler) {
        _later(0) { completionHandler(nil, CLError(.network)) }
    }
    public func cancelGeocode() {}
}
