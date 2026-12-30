import SwiftUI

@main struct ModifiersApp: App {
    var body: some Scene { WindowGroup { ContentView() } }
}

/// Modifiers that many apps use, with what they do written on the screen.
struct ContentView: View {
    @Namespace private var space
    @State private var isMoved = false
    @State private var messages = 20
    @State private var said = "Nothing"
    @State private var name = ""
    @FocusState private var isTyping: Bool

    var body: some View {
        VStack(spacing: 10) {
            HStack {
                Button("Plain") {}.buttonStyle(.bordered)
                Button("O") {}.buttonStyle(.bordered).buttonBorderShape(.circle)
            }
            ZStack(alignment: isMoved ? .bottomTrailing : .topLeading) {
                Color.gray.opacity(0.2)
                if isMoved {
                    Text("End").frame(maxWidth: .infinity, maxHeight: .infinity).background(.orange)
                        .matchedGeometryEffect(id: "box", in: space).frame(width: 200, height: 100)
                } else {
                    Text("Start").frame(maxWidth: .infinity, maxHeight: .infinity).background(.orange)
                        .matchedGeometryEffect(id: "box", in: space).frame(width: 60, height: 40)
                }
            }
            .frame(width: 300, height: 200)
            HStack {
                Button("Move") { withAnimation(.linear(duration: 2)) { isMoved.toggle() } }
                Button("Add") { messages += 1 }
            }
            ScrollView {
                VStack(spacing: 0) { ForEach(0..<messages, id: \.self) { Text("Message \($0)").frame(height: 30) } }
            }
            .frame(height: 120).defaultScrollAnchor(.bottom)
            TextField("Name", text: $name).focused($isTyping)
            Text(isTyping ? "Typing" : "Not typing")
            Text("Secret").accessibilityHidden(true)
            Text("Title").accessibilityAddTraits(.isHeader).accessibilityHint("Says what this is")
            HStack {
                Text("Milk")
                Text("2 liters")
            }
            .accessibilityElement(children: .combine)
            Text("Press").accessibilityAction { said = "Pressed" }
            Text(said)
        }
    }
}
