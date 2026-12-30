/// Plays a film or a sound: a page with the browser's own player, which `AVPlayer` and `AVAudioPlayer` steer.
@MainActor final class MediaPage: NSObject, WKScriptMessageHandler {
    let view = WKWebView()
    private(set) var time = 0.0, duration = Double.nan, isPlaying = false
    enum Event { case ready, moved, ended, failed }
    var heard: (Event) -> Void = { _ in }

    override init() {
        super.init()
        view.configuration.userContentController.add(self, name: "media")
        view.loadHTMLString(Self.page, baseURL: nil)
    }

    func open(_ url: URL?) {
        (time, duration, isPlaying) = (0, .nan, false)
        guard let url else { return run("media.removeAttribute('src'); media.load()") }
        // Only the app can read its own files.
        let isSound = UTType(filenameExtension: url.pathExtension)?.conforms(to: .audio) == true
        let address =
            url.isFileURL
            ? (try? Data(contentsOf: url)).map { Self.address(of: $0, isSound ? "audio/mpeg" : "video/mp4") }
            : url.absoluteString
        run("media.src = '\(address ?? "")'")
    }
    func open(_ data: Data) { run("media.src = '\(Self.address(of: data, "audio/mpeg"))'") }
    /// Browsers want to hear that it is a film or a sound, and look for themselves which kind.
    private static func address(of data: Data, _ type: String) -> String {
        "data:\(type);base64," + data.base64EncodedString()
    }

    func play() { run("play()") }
    func pause() {
        isPlaying = false
        run("media.pause()")
    }
    func seek(to seconds: Double) {
        time = seconds
        run("media.currentTime = \(seconds)")
    }
    /// Sets a property of the browser's player, such as `muted`.
    func set(_ name: String, _ value: String) { run("media.\(name) = \(value)") }
    func fit(_ gravity: AVLayerVideoGravity) { run("media.style.objectFit = '\(gravity.fit)'") }
    private func run(_ script: String) { view.evaluateJavaScript("\(script); 0") }

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        guard let said = message.body as? [String: Any], let name = said["event"] as? String else { return }
        time = said["time"] as? Double ?? time
        duration = said["duration"] as? Double ?? duration
        isPlaying = said["isPlaying"] as? Bool ?? false
        switch name {
        case "loadedmetadata": heard(.ready)
        case "ended": heard(.ended)
        case "error": heard(.failed)
        default: heard(.moved)
        }
    }

    /// Browsers let a page play with sound only after a click in it, so a film that starts by itself is silent.
    private static let page = """
        <!doctype html><style>
        html, body { margin: 0; height: 100%; background: #000 }
        video { display: block; width: 100%; height: 100%; object-fit: contain }
        </style><video playsinline></video><script>
        const media = document.querySelector('video')
        const tell = ({ type }) => webkit.messageHandlers.media.postMessage({
          event: type, time: media.currentTime, duration: media.duration, isPlaying: !media.paused && !media.ended })
        for (const event of ['loadedmetadata', 'timeupdate', 'play', 'pause', 'seeked', 'ended', 'error'])
          media.addEventListener(event, tell)
        async function play() {
          try { await media.play() } catch (error) {
            if (error.name !== 'NotAllowedError') return
            media.muted = true
            await media.play().catch(() => {})
          }
        }
        </script>
        """
}

public struct AVLayerVideoGravity: RawRepresentable, Hashable, Sendable {
    public let rawValue: String
    public init(rawValue: String) { self.rawValue = rawValue }
    public static let resizeAspect = Self(rawValue: "AVLayerVideoGravityResizeAspect"),
        resizeAspectFill = Self(rawValue: "AVLayerVideoGravityResizeAspectFill"),
        resize = Self(rawValue: "AVLayerVideoGravityResize")
    fileprivate var fit: String {
        switch self {
        case .resizeAspectFill: "cover"
        case .resize: "fill"
        default: "contain"
        }
    }
}
