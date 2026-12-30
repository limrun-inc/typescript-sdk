import SwiftUI

/// Bars with several items. Specs/Navigation/Toolbars.md has what iOS shows.
@main struct ToolbarsApp: App {
    @State private var tapped = "nothing"
    var body: some Scene {
        WindowGroup {
            NavigationStack {
                Text("Tapped \(tapped)")
                    .navigationTitle("Bars").navigationBarTitleDisplayMode(.inline)
                    .toolbar {
                        ToolbarItem(placement: .confirmationAction) {
                            Button("Accept", systemImage: "checkmark") { tapped = "accept" }
                        }
                        ToolbarItem(placement: .topBarTrailing) {
                            Button("Love", systemImage: "heart") { tapped = "love" }
                        }
                        ToolbarItem(placement: .topBarTrailing) {
                            Button("Star", systemImage: "star") { tapped = "star" }
                        }
                        ToolbarItem(placement: .topBarLeading) { Button("One") { tapped = "one" } }
                        ToolbarSpacer(.fixed, placement: .topBarLeading)
                        ToolbarItem(placement: .topBarLeading) { Button("Two") { tapped = "two" } }
                        ToolbarItem(placement: .topBarLeading) {
                            Button("Off", systemImage: "xmark") {}.buttonStyle(.borderedProminent).disabled(true)
                        }
                        ToolbarItem(placement: .bottomBar) { Button("Text") { tapped = "text" } }
                        ToolbarItem(placement: .bottomBar) { Button("Add", systemImage: "plus") { tapped = "add" } }
                    }
            }
        }
    }
}
