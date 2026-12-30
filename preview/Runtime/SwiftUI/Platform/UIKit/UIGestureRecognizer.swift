@MainActor @preconcurrency open class UIGestureRecognizer: NSObject {
    public enum State: Int, Sendable {
        case possible, began, changed, ended, cancelled, failed
        public static let recognized = Self.ended
    }
    public internal(set) weak var view: UIView?
    open var isEnabled = true { didSet { _viewChanged(from: oldValue, to: isEnabled) } }
    open var cancelsTouchesInView = true, numberOfTouches = 1
    open internal(set) var state = State.possible
    public weak var delegate: (any UIGestureRecognizerDelegate)?
    private var actions: [(target: AnyObject?, action: Selector)] = []
    private var place = CGPoint.zero
    public init(target: Any?, action: Selector?) {
        super.init()
        if let action { addTarget(target as Any, action: action) }
    }
    public convenience override init() { self.init(target: nil, action: nil) }
    open func addTarget(_ target: Any, action: Selector) { actions.append((target as AnyObject, action)) }
    open func location(in other: UIView?) -> CGPoint { view.map { $0.convert(place, to: other ?? $0.window) } ?? place }
    var spec: GestureSpec? { nil }
    /// Called with every report, for gestures that belong to a view of SwiftUI's.
    var reported: (() -> Void)?
    private var isRefused = false
    func report(_ new: State, at p: CGPoint) {
        place = p
        if new == .began || self is UITapGestureRecognizer {
            isRefused =
                view?.gestureRecognizerShouldBegin(self) == false
                || delegate?.gestureRecognizerShouldBegin(self) == false
        }
        guard !isRefused else { return }
        state = new
        for one in actions { one.action.perform(on: one.target, self) }
        reported?()
        if new == .ended || new == .cancelled { state = .possible }
    }
}
public struct UIScrollTypeMask: OptionSet, Sendable {
    public let rawValue: Int
    public init(rawValue: Int) { self.rawValue = rawValue }
    public static let discrete = Self(rawValue: 1), continuous = Self(rawValue: 2), all = Self(rawValue: 3)
}
/// The page decides which gesture wins, so of these only the first is ever asked.
@MainActor @preconcurrency public protocol UIGestureRecognizerDelegate: AnyObject {
    func gestureRecognizerShouldBegin(_ recognizer: UIGestureRecognizer) -> Bool
    func gestureRecognizer(
        _ recognizer: UIGestureRecognizer, shouldRecognizeSimultaneouslyWith other: UIGestureRecognizer
    ) -> Bool
    func gestureRecognizer(
        _ recognizer: UIGestureRecognizer, shouldBeRequiredToFailBy other: UIGestureRecognizer
    ) -> Bool
}
extension UIGestureRecognizerDelegate {
    public func gestureRecognizerShouldBegin(_ recognizer: UIGestureRecognizer) -> Bool { true }
    public func gestureRecognizer(
        _ recognizer: UIGestureRecognizer, shouldRecognizeSimultaneouslyWith other: UIGestureRecognizer
    ) -> Bool { false }
    public func gestureRecognizer(
        _ recognizer: UIGestureRecognizer, shouldBeRequiredToFailBy other: UIGestureRecognizer
    ) -> Bool { false }
}

