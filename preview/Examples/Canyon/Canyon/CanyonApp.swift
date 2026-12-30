import SwiftUI

@main
struct CanyonApp: App {
    var body: some Scene { WindowGroup { ContentView() } }
}

struct ContentView: View {
    @StateObject private var game = Game()
    @AppStorage("best") private var best = 0

    var body: some View {
        ZStack {
            WorldView(game: game)
                .gesture(
                    DragGesture(minimumDistance: 0)
                        .onChanged { game.steer(by: $0.translation) }
                        .onEnded { _ in game.letGo() }
                )
                .ignoresSafeArea()
            switch game.phase {
            case .ready: StartMenu(title: "Canyon", detail: "Drag anywhere to fly.", best: best, play: play)
            case .over: StartMenu(title: "\(game.score) points", detail: verdict, best: best, play: play)
            case .playing, .paused: Dashboard(game: game)
            }
        }
        .onChange(of: game.phase) { if game.phase == .over { best = max(best, game.score) } }
        .preferredColorScheme(.light)
    }

    private var verdict: String {
        game.score >= best ? "Your best flight yet." : "\(game.gems) gems at \(game.pace) km/h."
    }
    private func play() { withAnimation { game.start() } }
}

struct StartMenu: View {
    let title: String, detail: String, best: Int
    let play: () -> Void

    var body: some View {
        VStack(spacing: 6) {
            Text(title).font(.system(size: 52, weight: .heavy, design: .rounded))
            Text(detail).font(.headline)
            Spacer()
            if best > 0 { Text("Best: \(best)").font(.headline).padding(.bottom, 12) }
            Button(action: play) {
                Text("Play").font(.title2.bold()).frame(width: 180, height: 40)
            }
            .buttonStyle(.glassProminent).tint(.indigo)
        }
        .foregroundStyle(.white).shadow(color: .black.opacity(0.25), radius: 8, y: 2)
        .padding(.top, 70).padding(.bottom, 60)
    }
}

struct Dashboard: View {
    @ObservedObject var game: Game

    var body: some View {
        VStack {
            HStack(alignment: .top) {
                VStack(alignment: .leading, spacing: 2) {
                    Text("\(game.score)").font(.system(size: 38, weight: .heavy, design: .rounded)).monospacedDigit()
                    HStack(spacing: 5) {
                        ForEach(0..<Game.lives, id: \.self) { index in
                            Image(systemName: index < game.shields ? "heart.fill" : "heart")
                                .foregroundStyle(index < game.shields ? .red : .white.opacity(0.7))
                        }
                    }
                }
                .liftedOffScene()
                Spacer()
                Button {
                    game.pause()
                } label: {
                    Image(systemName: game.phase == .paused ? "play.fill" : "pause.fill").font(.title3)
                        .frame(width: 44, height: 44).contentShape(.circle)
                }
                .buttonStyle(.plain).glassEffect(.regular.interactive()).accessibilityLabel(
                    game.phase == .paused ? "Resume" : "Pause"
                )
                .foregroundStyle(.black)
            }
            if game.phase == .paused {
                Text("Paused").font(.largeTitle.bold()).padding(.top, 120).liftedOffScene()
            }
            Spacer()
            HStack {
                Spacer()
                SpeedGauge(pace: game.pace).liftedOffScene()
            }
        }
        .foregroundStyle(.white)
        .padding(.horizontal, 22).padding(.top, 8)
    }
}

extension View {
    /// A soft shadow that keeps white text readable on sand and sky.
    fileprivate func liftedOffScene() -> some View { shadow(color: .black.opacity(0.25), radius: 4, y: 1) }
}

/// How close the ship is to its top speed.
struct SpeedGauge: View {
    let pace: Int

    var body: some View {
        Canvas { context, size in
            let middle = CGPoint(x: size.width / 2, y: size.height / 2)
            func arc(to share: Double) -> Path {
                Path {
                    $0.addArc(
                        center: middle, radius: size.width / 2 - 5, startAngle: .degrees(135),
                        endAngle: .degrees(135 + 270 * share), clockwise: false)
                }
            }
            let style = StrokeStyle(lineWidth: 6, lineCap: .round)
            context.stroke(arc(to: 1), with: .color(.white.opacity(0.35)), style: style)
            context.stroke(arc(to: Double(pace) / 248), with: .color(.white), style: style)
        }
        .frame(width: 76, height: 76)
        .overlay {
            VStack(spacing: -2) {
                Text("\(pace)").font(.title3.bold()).monospacedDigit()
                Text("km/h").font(.caption2)
            }
        }
    }
}

#Preview { ContentView() }
