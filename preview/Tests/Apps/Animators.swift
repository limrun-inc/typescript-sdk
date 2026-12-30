import SwiftUI

@main struct AnimatorsApp: App {
    var body: some Scene { WindowGroup { ContentView() } }
}

private func line(_ name: String, @KeyframesBuilder<Double> _ frames: () -> some Keyframes<Double>) -> String {
    let timeline = KeyframeTimeline(initialValue: 0.0, content: frames)
    let values = stride(from: 0.0, through: 1.5, by: 0.125).map { String(format: "%.3f", timeline.value(time: $0)) }
    return "\(name) \(String(format: "%.3f", timeline.duration)): " + values.joined(separator: " ")
}

struct Spin: Transition {
    func body(content: Content, phase: TransitionPhase) -> some View {
        content.rotationEffect(.degrees(phase.isIdentity ? 0 : 90)).opacity(phase.isIdentity ? 1 : 0)
    }
}

struct Look { var x = 0.0, y = 0.0 }

struct ContentView: View {
    @State private var runs = 0
    @State private var isShown = false
    private let lines = [
        line("cubic") {
            CubicKeyframe(1, duration: 0.5)
            CubicKeyframe(3, duration: 0.5)
            CubicKeyframe(0, duration: 0.5)
        },
        line("cubicLinear") {
            CubicKeyframe(1, duration: 0.5)
            LinearKeyframe(3, duration: 0.5)
        },
        line("linearSpring") {
            LinearKeyframe(1, duration: 0.25)
            SpringKeyframe(3, duration: 1)
        },
        line("cubicSpring") {
            CubicKeyframe(1, duration: 0.25)
            SpringKeyframe(3, duration: 1, spring: .bouncy)
        },
        line("springCubic") {
            SpringKeyframe(1, duration: 0.25)
            CubicKeyframe(3, duration: 1)
        },
        line("spring") { SpringKeyframe(1, spring: .bouncy) },
        line("move") {
            CubicKeyframe(1, duration: 0.5)
            MoveKeyframe(5)
            CubicKeyframe(6, duration: 0.5)
        },
    ]
    var body: some View {
        VStack {
            ForEach(lines, id: \.self) { Text($0).font(.caption2) }
            Button("Run") { runs += 1 }
            Color.clear.frame(height: 20)
                .keyframeAnimator(initialValue: Look(), trigger: runs) { view, look in
                    view.overlay { Text("Keys \(look.x) \(look.y)") }
                } keyframes: { _ in
                    KeyframeTrack(\.x) {
                        LinearKeyframe(100, duration: 1)
                        LinearKeyframe(50, duration: 1)
                    }
                    KeyframeTrack(\.y) { LinearKeyframe(20, duration: 1) }
                }
            Color.clear.frame(height: 20)
                .phaseAnimator([0, 1, 2], trigger: runs) { view, phase in
                    view.overlay { Text("Phase \(phase)") }
                } animation: { _ in
                    .linear(duration: 1)
                }
            Button("Show") { withAnimation(.linear(duration: 1)) { isShown.toggle() } }
            if isShown { Color.red.frame(width: 100, height: 20).transition(Spin().combined(with: .blurReplace)) }
        }
    }
}