@MainActor @preconcurrency open class UITapGestureRecognizer: UIGestureRecognizer {
    open var numberOfTapsRequired = 1, numberOfTouchesRequired = 1
    override var spec: GestureSpec? {
        GestureSpec(.tap(numberOfTapsRequired), { _ in }, { [weak self] in self?.report(.ended, at: $0.location) })
    }
}
@MainActor @preconcurrency open class UILongPressGestureRecognizer: UIGestureRecognizer {
    open var minimumPressDuration: TimeInterval = 0.5, allowableMovement: CGFloat = 10
    override var spec: GestureSpec? {
        GestureSpec(
            .long(minimumPressDuration, allowableMovement), { _ in },
            { [weak self] in
                self?.report(.began, at: $0.location)
                self?.report(.ended, at: $0.location)
            })
    }
}
@MainActor @preconcurrency open class UIPanGestureRecognizer: UIGestureRecognizer {
    open var minimumNumberOfTouches = 1, maximumNumberOfTouches = Int.max
    /// The page gives the scroll wheel to scroll views only.
    open var allowedScrollTypesMask: UIScrollTypeMask = []
    private var moved = CGSize.zero, speed = CGSize.zero, isGoing = false
    open func translation(in view: UIView?) -> CGPoint { CGPoint(x: moved.width, y: moved.height) }
    open func velocity(in view: UIView?) -> CGPoint { CGPoint(x: speed.width, y: speed.height) }
    /// What was moved before now no longer counts.
    open func setTranslation(_ p: CGPoint, in view: UIView?) {
        start = CGSize(width: start.width + moved.width - p.x, height: start.height + moved.height - p.y)
        moved = CGSize(width: p.x, height: p.y)
    }
    private var start = CGSize.zero
    private func take(_ touch: GestureSpec.Touch) {
        let v = DragGesture.Value(touch)
        moved = CGSize(width: v.translation.width - start.width, height: v.translation.height - start.height)
        speed = v.velocity
    }
    override var spec: GestureSpec? {
        let s = GestureSpec(
            .drag(10),
            { [weak self] in
                guard let self else { return }
                if !isGoing { start = .zero }
                take($0)
                report(isGoing ? .changed : .began, at: $0.location)
                isGoing = true
            },
            { [weak self] in
                self?.take($0)
                self?.isGoing = false
                self?.report(.ended, at: $0.location)
            })
        return s
    }
}
public struct UIRectEdge: OptionSet, Sendable {
    public let rawValue: UInt
    public init(rawValue: UInt) { self.rawValue = rawValue }
    public static let top = Self(rawValue: 1), left = Self(rawValue: 2), bottom = Self(rawValue: 4),
        right = Self(rawValue: 8), all: Self = [.top, .left, .bottom, .right]
}
@MainActor @preconcurrency open class UIScreenEdgePanGestureRecognizer: UIPanGestureRecognizer {
    open var edges: UIRectEdge = []
}
@MainActor @preconcurrency open class UIPinchGestureRecognizer: UIGestureRecognizer {
    /// Apps set it back to 1 to hear only what is new.
    open var scale: CGFloat {
        get { total / start }
        set { start = total / newValue }
    }
    open private(set) var velocity: CGFloat = 0
    private var total: CGFloat = 1, start: CGFloat = 1, isGoing = false
    override var spec: GestureSpec? {
        twoFingers(.magnify(0.01), isGoing: { [weak self] in self?.isGoing ?? false }) { [weak self] touch, state in
            if state == .began { self?.start = 1 }
            self?.isGoing = state != .ended
            self?.total = touch.scale
            self?.velocity = touch.scaleSpeed
        }
    }
}
@MainActor @preconcurrency open class UIRotationGestureRecognizer: UIGestureRecognizer {
    /// In radians. Apps set it back to 0 to hear only what is new.
    open var rotation: CGFloat {
        get { total - start }
        set { start = total - newValue }
    }
    open private(set) var velocity: CGFloat = 0
    private var total: CGFloat = 0, start: CGFloat = 0, isGoing = false
    override var spec: GestureSpec? {
        twoFingers(.rotate(.pi / 180), isGoing: { [weak self] in self?.isGoing ?? false }) { [weak self] touch, state in
            if state == .began { self?.start = 0 }
            self?.isGoing = state != .ended
            self?.total = touch.angle.radians
            self?.velocity = touch.angleSpeed.radians
        }
    }
}
extension UIGestureRecognizer {
    fileprivate func twoFingers(
        _ kind: GestureSpec.K, isGoing: @escaping () -> Bool, _ take: @escaping (GestureSpec.Touch, State) -> Void
    ) -> GestureSpec {
        GestureSpec(
            kind,
            { [weak self] in
                let state = isGoing() ? State.changed : .began
                take($0, state)
                self?.numberOfTouches = 2
                self?.report(state, at: $0.start)
            },
            { [weak self] in
                take($0, .ended)
                self?.report(.ended, at: $0.start)
            })
    }
}
