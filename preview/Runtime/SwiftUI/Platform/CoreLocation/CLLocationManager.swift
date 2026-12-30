public enum CLAuthorizationStatus: Int32, Sendable {
    case notDetermined, restricted, denied, authorizedAlways, authorizedWhenInUse
}
public enum CLAccuracyAuthorization: Int, Sendable { case fullAccuracy, reducedAccuracy }
public enum CLActivityType: Int, Sendable { case other = 1, automotiveNavigation, fitness, otherNavigation, airborne }

public protocol CLLocationManagerDelegate: AnyObject {
    func locationManagerDidChangeAuthorization(_ manager: CLLocationManager)
    func locationManager(_ manager: CLLocationManager, didChangeAuthorization status: CLAuthorizationStatus)
    func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation])
    func locationManager(_ manager: CLLocationManager, didUpdateHeading newHeading: CLHeading)
    func locationManager(_ manager: CLLocationManager, didFailWithError error: any Error)
}
extension CLLocationManagerDelegate {
    public func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {}
    public func locationManager(_ manager: CLLocationManager, didChangeAuthorization status: CLAuthorizationStatus) {}
    public func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {}
    public func locationManager(_ manager: CLLocationManager, didUpdateHeading newHeading: CLHeading) {}
    public func locationManager(_ manager: CLLocationManager, didFailWithError error: any Error) {}
}

/// Behaves as on a phone whose owner does not share their location: whoever asks is turned down.
open class CLLocationManager: NSObject, @unchecked Sendable {
    nonisolated(unsafe) private static var hasAsked = false

    /// It hears at once where things stand.
    public weak var delegate: (any CLLocationManagerDelegate)? { didSet { if delegate != nil { tellStatus() } } }
    public var desiredAccuracy = kCLLocationAccuracyBest, distanceFilter = kCLDistanceFilterNone
    public var activityType = CLActivityType.other
    public var allowsBackgroundLocationUpdates = false, pausesLocationUpdatesAutomatically = true,
        showsBackgroundLocationIndicator = false
    public var location: CLLocation? { nil }
    public var authorizationStatus: CLAuthorizationStatus { Self.hasAsked ? .denied : .notDetermined }
    public var accuracyAuthorization: CLAccuracyAuthorization { .reducedAccuracy }
    public class func authorizationStatus() -> CLAuthorizationStatus { hasAsked ? .denied : .notDetermined }
    public class func locationServicesEnabled() -> Bool { true }
    public class func headingAvailable() -> Bool { false }

    public override init() { super.init() }

    public func requestWhenInUseAuthorization() {
        guard !Self.hasAsked else { return }
        Self.hasAsked = true
        tellStatus()
    }
    public func requestAlwaysAuthorization() { requestWhenInUseAuthorization() }
    public func requestLocation() { fail() }
    public func startUpdatingLocation() { fail() }
    public func stopUpdatingLocation() {}
    public var heading: CLHeading? { nil }
    public var headingFilter: CLLocationDegrees = 1
    public func startUpdatingHeading() {}
    public func stopUpdatingHeading() {}
    public func startMonitoringSignificantLocationChanges() { fail() }
    public func stopMonitoringSignificantLocationChanges() {}

    private func tellStatus() {
        _later(0) { [weak self] in
            guard let self else { return }
            delegate?.locationManagerDidChangeAuthorization(self)
            delegate?.locationManager(self, didChangeAuthorization: authorizationStatus)
        }
    }
    private func fail() {
        _later(0) { [weak self] in
            guard let self else { return }
            delegate?.locationManager(self, didFailWithError: CLError(.denied))
        }
    }
}

/// Which way a phone points. Nothing here has a compass.
public final class CLHeading: NSObject, @unchecked Sendable {
    public let magneticHeading: CLLocationDirection = 0, trueHeading: CLLocationDirection = -1
    public let headingAccuracy: CLLocationDirection = -1, timestamp = Date()
}
