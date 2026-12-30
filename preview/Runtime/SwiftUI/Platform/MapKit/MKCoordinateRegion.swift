public struct MKCoordinateSpan: Sendable {
    public var latitudeDelta: CLLocationDegrees, longitudeDelta: CLLocationDegrees
    public init(latitudeDelta: CLLocationDegrees = 0, longitudeDelta: CLLocationDegrees = 0) {
        (self.latitudeDelta, self.longitudeDelta) = (latitudeDelta, longitudeDelta)
    }
}

public struct MKCoordinateRegion: Sendable {
    public var center: CLLocationCoordinate2D, span: MKCoordinateSpan
    public init(center: CLLocationCoordinate2D = .init(), span: MKCoordinateSpan = .init()) {
        (self.center, self.span) = (center, span)
    }
    public init(
        center: CLLocationCoordinate2D, latitudinalMeters: CLLocationDistance, longitudinalMeters: CLLocationDistance
    ) {
        let degree = earthRadius * .pi / 180
        self.init(
            center: center,
            span: MKCoordinateSpan(
                latitudeDelta: latitudinalMeters / degree,
                longitudeDelta: longitudinalMeters / (degree * max(0.01, cos(center.latitude * .pi / 180)))))
    }
}
public func MKCoordinateSpanMake(_ latitude: CLLocationDegrees, _ longitude: CLLocationDegrees) -> MKCoordinateSpan {
    MKCoordinateSpan(latitudeDelta: latitude, longitudeDelta: longitude)
}
public func MKCoordinateRegionMake(_ center: CLLocationCoordinate2D, _ span: MKCoordinateSpan) -> MKCoordinateRegion {
    MKCoordinateRegion(center: center, span: span)
}

/// A point of the world, which is a square from 0 to 1 in Mercator's projection. `CGFloat` has 32 bits in the browser,
/// too few to tell two houses apart.
struct WorldPoint: Equatable {
    var x: Double, y: Double

    init(x: Double, y: Double) { (self.x, self.y) = (x, y) }
    init(_ place: CLLocationCoordinate2D) {
        let latitude = min(max(place.latitude, -85.05), 85.05) * .pi / 180
        self.init(x: (place.longitude + 180) / 360, y: (1 - asinh(tan(latitude)) / .pi) / 2)
    }
    var coordinate: CLLocationCoordinate2D {
        CLLocationCoordinate2D(
            latitude: atan(sinh(.pi * (1 - 2 * y))) * 180 / .pi, longitude: (x - floor(x)) * 360 - 180)
    }
}

/// What a map shows: the point in its middle, and how many points wide the whole world would be.
struct MapPlace: Equatable {
    let center: WorldPoint, scale: Double

    /// The least and the most that a map zooms in.
    private static let scales = 256.0...256 * 1_048_576

    init(center: WorldPoint, scale: Double) {
        self.scale = min(max(scale, Self.scales.lowerBound), Self.scales.upperBound)
        self.center = WorldPoint(x: center.x - floor(center.x), y: min(max(center.y, 0), 1))
    }
    /// The closest place that shows all of an area.
    init(center: WorldPoint, width: Double, height: Double, in size: CGSize) {
        self.init(
            center: center, scale: min(Double(size.width) / max(width, 1e-9), Double(size.height) / max(height, 1e-9)))
    }
    init(fitting region: MKCoordinateRegion, in size: CGSize) {
        let (center, span) = (region.center, region.span)
        let top = WorldPoint(.init(latitude: center.latitude + span.latitudeDelta / 2, longitude: 0)).y
        let bottom = WorldPoint(.init(latitude: center.latitude - span.latitudeDelta / 2, longitude: 0)).y
        self.init(center: WorldPoint(center), width: span.longitudeDelta / 360, height: bottom - top, in: size)
    }

    func point(_ place: CLLocationCoordinate2D, in size: CGSize) -> CGPoint {
        let p = WorldPoint(place)
        // The nearer way around the world.
        let across = (p.x - center.x + 1.5).truncatingRemainder(dividingBy: 1) - 0.5
        return CGPoint(
            x: Double(size.width) / 2 + across * scale, y: Double(size.height) / 2 + (p.y - center.y) * scale)
    }
    func coordinate(at p: CGPoint, in size: CGSize) -> CLLocationCoordinate2D {
        WorldPoint(
            x: center.x + Double(p.x - size.width / 2) / scale, y: center.y + Double(p.y - size.height / 2) / scale
        ).coordinate
    }
    func region(in size: CGSize) -> MKCoordinateRegion {
        let half = Double(size.height) / 2 / scale
        let top = WorldPoint(x: 0, y: center.y - half).coordinate.latitude
        let bottom = WorldPoint(x: 0, y: center.y + half).coordinate.latitude
        return MKCoordinateRegion(
            center: center.coordinate,
            span: MKCoordinateSpan(
                latitudeDelta: top - bottom, longitudeDelta: min(360, Double(size.width) / scale * 360)))
    }
    var pointsPerMeter: Double { scale / (2 * .pi * earthRadius * cos(center.coordinate.latitude * .pi / 180)) }

    func moved(by d: CGSize) -> MapPlace {
        MapPlace(
            center: WorldPoint(x: center.x - Double(d.width) / scale, y: center.y - Double(d.height) / scale),
            scale: scale)
    }
    /// Zoomed so that what is at a point stays there.
    func zoomed(by factor: CGFloat, at p: CGPoint, in size: CGSize) -> MapPlace {
        let zoomed = MapPlace(center: center, scale: scale * Double(factor))
        let kept = CGFloat(1 - zoomed.scale / scale)
        return zoomed.moved(
            by: CGSize(width: (p.x - size.width / 2) * kept, height: (p.y - size.height / 2) * kept))
    }

    /// Lines at the same places of the world however the map moves, 40 to 80 points apart.
    func grid(in size: CGSize) -> Path {
        let gap = scale / pow(2, log2(scale / 80).rounded(.up))
        var lines = Path()
        func first(_ middle: Double, _ length: CGFloat) -> CGFloat {
            CGFloat((Double(length) / 2 - middle * scale).truncatingRemainder(dividingBy: gap))
        }
        for x in stride(from: first(center.x, size.width), through: size.width, by: CGFloat(gap)) {
            lines.move(to: CGPoint(x: x, y: 0))
            lines.addLine(to: CGPoint(x: x, y: size.height))
        }
        for y in stride(from: first(center.y, size.height), through: size.height, by: CGFloat(gap)) {
            lines.move(to: CGPoint(x: 0, y: y))
            lines.addLine(to: CGPoint(x: size.width, y: y))
        }
        return lines
    }
    @MainActor static func warn() { Host.warn("Maps show places on a plain grid, without streets or names") }
}
