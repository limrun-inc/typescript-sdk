public enum MKMapType: UInt, Sendable {
    case standard, satellite, hybrid, satelliteFlyover, hybridFlyover, mutedStandard
}

@MainActor @preconcurrency public protocol MKMapViewDelegate: AnyObject {
    func mapView(_ mapView: MKMapView, regionDidChangeAnimated animated: Bool)
    func mapView(_ mapView: MKMapView, rendererFor overlay: any MKOverlay) -> MKOverlayRenderer
    func mapView(_ mapView: MKMapView, viewFor annotation: any MKAnnotation) -> MKAnnotationView?
    func mapView(_ mapView: MKMapView, didSelect view: MKAnnotationView)
    func mapView(_ mapView: MKMapView, didDeselect view: MKAnnotationView)
    func mapView(_ mapView: MKMapView, didSelect annotation: any MKAnnotation)
    func mapView(_ mapView: MKMapView, didDeselect annotation: any MKAnnotation)
}
extension MKMapViewDelegate {
    public func mapView(_ mapView: MKMapView, regionDidChangeAnimated animated: Bool) {}
    public func mapView(_ mapView: MKMapView, rendererFor overlay: any MKOverlay) -> MKOverlayRenderer {
        MKOverlayRenderer(overlay: overlay)
    }
    public func mapView(_ mapView: MKMapView, viewFor annotation: any MKAnnotation) -> MKAnnotationView? { nil }
    public func mapView(_ mapView: MKMapView, didSelect view: MKAnnotationView) {}
    public func mapView(_ mapView: MKMapView, didDeselect view: MKAnnotationView) {}
    public func mapView(_ mapView: MKMapView, didSelect annotation: any MKAnnotation) {}
    public func mapView(_ mapView: MKMapView, didDeselect annotation: any MKAnnotation) {}
}
public enum MKUserTrackingMode: Int, Sendable { case none, follow, followWithHeading }

/// UIKit's map, on the same plain grid as `Map`.
@MainActor open class MKMapView: UIView {
    open weak var delegate: (any MKMapViewDelegate)? {
        didSet { for overlay in overlays where renderer(for: overlay) == nil { makeRenderer(overlay) } }
    }
    open var mapType = MKMapType.standard
    open var showsUserLocation = false, showsCompass = true, isRotateEnabled = true, isPitchEnabled = true
    open var isScrollEnabled = true, isZoomEnabled = true
    open private(set) var annotations: [any MKAnnotation] = []
    /// Fitted into the view only when that has a size.
    private var wanted: MKCoordinateRegion?, room = UIEdgeInsets.zero, moved: MapPlace?
    private var renderers: [ObjectIdentifier: MKOverlayRenderer] = [:]
    private var views: [ObjectIdentifier: MKAnnotationView] = [:], spareViews: [String: [MKAnnotationView]] = [:]
    private var viewTypes: [String: MKAnnotationView.Type] = [:]
    open private(set) var overlays: [any MKOverlay] = []
    /// Nobody shares a location, so there is nothing to follow.
    open var userTrackingMode = MKUserTrackingMode.none
    open func setUserTrackingMode(_ mode: MKUserTrackingMode, animated: Bool) { userTrackingMode = mode }

    public override init(frame: CGRect) {
        super.init(frame: frame)
        clipsToBounds = true
        addGestureRecognizer(UIPanGestureRecognizer(target: self, action: Selector("pan", Self.pan)))
        addGestureRecognizer(UIPinchGestureRecognizer(target: self, action: Selector("pinch", Self.pinch)))
        MapPlace.warn()
    }
    public required init?(coder: NSCoder) { nil }

