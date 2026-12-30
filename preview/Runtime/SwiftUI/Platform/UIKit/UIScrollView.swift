import Components

/// Shows a part of something larger. A finger moves it with the same component as SwiftUI's `ScrollView`. Specified in
/// Specs/Platform/UIKitScrolling.md.
@MainActor @preconcurrency open class UIScrollView: UIView, _HasScrollDelegate {
    public enum ContentInsetAdjustmentBehavior: Int, Sendable { case automatic, scrollableAxes, never, always }
    public enum KeyboardDismissMode: Int, Sendable {
        case none, onDrag, interactive, onDragWithAccessory, interactiveWithAccessory
    }
    public enum IndicatorStyle: Int, Sendable { case `default`, black, white }
    public struct DecelerationRate: RawRepresentable, Hashable, Sendable {
        public let rawValue: CGFloat
        public init(rawValue: CGFloat) { self.rawValue = rawValue }
        public static let normal = Self(rawValue: 0.998), fast = Self(rawValue: 0.99)
    }

    let scroller = Components.ScrollView()
    /// The one that apps set as `delegate`.
    weak var hears: (any UIScrollViewDelegate)?
    public let panGestureRecognizer = UIPanGestureRecognizer()
    public let pinchGestureRecognizer: UIPinchGestureRecognizer? = UIPinchGestureRecognizer()
    public let frameLayoutGuide: UILayoutGuide, contentLayoutGuide: UILayoutGuide

    public override init(frame: CGRect) {
        (frameLayoutGuide, contentLayoutGuide) = (UILayoutGuide(nil, .frame), UILayoutGuide(nil, .content))
        super.init(frame: frame)
        (frameLayoutGuide.owningView, contentLayoutGuide.owningView) = (self, self)
        clipsToBounds = true
        scroller.keepsInBounds = false
        scroller.scrolled = { [weak self] _ in self?.moved() }
        scroller.phaseChanged = { [weak self] in self?.changed(from: $0, to: $1, speed: $2) }
        scroller.target = { [weak self] rest, speed, _ in self?.target(rest, speed) ?? rest }
        scroller.pinch = Recognizer(
            .pinch(least: 0.01), changed: { [weak self] in self?.pinched($0) },
            ended: { [weak self] _ in self?.pinchEnded() })
    }
    public required init?(coder: NSCoder) { nil }

    // MARK: Settings

    open var contentSize = CGSize.zero {
        didSet {
            guard contentSize != oldValue else { return }
            scroller.contentSize = contentSize
            // Less content pulls what is shown back into it.
            let (now, last) = (contentOffset, lastOffset)
            let to = CGPoint(
                x: contentSize.width < oldValue.width ? min(now.x, last.x) : now.x,
                y: contentSize.height < oldValue.height ? min(now.y, last.y) : now.y)
            if to != now, bounds.width > 0 { contentOffset = to }
            _viewChanged()
        }
    }
    open var contentInset = UIEdgeInsets.zero {
        didSet {
            setInsets()
            _viewChanged(from: oldValue, to: contentInset)
        }
    }
    open var adjustedContentInset: UIEdgeInsets { contentInset + barInsets }
    open func adjustedContentInsetDidChange() {}
    /// What a navigation bar has on top of the content. Safe areas count it in full.
    var header: ScrolledHeader?
    /// What bars cover right now, when some of the header has scrolled away.
    var coveredInsets: UIEdgeInsets {
        var all = adjustedContentInset
        all.top -= min(header?.height ?? 0, max(0, contentOffset.y + all.top))
        return all
    }
    open var contentInsetAdjustmentBehavior = ContentInsetAdjustmentBehavior.automatic {
        didSet { if contentInsetAdjustmentBehavior != oldValue { setNeedsLayout() } }
    }
    /// The part of the insets that keeps the ends of the content clear of bars.
    private var barInsets = UIEdgeInsets.zero
    private func setInsets() {
        let all = adjustedContentInset
        scroller.insets = (all.top, all.left, all.bottom, all.right)
    }
    private func keepClearOfBars() {
        var new = contentInsetAdjustmentBehavior == .never ? .zero : safeAreaInsets
        if contentInsetAdjustmentBehavior != .always {
            if !scrollsDown { (new.top, new.bottom) = (0, 0) }
            if !scrollsAcross { (new.left, new.right) = (0, 0) }
        }
        guard new != barInsets else { return }
        let (now, old) = (contentOffset, barInsets)
        barInsets = new
        contentOffset = CGPoint(x: now.x + old.left - new.left, y: now.y + old.top - new.top)
        setInsets()
        adjustedContentInsetDidChange()
        delegate?.scrollViewDidChangeAdjustedContentInset(self)
    }
    open override func layoutIfNeeded() {
        keepClearOfBars()
        super.layoutIfNeeded()
        // The content may only have got its size now.
        keepClearOfBars()
    }
    /// Whether it keeps clear of bars above it and moves under them.
    var isVertical: Bool { contentInsetAdjustmentBehavior != .never && scrollsDown }
    private var scrollsDown: Bool {
        alwaysBounceVertical || refreshControl != nil
            || contentSize.height + contentInset.top + contentInset.bottom > placed.height
    }
    private var scrollsAcross: Bool {
        alwaysBounceHorizontal || contentSize.width + contentInset.left + contentInset.right > placed.width
    }
    open var scrollIndicatorInsets: UIEdgeInsets {
        get { verticalScrollIndicatorInsets }
        set { (verticalScrollIndicatorInsets, horizontalScrollIndicatorInsets) = (newValue, newValue) }
    }
    open var verticalScrollIndicatorInsets = UIEdgeInsets.zero, horizontalScrollIndicatorInsets = UIEdgeInsets.zero
    open var automaticallyAdjustsScrollIndicatorInsets = true, indicatorStyle = IndicatorStyle.default
    open var showsVerticalScrollIndicator = true, showsHorizontalScrollIndicator = true
    open func flashScrollIndicators() { scroller.flashIndicator() }
    open var isScrollEnabled = true { didSet { _viewChanged(from: oldValue, to: isScrollEnabled) } }
    open var isPagingEnabled = false { didSet { _viewChanged(from: oldValue, to: isPagingEnabled) } }
    open var bounces = true, alwaysBounceVertical = false, alwaysBounceHorizontal = false
    open var isDirectionalLockEnabled = false, scrollsToTop = true, delaysContentTouches = true,
        canCancelContentTouches = true
    open var decelerationRate = DecelerationRate.normal
    open var keyboardDismissMode = KeyboardDismissMode.none
    open var refreshControl: UIRefreshControl? {
        didSet {
            oldValue?.scroller = nil
            refreshControl?.scroller = scroller
            scroller.refresh = refreshControl.map { control in { [weak control] in control?.pulled() } }
        }
    }
    open override func didAddSubview(_ view: UIView) {
        guard let control = view as? UIRefreshControl else { return }
        control.isHidden = true
        refreshControl = control
    }

