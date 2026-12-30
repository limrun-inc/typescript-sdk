import Combine
import SwiftUI

final class Ticker: ObservableObject {
    @Published var count = 0
    private var bag = Set<AnyCancellable>()
    init() {
        Timer.publish(every: 1, on: .main, in: .common).autoconnect().sink { [weak self] _ in self?.count += 1 }.store(
            in: &bag)
    }
}

struct MotionView: View {
    @StateObject private var ticker = Ticker()
    @State private var big = false
    @State private var offset = CGSize.zero
    @State private var pulse = false
    @State private var loaded = "Waiting"
    var body: some View {
        ScrollView {
            VStack(spacing: 24) {
                Text("Ticks: \(ticker.count)").monospacedDigit()
                Text(loaded).foregroundStyle(.secondary)
                RoundedRectangle(cornerRadius: big ? 60 : 16)
                    .fill(.brand.gradient)
                    .frame(width: big ? 220 : 120, height: 120)
                    .onTapGesture { withAnimation(.spring(duration: 0.5, bounce: 0.4)) { big.toggle() } }
                Circle().fill(.indigo).frame(width: 70, height: 70).accessibilityLabel("Ball").offset(offset)
                    .gesture(
                        DragGesture().onChanged { offset = $0.translation }.onEnded { _ in
                            withAnimation(.bouncy) { offset = .zero }
                        })
                Circle().stroke(.teal, lineWidth: 6).frame(width: 60, height: 60).scaleEffect(pulse ? 1.3 : 0.8)
                    .opacity(pulse ? 0.3 : 1)
                    .onAppear {
                        withAnimation(.easeInOut(duration: 1).repeatForever(autoreverses: true)) { pulse = true }
                    }
                ProgressView(value: Double(ticker.count % 10), total: 10).padding(.horizontal, 40)
                ProgressView()
                LazyVGrid(columns: [GridItem(.adaptive(minimum: 70))], spacing: 12) {
                    ForEach(["star", "heart", "bolt", "flame", "moon", "cloud", "bell", "flag"], id: \.self) { n in
                        VStack {
                            Image(systemName: n + ".fill").font(.title2)
                            Text(n).font(.caption)
                        }.frame(maxWidth: .infinity).padding(.vertical, 12).background(
                            .quaternary, in: .rect(cornerRadius: 12))
                    }
                }.padding(.horizontal)
                Wave().stroke(.brand, style: StrokeStyle(lineWidth: 3, lineCap: .round)).frame(height: 60).padding(
                    .horizontal)
            }.padding(.vertical)
        }
        .task {
            try? await Task.sleep(for: .seconds(1))
            loaded = "Loaded after one second"
        }
    }
}

struct Wave: Shape {
    func path(in r: CGRect) -> Path {
        var p = Path()
        p.move(to: CGPoint(x: r.minX, y: r.midY))
        for x in stride(from: r.minX, through: r.maxX, by: 4) {
            p.addLine(to: CGPoint(x: x, y: r.midY + sin(x / 22) * r.height / 2.2))
        }
        return p
    }
}

#Preview { MotionView() }