    private var place: MapPlace {
        if let moved { return moved }
        guard let wanted else { return MapCameraPosition.automatic.place(in: bounds.size, content: []) }
        let free = bounds.inset(by: room)
        return MapPlace(fitting: wanted, in: free.size)
            .moved(by: CGSize(width: free.midX - bounds.midX, height: free.midY - bounds.midY))
    }
    open var region: MKCoordinateRegion {
        get { bounds.isEmpty ? wanted ?? MKCoordinateRegion() : place.region(in: bounds.size) }
        set { setRegion(newValue, animated: false) }
    }
    open var centerCoordinate: CLLocationCoordinate2D {
        get { region.center }
        set { setCenter(newValue, animated: false) }
    }
    open func setRegion(_ region: MKCoordinateRegion, animated: Bool) { show(region, .zero) }
    private func show(_ region: MKCoordinateRegion, _ room: UIEdgeInsets) {
        (wanted, self.room, moved) = (region, room, nil)
        change()
    }
    open var visibleMapRect: MKMapRect {
        get { bounds.isEmpty ? .world : place.rect(in: bounds.size) }
        set { setVisibleMapRect(newValue, animated: false) }
    }
    open func setVisibleMapRect(_ rect: MKMapRect, animated: Bool) { show(MKCoordinateRegion(rect), .zero) }
    open func setVisibleMapRect(_ rect: MKMapRect, edgePadding: UIEdgeInsets, animated: Bool) {
        show(MKCoordinateRegion(rect), edgePadding)
    }
    open func mapRectThatFits(_ rect: MKMapRect) -> MKMapRect {
        MapPlace(fitting: MKCoordinateRegion(rect), in: bounds.size).rect(in: bounds.size)
    }
    open func showAnnotations(_ shown: [any MKAnnotation], animated: Bool) {
        addAnnotations(shown.filter { one in !annotations.contains { $0 === one } })
        let rect = MKMapRect(around: shown.map { MKMapPoint($0.coordinate) })
        if !rect.isNull { show(MKCoordinateRegion(rect), UIEdgeInsets(top: 40, left: 40, bottom: 40, right: 40)) }
    }
    open func setCenter(_ center: CLLocationCoordinate2D, animated: Bool) {
        setRegion(MKCoordinateRegion(center: center, span: region.span), animated: animated)
    }
    open func regionThatFits(_ region: MKCoordinateRegion) -> MKCoordinateRegion {
        MapPlace(fitting: region, in: bounds.size).region(in: bounds.size)
    }
    private func change() {
        setNeedsDisplay()
        setNeedsLayout()
        delegate?.mapView(self, regionDidChangeAnimated: false)
    }

    open func addAnnotation(_ annotation: any MKAnnotation) { addAnnotations([annotation]) }
    open func addAnnotations(_ added: [any MKAnnotation]) {
        annotations += added
        setNeedsLayout()
    }
    open func removeAnnotation(_ annotation: any MKAnnotation) { removeAnnotations([annotation]) }
    open func removeAnnotations(_ removed: [any MKAnnotation]) {
        annotations.removeAll { one in removed.contains { $0 === one } }
        selectedAnnotations.removeAll { one in removed.contains { $0 === one } }
        for annotation in removed {
            guard let view = views.removeValue(forKey: ObjectIdentifier(annotation)) else { continue }
            view.removeFromSuperview()
            if let id = view.reuseIdentifier { spareViews[id, default: []].append(view) }
        }
    }

    open func addOverlay(_ overlay: any MKOverlay) { addOverlays([overlay]) }
    open func addOverlay(_ overlay: any MKOverlay, level: MKOverlayLevel) { addOverlays([overlay]) }
    open func addOverlays(_ added: [any MKOverlay]) {
        overlays += added
        for overlay in added { makeRenderer(overlay) }
        setNeedsDisplay()
    }
    open func addOverlays(_ added: [any MKOverlay], level: MKOverlayLevel) { addOverlays(added) }
    open func insertOverlay(_ overlay: any MKOverlay, at index: Int) {
        overlays.insert(overlay, at: index)
        makeRenderer(overlay)
        setNeedsDisplay()
    }
    open func removeOverlay(_ overlay: any MKOverlay) { removeOverlays([overlay]) }
    open func removeOverlays(_ removed: [any MKOverlay]) {
        overlays.removeAll { one in removed.contains { $0 === one } }
        for overlay in removed { renderers[ObjectIdentifier(overlay)] = nil }
        setNeedsDisplay()
    }
    private func makeRenderer(_ overlay: any MKOverlay) {
        guard let renderer = delegate?.mapView(self, rendererFor: overlay) else { return }
        renderer.map = self
        renderers[ObjectIdentifier(overlay)] = renderer
    }
    open func renderer(for overlay: any MKOverlay) -> MKOverlayRenderer? { renderers[ObjectIdentifier(overlay)] }

    open func convert(_ place: CLLocationCoordinate2D, toPointTo view: UIView?) -> CGPoint {
        convert(self.place.point(place, in: bounds.size), to: view)
    }
    open func convert(_ point: CGPoint, toCoordinateFrom view: UIView?) -> CLLocationCoordinate2D {
        place.coordinate(at: convert(point, from: view), in: bounds.size)
    }

    private func pan(_ finger: UIPanGestureRecognizer) {
        guard isScrollEnabled else { return }
        let by = finger.translation(in: self)
        finger.setTranslation(.zero, in: self)
        moved = place.moved(by: CGSize(width: by.x, height: by.y))
        change()
    }
    private func pinch(_ fingers: UIPinchGestureRecognizer) {
        guard isZoomEnabled else { return }
        moved = place.zoomed(by: fingers.scale, at: fingers.location(in: self), in: bounds.size)
        fingers.scale = 1
        change()
    }

