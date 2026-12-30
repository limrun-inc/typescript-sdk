/// Makes a picture of a map, on the same plain grid.
@MainActor @preconcurrency public final class MKMapSnapshotter: NSObject {
    public final class Options: NSObject {
        /// Which of the two was set last counts.
        public var region = MKCoordinateRegion()
        public var mapRect: MKMapRect {
            get {
                let place = MapPlace(fitting: region, in: size)
                return place.rect(in: size)
            }
            set { region = MKCoordinateRegion(newValue) }
        }
        public var size = CGSize(width: 256, height: 256), scale: CGFloat = 3, mapType = MKMapType.standard
        public var traitCollection = UITraitCollection.current, showsBuildings = true
        public var pointOfInterestFilter: MKPointOfInterestFilter?
    }
    public final class Snapshot: NSObject {
        public let image: UIImage
        private let place: MapPlace, size: CGSize
        fileprivate init(_ options: Options) {
            (place, size) = (MapPlace(fitting: options.region, in: options.size), options.size)
            let format = UIGraphicsImageRendererFormat(for: options.traitCollection)
            format.scale = options.scale
            let (place, size) = (place, size)
            image = UIGraphicsImageRenderer(size: size, format: format).image { _ in
                MainActor.assumeIsolated { place.drawGround(in: size) }
            }
        }
        public func point(for coordinate: CLLocationCoordinate2D) -> CGPoint { place.point(coordinate, in: size) }
    }
    private let options: Options
    private var isCancelled = false
    public init(options: Options) { self.options = options }
    public private(set) var isLoading = false

    public func start(
        with queue: DispatchQueue = .main, completionHandler: @escaping (Snapshot?, (any Error)?) -> Void
    ) {
        isLoading = true
        queue.async {
            MainActor.assumeIsolated {
                self.isLoading = false
                if !self.isCancelled { completionHandler(Snapshot(self.options), nil) }
            }
        }
    }
    public func start() async throws -> Snapshot { Snapshot(options) }
    public func cancel() { isCancelled = true }
}
