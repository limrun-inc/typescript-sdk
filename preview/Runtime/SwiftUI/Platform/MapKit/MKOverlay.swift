/// Something that lies on the ground of a map, such as a route.
@MainActor @preconcurrency public protocol MKOverlay: MKAnnotation {
    var boundingMapRect: MKMapRect { get }
    func intersects(_ mapRect: MKMapRect) -> Bool
    func canReplaceMapContent() -> Bool
}
extension MKOverlay {
    public func intersects(_ mapRect: MKMapRect) -> Bool { boundingMapRect.intersects(mapRect) }
    public func canReplaceMapContent() -> Bool { false }
}

public enum MKOverlayLevel: Int, Sendable { case aboveRoads, aboveLabels }

@MainActor @preconcurrency open class MKShape: NSObject, MKAnnotation {
    open var title: String?, subtitle: String?
    open var coordinate: CLLocationCoordinate2D { CLLocationCoordinate2D() }
}
@MainActor @preconcurrency open class MKMultiPoint: MKShape, MKOverlay {
    private let all: [MKMapPoint]
    public let boundingMapRect: MKMapRect
    public required init(_ points: [MKMapPoint]) {
        all = points
        boundingMapRect = MKMapRect(around: points)
    }
    public convenience init(coordinates: UnsafePointer<CLLocationCoordinate2D>, count: Int) {
        self.init((0..<count).map { MKMapPoint(coordinates[$0]) })
    }
    public convenience init(points: UnsafePointer<MKMapPoint>, count: Int) {
        self.init((0..<count).map { points[$0] })
    }
    open var pointCount: Int { all.count }
    open override var coordinate: CLLocationCoordinate2D {
        MKMapPoint(x: boundingMapRect.midX, y: boundingMapRect.midY).coordinate
    }
    /// Memory that stays for good, as nothing tells when an app is done with it.
    open func points() -> UnsafeMutablePointer<MKMapPoint> { memory.baseAddress! }
    private lazy var memory: UnsafeMutableBufferPointer<MKMapPoint> = {
        let memory = UnsafeMutableBufferPointer<MKMapPoint>.allocate(capacity: max(1, all.count))
        _ = memory.initialize(from: all)
        return memory
    }()
    open func getCoordinates(_ coordinates: UnsafeMutablePointer<CLLocationCoordinate2D>, range: NSRange) {
        for index in 0..<range.length { coordinates[index] = all[range.location + index].coordinate }
    }
    var places: [CLLocationCoordinate2D] { all.map(\.coordinate) }
}
open class MKPolyline: MKMultiPoint {}
open class MKGeodesicPolyline: MKPolyline {}
open class MKPolygon: MKMultiPoint {
    open private(set) var interiorPolygons: [MKPolygon]?
    public convenience init(
        coordinates: UnsafePointer<CLLocationCoordinate2D>, count: Int, interiorPolygons: [MKPolygon]?
    ) {
        self.init(coordinates: coordinates, count: count)
        self.interiorPolygons = interiorPolygons
    }
}
open class MKCircle: MKShape, MKOverlay {
    private let center: CLLocationCoordinate2D
    public let radius: CLLocationDistance
    public init(center: CLLocationCoordinate2D, radius: CLLocationDistance) {
        (self.center, self.radius) = (center, radius)
    }
    open override var coordinate: CLLocationCoordinate2D { center }
    open var boundingMapRect: MKMapRect {
        let middle = MKMapPoint(center)
        let half = radius * MKMapPointsPerMeterAtLatitude(center.latitude)
        return MKMapRect(x: middle.x - half, y: middle.y - half, width: half * 2, height: half * 2)
    }
}

/// Draws an overlay. Its own points count from the corner of the overlay, as `CGFloat` is too coarse for the world.
@MainActor @preconcurrency open class MKOverlayRenderer: NSObject {
    public let overlay: any MKOverlay
    open var alpha: CGFloat = 1 { didSet { setNeedsDisplay() } }
    weak var map: MKMapView?
    public init(overlay: any MKOverlay) { self.overlay = overlay }

    open func point(for mapPoint: MKMapPoint) -> CGPoint {
        let origin = overlay.boundingMapRect.origin
        return CGPoint(x: mapPoint.x - origin.x, y: mapPoint.y - origin.y)
    }
    open func mapPoint(for point: CGPoint) -> MKMapPoint {
        let origin = overlay.boundingMapRect.origin
        return MKMapPoint(x: Double(point.x) + origin.x, y: Double(point.y) + origin.y)
    }
    open func rect(for mapRect: MKMapRect) -> CGRect {
        CGRect(origin: point(for: mapRect.origin), size: CGSize(width: mapRect.width, height: mapRect.height))
    }
    open func mapRect(for rect: CGRect) -> MKMapRect {
        MKMapRect(
            origin: mapPoint(for: rect.origin),
            size: MKMapSize(width: Double(rect.width), height: Double(rect.height)))
    }
    open func canDraw(_ mapRect: MKMapRect, zoomScale: MKZoomScale) -> Bool { true }
    open func draw(_ mapRect: MKMapRect, zoomScale: MKZoomScale, in context: CGContext) {}
    open func setNeedsDisplay() { map?.setNeedsDisplay() }
    open func setNeedsDisplay(_ mapRect: MKMapRect) { setNeedsDisplay() }
}
/// Points of the screen for one map point.
public typealias MKZoomScale = CGFloat

