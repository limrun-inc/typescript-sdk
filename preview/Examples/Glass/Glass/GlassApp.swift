import SwiftUI

@main
struct GlassApp: App {
    var body: some Scene { WindowGroup { ContentView() } }
}

/// Liquid Glass of every kind over a busy background, whose stripes show how the glass bends them.
struct ContentView: View {
    @State private var isOpen = false
    @State private var stops = 1

    var body: some View {
        ZStack {
            Backdrop()
            VStack(spacing: 22) {
                Text("Regular").font(.headline).frame(width: 300, height: 64).glassEffect()
                Text("Clear").font(.headline).frame(width: 300, height: 64).glassEffect(.clear)
                HStack(spacing: 16) {
                    Text("Tinted").font(.headline).foregroundStyle(.white).frame(width: 142, height: 64)
                        .glassEffect(.regular.tint(.orange))
                    Text("Card").font(.headline).frame(width: 142, height: 64)
                        .glassEffect(.regular, in: .rect(cornerRadius: 16))
                }
                HStack(spacing: 16) {
                    Button("Add stop") { stops += 1 }.buttonStyle(.glass)
                    Button("Start") { stops = 1 }.buttonStyle(.glassProminent)
                }
                Text(stops == 1 ? "1 stop" : "\(stops) stops").font(.headline)
                    .padding(.horizontal, 20).padding(.vertical, 10).background(.white, in: .capsule)
                GlassEffectContainer(spacing: 30) {
                    HStack(spacing: isOpen ? 40 : 10) {
                        ForEach(["house", "heart", "star"], id: \.self) { name in
                            Image(systemName: name).font(.title2).frame(width: 60, height: 60).glassEffect()
                        }
                    }
                }
                Button(isOpen ? "Join" : "Split") { withAnimation(.easeInOut(duration: 0.5)) { isOpen.toggle() } }
                    .buttonStyle(.glass)
            }
        }
    }
}

struct Backdrop: View {
    private let colors: [Color] = [.red, .yellow, .green, .cyan, .blue, .purple, .pink, .mint]

    var body: some View {
        HStack(spacing: 0) {
            ForEach(0..<16, id: \.self) { index in
                Rectangle().fill(index % 2 == 0 ? colors[index / 2] : .white)
            }
        }
        .overlay {
            VStack(spacing: 0) {
                ForEach(0..<20, id: \.self) { index in
                    Rectangle().fill(.black.opacity(index % 2 == 0 ? 0.12 : 0))
                }
            }
        }
        .ignoresSafeArea()
    }
}

#Preview { ContentView() }
