import SwiftUI

/// Something for every command of the command line to do.
@main struct CommandsApp: App {
    var body: some Scene { WindowGroup { Commands() } }
}

struct Commands: View {
    @State private var cities = ["Oslo", "Kyoto", "Lisbon"]
    @State private var city = "Rome"
    @State private var volume = 0.2
    @State private var link = "none"
    @State private var isLate = false

    var body: some View {
        List {
            ForEach(cities, id: \.self) { CityRow(name: $0) }
                .onDelete { cities.remove(atOffsets: $0) }
            TextField("City", text: $city)
                .onSubmit { cities.append(city) }
            Slider(value: $volume) { Text("Volume") }
            Text("Volume is \(Int((volume * 10).rounded()))")
            Button("Add a city") {
                print("adding")
                Task {
                    try await Task.sleep(for: .seconds(1))
                    isLate = true
                }
            }
            .accessibilityIdentifier("add")
            Button("Add a country") {}
            Text("Hold me").contextMenu { Button("Copy") {} }
            Text("Link: \(link)")
            if isLate { Text("Arrived") }
        }
        .onOpenURL { link = $0.host() ?? "?" }
    }
}

struct CityRow: View {
    let name: String
    var body: some View { Text(name) }
}
