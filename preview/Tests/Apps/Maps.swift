import MapKit
import SwiftUI

/// A map that one moves, zooms, taps and reads. See Specs/Platform/Maps.md for what iOS does.
@main struct MapsApp: App {
    var body: some Scene { WindowGroup { Maps() } }
}

struct Maps: View {
    @State private var position = MapCameraPosition.region(
        MKCoordinateRegion(center: .park, span: MKCoordinateSpan(latitudeDelta: 0.02, longitudeDelta: 0.02)))
    @State private var shown = "nothing"
    @State private var chosen: String?
    @State private var tapped = "nothing"
    @StateObject private var finder = Finder()

    var body: some View {
        VStack {
            MapReader { proxy in
                Map(position: $position, selection: $chosen) {
                    Marker("Park", coordinate: .park).tag("park")
                    Annotation("Cafe", coordinate: .cafe) { Color.green.frame(width: 30, height: 30) }
                }
                .onMapCameraChange { shown = "\(text($0.region.center)) \(Int($0.camera.distance / 100))" }
                .onTapGesture { point in tapped = proxy.convert(point, from: .local).map(text) ?? "nothing" }
            }
            .frame(width: 400, height: 400)
            Text("Shows \(shown)")
            Text("By a person: \(position.positionedByUser ? "yes" : "no")")
            Text("Chosen: \(chosen ?? "none")")
            Text("Tapped \(tapped)")
            Text("Location: \(finder.answer)")
            Button("Go to the cafe") { position = .camera(MapCamera(centerCoordinate: .cafe, distance: 1000)) }
            Button("Find me") { finder.find() }
        }
    }

    private func text(_ place: CLLocationCoordinate2D) -> String {
        String(format: "%.4f,%.4f", place.latitude, place.longitude)
    }
}

extension CLLocationCoordinate2D {
    static let park = CLLocationCoordinate2D(latitude: 37.3348, longitude: -122.009)
    static let cafe = CLLocationCoordinate2D(latitude: 37.3388, longitude: -122.003)
}

final class Finder: NSObject, ObservableObject, CLLocationManagerDelegate {
    @Published var answer = "not asked"
    private let manager = CLLocationManager()
    override init() {
        super.init()
        manager.delegate = self
    }
    func find() { manager.requestWhenInUseAuthorization() }
    func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
        if manager.authorizationStatus == .denied { answer = "denied" }
    }
}