    open override func draw(_ rect: CGRect) {
        place.drawGround(in: bounds.size)
        let shown = place.rect(in: bounds.size)
        let scale = bounds.width / CGFloat(shown.width)
        for overlay in overlays where overlay.intersects(shown) {
            guard let context = UIGraphicsGetCurrentContext(), let renderer = renderer(for: overlay),
                renderer.canDraw(shown, zoomScale: scale)
            else { continue }
            let corner = overlay.boundingMapRect.origin
            context.saveGState()
            context.translateBy(
                x: CGFloat(corner.x - shown.minX) * scale, y: CGFloat(corner.y - shown.minY) * scale)
            context.scaleBy(x: scale, y: scale)
            context.setAlpha(renderer.alpha)
            renderer.draw(shown, zoomScale: scale, in: context)
            context.restoreGState()
        }
    }

    // MARK: Views at places

    open private(set) var selectedAnnotations: [any MKAnnotation] = []
    open func view(for annotation: any MKAnnotation) -> MKAnnotationView? { views[ObjectIdentifier(annotation)] }
    open func register(_ type: AnyClass?, forAnnotationViewWithReuseIdentifier identifier: String) {
        viewTypes[identifier] = type as? MKAnnotationView.Type
    }
    open func dequeueReusableAnnotationView(withIdentifier identifier: String) -> MKAnnotationView? {
        guard let view = spareViews[identifier]?.popLast() else {
            return viewTypes[identifier]?.init(annotation: nil, reuseIdentifier: identifier)
        }
        view.prepareForReuse()
        return view
    }
    open func dequeueReusableAnnotationView(
        withIdentifier identifier: String, for annotation: any MKAnnotation
    ) -> MKAnnotationView {
        let known = dequeueReusableAnnotationView(withIdentifier: identifier)
        let view = known ?? MKMarkerAnnotationView(annotation: annotation, reuseIdentifier: identifier)
        view.annotation = annotation
        return view
    }
    open func selectAnnotation(_ annotation: any MKAnnotation, animated: Bool) {
        guard let view = view(for: annotation), !view.isSelected else { return }
        for other in selectedAnnotations { deselectAnnotation(other, animated: animated) }
        selectedAnnotations = [annotation]
        view.setSelected(true, animated: animated)
        delegate?.mapView(self, didSelect: view)
        delegate?.mapView(self, didSelect: annotation)
    }
    open func deselectAnnotation(_ annotation: (any MKAnnotation)?, animated: Bool) {
        guard let annotation, let view = view(for: annotation), view.isSelected else { return }
        selectedAnnotations.removeAll { $0 === annotation }
        view.setSelected(false, animated: animated)
        delegate?.mapView(self, didDeselect: view)
        delegate?.mapView(self, didDeselect: annotation)
    }
    private func tapped(_ finger: UITapGestureRecognizer) {
        guard let annotation = (finger.view as? MKAnnotationView)?.annotation else { return }
        selectAnnotation(annotation, animated: true)
    }

    open override func layoutSubviews() {
        super.layoutSubviews()
        for annotation in annotations {
            let id = ObjectIdentifier(annotation)
            let view = views[id] ?? add(annotation)
            let point = place.point(annotation.coordinate, in: bounds.size)
            view.center = CGPoint(x: point.x + view.centerOffset.x, y: point.y + view.centerOffset.y)
        }
    }
    private func add(_ annotation: any MKAnnotation) -> MKAnnotationView {
        let own = delegate?.mapView(self, viewFor: annotation)
        let view = own ?? MKMarkerAnnotationView(annotation: annotation, reuseIdentifier: nil)
        views[ObjectIdentifier(annotation)] = view
        view.addGestureRecognizer(UITapGestureRecognizer(target: self, action: Selector("tapped", Self.tapped)))
        addSubview(view)
        return view
    }
}

extension MapPlace {
    func rect(in size: CGSize) -> MKMapRect {
        let (width, height) = (Double(size.width) / scale, Double(size.height) / scale)
        let all = MKMapSize.world.width
        return MKMapRect(
            x: (center.x - width / 2) * all, y: (center.y - height / 2) * all, width: width * all,
            height: height * all)
    }
    @MainActor func drawGround(in size: CGSize) {
        UIColor.secondarySystemBackground.setFill()
        UIBezierPath(rect: CGRect(origin: .zero, size: size)).fill()
        UIColor.separator.setStroke()
        let lines = UIBezierPath(cgPath: grid(in: size).cgPath)
        lines.lineWidth = 0.5
        lines.stroke()
    }
}
