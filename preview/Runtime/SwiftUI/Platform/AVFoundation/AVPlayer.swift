@MainActor @preconcurrency open class AVPlayerItem: NSObject {
    public enum Status: Int, Sendable { case unknown, readyToPlay, failed }
    public let asset: AVAsset
    public fileprivate(set) var status = Status.unknown, error: (any Error)?
    public fileprivate(set) var duration = CMTime.indefinite
    fileprivate weak var player: AVPlayer?

    public init(asset: AVAsset) { self.asset = asset }
    public convenience init(url: URL) { self.init(asset: AVURLAsset(url: url)) }
    open func currentTime() -> CMTime { player?.currentTime() ?? .zero }
    open func seek(to time: CMTime) async -> Bool {
        player?.seek(to: time)
        return true
    }
    public nonisolated static let didPlayToEndTimeNotification = Notification.Name("AVPlayerItemDidPlayToEndTime")
}
extension Notification.Name {
    public static let AVPlayerItemDidPlayToEndTime = AVPlayerItem.didPlayToEndTimeNotification
    public static let AVPlayerItemFailedToPlayToEndTime = Self("AVPlayerItemFailedToPlayToEndTime")
    public static let AVPlayerItemPlaybackStalled = Self("AVPlayerItemPlaybackStalled")
}

/// Plays what the browser can play, in its own player.
@MainActor @preconcurrency open class AVPlayer: NSObject {
    public enum Status: Int, Sendable { case unknown, readyToPlay, failed }
    public enum TimeControlStatus: Int, Sendable { case paused, waitingToPlayAtSpecifiedRate, playing }
    public enum ActionAtItemEnd: Int, Sendable { case advance, pause, none }

    let page = MediaPage()
    public private(set) var currentItem: AVPlayerItem?
    public private(set) var status = Status.readyToPlay, error: (any Error)?
    open var actionAtItemEnd = ActionAtItemEnd.pause
    open var automaticallyWaitsToMinimizeStalling = true, allowsExternalPlayback = true,
        preventsDisplaySleepDuringVideoPlayback = true
    open var isMuted = false { didSet { page.set("muted", "\(isMuted)") } }
    open var volume: Float = 1 { didSet { page.set("volume", "\(volume)") } }
    open var rate: Float = 0 {
        didSet {
            guard rate != 0 else { return page.pause() }
            page.set("playbackRate", "\(rate)")
            page.play()
        }
    }
    public var timeControlStatus: TimeControlStatus {
        page.isPlaying ? .playing : rate == 0 ? .paused : .waitingToPlayAtSpecifiedRate
    }

    public init(playerItem: AVPlayerItem?) {
        super.init()
        page.heard = { [weak self] in self?.heard($0) }
        replaceCurrentItem(with: playerItem)
    }
    public convenience override init() { self.init(playerItem: nil) }
    public convenience init(url: URL) { self.init(playerItem: AVPlayerItem(url: url)) }

    open func replaceCurrentItem(with item: AVPlayerItem?) {
        currentItem?.player = nil
        currentItem = item
        item?.player = self
        page.open(item?.asset.source)
        if rate != 0 { page.play() }
    }
    open func play() { rate = defaultRate }
    open var defaultRate: Float = 1
    open func playImmediately(atRate rate: Float) { self.rate = rate }
    open func pause() { rate = 0 }
    open func currentTime() -> CMTime { CMTime(seconds: page.time, preferredTimescale: 600) }
    open func seek(to time: CMTime) { page.seek(to: time.seconds) }
    open func seek(to time: CMTime, toleranceBefore: CMTime, toleranceAfter: CMTime) { seek(to: time) }
    open func seek(to time: CMTime, completionHandler: @escaping @Sendable (Bool) -> Void) {
        seek(to: time)
        _later(0) { completionHandler(true) }
    }
    open func seek(
        to time: CMTime, toleranceBefore: CMTime, toleranceAfter: CMTime,
        completionHandler: @escaping @Sendable (Bool) -> Void
    ) { seek(to: time, completionHandler: completionHandler) }

