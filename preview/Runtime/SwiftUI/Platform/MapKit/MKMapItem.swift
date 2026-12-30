@MainActor @preconcurrency public protocol MKAnnotation: _MapNames {
    var coordinate: CLLocationCoordinate2D { get }
    var title: String? { get }
    var subtitle: String? { get }
}
extension MKAnnotation {
    public var title: String? { nil }
    public var subtitle: String? { nil }
}
/// Objective-C protocols may leave out names, so apps unwrap them twice, as in `annotation.title!!`.
@MainActor @preconcurrency public protocol _MapNames: AnyObject {}
extension _MapNames {
    @_disfavoredOverload public var title: String?? { .some((self as? any MKAnnotation)?.title as String?) }
    @_disfavoredOverload public var subtitle: String?? { .some((self as? any MKAnnotation)?.subtitle as String?) }
}
@MainActor open class MKPointAnnotation: NSObject, MKAnnotation {
    open var coordinate = CLLocationCoordinate2D()
    open var title: String?, subtitle: String?
    public override init() { super.init() }
    public init(coordinate: CLLocationCoordinate2D, title: String? = nil, subtitle: String? = nil) {
        super.init()
        (self.coordinate, self.title, self.subtitle) = (coordinate, title, subtitle)
    }
}

public final class MKPlacemark: CLPlacemark, @unchecked Sendable {
    public let coordinate: CLLocationCoordinate2D
    public init(coordinate: CLLocationCoordinate2D) {
        self.coordinate = coordinate
        super.init(location: CLLocation(latitude: coordinate.latitude, longitude: coordinate.longitude))
    }
}
public final class MKMapItem: NSObject, @unchecked Sendable {
    public let placemark: MKPlacemark
    public var name: String?, phoneNumber: String?, url: URL?
    public init(placemark: MKPlacemark) { self.placemark = placemark }
    public convenience init(location: CLLocation, address: MKAddress?) {
        self.init(placemark: MKPlacemark(coordinate: location.coordinate))
        self.address = address
    }
    public var location: CLLocation {
        CLLocation(latitude: placemark.coordinate.latitude, longitude: placemark.coordinate.longitude)
    }
    public private(set) var address: MKAddress?
    public var addressRepresentations: MKAddressRepresentations? { nil }

    /// Opens the maps of the web in a new tab.
    @discardableResult public func openInMaps(launchOptions: [String: Any]? = nil) -> Bool {
        let place = placemark.coordinate
        var address = URLComponents(string: "https://maps.apple.com/")!
        address.queryItems = [
            URLQueryItem(name: "ll", value: "\(place.latitude),\(place.longitude)"),
            URLQueryItem(name: "q", value: name ?? "\(place.latitude),\(place.longitude)"),
        ]
        let ways = [
            MKLaunchOptionsDirectionsModeDefault: "d", MKLaunchOptionsDirectionsModeDriving: "d",
            MKLaunchOptionsDirectionsModeWalking: "w", MKLaunchOptionsDirectionsModeTransit: "r",
        ]
        if let way = launchOptions?[MKLaunchOptionsDirectionsModeKey] as? String {
            address.queryItems = [
                URLQueryItem(name: "daddr", value: "\(place.latitude),\(place.longitude)"),
                URLQueryItem(name: "dirflg", value: ways[way]),
            ]
        }
        guard let url = address.url else { return false }
        MainActor.assumeIsolated { UIApplication.shared.open(url) }
        return true
    }
}
public final class MKAddress: NSObject, @unchecked Sendable {
    public let fullAddress: String, shortAddress: String?
    public init?(fullAddress: String, shortAddress: String?) {
        guard !fullAddress.isEmpty else { return nil }
        (self.fullAddress, self.shortAddress) = (fullAddress, shortAddress)
    }
}
public let MKLaunchOptionsDirectionsModeKey = "MKLaunchOptionsDirectionsMode"
public let MKLaunchOptionsDirectionsModeDefault = "MKLaunchOptionsDirectionsModeDefault"
public let MKLaunchOptionsDirectionsModeDriving = "MKLaunchOptionsDirectionsModeDriving"
public let MKLaunchOptionsDirectionsModeWalking = "MKLaunchOptionsDirectionsModeWalking"
public let MKLaunchOptionsDirectionsModeTransit = "MKLaunchOptionsDirectionsModeTransit"
public let MKLaunchOptionsMapTypeKey = "MKLaunchOptionsMapType"
public let MKLaunchOptionsMapCenterKey = "MKLaunchOptionsMapCenter"
public let MKLaunchOptionsMapSpanKey = "MKLaunchOptionsMapSpan"
