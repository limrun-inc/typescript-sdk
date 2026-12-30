import SwiftUI

@main struct ChangingApp: App {
    var body: some Scene { WindowGroup { ContentView() } }
}

struct ContentView: View {
    @State private var isOn = false
    private var square: Image { Image(systemName: "square.fill") }
    var body: some View {
        VStack(spacing: 20) {
            Button("Change") { withAnimation { isOn = true } }
            Text(isOn ? "88888" : "11111").contentTransition(.numericText())
            Text(isOn ? "$1,305" : "$1,299").contentTransition(.numericText(value: isOn ? 1305 : 1299))
            Text(isOn ? "12 items" : "3 items").contentTransition(.numericText(countsDown: true))
            HStack(spacing: 60) {
                square.symbolEffect(.bounce, value: isOn).accessibilityLabel("Bounce")
                square.symbolEffect(.pulse, isActive: isOn).accessibilityLabel("Pulse")
                Image(systemName: isOn ? "circle.fill" : "square.fill")
                    .contentTransition(.symbolEffect(.replace)).accessibilityLabel("Replace")
            }
            HStack(spacing: 60) {
                square.symbolEffect(.rotate, value: isOn)
                square.symbolEffect(.scale.up, isActive: isOn).accessibilityLabel("Scale")
                square.symbolEffect(.disappear, isActive: isOn).accessibilityLabel("Disappear")
            }
        }.font(.system(size: 60, weight: .bold))
    }
}
