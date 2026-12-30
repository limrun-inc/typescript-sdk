public struct MapStyle: Sendable {
    public static var standard: Self { .init() }
    public static var imagery: Self { .init() }
    public static var hybrid: Self { .init() }
}
extension View {
    public func mapStyle(_ style: MapStyle) -> some View { ignored() }

    public func mapControls(@ViewBuilder _ content: () -> some View) -> some View { ignored() }

    public func mapControlVisibility(_ visibility: Visibility) -> some View { ignored() }
}
public struct MapUserLocationButton: View {
    public init() {}
    public var body: some View { EmptyView() }
}
public struct MapCompass: View {
    public init() {}
    public var body: some View { EmptyView() }
}
public struct MapScaleView: View {
    public init() {}
    public var body: some View { EmptyView() }
}
public struct MapPitchToggle: View {
    public init() {}
    public var body: some View { EmptyView() }
}
