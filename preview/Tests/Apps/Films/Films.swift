import AVKit
import SwiftUI

/// A film that is red for a second and then blue, and a short sound.
@main struct FilmsApp: App {
    var body: some Scene { WindowGroup { Films() } }
}

struct Films: View {
    @State private var player = AVPlayer(url: Bundle.main.url(forResource: "film", withExtension: "mp4")!)
    @State private var time = 0.0
    @State private var length = 0.0
    @State private var ends = 0
    @StateObject private var sound = Sound()

    var body: some View {
        VStack {
            VideoPlayer(player: player) { Text("Over it").foregroundStyle(.white) }
                .frame(width: 320, height: 180)
            Text("Time: \(time, specifier: "%.1f")")
            Text("Length: \(length, specifier: "%.1f")")
            Text("Ended \(ends) times")
            Text("Sound: \(sound.state)")
            Button("Play") { player.play() }
            Button("Go to the blue part") { player.seek(to: CMTime(seconds: 1.5, preferredTimescale: 600)) }
            Button("Play the sound") { sound.play() }
        }
        .onAppear {
            _ = player.addPeriodicTimeObserver(forInterval: CMTime(value: 1, timescale: 10), queue: .main) {
                time = $0.seconds
                length = player.currentItem?.duration.seconds ?? 0
            }
        }
        .onReceive(NotificationCenter.default.publisher(for: .AVPlayerItemDidPlayToEndTime)) { _ in ends += 1 }
    }
}

@MainActor final class Sound: NSObject, ObservableObject, AVAudioPlayerDelegate {
    @Published var state = "off"
    private let player = try? AVAudioPlayer(contentsOf: Bundle.main.url(forResource: "tone", withExtension: "wav")!)
    func play() {
        player?.delegate = self
        player?.play()
        state = "on"
    }
    func audioPlayerDidFinishPlaying(_ player: AVAudioPlayer, successfully flag: Bool) { state = "over" }
}
