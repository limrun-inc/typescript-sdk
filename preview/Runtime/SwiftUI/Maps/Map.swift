/// A map that one can move and zoom, on a plain grid: pictures of streets would need a service.
public struct Map<Content>: View {
    /// Where the app wants it. An initial position is a state, so that a later one changes nothing.
    @State private var initial: MapCameraPosition
    private let wanted: MapCameraPosition?
    private var camera: MapCameraPosition { wanted ?? initial }
    let modes: MapInteractionModes
    let marks: [_MapMark]
    /// Tells the app where a person moved the map.
    var report: (MapPlace, CGSize) -> Void = { _, _ in }
    /// Tells the app what the map shows once it fitted that into its size.
    var fitted: (MKCoordinateRegion) -> Void = { _ in }
    var select: ((AnyHashable?) -> Void)?
    var selected: AnyHashable?

    /// Where a person moved it.
    @State private var moved: MapPlace?
    /// Where it was as the fingers came down.
    @State private var start: MapPlace?
    @Environment(\.mapProxy) private var proxy
    @Environment(\.mapCameraActions) private var actions

    private init(
        wanted: MapCameraPosition? = nil, initial: MapCameraPosition = .automatic, modes: MapInteractionModes,
        marks: [_MapMark]
    ) {
        (self.wanted, self.modes, self.marks) = (wanted, modes, marks)
        _initial = State(initialValue: initial)
    }

    public var body: some View {
        GeometryReader { area in
            let size = area.size
            let place = moved ?? camera.place(in: size, content: marks.flatMap(\.places))
            let _ = proxy?.show(place, size, area)
            ZStack {
                MapGround(place: place, marks: marks)
                    .simultaneousGesture(TapGesture().onEnded { select?(nil) }, isEnabled: select != nil)
                ForEach(standing, id: \.offset) { _, mark in
                    MapMarkView(mark: mark, isSelected: mark.tag != nil && mark.tag == selected)
                        .modifier(MapTap(tag: mark.tag, select: select))
                        .position(place.point(mark.places[0], in: size))
                }
            }
            .gesture(pan(place, size), isEnabled: modes.contains(.pan))
            .simultaneousGesture(zoom(place, size), isEnabled: modes.contains(.zoom))
            .onChange(of: place, initial: true) { tell(place, size, hasEnded: start == nil) }
            .onChange(of: camera) {
                if !camera.positionedByUser { moved = nil }
            }
            .onAppear {
                MapPlace.warn()
                fitted(place.region(in: size))
            }
        }
        .clipped()
    }

    private var standing: [(offset: Int, element: _MapMark)] {
        marks.enumerated().filter {
            switch $0.element.kind {
            case .view, .marker: true
            case .line, .circle: false
            }
        }.map { ($0.offset, $0.element) }
    }

    private func pan(_ place: MapPlace, _ size: CGSize) -> some Gesture {
        DragGesture().onChanged {
            // What it took to tell a drag from a tap does not move the map.
            if start == nil {
                start = place.moved(by: CGSize(width: -$0.translation.width, height: -$0.translation.height))
            }
            moved = start?.moved(by: $0.translation)
        }.onEnded { _ in end(size) }
    }
    private func zoom(_ place: MapPlace, _ size: CGSize) -> some Gesture {
        MagnifyGesture().onChanged {
            if start == nil { start = place }
            moved = start?.zoomed(by: $0.magnification, at: $0.startLocation, in: size)
        }.onEnded { _ in end(size) }
    }
    private func end(_ size: CGSize) {
        start = nil
        guard let moved else { return }
        report(moved, size)
        tell(moved, size, hasEnded: true)
    }
    private func tell(_ place: MapPlace, _ size: CGSize, hasEnded: Bool) {
        let region = place.region(in: size)
        let distance = Double(size.height) / place.pointsPerMeter / MapCamera.view
        let camera = MapCamera(centerCoordinate: region.center, distance: distance)
        for action in actions where hasEnded || action.frequency == .continuous {
            action.run(MapCameraUpdateContext(camera: camera, region: region))
        }
    }
}

private struct MapTap: ViewModifier {
    let tag: AnyHashable?, select: ((AnyHashable?) -> Void)?
    func body(content: Content) -> some View {
        content.simultaneousGesture(TapGesture().onEnded { select?(tag) }, isEnabled: tag != nil && select != nil)
    }
}

