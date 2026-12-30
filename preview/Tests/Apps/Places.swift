import SwiftUI

enum Sort: String, CaseIterable { case name, date }

@main struct PlacesApp: App {
    var body: some Scene {
        WindowGroup {
            TabView {
                Trips().tabItem { Label("Trips", systemImage: "map") }
                Settings().tabItem { Label("Settings", systemImage: "gear") }
            }
        }
    }
}

struct Trips: View {
    var body: some View {
        NavigationStack {
            List(0..<40) { index in
                NavigationLink("Trip \(index)", value: index)
            }
            .navigationTitle("Trips")
            .navigationDestination(for: Int.self) { Trip(index: $0) }
        }
    }
}

struct Trip: View {
    let index: Int
    @State private var stars = 3
    var body: some View {
        VStack(spacing: 20) {
            Text("Stars: \(stars)")
            Button("Add a star") { stars += 1 }
            NavigationLink("Notes") { Notes() }
        }
        .navigationTitle("Trip \(index)")
    }
}

struct Notes: View {
    @State private var text = ""
    @State private var sort = Sort.name
    var body: some View {
        VStack(spacing: 20) {
            TextField("Note", text: $text)
            Text("Sorted by \(sort.rawValue)")
            Button("Sort by date") { sort = .date }
        }
        .padding()
        .navigationTitle("Notes")
    }
}

struct Settings: View {
    var body: some View { Text("Nothing to set") }
}

#Preview("Trips") { Trips() }
#Preview("One trip") { NavigationStack { Trip(index: 7) } }
#Preview("Settings") { Settings() }