    override var component: Component? {
        scroller.contentSize = contentSize
        scroller.isEnabled = isScrollEnabled
        (scroller.scrollsDown, scroller.scrollsAcross) = (scrollsDown, scrollsAcross)
        scroller.isPaging = isPagingEnabled
        scroller.bounces = bounces
        scroller.clipsContent = clipsToBounds
        scroller.showsIndicators = showsVerticalScrollIndicator
        let (insets, around) = (verticalScrollIndicatorInsets, adjustedContentInset)
        scroller.indicatorInsets = (insets.top + around.top, insets.bottom + around.bottom)
        scroller.endsEditing = keyboardDismissMode != .none
        return scroller
    }
    /// How large something is that scrolls says nothing about how large its window should be.
    override func fitting(width: CGFloat?) -> CGSize { withOwnLengths(intrinsicContentSize) }

    // MARK: Place

    /// Starts at what is shown, so views inside have places in the content.
    open override var bounds: CGRect {
        get { CGRect(origin: contentOffset, size: placed.size) }
        set {
            super.bounds = newValue
            contentOffset = newValue.origin
        }
    }
    open var contentOffset: CGPoint {
        get { scroller.offset }
        set { scroller.scroll(to: newValue, isAnimated: false) }
    }
    private var lastOffset: CGPoint {
        CGPoint(
            x: max(-adjustedContentInset.left, contentSize.width + adjustedContentInset.right - placed.width),
            y: max(-adjustedContentInset.top, contentSize.height + adjustedContentInset.bottom - placed.height))
    }
    private func inside(_ p: CGPoint) -> CGPoint {
        CGPoint(
            x: max(-adjustedContentInset.left, min(p.x, lastOffset.x)),
            y: max(-adjustedContentInset.top, min(p.y, lastOffset.y)))
    }
    open func setContentOffset(_ p: CGPoint, animated: Bool) { scroller.scroll(to: p, isAnimated: animated) }
    /// Moves as little as shows the whole place.
    open func scrollRectToVisible(_ rect: CGRect, animated: Bool) {
        func least(_ now: CGFloat, _ room: CGFloat, _ low: CGFloat, _ high: CGFloat) -> CGFloat {
            low < now ? low : high > now + room ? min(low, high - room) : now
        }
        let now = contentOffset
        let to = inside(
            CGPoint(
                x: least(now.x, placed.width, rect.minX, rect.maxX),
                y: least(now.y, placed.height, rect.minY, rect.maxY)))
        if to != now { setContentOffset(to, animated: animated) }
    }

    // MARK: Moving

