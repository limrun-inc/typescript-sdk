/// A film with the browser's controls.
public struct VideoPlayer<VideoOverlay: View>: View {
    private let player: AVPlayer?, overlay: VideoOverlay
    public init(player: AVPlayer?, @ViewBuilder videoOverlay: () -> VideoOverlay) {
        (self.player, overlay) = (player, videoOverlay())
    }
    public var body: some View {
        ZStack {
            Color.black
            if let player { Film(player: player).id(ObjectIdentifier(player)) }
            overlay
        }
    }
}
extension VideoPlayer where VideoOverlay == EmptyView {
    public init(player: AVPlayer?) { self.init(player: player) {} }
}

private struct Film: UIViewRepresentable {
    let player: AVPlayer
    var hasControls = true, gravity = AVLayerVideoGravity.resizeAspect
    func makeUIView(context: Context) -> WKWebView { player.page.view }
    func updateUIView(_ view: WKWebView, context: Context) {
        player.page.set("controls", "\(hasControls)")
        player.page.fit(gravity)
    }
}

@MainActor public protocol AVPlayerViewControllerDelegate: AnyObject {}
@MainActor @preconcurrency open class AVPlayerViewController: UIViewController {
    open weak var delegate: (any AVPlayerViewControllerDelegate)?
    open var player: AVPlayer? { didSet { _viewChanged() } }
    open var showsPlaybackControls = true { didSet { _viewChanged() } }
    open var videoGravity = AVLayerVideoGravity.resizeAspect { didSet { _viewChanged() } }
    open var allowsPictureInPicturePlayback = true, entersFullScreenWhenPlaybackBegins = false,
        exitsFullScreenWhenPlaybackEnds = false, updatesNowPlayingInfoCenter = true
    override var content: AnyView? {
        AnyView(
            ZStack {
                Color.black
                if let player {
                    Film(player: player, hasControls: showsPlaybackControls, gravity: videoGravity)
                        .id(ObjectIdentifier(player))
                }
            })
    }
}
