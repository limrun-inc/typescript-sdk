import SwiftUI

@main struct ListSpacingApp: App {
    var body: some Scene { WindowGroup { ContentView() } }
}

struct ContentView: View {
    @State private var step = 0
    private var list: some View {
        List {
            ForEach(0..<2) { s in
                Section {
                    ForEach(0..<2) { r in Text("Row \(s)\(r)").frame(height: 20).listRowSeparatorTint(.red) }
                } header: {
                    if step == 1 { Text("Head \(s)") }
                }
            }
        }
    }
    var body: some View {
        VStack(spacing: 0) {
            Button("Next \(step)") { step += 1 }
            switch step {
            case 0: list.listSectionSpacing(.compact)
            case 1: list.listSectionSpacing(5)
            default: list.listRowSpacing(8).statusBarHidden()
            }
        }
    }
}