    private final class Observer {
        let interval: Double, tell: @MainActor @Sendable (CMTime) -> Void
        var last = -Double.infinity
        init(_ interval: Double, _ tell: @escaping @MainActor @Sendable (CMTime) -> Void) {
            (self.interval, self.tell) = (interval, tell)
        }
    }
    private var observers: [Observer] = []
    /// The browser tells the time about four times a second, so shorter intervals make no difference.
    open func addPeriodicTimeObserver(
        forInterval interval: CMTime, queue: DispatchQueue?, using tell: @escaping @MainActor @Sendable (CMTime) -> Void
    ) -> Any {
        let observer = Observer(interval.seconds, tell)
        observers.append(observer)
        return observer
    }
    open func removeTimeObserver(_ observer: Any) { observers.removeAll { $0 === observer as AnyObject } }

    private func heard(_ event: MediaPage.Event) {
        if event == .ready {
            currentItem?.status = .readyToPlay
            if page.duration.isFinite {
                currentItem?.duration = CMTime(seconds: page.duration, preferredTimescale: 600)
            }
        }
        let time = currentTime()
        for observer in observers where abs(page.time - observer.last) >= observer.interval {
            observer.last = page.time
            observer.tell(time)
        }
        switch event {
        case .ready, .moved: break
        case .ended:
            if actionAtItemEnd != .none { rate = 0 }
            NotificationCenter.default.post(name: .AVPlayerItemDidPlayToEndTime, object: currentItem)
            itemEnded()
        case .failed:
            guard let currentItem, currentItem.status != .failed else { return }
            currentItem.status = .failed
            currentItem.error = CocoaError(.fileReadCorruptFile)
            NotificationCenter.default.post(name: .AVPlayerItemFailedToPlayToEndTime, object: currentItem)
        }
    }
    fileprivate func itemEnded() {}
}

@MainActor @preconcurrency open class AVQueuePlayer: AVPlayer {
    private var waiting: [AVPlayerItem] = []
    fileprivate var repeated: AVPlayerItem?
    public init(items: [AVPlayerItem]) {
        super.init(playerItem: items.first)
        waiting = Array(items.dropFirst())
    }
    public override init(playerItem: AVPlayerItem?) { super.init(playerItem: playerItem) }
    public convenience init() { self.init(items: []) }
    open func items() -> [AVPlayerItem] { (currentItem.map { [$0] } ?? []) + waiting }
    open func canInsert(_ item: AVPlayerItem, after: AVPlayerItem?) -> Bool { !items().contains { $0 === item } }
    open func insert(_ item: AVPlayerItem, after other: AVPlayerItem?) {
        guard currentItem != nil else { return replaceCurrentItem(with: item) }
        let place = waiting.firstIndex { $0 === other }.map { $0 + 1 } ?? (other === currentItem ? 0 : waiting.count)
        waiting.insert(item, at: place)
    }
    open func removeAllItems() {
        waiting = []
        replaceCurrentItem(with: nil)
    }
    open func advanceToNextItem() {
        guard !waiting.isEmpty else { return replaceCurrentItem(with: nil) }
        replaceCurrentItem(with: waiting.removeFirst())
        play()
    }
    fileprivate override func itemEnded() {
        if let repeated {
            if currentItem !== repeated { replaceCurrentItem(with: repeated) }
            seek(to: .zero)
            play()
        } else {
            advanceToNextItem()
        }
    }
}
/// Plays one item again and again.
@MainActor @preconcurrency open class AVPlayerLooper: NSObject {
    private weak var player: AVQueuePlayer?
    public init(player: AVQueuePlayer, templateItem: AVPlayerItem) {
        self.player = player
        super.init()
        player.repeated = templateItem
        if player.currentItem == nil { player.replaceCurrentItem(with: templateItem) }
    }
    open func disableLooping() { player?.repeated = nil }
}

/// Shows a player's film in the view that has this layer.
open class AVPlayerLayer: CALayer {
    @MainActor open var player: AVPlayer? { didSet { player?.page.fit(videoGravity) } }
    @MainActor open var videoGravity = AVLayerVideoGravity.resizeAspect { didSet { player?.page.fit(videoGravity) } }
    @MainActor public convenience init(player: AVPlayer?) {
        self.init()
        self.player = player
    }
}
