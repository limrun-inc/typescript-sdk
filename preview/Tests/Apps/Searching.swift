import SwiftUI

@main struct SearchingApp: App {
    var body: some Scene { WindowGroup { ContentView() } }
}

struct ContentView: View {
    @State private var isInTab = false
    var body: some View {
        if isInTab {
            TabView {
                NavigationStack { Fruit(isInTab: $isInTab) }.tabItem { Label("Fruit", systemImage: "leaf") }
                Text("Other").tabItem { Label("Other", systemImage: "star") }
            }
        } else {
            NavigationStack { Fruit(isInTab: $isInTab) }
        }
    }
}

struct Fruit: View {
    @Binding var isInTab: Bool
    @State private var query = ""
    @State private var searched = "nothing"
    @State private var size = 0
    private let all = ["Apple", "Banana", "Cherry", "Date", "Elderberry", "Fig", "Grape"]

    var body: some View {
        List {
            Results(searched: searched, size: size)
            ForEach(all.filter { query.isEmpty || $0.localizedCaseInsensitiveContains(query) }, id: \.self) { Text($0) }
        }
        .navigationTitle("Fruit")
        .toolbar { Button("Move") { isInTab = true } }
        .toolbarBackground(.orange, for: .navigationBar)
        .toolbarBackground(.visible, for: .navigationBar)
        .toolbarColorScheme(.dark, for: .navigationBar)
        .searchable(text: $query)
        .searchSuggestions {
            if query.isEmpty {
                Label("Recent", systemImage: "clock").searchCompletion("banana")
                Text("Type a name")
            }
        }
        .searchScopes($size) {
            Text("Any").tag(0)
            Text("Small").tag(1)
        }
        .onSubmit(of: .search) { searched = query }
    }
}

struct Results: View {
    let searched: String, size: Int
    @Environment(\.isSearching) private var isSearching
    @Environment(\.dismissSearch) private var dismissSearch
    var body: some View {
        Text("Searched for \(searched), size \(size)")
        if isSearching { Button("Stop") { dismissSearch() } }
    }
}
