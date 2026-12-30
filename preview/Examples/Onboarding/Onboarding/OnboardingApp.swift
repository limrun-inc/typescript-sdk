import SwiftUI

@main
struct OnboardingApp: App {
    @AppStorage("finished") private var finished = false
    var body: some Scene {
        WindowGroup {
            if finished {
                Goals()
            } else {
                Welcome { withAnimation(.easeInOut(duration: 0.4)) { finished = true } }.transition(
                    .move(edge: .leading))
            }
        }
    }
}

struct Welcome: View {
    struct Page: Identifiable { let id: Int, symbol: String, title: String, text: String, color: Color }
    static let pages = [
        Page(
            id: 0, symbol: "sun.max.fill", title: "Good morning", text: "Start every day with one small goal.",
            color: .orange),
        Page(
            id: 1, symbol: "leaf.fill", title: "Grow slowly", text: "Habits take weeks, not days. That is fine.",
            color: .green),
        Page(
            id: 2, symbol: "moon.fill", title: "Rest well", text: "Look back in the evening, then let go.",
            color: .indigo),
    ]
    @State private var page = 0
    let finish: () -> Void

    var body: some View {
        VStack {
            TabView(selection: $page) {
                ForEach(Self.pages) { page in
                    VStack(spacing: 20) {
                        Image(systemName: page.symbol).font(.system(size: 72)).foregroundStyle(page.color)
                            .frame(width: 160, height: 160).background(page.color.opacity(0.15), in: .circle)
                        Text(page.title).font(.title.bold())
                        Text(page.text).multilineTextAlignment(.center).foregroundStyle(.secondary)
                    }
                    .padding(.horizontal, 40).tag(page.id)
                }
            }
            .tabViewStyle(.page(indexDisplayMode: .never))
            HStack(spacing: 8) {
                ForEach(Self.pages) { item in
                    Capsule().fill(item.id == page ? AnyShapeStyle(.tint) : AnyShapeStyle(.quaternary))
                        .frame(width: item.id == page ? 24 : 8, height: 8)
                }
            }
            .animation(.snappy, value: page)
            Button(page == 2 ? "Get started" : "Continue") {
                if page == 2 { finish() } else { withAnimation { page += 1 } }
            }
            .buttonStyle(Wide())
            .padding(24)
        }
    }
}

struct Wide: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label.font(.headline).frame(maxWidth: .infinity).padding(.vertical, 16)
            .background(.tint, in: .rect(cornerRadius: 16)).foregroundStyle(.white)
            .scaleEffect(configuration.isPressed ? 0.96 : 1).opacity(configuration.isPressed ? 0.8 : 1)
            .animation(.easeOut(duration: 0.15), value: configuration.isPressed)
    }
}

struct Goals: View {
    @State private var done = 2
    private let goal = 5

    var body: some View {
        VStack(spacing: 32) {
            Text("Today").font(.largeTitle.bold()).frame(maxWidth: .infinity, alignment: .leading)
            ZStack {
                Circle().stroke(.quaternary, lineWidth: 18)
                Circle().trim(from: 0, to: Double(done) / Double(goal))
                    .stroke(.tint, style: StrokeStyle(lineWidth: 18, lineCap: .round)).rotationEffect(.degrees(-90))
                VStack {
                    Text("\(done) of \(goal)").font(.title.bold())
                    Text(done == goal ? "All done" : "Keep going").foregroundStyle(.secondary)
                }
            }
            .frame(width: 200, height: 200)
            HStack(spacing: 10) {
                ForEach(0..<goal, id: \.self) { index in
                    Star(points: 5).fill(index < done ? .yellow : Color.gray.opacity(0.3))
                        .frame(width: 36, height: 36).scaleEffect(index < done ? 1 : 0.7)
                }
            }
            Button("Finish one") { withAnimation(.spring(duration: 0.6, bounce: 0.5)) { done = min(goal, done + 1) } }
                .buttonStyle(Wide()).disabled(done == goal)
            Spacer()
        }
        .padding(24)
    }
}

struct Star: Shape {
    let points: Int
    func path(in rect: CGRect) -> Path {
        var path = Path()
        for corner in 0..<points * 2 {
            let radius = rect.width / 2 * (corner % 2 == 0 ? 1 : 0.45)
            let angle = Double(corner) * .pi / Double(points) - .pi / 2
            let point = CGPoint(x: rect.midX + radius * cos(angle), y: rect.midY + radius * sin(angle))
            if corner == 0 { path.move(to: point) } else { path.addLine(to: point) }
        }
        path.closeSubpath()
        return path
    }
}

#Preview("Welcome") { Welcome {} }
#Preview("Goals") { Goals() }