    open private(set) var isTracking = false, isDragging = false, isDecelerating = false
    /// Whether the finger let go fast enough for content to go on, and whether the delegate has heard where to.
    private var goesOn = false, hasTarget = false

    func moved() {
        header?.moved(contentOffset.y + adjustedContentInset.top)
        delegate?.scrollViewDidScroll(self)
        if laysOutOnScroll { setNeedsLayout() }
    }
    /// Whether content has to be placed anew for what is seen now.
    var laysOutOnScroll: Bool { type(of: self) != UIScrollView.self }
    private func changed(from old: Components.ScrollView.Phase, to new: Components.ScrollView.Phase, speed: CGPoint) {
        isTracking = new == .tracking || new == .interacting
        isDecelerating = new == .decelerating
        switch new {
        case .interacting:
            (isDragging, hasTarget) = (true, false)
            delegate?.scrollViewWillBeginDragging(self)
        case .decelerating:
            if !hasTarget { _ = target(contentOffset, speed) }
            goesOn = abs(speed.x) > 10 || abs(speed.y) > 10 || inside(contentOffset) != contentOffset || isPagingEnabled
            delegate?.scrollViewDidEndDragging(self, willDecelerate: goesOn)
            if goesOn { delegate?.scrollViewWillBeginDecelerating(self) }
        case .idle:
            let was = isDragging
            isDragging = false
            switch old {
            case .decelerating: if goesOn { delegate?.scrollViewDidEndDecelerating(self) }
            case .animating: delegate?.scrollViewDidEndScrollingAnimation(self)
            case .interacting: if was { delegate?.scrollViewDidEndDragging(self, willDecelerate: false) }
            case .idle, .tracking: break
            }
        case .tracking, .animating: break
        }
    }
    /// Lets layouts of collections say where content comes to rest.
    func resting(_ to: CGPoint, _ velocity: CGPoint) -> CGPoint { to }
    /// Lets the delegate say where content comes to rest.
    private func target(_ rest: CGPoint, _ speed: CGPoint) -> CGPoint {
        hasTarget = true
        var to = resting(inside(rest), CGPoint(x: speed.x / 1000, y: speed.y / 1000))
        // UIKit counts in points per millisecond here.
        delegate?.scrollViewWillEndDragging(
            self, withVelocity: CGPoint(x: speed.x / 1000, y: speed.y / 1000), targetContentOffset: &to)
        return to
    }

    // MARK: Zooming

    open var minimumZoomScale: CGFloat = 1, maximumZoomScale: CGFloat = 1, bouncesZoom = true
    private var scale: CGFloat = 1
    open private(set) var isZooming = false
    open var isZoomBouncing: Bool { false }
    open var zoomScale: CGFloat {
        get { scale }
        set { setZoomScale(newValue, animated: false) }
    }
    /// What is in the middle stays there.
    open func setZoomScale(_ new: CGFloat, animated: Bool) {
        zoom(to: new, keeping: CGPoint(x: placed.width / 2, y: placed.height / 2), animated)
    }
    /// Makes a part of the zoomed view as large as fits.
    open func zoom(to rect: CGRect, animated: Bool) {
        guard rect.width > 0, rect.height > 0 else { return }
        let new = limited(min(placed.width / rect.width, placed.height / rect.height))
        zoom(new, animated) { _ in
            CGPoint(x: rect.midX * new - self.placed.width / 2, y: rect.midY * new - self.placed.height / 2)
        }
    }
    private func limited(_ new: CGFloat) -> CGFloat {
        min(max(new, minimumZoomScale), max(minimumZoomScale, maximumZoomScale))
    }
    private func zoom(to new: CGFloat, keeping p: CGPoint, _ isAnimated: Bool) {
        let new = limited(new)
        zoom(new, isAnimated) { share in
            CGPoint(x: (self.contentOffset.x + p.x) * share - p.x, y: (self.contentOffset.y + p.y) * share - p.y)
        }
    }
    private func zoom(_ new: CGFloat, _ isAnimated: Bool, _ place: (_ share: CGFloat) -> CGPoint) {
        guard let view = delegate?.viewForZooming(in: self) else { return }
        let to = place(new / scale)
        func change() {
            scale = new
            let origin = view.frame.origin
            view.transform = CGAffineTransform(scaleX: new, y: new)
            view.frame.origin = origin
            contentSize = view.frame.size
            scroller.scroll(to: inside(to), timing: isAnimated ? Self.zoomTiming : nil)
            delegate?.scrollViewDidZoom(self)
        }
        guard isAnimated else { return change() }
        UIView.animate(withDuration: Self.zoomSeconds, animations: change) { [weak self] _ in
            guard let self else { return }
            delegate?.scrollViewDidEndZooming(self, with: view, atScale: new)
        }
    }
    private static let zoomSeconds = 0.3, zoomTiming = Animation.easeInOut(duration: zoomSeconds).timing

