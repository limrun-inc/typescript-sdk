import SwiftUI

@main
struct PlayerApp: App {
    var body: some Scene { WindowGroup { Library() } }
}

struct Song: Identifiable, Equatable {
    let id: Int
    let title: String
    let artist: String
    let length: Double
    var colors: [Color] { [[.pink, .orange], [.teal, .blue], [.purple, .indigo]][id % 3] }

    static let all = [
        Song(id: 0, title: "Morning Light", artist: "The Early Birds", length: 214),
        Song(id: 1, title: "Harbour", artist: "Low Tide", length: 187),
        Song(id: 2, title: "Night Bus", artist: "Ines Vale", length: 251),
    ]
}

struct Library: View {
    @Namespace private var artwork
    @State private var song = Song.all[0]
    @State private var isPlaying = false
    @State private var isOpen = false
    @State private var position = 30.0

    var body: some View {
        ZStack(alignment: .bottom) {
            VStack(alignment: .leading, spacing: 0) {
                Text("Library").font(.largeTitle.bold()).padding()
                ForEach(Song.all) { item in
                    Button {
                        withAnimation(.easeOut(duration: 0.25)) { song = item }
                        position = 0
                        isPlaying = true
                    } label: {
                        SongRow(song: item, isCurrent: item == song)
                    }
                    .buttonStyle(.plain)
                    Divider().padding(.leading, 76)
                }
                Spacer()
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            if isOpen { nowPlaying } else { bar }
        }
    }

    private var cover: some View {
        RoundedRectangle(cornerRadius: isOpen ? 24 : 8)
            .fill(LinearGradient(colors: song.colors, startPoint: .topLeading, endPoint: .bottomTrailing))
            .matchedGeometryEffect(id: "cover", in: artwork)
    }

    private var bar: some View {
        HStack(spacing: 12) {
            cover.frame(width: 44, height: 44).accessibilityElement().accessibilityLabel("Now playing")
            Text(song.title).font(.subheadline.weight(.semibold)).lineLimit(1)
            Spacer()
            playButton.font(.title3)
        }
        .padding(8).padding(.trailing, 8)
        .background(.regularMaterial, in: .rect(cornerRadius: 14))
        .padding(.horizontal)
        .onTapGesture { withAnimation(.spring(duration: 0.5, bounce: 0.2)) { isOpen = true } }
    }

    private var nowPlaying: some View {
        VStack(spacing: 24) {
            Capsule().fill(.tertiary).frame(width: 40, height: 5).padding(.top, 12)
            cover.frame(width: isPlaying ? 300 : 240, height: isPlaying ? 300 : 240).frame(height: 300)
            VStack(spacing: 4) {
                Text(song.title).font(.title2.bold())
                Text(song.artist).foregroundStyle(.secondary)
            }
            VStack(spacing: 4) {
                Slider(value: $position, in: 0...song.length) { Text("Position") }.tint(.primary)
                HStack {
                    Text(time(position))
                    Spacer()
                    Text("-" + time(song.length - position))
                }
                .font(.caption.monospacedDigit()).foregroundStyle(.secondary)
            }
            HStack(spacing: 48) {
                Button("Previous", systemImage: "backward.fill") { skip(-1) }
                playButton.font(.system(size: 44))
                Button("Next", systemImage: "forward.fill") { skip(1) }
            }
            .font(.title).labelStyle(.iconOnly).foregroundStyle(.primary)
            Button("Close player") { withAnimation(.spring(duration: 0.5, bounce: 0.2)) { isOpen = false } }
            Spacer()
        }
        .padding(.horizontal, 32)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(.background)
        .transition(.move(edge: .bottom))
    }

    private var playButton: some View {
        Button(isPlaying ? "Pause" : "Play", systemImage: isPlaying ? "pause.fill" : "play.fill") {
            withAnimation(.spring(duration: 0.4, bounce: 0.4)) { isPlaying.toggle() }
        }
        .labelStyle(.iconOnly).foregroundStyle(.primary)
    }

    private func skip(_ by: Int) {
        withAnimation(.easeInOut(duration: 0.3)) { song = Song.all[(song.id + by + 3) % 3] }
        position = 0
    }

    private func time(_ seconds: Double) -> String {
        String(format: "%d:%02d", Int(seconds) / 60, Int(seconds) % 60)
    }
}

struct SongRow: View {
    let song: Song
    let isCurrent: Bool
    var body: some View {
        HStack(spacing: 12) {
            RoundedRectangle(cornerRadius: 8).fill(song.colors[0].gradient).frame(width: 48, height: 48)
            VStack(alignment: .leading, spacing: 2) {
                Text(song.title).fontWeight(isCurrent ? .semibold : .regular)
                    .foregroundStyle(isCurrent ? Color.accentColor : .primary)
                Text(song.artist).font(.footnote).foregroundStyle(.secondary)
            }
            Spacer()
            if isCurrent { Image(systemName: "speaker.wave.2.fill").foregroundStyle(.tint).transition(.scale) }
        }
        .padding(.horizontal).padding(.vertical, 10).contentShape(.rect)
    }
}

#Preview { Library() }
