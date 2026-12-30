import MapKit
import SwiftUI

/// A ride on UIKit's map. See Specs/Platform/Maps.md for what Apple's gives.
@main struct RoutesApp: App {
    var body: some Scene { WindowGroup { Routes() } }
}

private let ride = [
    CLLocationCoordinate2D(latitude: 41, longitude: 29), CLLocationCoordinate2D(latitude: 41.1, longitude: 29.1),
    CLLocationCoordinate2D(latitude: 41, longitude: 29.2),
]

struct RouteMap: UIViewRepresentable {
    let showsRide: Bool
    let select: (String) -> Void

    func makeCoordinator() -> Coordinator { Coordinator(select) }
    func makeUIView(context: Context) -> MKMapView {
        let map = MKMapView()
        map.delegate = context.coordinator
        return map
    }
    func updateUIView(_ map: MKMapView, context: Context) {
        map.removeOverlays(map.overlays)
        map.removeAnnotations(map.annotations)
        guard showsRide else { return }
        let line = MKPolyline(coordinates: ride, count: ride.count)
        map.addOverlay(line)
        map.addOverlay(MKCircle(center: ride[1], radius: 2000))
        for (place, name) in [(ride[0], "Start"), (ride[2], "End")] {
            let point = MKPointAnnotation()
            (point.coordinate, point.title) = (place, name)
            map.addAnnotation(point)
        }
        let room = UIEdgeInsets(top: 50, left: 50, bottom: 50, right: 50)
        map.setVisibleMapRect(line.boundingMapRect, edgePadding: room, animated: false)
    }

    final class Coordinator: NSObject, MKMapViewDelegate {
        private let select: (String) -> Void
        init(_ select: @escaping (String) -> Void) { self.select = select }

        func mapView(_ mapView: MKMapView, viewFor annotation: MKAnnotation) -> MKAnnotationView? {
            guard annotation.title == "End" else { return nil }
            let known = mapView.dequeueReusableAnnotationView(withIdentifier: "dot")
            let view = known ?? MKAnnotationView(annotation: annotation, reuseIdentifier: "dot")
            view.annotation = annotation
            view.image = UIGraphicsImageRenderer(size: CGSize(width: 24, height: 24)).image { context in
                UIColor.systemGreen.setFill()
                context.cgContext.fillEllipse(in: CGRect(x: 0, y: 0, width: 24, height: 24))
            }
            return view
        }
        func mapView(_ mapView: MKMapView, didSelect view: MKAnnotationView) {
            if let title = view.annotation?.title { select(title ?? "") }
        }
        func mapView(_ mapView: MKMapView, rendererFor overlay: MKOverlay) -> MKOverlayRenderer {
            if let line = overlay as? MKPolyline {
                let renderer = MKPolylineRenderer(polyline: line)
                renderer.strokeColor = .systemBlue
                renderer.lineWidth = 8
                return renderer
            }
            let renderer = MKCircleRenderer(overlay: overlay)
            renderer.fillColor = .systemRed
            renderer.alpha = 0.5
            return renderer
        }
    }
}

struct Routes: View {
    @State private var showsRide = true
    @State private var chosen = "nothing"
    @State private var snapshot: UIImage?
    @State private var start = CGPoint.zero

    var body: some View {
        VStack(alignment: .leading) {
            RouteMap(showsRide: showsRide) { chosen = $0 }.frame(width: 300, height: 300)
            ForEach(numbers, id: \.self) { Text($0) }
            if let snapshot {
                Image(uiImage: snapshot)
                Text("Starts at \(Int(start.x)) \(Int(start.y)) of \(Int(snapshot.size.width))")
            }
            Text("Chosen \(chosen)")
            Button("Clear") { showsRide = false }
        }
        .task {
            let options = MKMapSnapshotter.Options()
            options.mapRect = MKPolyline(coordinates: ride, count: ride.count).boundingMapRect
            options.size = CGSize(width: 100, height: 100)
            guard let made = try? await MKMapSnapshotter(options: options).start() else { return }
            (snapshot, start) = (made.image, made.point(for: ride[0]))
        }
    }

    private var numbers: [String] {
        let line = MKPolyline(coordinates: ride, count: ride.count)
        let rect = line.boundingMapRect
        let (point, circle) = (MKMapPoint(ride[0]), MKCircle(center: ride[0], radius: 1000).boundingMapRect)
        return [
            "Point \(Int(point.x)) \(Int(point.y))", "Rect \(Int(rect.width)) \(Int(rect.height))",
            "Circle \(Int(circle.width / 10))", String(format: "Middle %.4f %.4f", line.coordinate.latitude, 29.1),
        ]
    }
}
