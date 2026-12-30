public protocol AVAudioPlayerDelegate: AnyObject {
    func audioPlayerDidFinishPlaying(_ player: AVAudioPlayer, successfully flag: Bool)
}
extension AVAudioPlayerDelegate {
    public func audioPlayerDidFinishPlaying(_ player: AVAudioPlayer, successfully flag: Bool) {}
}
/// Plays a sound in the browser's own player. Apps make one in any actor.
open class AVAudioPlayer: NSObject, @unchecked Sendable {
    private let page = onOnlyThread { MediaPage() }
    private var played = 0
    public let url: URL?, data: Data?
    open weak var delegate: (any AVAudioPlayerDelegate)?
    /// How often it plays again. Below 0 it never ends.
    open var numberOfLoops = 0
    open var enableRate = false
    open var volume: Float = 1 { didSet { onOnlyThread { page.set("volume", "\(volume)") } } }
    open var rate: Float = 1 { didSet { if enableRate { onOnlyThread { page.set("playbackRate", "\(rate)") } } } }

    public init(contentsOf url: URL) throws {
        (self.url, data) = (url, nil)
        super.init()
        onOnlyThread { page.open(url) }
        listen()
    }
    public init(data: Data, fileTypeHint: String? = nil) throws {
        (url, self.data) = (nil, data)
        super.init()
        onOnlyThread { page.open(data) }
        listen()
    }
    public convenience init(contentsOf url: URL, fileTypeHint: String?) throws { try self.init(contentsOf: url) }

    open var isPlaying: Bool { wantsToPlay }
    private var wantsToPlay = false
    /// Zero until the browser has read the beginning of the sound.
    open var duration: TimeInterval { onOnlyThread { page.duration.isFinite ? page.duration : 0 } }
    open var currentTime: TimeInterval {
        get { onOnlyThread { page.time } }
        set { onOnlyThread { page.seek(to: newValue) } }
    }
    @discardableResult open func prepareToPlay() -> Bool { true }
    @discardableResult open func play() -> Bool {
        (wantsToPlay, played) = (true, 0)
        onOnlyThread { page.play() }
        return true
    }
    open func pause() {
        wantsToPlay = false
        onOnlyThread { page.pause() }
    }
    open func stop() { pause() }
    open func setVolume(_ volume: Float, fadeDuration: TimeInterval) { self.volume = volume }

    private func listen() {
        onOnlyThread {
            page.heard = { [weak self] event in
                guard let self, event == .ended else { return }
                if numberOfLoops < 0 || played < numberOfLoops {
                    played += 1
                    page.seek(to: 0)
                    page.play()
                } else {
                    wantsToPlay = false
                    delegate?.audioPlayerDidFinishPlaying(self, successfully: true)
                }
            }
        }
    }
}

/// Does work of the main actor from code that is in another one. A page has one thread, so nothing can happen
/// at the same time.
private func onOnlyThread<Result>(_ work: @MainActor () -> Result) -> Result {
    withoutActuallyEscaping(work) { unsafeBitCast($0, to: (() -> Result).self)() }
}
