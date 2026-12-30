public struct MapCamera: Equatable, Sendable {
    public var centerCoordinate: CLLocationCoordinate2D, distance: Double, heading: Double, pitch: CGFloat
    /// The preview looks straight down with north at the top, so it keeps the heading and the pitch but ignores them.
    public init(centerCoordinate: CLLocationCoordinate2D, distance: Double, heading: Double = 0, pitch: CGFloat = 0) {
        (self.centerCoordinate, self.distance) = (centerCoordinate, distance)
        (self.heading, self.pitch) = (heading, pitch)
    }
    public static func == (a: Self, b: Self) -> Bool {
        WorldPoint(a.centerCoordinate) == WorldPoint(b.centerCoordinate) && a.distance == b.distance
            && a.heading == b.heading && a.pitch == b.pitch
    }
    /// How much of the distance to the ground the shorter side of a map shows.
    static let view = 2 * tan(15 * Double.pi / 180)
}

public struct MapCameraPosition: Equatable, Sendable {
    enum Kind: Sendable { case automatic, region(MKCoordinateRegion), camera(MapCamera) }
    let kind: Kind
    /// Whether a person moved the map there.
    public internal(set) var positionedByUser = false

    public static let automatic = Self(kind: .automatic)
    public static func region(_ region: MKCoordinateRegion) -> Self { Self(kind: .region(region)) }
    public static func camera(_ camera: MapCamera) -> Self { Self(kind: .camera(camera)) }
    public static func item(_ item: MKMapItem, allowsAutomaticPitch: Bool = true) -> Self {
        .camera(MapCamera(centerCoordinate: item.placemark.coordinate, distance: 1000))
    }
    /// Nobody knows where the user is, so a map shows the fallback.
    public static func userLocation(followsHeading: Bool = false, fallback: MapCameraPosition) -> Self { fallback }

    public var region: MKCoordinateRegion? { if case .region(let r) = kind { r } else { nil } }
    public var camera: MapCamera? { if case .camera(let c) = kind { c } else { nil } }
    public var followsUserLocation: Bool { false }

    public static func == (a: Self, b: Self) -> Bool {
        guard a.positionedByUser == b.positionedByUser else { return false }
        switch (a.kind, b.kind) {
        case (.automatic, .automatic): return true
        case (.camera(let x), .camera(let y)): return x == y
        case (.region(let x), .region(let y)): return x.isSame(as: y)
        default: return false
        }
    }

    /// - Parameter content: The places on the map, which decide if the app does not.
    func place(in size: CGSize, content: [CLLocationCoordinate2D]) -> MapPlace {
        switch kind {
        case .region(let region): return MapPlace(fitting: region, in: size)
        case .camera(let camera):
            let center = camera.centerCoordinate
            let shown = max(1, camera.distance * MapCamera.view)
            let area = MKCoordinateRegion(center: center, latitudinalMeters: shown, longitudinalMeters: shown)
            return MapPlace(fitting: area, in: CGSize(width: size.height, height: size.height))
        case .automatic:
            guard !content.isEmpty else {
                return MapPlace(center: WorldPoint(x: 0.5, y: 0.5), width: 1, height: 0.8, in: size)
            }
            let xs = content.map { WorldPoint($0).x }
            let ys = content.map { WorldPoint($0).y }
            let (left, right, top, bottom) = (xs.min()!, xs.max()!, ys.min()!, ys.max()!)
            // Room for the markers at the edges, and streets around a single one.
            return MapPlace(
                center: WorldPoint(x: (left + right) / 2, y: (top + bottom) / 2),
                width: max((right - left) * 1.4, 1e-5), height: max((bottom - top) * 1.4, 1e-5), in: size)
        }
    }
}

extension MKCoordinateRegion {
    func isSame(as other: MKCoordinateRegion) -> Bool {
        center.latitude == other.center.latitude && center.longitude == other.center.longitude
            && span.latitudeDelta == other.span.latitudeDelta && span.longitudeDelta == other.span.longitudeDelta
    }
}

public enum MapCameraUpdateFrequency: Sendable { case continuous, onEnd }
public struct MapCameraUpdateContext: Sendable { public let camera: MapCamera, region: MKCoordinateRegion }
public struct MapInteractionModes: OptionSet, Sendable {
    public let rawValue: Int
    public init(rawValue: Int) { self.rawValue = rawValue }
    public static let pan = Self(rawValue: 1), zoom = Self(rawValue: 2), pitch = Self(rawValue: 4),
        rotate = Self(rawValue: 8), all: Self = [.pan, .zoom, .pitch, .rotate]
}
