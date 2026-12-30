import SwiftUI

/// Shows every group of cases in turn. The same source runs on iOS and in the browser, and each prints its frames, and
/// what the frameworks answer.
///
/// To add cases, write them with only public SwiftUI, add new groups below, then run Scripts/record-conformance.sh.
@main struct ConformanceApp: App {
    var body: some Scene { WindowGroup { CaseGroups() } }
}

private struct CaseGroups: View {
    @State private var group = 0

    var body: some View {
        Group {
            switch group {
            case 0: StacksCases()
            case 1: TextCases()
            case 2: SpacingCases()
            case 3: ControlsCases()
            case 4: GridsCases()
            case 5: ListCases()
            case 6: PlatformValues()
            default: Text("Done").onAppear { print("FRAMES DONE") }
            }
        }
        .task {
            for next in 1...7 {
                try? await Task.sleep(for: .seconds(0.8))
                group = next
            }
        }
    }
}
