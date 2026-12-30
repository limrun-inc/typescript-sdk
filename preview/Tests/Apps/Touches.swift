import SwiftUI

/// Says what each touch reached. Specs/Interaction/Touches.md has what iOS does with the same views.
@main struct TouchesApp: App {
    var body: some Scene { WindowGroup { Touches() } }
}

private struct Bare: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View { configuration.label }
}

struct Touches: View {
    @State private var last = "nothing"

    private func ends(_ name: String) -> some View {
        HStack {
            Text(name)
            Spacer()
            Text("end")
        }.frame(width: 300, height: 36)
    }

    var body: some View {
        VStack(spacing: 24) {
            Text("Last: \(last)")
            ends("row").onTapGesture { last = "row" }
            ends("shaped").contentShape(Rectangle()).onTapGesture { last = "shaped" }
            Button {
                last = "plain"
            } label: {
                ends("plain")
            }.buttonStyle(.plain)
            Button {
                last = "bare"
            } label: {
                ends("bare")
            }.buttonStyle(Bare())
            Button {
                last = "usual"
            } label: {
                ends("usual")
            }
            HStack {
                Text("empty")
                Canvas { _, _ in }.frame(width: 240, height: 20).onTapGesture { last = "canvas" }
            }
            Text("circle").frame(width: 120, height: 120).background(.yellow).contentShape(Circle())
                .onTapGesture { last = "circle" }
            Text("ring").frame(width: 80, height: 80).background { Circle().stroke(.black, lineWidth: 4) }
                .onTapGesture { last = "ring" }
            ZStack {
                Color.mint.frame(width: 300, height: 60).onTapGesture { last = "back" }
                Text("front").onTapGesture { last = "front" }
            }
        }
    }
}
