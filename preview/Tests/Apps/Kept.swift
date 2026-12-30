import SwiftUI

@main struct KeptApp: App {
    var body: some Scene { WindowGroup { ContentView() } }
}

struct Item: Identifiable {
    enum Kind { case plain, special(Int) }
    struct Mark {
        var name: String?
        var weight: Double
    }
    let id = UUID()
    var name: String
    var isDone = false
    var marks: [Mark] = []
}

struct ContentView: View {
    @State private var items = [Item(name: "Milk"), Item(name: "Bread")]
    @State private var chosen: Item?
    @State private var kind = Item.Kind.plain
    var body: some View {
        VStack {
            ForEach(items) { item in
                Text("\(item.name) \(item.isDone) \(item.marks.map { "\($0.name ?? "none") \($0.weight)" })")
            }
            Text("Chosen \(chosen?.name ?? "nothing")")
            Text("Kind \(String(describing: kind))")
            Button("Change") {
                items[0].name = "Oat milk"
                items[0].isDone = true
                items[0].marks = [.init(name: "a", weight: 1.5), .init(name: nil, weight: 2)]
                chosen = items[1]
                kind = .special(4)
            }
        }
    }
}
