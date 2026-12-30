import AVFoundation
import MapKit
import SwiftUI
import VisionKit

@main struct CameraApp: App {
    var body: some Scene { WindowGroup { ContentView() } }
}

struct ContentView: View {
    @State private var answers: [String] = []
    var body: some View {
        VStack { ForEach(answers, id: \.self) { Text($0) } }
            .task {
                let hasAccess = await AVCaptureDevice.requestAccess(for: .video)
                answers.append("Camera \(AVCaptureDevice.default(for: .video) != nil) \(hasAccess)")
                answers.append("Scanner \(DataScannerViewController.isSupported)")
                let request = MKLocalSearch.Request()
                request.naturalLanguageQuery = "Berlin"
                do {
                    _ = try await MKLocalSearch(request: request).start()
                } catch { answers.append("Search failed \(error is MKError)") }
            }
    }
}
