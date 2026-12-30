/// The world as a flat square of 2^28 map points on each side.
private let world = 268_435_456.0

public struct MKMapPoint: Equatable, Sendable {
    public var x: Double, y: Double
    public init(x: Double, y: Double) { (self.x, self.y) = (x, y) }
    public init() { self.init(x: 0, y: 0) }
    public init(_ coordinate: CLLocationCoordinate2D) {
        let point = WorldPoint(coordinate)
        self.init(x: point.x * world, y: point.y * world)
    }
    public var coordinate: CLLocationCoordinate2D { WorldPoint(x: x / world, y: y / world).coordinate }
    public func distance(to other: MKMapPoint) -> CLLocationDistance {
        let (a, b) = (coordinate, other.coordinate)
        return CLLocation(latitude: a.latitude, longitude: a.longitude)
            .distance(from: CLLocation(latitude: b.latitude, longitude: b.longitude))
    }
}
public struct MKMapSize: Equatable, Sendable {
    public var width: Double, height: Double
    public init(width: Double, height: Double) { (self.width, self.height) = (width, height) }
    public init() { self.init(width: 0, height: 0) }
    public static let world = MKMapSize(width: SwiftUI.world, height: SwiftUI.world)
}
public struct MKMapRect: Equatable, Sendable {
    public var origin: MKMapPoint, size: MKMapSize
    public init(origin: MKMapPoint, size: MKMapSize) { (self.origin, self.size) = (origin, size) }
    public init(x: Double, y: Double, width: Double, height: Double) {
        self.init(origin: MKMapPoint(x: x, y: y), size: MKMapSize(width: width, height: height))
    }
    public init() { self.init(x: 0, y: 0, width: 0, height: 0) }
    public static let world = MKMapRect(origin: MKMapPoint(), size: .world)
    public static let null = MKMapRect(x: .infinity, y: .infinity, width: 0, height: 0)

    public var minX: Double { origin.x }
    public var minY: Double { origin.y }
    public var maxX: Double { origin.x + size.width }
    public var maxY: Double { origin.y + size.height }
    public var midX: Double { origin.x + size.width / 2 }
    public var midY: Double { origin.y + size.height / 2 }
    public var width: Double { size.width }
    public var height: Double { size.height }
    public var isNull: Bool { origin.x.isInfinite || origin.y.isInfinite }
    public var isEmpty: Bool { isNull || size.width == 0 || size.height == 0 }

    private init(from a: MKMapPoint, to b: MKMapPoint) {
        self.init(x: a.x, y: a.y, width: b.x - a.x, height: b.y - a.y)
    }
    /// The smallest around some points.
    init(around points: [MKMapPoint]) {
        guard let first = points.first else {
            self = .null
            return
        }
        self = points.reduce(MKMapRect(from: first, to: first)) { $0.union(MKMapRect(from: $1, to: $1)) }
    }
    public func union(_ other: MKMapRect) -> MKMapRect {
        if isNull { return other }
        if other.isNull { return self }
        return MKMapRect(
            from: MKMapPoint(x: min(minX, other.minX), y: min(minY, other.minY)),
            to: MKMapPoint(x: max(maxX, other.maxX), y: max(maxY, other.maxY)))
    }
    public func intersection(_ other: MKMapRect) -> MKMapRect {
        guard intersects(other) else { return .null }
        return MKMapRect(
            from: MKMapPoint(x: max(minX, other.minX), y: max(minY, other.minY)),
            to: MKMapPoint(x: min(maxX, other.maxX), y: min(maxY, other.maxY)))
    }
    public func intersects(_ other: MKMapRect) -> Bool {
        !isNull && !other.isNull && minX < other.maxX && other.minX < maxX && minY < other.maxY && other.minY < maxY
    }
    public func contains(_ point: MKMapPoint) -> Bool {
        !isNull && point.x >= minX && point.x < maxX && point.y >= minY && point.y < maxY
    }
    public func contains(_ other: MKMapRect) -> Bool { !other.isNull && union(other) == self }
    public func insetBy(dx: Double, dy: Double) -> MKMapRect {
        MKMapRect(x: minX + dx, y: minY + dy, width: width - 2 * dx, height: height - 2 * dy)
    }
    public func offsetBy(dx: Double, dy: Double) -> MKMapRect {
        MKMapRect(x: minX + dx, y: minY + dy, width: width, height: height)
    }
}
extension MKCoordinateRegion {
    public init(_ rect: MKMapRect) {
        let top = MKMapPoint(x: rect.minX, y: rect.minY).coordinate
        let bottom = MKMapPoint(x: rect.minX, y: rect.maxY).coordinate
        self.init(
            center: MKMapPoint(x: rect.midX, y: rect.midY).coordinate,
            span: MKCoordinateSpan(
                latitudeDelta: top.latitude - bottom.latitude, longitudeDelta: rect.width / world * 360))
    }
}
/// The earth is flatter at its poles, which this takes into account.
public func MKMapPointsPerMeterAtLatitude(_ latitude: CLLocationDegrees) -> Double {
    let angle = latitude * .pi / 180
    let flattening = 0.00669437999
    let radius = 6_378_137 * (1 - flattening) / pow(1 - flattening * pow(sin(angle), 2), 1.5)
    return world / (2 * .pi * radius * cos(angle))
}
public func MKMetersPerMapPointAtLatitude(_ latitude: CLLocationDegrees) -> CLLocationDistance {
    1 / MKMapPointsPerMeterAtLatitude(latitude)
}
