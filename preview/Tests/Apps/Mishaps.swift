import SwiftUI

/// What stops a tap: a control that is off, a sheet in front, and a crash.
struct Mishaps: View {
    @State private var reminds = false
    @State private var isOpen = false
    @State private var picked = 0
    let days = ["Mon", "Tue"]

    private func pickNext() {
        picked += 2
        print(days[picked])
    }

    var body: some View {
        VStack(spacing: 20) {
            Toggle("Reminders", isOn: $reminds)
            Button("Save") {}.disabled(true)
            Button("Open") { isOpen = true }
            Button("Pick") { pickNext() }
        }
        .sheet(isPresented: $isOpen) {
            Button("Close") { isOpen = false }.presentationDetents([.medium])
        }
    }
}

#Preview { Mishaps() }
