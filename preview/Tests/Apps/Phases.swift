import SwiftUI
import UIKit

@MainActor @Observable final class Log {
    static let shared = Log()
    var lines: [String] = []
    func add(_ line: String) { lines.append(line) }
}

/// Writes down how it starts, as in Specs/Platform/ScenePhases.md.
@main struct PhasesApp: App {
    @Environment(\.scenePhase) private var phase

    init() {
        let center = NotificationCenter.default
        for (name, line) in [
            (UIApplication.didFinishLaunchingNotification, "launched"),
            (UIApplication.willEnterForegroundNotification, "entering"),
            (UIApplication.didBecomeActiveNotification, "became active"),
        ] {
            center.addObserver(forName: name, object: nil, queue: nil) { _ in
                MainActor.assumeIsolated { Log.shared.add(line) }
            }
        }
    }

    var body: some Scene {
        WindowGroup { Phases() }
            .onChange(of: phase, initial: true) { old, new in Log.shared.add("scene \(old) \(new)") }
    }
}

struct Phases: View {
    @Environment(\.scenePhase) private var phase
    @State private var start: Double

    init() { start = 5 }

    var body: some View {
        VStack {
            ForEach(Array(Log.shared.lines.enumerated()), id: \.offset) { Text("\($0.offset) \($0.element)") }
            Text("Started with \(Int(start))")
        }
        .onAppear { Log.shared.add("view \(phase)") }
        .onChange(of: phase) { old, new in Log.shared.add("view \(old) \(new)") }
    }
}