/// The grid, and lines and circles on it.
private struct MapGround: View {
    let place: MapPlace, marks: [_MapMark]
    var body: some View {
        Canvas { context, size in
            context.fill(Path(CGRect(origin: .zero, size: size)), with: .color(Color(.secondarySystemBackground)))
            context.stroke(place.grid(in: size), with: .color(Color(.separator)), lineWidth: 0.5)
            for mark in marks {
                let shape: Path
                switch mark.kind {
                case .line(let places, let isClosed):
                    var line = Path()
                    line.addLines(places.map { place.point($0, in: size) })
                    if isClosed { line.closeSubpath() }
                    shape = line
                case .circle(let center, let radius):
                    let middle = place.point(center, in: size)
                    let across = CGFloat(2 * radius * place.pointsPerMeter)
                    shape = Path(
                        ellipseIn: CGRect(
                            x: middle.x - across / 2, y: middle.y - across / 2, width: across, height: across))
                case .view, .marker: continue
                }
                var isLine = false
                if case .line(_, isClosed: false) = mark.kind { isLine = true }
                if !isLine, mark.fill != nil || mark.stroke == nil {
                    context.fill(shape, with: .style(mark.fill ?? AnyShapeStyle(Color.blue.opacity(0.3))))
                }
                if let (style, pen) = mark.stroke {
                    context.stroke(shape, with: .style(style), style: pen)
                } else if isLine {
                    context.stroke(shape, with: .style(mark.fill ?? AnyShapeStyle(.blue)), lineWidth: 2)
                }
            }
        }
    }
}

/// A balloon or a view, laid out so that its middle is at its place.
private struct MapMarkView: View {
    let mark: _MapMark, isSelected: Bool

    var body: some View {
        Color.clear.frame(width: 0, height: 0).overlay {
            switch mark.kind {
            case .marker(let glyph, _):
                MarkerBalloon(glyph: glyph, title: mark.title, tint: mark.tint, isSelected: isSelected)
                    .offset(y: -MarkerBalloon.size.height / 2)
            case .view(let content, _, let anchor):
                content.overlay(alignment: .bottom) { MarkerTitle(title: mark.title) }
                    .fixedSize()
                    .alignmentGuide(HorizontalAlignment.center) { $0.width * anchor.x }
                    .alignmentGuide(VerticalAlignment.center) { $0.height * anchor.y }
            default: EmptyView()
            }
        }
    }
}

// MARK: Making maps

extension Map where Content == _MapMarks {
    public init<C: MapContent>(
        initialPosition: MapCameraPosition = .automatic, bounds: MapCameraBounds? = nil,
        interactionModes: MapInteractionModes = .all, scope: Namespace.ID? = nil, @MapContentBuilder content: () -> C
    ) {
        self.init(initial: initialPosition, modes: interactionModes, marks: content()._marks)
    }
    public init(
        initialPosition: MapCameraPosition = .automatic, bounds: MapCameraBounds? = nil,
        interactionModes: MapInteractionModes = .all, scope: Namespace.ID? = nil
    ) {
        self.init(initial: initialPosition, modes: interactionModes, marks: [])
    }
    public init<C: MapContent>(
        position: Binding<MapCameraPosition>, bounds: MapCameraBounds? = nil,
        interactionModes: MapInteractionModes = .all, scope: Namespace.ID? = nil, @MapContentBuilder content: () -> C
    ) {
        self.init(wanted: position.wrappedValue, modes: interactionModes, marks: content()._marks)
        report = { place, size in
            position.wrappedValue = MapCameraPosition(kind: .region(place.region(in: size)), positionedByUser: true)
        }
    }
    public init(
        position: Binding<MapCameraPosition>, bounds: MapCameraBounds? = nil,
        interactionModes: MapInteractionModes = .all, scope: Namespace.ID? = nil
    ) {
        self.init(position: position, bounds: bounds, interactionModes: interactionModes) {}
    }
    public init<C: MapContent, Tag: Hashable>(
        initialPosition: MapCameraPosition = .automatic, bounds: MapCameraBounds? = nil,
        interactionModes: MapInteractionModes = .all, selection: Binding<Tag?>, scope: Namespace.ID? = nil,
        @MapContentBuilder content: () -> C
    ) {
        self.init(initialPosition: initialPosition, interactionModes: interactionModes, content: content)
        choose(selection)
    }
    public init<C: MapContent, Tag: Hashable>(
        position: Binding<MapCameraPosition>, bounds: MapCameraBounds? = nil,
        interactionModes: MapInteractionModes = .all, selection: Binding<Tag?>, scope: Namespace.ID? = nil,
        @MapContentBuilder content: () -> C
    ) {
        self.init(position: position, interactionModes: interactionModes, content: content)
        choose(selection)
    }
    private mutating func choose<Tag: Hashable>(_ selection: Binding<Tag?>) {
        selected = selection.wrappedValue.map(AnyHashable.init)
        select = { tag in selection.wrappedValue = tag.flatMap { $0.base as? Tag } }
    }

