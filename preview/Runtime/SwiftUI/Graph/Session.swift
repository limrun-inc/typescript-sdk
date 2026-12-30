import CHost

@MainActor final class Session {
    static let shared = Session()
    var gen = 0
    var root = StateNode()
    let layers = LayerTree()
    var screen = CGSize(width: 402, height: 874)
    var insets = EdgeInsets(top: 62, leading: 0, bottom: 34, trailing: 0)
    var dark = false
    var textSize = DynamicTypeSize.large
    /// Which `#Preview` shows, or -1 for the app. Nil until the page says so.
    var preview: Int?
    var content: (_BuildContext) -> [LayoutElement] = { _ in [] }
    /// Animation of the transaction being rendered.
    var transaction: Animation?
    var presentations: [Presentation] = []
    /// What to do once the next frame is drawn. It may be told between frames, too.
    var afterCommit: [() -> Void] = []
    var tree: LayoutElement?
    var extras: [Int: Int] = [:]
    var preferredScheme: ColorScheme?
    /// Whether the app is in use, as `scenePhase` says.
    var phase = ScenePhase.active
    /// What happens to a starting app between its first renders, all of them before anything shows.
    var launch: [() -> Void] = []
    private var shownScheme: ColorScheme?
    var hidesStatusBar = false
    private var hidStatusBar = false
    var scrollTargets: [AnyHashable: Int] = [:]
    /// Where the views that others match are, in this render and the last one.
    var matches: [AnyHashable: CGRect] = [:], lastMatches: [AnyHashable: CGRect] = [:]
    var openURL: [(URL) -> Void] = []

    func renderIfNeeded() {
        _frameRequested = false
        var rounds = 0
        while _dirty && rounds < 4 {
            render()
            rounds += 1
            if !launch.isEmpty {
                launch.removeFirst()()
                rounds = 0
            }
        }
        if _dirty { _invalidateNextFrame() }
    }
    private func _invalidateNextFrame() {
        _frameRequested = true
        host_frame(1)
    }

    private func render() {
        _dirty = false
        transaction = _pendingAnimation
        _pendingAnimation = nil
        gen += 1
        root.gen = gen
        presentations = []
        scrollTargets = [:]
        (lastMatches, matches) = (matches, [:])
        openURL = []
        let top = withObservationTracking {
            buildAndLayout()
        } onChange: {
            _invalidate()
        }
        tree = top
        let page = LayerSpec(1, CGRect(origin: .zero, size: screen))
        top.emit(page, .zero)
        layers.commit(page, transaction?.timing)
        root.prune(gen)
        if scheme != shownScheme {
            shownScheme = scheme
            Host.call("appearance", scheme == .dark ? "dark" : "light")
        }
        if hidesStatusBar != hidStatusBar {
            hidStatusBar = hidesStatusBar
            Host.call("statusBar", hidesStatusBar ? "hidden" : "")
        }
        let after = afterCommit
        afterCommit = []
        for f in after { f() }
        transaction = nil
    }

    var scheme: ColorScheme { preferredScheme ?? (dark ? .dark : .light) }

    private func buildAndLayout() -> LayoutElement {
        if (preview ?? -1) >= 0 {
            // A preview shows views of an app that has not started.
            (launch, phase) = ([], .active)
        }
        var env = EnvironmentValues()
        let before = preferredScheme
        preferredScheme = nil
        hidesStatusBar = false
        env.colorScheme = before ?? (dark ? .dark : .light)
        env.dynamicTypeSize = textSize
        env.f.animation = transaction
        env.f.scenePhase = phase
        (env.f.hSize, env.f.vSize) = (device.across, device.down)
        let ctx = _BuildContext(node: root, env: env)
        let screenElement = ScreenElement(ctx)
        screenElement.kids = [ZElement(ctx, .center, content(ctx.child(.at(0), Session.self)), slot: 1)]
        let frame = CGRect(origin: .zero, size: screen)
        SafeArea.current = SafeArea(container: frame, insets: insets)
        screenElement.layout(frame, Proposal(frame.size))
        if preferredScheme != before { _invalidate() }
        var seen: [ObjectIdentifier: Any] = [:]
        collectPreferences(screenElement, &seen)
        return screenElement
    }
}