/// How wide a road is, in map points: 2 points of the screen for the whole world, and 16 close to the ground.
/// Measured in between, by the power of two of the scale. See Specs/Platform/Maps.md.
public func MKRoadWidthAtZoomScale(_ zoomScale: MKZoomScale) -> CGFloat {
    let steps: [(zoom: CGFloat, width: CGFloat)] = [
        (-16.6, 2), (-14.6, 2.5), (-12.9, 3), (-11.3, 3.7), (-9.5, 5), (-8, 6), (-6.2, 8.3), (-4.6, 11.3), (-2.3, 15.7),
    ]
    let zoom = min(max(log2(zoomScale), steps.first!.zoom), steps.last!.zoom)
    let next = max(1, steps.firstIndex { $0.zoom >= zoom } ?? 1)
    let (low, high) = (steps[next - 1], steps[next])
    return (low.width + (high.width - low.width) * (zoom - low.zoom) / (high.zoom - low.zoom)) / zoomScale
}

/// Widths are points of the screen, however far the map is zoomed. A width of 0 is that of a road.
open class MKOverlayPathRenderer: MKOverlayRenderer {
    open var fillColor: UIColor? { didSet { setNeedsDisplay() } }
    open var strokeColor: UIColor? { didSet { setNeedsDisplay() } }
    open var lineWidth: CGFloat = 0 { didSet { setNeedsDisplay() } }
    open var lineJoin = CGLineJoin.round, lineCap = CGLineCap.round, miterLimit: CGFloat = 10
    open var lineDashPhase: CGFloat = 0, lineDashPattern: [NSNumber]?
    open var path: CGPath!

    /// Fills `path`.
    open func createPath() {}
    open func invalidatePath() {
        path = nil
        setNeedsDisplay()
    }
    open override func draw(_ mapRect: MKMapRect, zoomScale: MKZoomScale, in context: CGContext) {
        if path == nil { createPath() }
        guard let path else { return }
        if let fillColor {
            context.addPath(path)
            context.setFillColor(fillColor.cgColor)
            context.fillPath(using: .evenOdd)
        }
        if let strokeColor {
            context.addPath(path)
            context.setStrokeColor(strokeColor.cgColor)
            context.setLineWidth(lineWidth > 0 ? lineWidth / zoomScale : MKRoadWidthAtZoomScale(zoomScale))
            context.setLineJoin(lineJoin)
            context.setLineCap(lineCap)
            context.setMiterLimit(miterLimit)
            if let lineDashPattern {
                let lengths = lineDashPattern.map { CGFloat($0.doubleValue) / zoomScale }
                context.setLineDash(phase: lineDashPhase / zoomScale, lengths: lengths)
            }
            context.strokePath()
        }
    }
    func line(_ shape: MKMultiPoint, into path: CGMutablePath, closed: Bool) {
        let points = (0..<shape.pointCount).map { point(for: shape.points()[$0]) }
        guard points.count > 1 else { return }
        path.addLines(between: points)
        if closed { path.closeSubpath() }
    }
}
open class MKPolylineRenderer: MKOverlayPathRenderer {
    open var polyline: MKPolyline { overlay as! MKPolyline }
    open var strokeStart: CGFloat = 0, strokeEnd: CGFloat = 1
    public override init(overlay: any MKOverlay) { super.init(overlay: overlay) }
    public convenience init(polyline: MKPolyline) { self.init(overlay: polyline) }
    open override func createPath() {
        let path = CGMutablePath()
        line(polyline, into: path, closed: false)
        self.path = path
    }
}
open class MKPolygonRenderer: MKOverlayPathRenderer {
    open var polygon: MKPolygon { overlay as! MKPolygon }
    public override init(overlay: any MKOverlay) { super.init(overlay: overlay) }
    public convenience init(polygon: MKPolygon) { self.init(overlay: polygon) }
    open override func createPath() {
        let path = CGMutablePath()
        for shape in [polygon] + (polygon.interiorPolygons ?? []) { line(shape, into: path, closed: true) }
        self.path = path
    }
}
open class MKCircleRenderer: MKOverlayPathRenderer {
    open var circle: MKCircle { overlay as! MKCircle }
    public override init(overlay: any MKOverlay) { super.init(overlay: overlay) }
    public convenience init(circle: MKCircle) { self.init(overlay: circle) }
    open override func createPath() { path = CGPath(ellipseIn: rect(for: circle.boundingMapRect), transform: nil) }
}
