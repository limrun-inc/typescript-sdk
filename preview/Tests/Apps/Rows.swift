import SwiftUI

/// Lists with rows that open, that a person removes or chooses, and controls that go with them.
@main struct RowsApp: App {
    var body: some Scene { WindowGroup { Rows() } }
}

struct Folder: Identifiable {
    let name: String
    var folders: [Folder]?
    var id: String { name }
}

struct Rows: View {
    @State private var plants = ["Fern", "Ivy", "Moss"].map { Folder(name: $0) }
    @State private var chosen: Set<String> = []
    @State private var days: Set<DateComponents> = []
    private let folders = [Folder(name: "Work", folders: [Folder(name: "Plans"), Folder(name: "Bills")])]
    private let start = Date()

    var body: some View {
        ScrollView {
            Text(try! AttributedString(markdown: "# Some **bold** and *thin*\nwords [here](https://example.com)"))
            List(folders, children: \.folders) { Text($0.name) }.frame(height: 170)
            List($plants, editActions: .all) { $plant in Text(plant.name) }.frame(height: 170)
            List(plants, selection: $chosen) { Text($0.name + "!") }.frame(height: 170)
            Text("Chosen: \(chosen.sorted().joined(separator: " ")), days: \(days.count)")
            ProgressView(timerInterval: start...start.addingTimeInterval(60)) { Text("Tea") }
            MultiDatePicker("Days", selection: $days)
            RoundedRectangle(cornerRadius: 4).strokeBorder(.primary.opacity(0.2), lineWidth: 2).frame(height: 10)
        }
        .padding(.horizontal)
    }
}
