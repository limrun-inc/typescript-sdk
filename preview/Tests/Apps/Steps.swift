import SwiftUI

@main struct StepsApp: App {
    var body: some Scene { WindowGroup { ContentView() } }
}

struct Counter: View, Animatable {
    var value: Double
    var animatableData: Double {
        get { value }
        set { value = newValue }
    }
    var body: some View { Text("Count \(Int(value.rounded()))") }
}

struct Percent: AnimatableModifier {
    var share: Double
    var animatableData: Double {
        get { share }
        set { share = newValue }
    }
    func body(content: Content) -> some View { content.overlay { Text("\(Int((share * 100).rounded()))%") } }
}

/// Goes to the side and back while the number grows by one.
struct Shake: GeometryEffect {
    var turns: CGFloat
    var animatableData: CGFloat {
        get { turns }
        set { turns = newValue }
    }
    func effectValue(size: CGSize) -> ProjectionTransform {
        ProjectionTransform(CGAffineTransform(translationX: 40 * sin(turns * .pi), y: 0))
    }
}

/// A slice that opens like a fan. Moving its corners in straight lines would not keep it round.
struct Slice: Shape {
    var end: Double
    var animatableData: Double {
        get { end }
        set { end = newValue }
    }
    func path(in rect: CGRect) -> Path {
        Path { p in
            p.move(to: CGPoint(x: rect.midX, y: rect.midY))
            p.addArc(
                center: CGPoint(x: rect.midX, y: rect.midY), radius: rect.width / 2, startAngle: .zero,
                endAngle: .degrees(end), clockwise: false)
            p.closeSubpath()
        }
    }
}

struct ContentView: View {
    @State private var isOn = false
    var body: some View {
        VStack(spacing: 20) {
            Counter(value: isOn ? 100 : 0)
            Color.gray.opacity(0.1).frame(width: 100, height: 30).modifier(Percent(share: isOn ? 1 : 0))
            Color.orange.frame(width: 40, height: 40).modifier(Shake(turns: isOn ? 1 : 0))
            Slice(end: isOn ? 360 : 0).fill(.orange).frame(width: 100, height: 100)
            Button("Go") { withAnimation(.linear(duration: 2)) { isOn.toggle() } }
        }
    }
}
