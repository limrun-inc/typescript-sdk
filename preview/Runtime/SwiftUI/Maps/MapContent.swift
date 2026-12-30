/// What a map shows at places of the world.
@MainActor @preconcurrency public protocol MapContent {
    associatedtype Body: MapContent
    @MapContentBuilder var body: Body { get }
    var _marks: [_MapMark] { get }
}
extension MapContent {
    public var _marks: [_MapMark] { body._marks }
}
extension Never: MapContent { public var _marks: [_MapMark] { [] } }
extension MapContent where Body == Never { public var body: Never { fatalError() } }

/// One thing on a map.
public struct _MapMark {
    enum Kind {
        /// A view that has its anchor at a place, and its title below.
        case view(AnyView, at: CLLocationCoordinate2D, UnitPoint)
        /// A balloon that points at a place.
        case marker(AnyView, at: CLLocationCoordinate2D)
        case line([CLLocationCoordinate2D], isClosed: Bool)
        case circle(CLLocationCoordinate2D, radius: Double)
    }
    let kind: Kind
    var title: AnyView?
    var tint: AnyShapeStyle?, fill: AnyShapeStyle?, stroke: (AnyShapeStyle, StrokeStyle)?
    var tag: AnyHashable?, id: [AnyHashable] = []

    var places: [CLLocationCoordinate2D] {
        switch kind {
        case .view(_, let place, _), .marker(_, let place), .circle(let place, _): [place]
        case .line(let places, _): places
        }
    }
}

@resultBuilder @MainActor @preconcurrency public enum MapContentBuilder {
    public static func buildExpression<C: MapContent>(_ c: C) -> C { c }
    public static func buildBlock() -> _MapMarks { _MapMarks([]) }
    public static func buildBlock<C: MapContent>(_ c: C) -> C { c }
    @_disfavoredOverload
    public static func buildBlock<each C: MapContent>(_ c: repeat each C) -> _MapMarks {
        var marks: [_MapMark] = []
        repeat marks += (each c)._marks
        return _MapMarks(marks)
    }
    public static func buildIf<C: MapContent>(_ c: C?) -> C? { c }
    public static func buildEither<A: MapContent>(first: A) -> _MapMarks { _MapMarks(first._marks) }
    public static func buildEither<B: MapContent>(second: B) -> _MapMarks { _MapMarks(second._marks) }
    public static func buildLimitedAvailability<C: MapContent>(_ c: C) -> _MapMarks { _MapMarks(c._marks) }
}
public struct _MapMarks: MapContent {
    public let _marks: [_MapMark]
    init(_ marks: [_MapMark]) { _marks = marks }
}
extension Optional: MapContent where Wrapped: MapContent {
    public var _marks: [_MapMark] { self?._marks ?? [] }
}
extension Group: MapContent where Content: MapContent {
    public init(@MapContentBuilder content: () -> Content) { self.init(content: content()) }
    public var _marks: [_MapMark] { content._marks }
}
extension ForEach: MapContent where Content: MapContent {
    public init(
        _ data: Data, id: KeyPath<Data.Element, ID>, @MapContentBuilder content: @escaping (Data.Element) -> Content
    ) {
        self.init(data: data, id: { $0[keyPath: id] }, content: content)
    }
    public init(_ data: Data, @MapContentBuilder content: @escaping (Data.Element) -> Content)
    where Data.Element: Identifiable, ID == Data.Element.ID {
        self.init(data: data, id: { $0.id }, content: content)
    }
    public init(_ data: Range<Int>, @MapContentBuilder content: @escaping (Int) -> Content)
    where Data == Range<Int>, ID == Int {
        self.init(data: data, id: { $0 }, content: content)
    }
    public var _marks: [_MapMark] {
        data.flatMap { element in
            let id = AnyHashable(id(element))
            return content(element)._marks.map { mark in
                var mark = mark
                mark.id.append(id)
                if mark.tag == nil { mark.tag = id }
                return mark
            }
        }
    }
}

extension MapContent {
    private func changed(_ change: (inout _MapMark) -> Void) -> some MapContent {
        _MapMarks(
            _marks.map {
                var mark = $0
                change(&mark)
                return mark
            })
    }
    public func tint<S: ShapeStyle>(_ style: S) -> some MapContent {
        changed { $0.tint = $0.tint ?? AnyShapeStyle(style) }
    }
    public func tag<V: Hashable>(_ tag: V) -> some MapContent { changed { $0.tag = AnyHashable(tag) } }
    public func foregroundStyle<S: ShapeStyle>(_ style: S) -> some MapContent {
        changed { $0.fill = $0.fill ?? AnyShapeStyle(style) }
    }
    public func stroke<S: ShapeStyle>(_ style: S, lineWidth: CGFloat = 1) -> some MapContent {
        stroke(style, style: StrokeStyle(lineWidth: lineWidth))
    }
    public func stroke<S: ShapeStyle>(_ content: S, style: StrokeStyle) -> some MapContent {
        changed { $0.stroke = (AnyShapeStyle(content), style) }
    }
    public func annotationTitles(_ visibility: Visibility = .automatic) -> some MapContent {
        changed { if visibility == .hidden { $0.title = nil } }
    }
    public func annotationSubtitles(_ visibility: Visibility = .automatic) -> some MapContent { self }
    public func mapOverlayLevel(level: MKOverlayLevel) -> some MapContent { self }
}

private protocol TitleAndIcon {}
extension Label: TitleAndIcon {}

