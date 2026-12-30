import SwiftUI

@main
struct StopwatchApp: App {
    var body: some Scene { WindowGroup { ContentView() } }
}

struct ContentView: View {
    /// When it last started, and the time from before that.
    @State private var start: Date?
    @State private var before = 0.0

    var body: some View {
        TimelineView(.animation(paused: start == nil)) { timeline in
            let time = before + (start.map { max(0, timeline.date.timeIntervalSince($0)) } ?? 0)
            VStack(spacing: 40) {
                Dial(time: time).frame(width: 300, height: 300)
                Text(String(format: "%02d:%04.1f", Int(time) / 60, time.truncatingRemainder(dividingBy: 60)))
                    .font(.system(size: 44, weight: .semibold)).monospacedDigit()
                HStack(spacing: 24) {
                    Button("Reset") {
                        start = nil
                        before = 0
                    }
                    .disabled(time == 0)
                    Button(start == nil ? "Start" : "Stop") {
                        if let start { before += Date().timeIntervalSince(start) }
                        start = start == nil ? Date() : nil
                    }
                }
                .buttonStyle(.bordered).controlSize(.large)
            }
        }
    }
}

struct Dial: View {
    let time: Double

    var body: some View {
        Canvas { context, size in
            let middle = CGPoint(x: size.width / 2, y: size.height / 2)
            let radius = size.width / 2
            func disc(_ r: CGFloat) -> Path {
                Path(ellipseIn: CGRect(x: middle.x - r, y: middle.y - r, width: 2 * r, height: 2 * r))
            }
            context.fill(
                disc(radius),
                with: .linearGradient(
                    Gradient(colors: [.indigo, .teal]), startPoint: .zero, endPoint: CGPoint(x: 0, y: size.height)))
            context.fill(
                disc(radius - 14),
                with: .radialGradient(
                    Gradient(colors: [.white, Color(white: 0.9)]), center: middle, startRadius: 0, endRadius: radius))

            context.translateBy(x: middle.x, y: middle.y)
            for i in 0..<60 {
                var mark = context
                mark.rotate(by: .degrees(Double(i) * 6))
                let isLong = i % 5 == 0
                mark.opacity = isLong ? 1 : 0.4
                mark.stroke(
                    Path {
                        $0.move(to: CGPoint(x: 0, y: 24 - radius))
                        $0.addLine(to: CGPoint(x: 0, y: (isLong ? 42 : 34) - radius))
                    }, with: .color(.black), style: StrokeStyle(lineWidth: isLong ? 4 : 2, lineCap: .round))
            }

            var hand = context
            hand.rotate(by: .degrees(time * 6))
            hand.fill(
                Path {
                    $0.move(to: CGPoint(x: 0, y: 30 - radius))
                    $0.addLine(to: CGPoint(x: 5, y: 26))
                    $0.addLine(to: CGPoint(x: -5, y: 26))
                    $0.closeSubpath()
                }, with: .color(.red))
            context.fill(Path(ellipseIn: CGRect(x: -9, y: -9, width: 18, height: 18)), with: .color(.red))
        }
    }
}

#Preview { ContentView() }
