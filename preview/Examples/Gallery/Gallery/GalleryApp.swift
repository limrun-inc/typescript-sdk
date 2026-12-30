import SwiftUI

@main
struct GalleryApp: App {
    @State private var store = TripStore()
    var body: some Scene {
        WindowGroup { RootView().environment(store) }
    }
}

struct RootView: View {
    @State private var tab = "trips"
    var body: some View {
        TabView(selection: $tab) {
            Tab("Trips", systemImage: "airplane", value: "trips") { TripsView() }
            Tab("Motion", systemImage: "sparkles", value: "motion") { MotionView() }
            Tab("Settings", systemImage: "gearshape", value: "settings") { SettingsView() }
        }
        .tint(.brand)
    }
}