    private var startScale: CGFloat = 1
    private func pinched(_ d: Drag) {
        guard maximumZoomScale > minimumZoomScale, let view = delegate?.viewForZooming(in: self) else { return }
        if !isZooming {
            (isZooming, startScale) = (true, scale)
            delegate?.scrollViewWillBeginZooming(self, with: view)
        }
        zoom(to: startScale * d.scale, keeping: d.location, false)
    }
    private func pinchEnded() {
        guard isZooming else { return }
        isZooming = false
        delegate?.scrollViewDidEndZooming(self, with: delegate?.viewForZooming(in: self), atScale: scale)
    }
}

/// A large title, which scrolls away with the content.
struct ScrolledHeader {
    let height: CGFloat
    /// Draws it between the content.
    let draw: (_ content: LayerSpec, _ origin: CGPoint) -> Void
    /// Hears how far the content is from its start.
    let moved: (CGFloat) -> Void
}

/// Subclasses have a `delegate` of another type, which Swift only allows if the first one is no member of the class.
@MainActor @preconcurrency public protocol _HasScrollDelegate: AnyObject {}
extension _HasScrollDelegate where Self: UIScrollView {
    public var delegate: (any UIScrollViewDelegate)? {
        get { hears }
        set { hears = newValue }
    }
}

@MainActor @preconcurrency public protocol UIScrollViewDelegate: AnyObject {
    func scrollViewDidScroll(_ scrollView: UIScrollView)
    func scrollViewWillBeginDragging(_ scrollView: UIScrollView)
    func scrollViewWillEndDragging(
        _ scrollView: UIScrollView, withVelocity velocity: CGPoint,
        targetContentOffset: UnsafeMutablePointer<CGPoint>)
    func scrollViewDidEndDragging(_ scrollView: UIScrollView, willDecelerate decelerate: Bool)
    func scrollViewWillBeginDecelerating(_ scrollView: UIScrollView)
    func scrollViewDidEndDecelerating(_ scrollView: UIScrollView)
    func scrollViewDidEndScrollingAnimation(_ scrollView: UIScrollView)
    func viewForZooming(in scrollView: UIScrollView) -> UIView?
    func scrollViewWillBeginZooming(_ scrollView: UIScrollView, with view: UIView?)
    func scrollViewDidZoom(_ scrollView: UIScrollView)
    func scrollViewDidEndZooming(_ scrollView: UIScrollView, with view: UIView?, atScale scale: CGFloat)
    func scrollViewShouldScrollToTop(_ scrollView: UIScrollView) -> Bool
    func scrollViewDidScrollToTop(_ scrollView: UIScrollView)
    func scrollViewDidChangeAdjustedContentInset(_ scrollView: UIScrollView)
}
extension UIScrollViewDelegate {
    public func scrollViewDidScroll(_ scrollView: UIScrollView) {}
    public func scrollViewWillBeginDragging(_ scrollView: UIScrollView) {}
    public func scrollViewWillEndDragging(
        _ scrollView: UIScrollView, withVelocity velocity: CGPoint,
        targetContentOffset: UnsafeMutablePointer<CGPoint>
    ) {}
    public func scrollViewDidEndDragging(_ scrollView: UIScrollView, willDecelerate decelerate: Bool) {}
    public func scrollViewWillBeginDecelerating(_ scrollView: UIScrollView) {}
    public func scrollViewDidEndDecelerating(_ scrollView: UIScrollView) {}
    public func scrollViewDidEndScrollingAnimation(_ scrollView: UIScrollView) {}
    public func viewForZooming(in scrollView: UIScrollView) -> UIView? { nil }
    public func scrollViewWillBeginZooming(_ scrollView: UIScrollView, with view: UIView?) {}
    public func scrollViewDidZoom(_ scrollView: UIScrollView) {}
    public func scrollViewDidEndZooming(_ scrollView: UIScrollView, with view: UIView?, atScale scale: CGFloat) {}
    public func scrollViewShouldScrollToTop(_ scrollView: UIScrollView) -> Bool { true }
    public func scrollViewDidScrollToTop(_ scrollView: UIScrollView) {}
    public func scrollViewDidChangeAdjustedContentInset(_ scrollView: UIScrollView) {}
}

/// Tells its target when content was pulled down. The scroll view draws the spinner.
@MainActor @preconcurrency open class UIRefreshControl: UIControl {
    fileprivate weak var scroller: Components.ScrollView?
    open private(set) var isRefreshing = false
    open var attributedTitle: NSAttributedString?
    fileprivate func pulled() {
        isRefreshing = true
        sendActions(for: .valueChanged)
    }
    open func beginRefreshing() { isRefreshing = true }
    open func endRefreshing() {
        isRefreshing = false
        scroller?.endRefreshing()
    }
}
