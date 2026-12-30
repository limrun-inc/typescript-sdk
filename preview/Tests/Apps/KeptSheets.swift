import SwiftUI

@main struct KeptSheetsApp: App {
    var body: some Scene { WindowGroup { SheetsHome() } }
}

struct Cake: Identifiable, Hashable {
    let id = UUID()
    var name: String
}
enum Page: Identifiable {
    case help, cake(Cake)
    var id: String { "\(self)" }
}
@Observable final class Kitchen {
    var isOpen = false
    var count = 1
    var page = Page.help
}
final class Shelf: ObservableObject {
    @Published var chosen: Cake?
    @Published var names = ["Plain"]
}

struct SheetsHome: View {
    @State private var isAdding = false
    @State private var cake: Cake?
    @State private var page: Page?
    @State private var asks = false
    @State private var kitchen = Kitchen()
    @StateObject private var shelf = Shelf()
    var body: some View {
        VStack(spacing: 16) {
            Button("Add") { isAdding = true }
            Button("Cake") { cake = Cake(name: "Lemon") }
            Button("Help") { page = .cake(Cake(name: "Paged")) }
            Button("Ask") { asks = true }
            Button("Kitchen") {
                kitchen = Kitchen()
                (kitchen.isOpen, kitchen.count, kitchen.page) = (true, 5, .cake(Cake(name: "Nut")))
            }
            Button("Shelf") {
                shelf.names.append("Nut")
                shelf.chosen = Cake(name: "Nut")
            }
        }
        .sheet(isPresented: $isAdding) { Adding() }
        .sheet(item: $cake) { Text("Cake \($0.name)") }
        .fullScreenCover(item: $page) { page in
            switch page {
            case .help: Text("Help page")
            case .cake(let cake): Text("Page of \(cake.name)")
            }
        }
        .alert("Sure?", isPresented: $asks) { Button("Yes") {} }
        .sheet(isPresented: $kitchen.isOpen) { Text("Kitchen \(kitchen.count)") }
        .sheet(item: $shelf.chosen) { Text("Shelf \($0.name) of \(shelf.names.count)") }
    }
}

struct Adding: View {
    @State private var name = ""
    @State private var steps = 0
    var body: some View {
        NavigationStack {
            Form {
                TextField("Name", text: $name)
                Button("Step \(steps)") { steps += 1 }
            }
            .navigationTitle("New cake")
        }
    }
}
