import SwiftUI

@main
struct TabsApp: App {
    var body: some Scene { WindowGroup { Tabs() } }
}

/// Tab bars with different numbers of tabs, whose widths follow the number and the labels.
struct Tabs: View {
    @State private var count = 2
    @State private var selection = 0
    private let titles = ["Home", "Browse", "Notifications", "Me", "More"]
    private let symbols = ["house", "square.grid.2x2", "bell", "person", "ellipsis"]

    var body: some View {
        TabView(selection: $selection) {
            ForEach(0..<count, id: \.self) { index in
                Tab(titles[index], systemImage: symbols[index], value: index) {
                    VStack(spacing: 20) {
                        Text("This is \(titles[index])").font(.title2)
                        Stepper("Tabs: \(count)", value: $count, in: 2...5)
                    }
                    .padding(40)
                }
                .badge(index == 2 ? 3 : 0)
            }
        }
    }
}

#Preview { Tabs() }