    public init(
        coordinateRegion: Binding<MKCoordinateRegion>, interactionModes: MapInteractionModes = .all,
        showsUserLocation: Bool = false, userTrackingMode: Binding<MapUserTrackingMode>? = nil
    ) {
        self.init(region: coordinateRegion, modes: interactionModes, marks: [])
    }
    public init<Items: RandomAccessCollection, A: MapAnnotationProtocol>(
        coordinateRegion: Binding<MKCoordinateRegion>, interactionModes: MapInteractionModes = .all,
        showsUserLocation: Bool = false, userTrackingMode: Binding<MapUserTrackingMode>? = nil,
        annotationItems: Items, annotationContent: @escaping (Items.Element) -> A
    ) where Items.Element: Identifiable {
        let marks = annotationItems.flatMap { annotationContent($0)._marks }
        self.init(region: coordinateRegion, modes: interactionModes, marks: marks)
    }
    private init(region: Binding<MKCoordinateRegion>, modes: MapInteractionModes, marks: [_MapMark]) {
        // The map writes back what it shows, which is not a wish of the app.
        let given = region.wrappedValue
        self.init(wanted: .region(given), modes: modes, marks: marks)
        report = { region.wrappedValue = $0.region(in: $1) }
        fitted = { region.wrappedValue = $0 }
    }
}
public enum MapUserTrackingMode: Sendable { case none, follow }
public struct MapCameraBounds: Sendable {
    public init(
        centerCoordinateBounds: MKCoordinateRegion? = nil, minimumDistance: Double? = nil,
        maximumDistance: Double? = nil
    ) {}
}

// MARK: Reading maps

/// Answers which point of a map is which place of the world.
@MainActor public final class MapProxy {
    private var place: MapPlace?, size = CGSize.zero, area: GeometryProxy?
    func show(_ place: MapPlace, _ size: CGSize, _ area: GeometryProxy) {
        (self.place, self.size, self.area) = (place, size, area)
    }
    private func corner(in space: some CoordinateSpaceProtocol) -> CGPoint { area?.frame(in: space).origin ?? .zero }

    public func convert(_ point: CGPoint, from space: some CoordinateSpaceProtocol) -> CLLocationCoordinate2D? {
        let corner = corner(in: space)
        return place?.coordinate(at: CGPoint(x: point.x - corner.x, y: point.y - corner.y), in: size)
    }
    public func convert(_ place: CLLocationCoordinate2D, to space: some CoordinateSpaceProtocol) -> CGPoint? {
        let corner = corner(in: space)
        return self.place.map { $0.point(place, in: size) }.map { CGPoint(x: $0.x + corner.x, y: $0.y + corner.y) }
    }
}
public struct MapReader<Content: View>: View {
    private let content: (MapProxy) -> Content
    @State private var proxy = MapProxy()
    public init(@ViewBuilder content: @escaping (MapProxy) -> Content) { self.content = content }
    public var body: some View { content(proxy).environment(\.mapProxy, proxy) }
}

struct MapCameraAction {
    let frequency: MapCameraUpdateFrequency, run: (MapCameraUpdateContext) -> Void
}
private struct MapProxyKey: EnvironmentKey { static var defaultValue: MapProxy? { nil } }
private struct MapCameraActionsKey: EnvironmentKey { static var defaultValue: [MapCameraAction] { [] } }
extension EnvironmentValues {
    var mapProxy: MapProxy? {
        get { self[MapProxyKey.self] }
        set { self[MapProxyKey.self] = newValue }
    }
    var mapCameraActions: [MapCameraAction] {
        get { self[MapCameraActionsKey.self] }
        set { self[MapCameraActionsKey.self] = newValue }
    }
}
extension View {
    public func onMapCameraChange(
        frequency: MapCameraUpdateFrequency = .onEnd, _ action: @escaping (MapCameraUpdateContext) -> Void
    ) -> some View {
        transformEnvironment(\.mapCameraActions) { $0.append(MapCameraAction(frequency: frequency, run: action)) }
    }
    public func onMapCameraChange(
        frequency: MapCameraUpdateFrequency = .onEnd, _ action: @escaping () -> Void
    ) -> some View {
        onMapCameraChange(frequency: frequency) { _ in action() }
    }
}