public struct Marker<Label: View>: MapContent {
    public let _marks: [_MapMark]
    private init(_ title: some View, _ glyph: some View, _ place: CLLocationCoordinate2D) {
        _marks = [_MapMark(kind: .marker(AnyView(glyph), at: place), title: AnyView(title))]
    }
    public init(coordinate: CLLocationCoordinate2D, @ViewBuilder label: () -> Label) {
        let label = label()
        if label is any TitleAndIcon {
            self.init(label.labelStyle(.titleOnly), label.labelStyle(.iconOnly), coordinate)
        } else {
            self.init(label, Image(systemName: "mappin"), coordinate)
        }
    }
}
extension Marker where Label == Text {
    public init(_ title: LocalizedStringKey, coordinate: CLLocationCoordinate2D) {
        self.init(Text(title), Image(systemName: "mappin"), coordinate)
    }
    @_disfavoredOverload public init(_ title: some StringProtocol, coordinate: CLLocationCoordinate2D) {
        self.init(Text(title), Image(systemName: "mappin"), coordinate)
    }
    public init(_ title: LocalizedStringKey, monogram: Text, coordinate: CLLocationCoordinate2D) {
        self.init(Text(title), monogram, coordinate)
    }
    @_disfavoredOverload
    public init(_ title: some StringProtocol, monogram: Text, coordinate: CLLocationCoordinate2D) {
        self.init(Text(title), monogram, coordinate)
    }
}
extension Marker where Label == SwiftUI.Label<Text, Image> {
    public init(_ title: LocalizedStringKey, systemImage: String, coordinate: CLLocationCoordinate2D) {
        self.init(Text(title), Image(systemName: systemImage), coordinate)
    }
    @_disfavoredOverload
    public init(_ title: some StringProtocol, systemImage: String, coordinate: CLLocationCoordinate2D) {
        self.init(Text(title), Image(systemName: systemImage), coordinate)
    }
    public init(_ title: LocalizedStringKey, image: String, coordinate: CLLocationCoordinate2D) {
        self.init(Text(title), Image(image).resizable().scaledToFit(), coordinate)
    }
    @_disfavoredOverload
    public init(_ title: some StringProtocol, image: String, coordinate: CLLocationCoordinate2D) {
        self.init(Text(title), Image(image).resizable().scaledToFit(), coordinate)
    }
}

public struct Annotation<Label: View, Content: View>: MapContent {
    public let _marks: [_MapMark]
    public init(
        coordinate: CLLocationCoordinate2D, anchor: UnitPoint = .center, @ViewBuilder content: () -> Content,
        @ViewBuilder label: () -> Label
    ) {
        _marks = [_MapMark(kind: .view(AnyView(content()), at: coordinate, anchor), title: AnyView(label()))]
    }
}
extension Annotation where Label == Text {
    public init(
        _ title: LocalizedStringKey, coordinate: CLLocationCoordinate2D, anchor: UnitPoint = .center,
        @ViewBuilder content: () -> Content
    ) {
        self.init(coordinate: coordinate, anchor: anchor, content: content) { Text(title) }
    }
    @_disfavoredOverload
    public init(
        _ title: some StringProtocol, coordinate: CLLocationCoordinate2D, anchor: UnitPoint = .center,
        @ViewBuilder content: () -> Content
    ) {
        self.init(coordinate: coordinate, anchor: anchor, content: content) { Text(title) }
    }
}
/// The blue dot. Nobody knows where the user is, so there is none.
public struct UserAnnotation: MapContent {
    public init() {}
    public var _marks: [_MapMark] { [] }
}

public struct MapCircle: MapContent {
    public let _marks: [_MapMark]
    public init(center: CLLocationCoordinate2D, radius: CLLocationDistance) {
        _marks = [_MapMark(kind: .circle(center, radius: radius))]
    }
}
public struct MapPolygon: MapContent {
    public let _marks: [_MapMark]
    public init(coordinates: [CLLocationCoordinate2D]) {
        _marks = [_MapMark(kind: .line(coordinates, isClosed: true))]
    }
}
public struct MapPolyline: MapContent {
    public enum ContourStyle: Sendable { case straight, geodesic }
    public let _marks: [_MapMark]
    public init(coordinates: [CLLocationCoordinate2D], contourStyle: ContourStyle = .straight) {
        _marks = [_MapMark(kind: .line(coordinates, isClosed: false))]
    }
    public init(_ polyline: MKPolyline) { self.init(coordinates: polyline.places) }
}

// MARK: As maps were made before iOS 17

@MainActor @preconcurrency public protocol MapAnnotationProtocol { var _marks: [_MapMark] { get } }
public struct MapMarker: MapAnnotationProtocol {
    public let _marks: [_MapMark]
    public init(coordinate: CLLocationCoordinate2D, tint: Color? = nil) {
        _marks = [
            _MapMark(
                kind: .marker(AnyView(Image(systemName: "mappin")), at: coordinate), tint: tint.map(AnyShapeStyle.init))
        ]
    }
}
public struct MapPin: MapAnnotationProtocol {
    public let _marks: [_MapMark]
    public init(coordinate: CLLocationCoordinate2D, tint: Color? = nil) {
        _marks = MapMarker(coordinate: coordinate, tint: tint)._marks
    }
}
public struct MapAnnotation<Content: View>: MapAnnotationProtocol {
    public let _marks: [_MapMark]
    public init(
        coordinate: CLLocationCoordinate2D, anchorPoint: CGPoint = CGPoint(x: 0.5, y: 0.5),
        @ViewBuilder content: () -> Content
    ) {
        _marks = [
            _MapMark(
                kind: .view(AnyView(content()), at: coordinate, UnitPoint(x: anchorPoint.x, y: anchorPoint.y)))
        ]
    }
}
