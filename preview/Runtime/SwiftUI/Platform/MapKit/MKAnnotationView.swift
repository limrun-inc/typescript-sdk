/// The view of an annotation. Its middle is at the place, unless `centerOffset` moves it.
@MainActor @preconcurrency open class MKAnnotationView: UIView {
    open var annotation: (any MKAnnotation)?
    public let reuseIdentifier: String?
    open var image: UIImage? {
        didSet {
            picture.image = image
            frame.size = image?.size ?? .zero
            picture.frame = bounds
        }
    }
    open var centerOffset = CGPoint.zero, calloutOffset = CGPoint.zero
    /// Callouts are not shown yet.
    open var canShowCallout = false, isDraggable = false, isEnabled = true, clusteringIdentifier: String?
    open var leftCalloutAccessoryView: UIView?, rightCalloutAccessoryView: UIView?, detailCalloutAccessoryView: UIView?
    open var isSelected = false
    /// Everything shows here, also what iOS would leave out where it is crowded.
    open var displayPriority = MKFeatureDisplayPriority.required,
        zPriority = MKAnnotationViewZPriority.defaultUnselected
    private let picture = UIImageView()

    public required init(annotation: (any MKAnnotation)?, reuseIdentifier: String?) {
        (self.annotation, self.reuseIdentifier) = (annotation, reuseIdentifier)
        super.init(frame: .zero)
        addSubview(picture)
    }
    public required init?(coder: NSCoder) { nil }
    open func prepareForReuse() {}
    open func prepareForDisplay() {}
    open func setSelected(_ selected: Bool, animated: Bool) { isSelected = selected }
}

/// A balloon that points at the place, with the title below.
open class MKMarkerAnnotationView: MKAnnotationView {
    open var markerTintColor: UIColor? { didSet { refresh() } }
    open var glyphTintColor: UIColor? { didSet { refresh() } }
    open var glyphText: String? { didSet { refresh() } }
    open var glyphImage: UIImage? { didSet { refresh() } }
    open var titleVisibility = MKFeatureVisibility.adaptive { didSet { refresh() } }
    /// Subtitles are not shown yet.
    open var subtitleVisibility = MKFeatureVisibility.adaptive
    open override var annotation: (any MKAnnotation)? { didSet { refresh() } }
    private let balloon = HostingView { AnyView(EmptyView()) }

    public required init(annotation: (any MKAnnotation)?, reuseIdentifier: String?) {
        super.init(annotation: annotation, reuseIdentifier: reuseIdentifier)
        frame.size = MarkerBalloon.size
        centerOffset = CGPoint(x: 0, y: -MarkerBalloon.size.height / 2)
        displayPriority = .defaultLow
        balloon.frame = bounds
        addSubview(balloon)
        refresh()
    }
    public required init?(coder: NSCoder) { nil }
    open override func setSelected(_ selected: Bool, animated: Bool) {
        super.setSelected(selected, animated: animated)
        refresh()
    }
    private func refresh() {
        let tint = markerTintColor.map { AnyShapeStyle(Color($0).gradient) }
        let name: String? = titleVisibility == .hidden ? nil : annotation?.title
        let title = name.map { AnyView(Text(verbatim: $0)) }
        let glyph =
            if let glyphText {
                AnyView(Text(verbatim: glyphText))
            } else if let glyphImage {
                AnyView(Image(uiImage: glyphImage).renderingMode(.template))
            } else {
                AnyView(Image(systemName: "mappin"))
            }
        let colored = AnyView(glyph.foregroundStyle(Color(glyphTintColor ?? .white)))
        let isSelected = isSelected
        balloon.content = {
            AnyView(MarkerBalloon(glyph: colored, title: title, tint: tint, isSelected: isSelected))
        }
    }
}
open class MKPinAnnotationView: MKMarkerAnnotationView {
    open var pinTintColor: UIColor! {
        get { markerTintColor ?? .systemRed }
        set { markerTintColor = newValue }
    }
    open var animatesDrop = false
}
public enum MKFeatureVisibility: Int, Sendable { case adaptive, hidden, visible }
public struct MKFeatureDisplayPriority: RawRepresentable, Hashable, Sendable {
    public var rawValue: Float
    public init(rawValue: Float) { self.rawValue = rawValue }
    public init(_ value: Float) { rawValue = value }
    public static let required = Self(1000), defaultHigh = Self(750), defaultLow = Self(250)
}
public struct MKAnnotationViewZPriority: RawRepresentable, Hashable, Sendable {
    public var rawValue: Float
    public init(rawValue: Float) { self.rawValue = rawValue }
    public static let max = Self(rawValue: 1000), defaultUnselected = Self(rawValue: 500), min = Self(rawValue: 0)
}
