public struct CALayerContentsGravity: RawRepresentable, Hashable, Sendable {
    public let rawValue: String
    public init(rawValue: String) { self.rawValue = rawValue }
    public static let center = Self(rawValue: "center"), resize = Self(rawValue: "resize"),
        resizeAspect = Self(rawValue: "resizeAspect"), resizeAspectFill = Self(rawValue: "resizeAspectFill")
}
public struct CALayerCornerCurve: RawRepresentable, Hashable, Sendable {
    public let rawValue: String
    public init(rawValue: String) { self.rawValue = rawValue }
    public static let circular = Self(rawValue: "circular"), continuous = Self(rawValue: "continuous")
}

public struct CACornerMask: OptionSet, Sendable {
    public let rawValue: UInt
    public init(rawValue: UInt) { self.rawValue = rawValue }
    public static let layerMinXMinYCorner = Self(rawValue: 1), layerMaxXMinYCorner = Self(rawValue: 2),
        layerMinXMaxYCorner = Self(rawValue: 4), layerMaxXMaxYCorner = Self(rawValue: 8)
    static let all = Self(rawValue: 15)
}

/// How a `UIView` looks. A layer that an app makes itself gets a view of its own, so there is one tree on the screen.
/// Something that happens when a layer changes.
public protocol CAAction {}
extension NSNull: CAAction {}

open class CALayer: NSObject, @unchecked Sendable {
    nonisolated(unsafe) weak var owner: UIView?
    /// The layer's own view, while no other view holds it.
    nonisolated(unsafe) private var own: UIView?
    var view: UIView? {
        if owner == nil { own = MainActor.assumeIsolated { UIView(showing: self) } }
        return owner
    }
    public override init() { super.init() }
    /// Layers have no archives here.
    public required init?(coder: NSCoder) { super.init() }
    public init(layer: Any) { super.init() }

    // MARK: Layers inside

    open var sublayers: [CALayer]? {
        get { MainActor.assumeIsolated { view.flatMap { $0.subviews.isEmpty ? nil : $0.subviews.map(\.layer) } } }
        set {
            for layer in sublayers ?? [] { layer.removeFromSuperlayer() }
            for layer in newValue ?? [] { addSublayer(layer) }
        }
    }
    open var superlayer: CALayer? { MainActor.assumeIsolated { view?.superview?.layer } }
    /// The layer of a view has the view.
    open var delegate: AnyObject? { view }
    open func addSublayer(_ layer: CALayer) { insert(layer) { $0.count } }
    open func insertSublayer(_ layer: CALayer, at index: UInt32) { insert(layer) { _ in Int(index) } }
    open func insertSublayer(_ layer: CALayer, below other: CALayer?) {
        insert(layer) { views in views.firstIndex { $0 === other?.view } ?? 0 }
    }
    open func insertSublayer(_ layer: CALayer, above other: CALayer?) {
        insert(layer) { views in views.firstIndex { $0 === other?.view }.map { $0 + 1 } ?? views.count }
    }
    private func insert(_ layer: CALayer, _ place: @MainActor ([UIView]) -> Int) {
        MainActor.assumeIsolated {
            guard let view, let inner = layer.view else { return }
            inner.removeFromSuperview()
            view.insertSubview(inner, at: place(view.subviews))
            layer.own = nil
        }
    }
    /// The deepest layer at a point of the layer around this one. Transforms are not taken into account.
    open func hitTest(_ point: CGPoint) -> CALayer? {
        guard !isHidden, frame.contains(point) else { return nil }
        let inside = CGPoint(x: point.x - frame.minX + bounds.minX, y: point.y - frame.minY + bounds.minY)
        return sublayers?.reversed().lazy.compactMap { $0.hitTest(inside) }.first ?? self
    }
    open func removeFromSuperlayer() {
        MainActor.assumeIsolated {
            own = view
            own?.removeFromSuperview()
        }
    }
    /// What happens when a property changes. Layers here change at once, so there is nothing to take away.
    open var actions: [String: any CAAction]?
    /// Cuts the layer to the shape of another one: that of its path, or its rounded corners.
    open var mask: CALayer? { didSet { _viewChanged() } }
    /// What the layer shows by itself, and where.
    var pictures: [(Contents, CGRect)] { [] }
    var silhouette: Silhouette {
        func radius(_ corner: CACornerMask) -> CGFloat { maskedCorners.contains(corner) ? cornerRadius : 0 }
        let corners = Corners(
            radius(.layerMinXMinYCorner), radius(.layerMaxXMinYCorner), radius(.layerMaxXMaxYCorner),
            radius(.layerMinXMaxYCorner))
        return .rounded(corners, isSmooth: cornerCurve == .continuous)
    }
    /// Which corners are round.
    open var maskedCorners = CACornerMask.all { didSet { _viewChanged(from: oldValue, to: maskedCorners) } }

    /// A `CGImage`, which goes on top of the background.
    open var contents: Any? { didSet { _viewChanged() } }
    var shown: CGImage? { contents as? CGImage ?? (contents as? UIImage)?.cgImage }
    open var contentsScale: CGFloat = 1 { didSet { _viewChanged(from: oldValue, to: contentsScale) } }
    open var contentsGravity: CALayerContentsGravity {
        get {
            MainActor.assumeIsolated {
                switch view?.contentMode {
                case .center: .center
                case .scaleAspectFit: .resizeAspect
                case .scaleAspectFill: .resizeAspectFill
                default: .resize
                }
            }
        }
        set {
            let modes: [CALayerContentsGravity: UIView.ContentMode] = [
                .center: .center, .resizeAspect: .scaleAspectFit, .resizeAspectFill: .scaleAspectFill,
            ]
            MainActor.assumeIsolated { view?.contentMode = modes[newValue] ?? .scaleToFill }
        }
    }
    /// Layers with more of it are in front of their siblings. Touches do not follow it, as on iOS.
    open var zPosition: CGFloat = 0 { didSet { _viewChanged(from: oldValue, to: zPosition) } }
    open var cornerRadius: CGFloat = 0 { didSet { _viewChanged(from: oldValue, to: cornerRadius) } }
    open var cornerCurve = CALayerCornerCurve.circular { didSet { _viewChanged(from: oldValue, to: cornerCurve) } }
    open var borderWidth: CGFloat = 0 { didSet { _viewChanged(from: oldValue, to: borderWidth) } }
    open var borderColor: CGColor? { didSet { _viewChanged(from: oldValue, to: borderColor) } }
    open var shadowColor: CGColor? { didSet { _viewChanged(from: oldValue, to: shadowColor) } }
    open var shadowOpacity: Float = 0 { didSet { _viewChanged(from: oldValue, to: shadowOpacity) } }
    open var shadowRadius: CGFloat = 3 { didSet { _viewChanged(from: oldValue, to: shadowRadius) } }
    open var shadowOffset = CGSize(width: 0, height: -3) { didSet { _viewChanged(from: oldValue, to: shadowOffset) } }
    open var masksToBounds: Bool {
        get { MainActor.assumeIsolated { view?.clipsToBounds ?? false } }
        set { MainActor.assumeIsolated { view?.clipsToBounds = newValue } }
    }
    open var backgroundColor: CGColor? {
        get { MainActor.assumeIsolated { view?.backgroundColor?.cgColor } }
        set { MainActor.assumeIsolated { view?.backgroundColor = newValue.map { UIColor(cgColor: $0) } } }
    }
    open var opacity: Float {
        get { MainActor.assumeIsolated { Float(view?.alpha ?? 1) } }
        set { MainActor.assumeIsolated { view?.alpha = CGFloat(newValue) } }
    }
    open var isHidden: Bool {
        get { MainActor.assumeIsolated { view?.isHidden ?? false } }
        set { MainActor.assumeIsolated { view?.isHidden = newValue } }
    }
    open var frame: CGRect {
        get { MainActor.assumeIsolated { view?.frame ?? .zero } }
        set { MainActor.assumeIsolated { view?.frame = newValue } }
    }
    open var bounds: CGRect {
        get { CGRect(origin: .zero, size: frame.size) }
        set { frame.size = newValue.size }
    }
    open var position: CGPoint {
        get { MainActor.assumeIsolated { view?.center ?? .zero } }
        set { MainActor.assumeIsolated { view?.center = newValue } }
    }
    open var name: String?
    open func setAffineTransform(_ transform: CGAffineTransform) {
        MainActor.assumeIsolated { view?.transform = transform }
    }
    open func affineTransform() -> CGAffineTransform { MainActor.assumeIsolated { view?.transform ?? .identity } }
    open func layoutIfNeeded() { MainActor.assumeIsolated { view?.layoutIfNeeded() } }
    open func setNeedsDisplay() { MainActor.assumeIsolated { view?.setNeedsDisplay() } }
    open func setNeedsLayout() { MainActor.assumeIsolated { view?.setNeedsLayout() } }
    open func add(_ animation: CAAnimation, forKey key: String?) {
        guard let change = animation as? CABasicAnimation, let path = animatable(change.keyPath) else {
            return Host.warn(
                "Of Core Animation's animations the preview only shows basic ones of opacity, cornerRadius, strokeStart "
                    + "and strokeEnd")
        }
        MainActor.assumeIsolated { change.run(on: self, path) }
    }
    /// How to reach a number that animations change.
    func animatable(_ name: String?) -> (get: () -> CGFloat, set: (CGFloat) -> Void)? {
        switch name {
        case "opacity": ({ CGFloat(self.opacity) }, { self.opacity = Float($0) })
        case "cornerRadius": ({ self.cornerRadius }, { self.cornerRadius = $0 })
        default: nil
        }
    }
    open func removeAnimation(forKey key: String) {}
    open func removeAllAnimations() {}
}
open class CAAnimation: NSObject, @unchecked Sendable {
    public var duration: CFTimeInterval = 0, repeatCount: Float = 0, autoreverses = false, isRemovedOnCompletion = true
    public var fillMode = CAMediaTimingFillMode.removed, timingFunction: CAMediaTimingFunction?
}
public struct CAMediaTimingFillMode: RawRepresentable, Hashable, Sendable {
    public let rawValue: String
    public init(rawValue: String) { self.rawValue = rawValue }
    public static let removed = Self(rawValue: "removed"), forwards = Self(rawValue: "forwards"),
        backwards = Self(rawValue: "backwards"), both = Self(rawValue: "both")
}
public struct CAMediaTimingFunctionName: RawRepresentable, Hashable, Sendable {
    public let rawValue: String
    public init(rawValue: String) { self.rawValue = rawValue }
    public static let linear = Self(rawValue: "linear"), easeIn = Self(rawValue: "easeIn"),
        easeOut = Self(rawValue: "easeOut"), easeInEaseOut = Self(rawValue: "easeInEaseOut"),
        `default` = Self(rawValue: "default")
}
public final class CAMediaTimingFunction: NSObject, @unchecked Sendable {
    let options: UIView.AnimationOptions
    public init(name: CAMediaTimingFunctionName) {
        options =
            switch name {
            case .linear: .curveLinear
            case .easeIn: .curveEaseIn
            case .easeOut: .curveEaseOut
            default: .curveEaseInOut
            }
    }
}
open class CAPropertyAnimation: CAAnimation, @unchecked Sendable {
    public var keyPath: String?
    public convenience init(keyPath: String?) {
        self.init()
        self.keyPath = keyPath
    }
}
open class CABasicAnimation: CAPropertyAnimation, @unchecked Sendable {
    public var fromValue: Any?, toValue: Any?
    /// On iOS the layer keeps its opacity and only looks different meanwhile.
    @MainActor func run(on layer: CALayer, _ path: (get: () -> CGFloat, set: (CGFloat) -> Void)) {
        func number(_ value: Any?) -> CGFloat? {
            switch value {
            case let x as Float: CGFloat(x)
            case let x as Double: x
            case let x as CGFloat: x
            case let x as Int: CGFloat(x)
            case let x as NSNumber: CGFloat(x.doubleValue)
            default: nil
            }
        }
        let own = path.get()
        let end = number(toValue) ?? own
        path.set(number(fromValue) ?? own)
        let options = timingFunction?.options ?? (toValue == nil ? .curveEaseInOut : .curveLinear)
        UIView.animate(withDuration: duration > 0 ? duration : 0.25, delay: 0, options: options) {
            path.set(end)
        } completion: { _ in
            if end != own, self.isRemovedOnCompletion { path.set(own) }
        }
    }
}

/// Groups changes of layers. The preview shows them all with the next frame, and only `UIView.animate` moves them.
public final class CATransaction: NSObject {
    public class func begin() {}
    public class func commit() {}
    public class func flush() {}
    public class func setDisableActions(_ on: Bool) {}
    public class func setAnimationDuration(_ seconds: CFTimeInterval) {}
    public class func setCompletionBlock(_ f: (() -> Void)?) { if let f { _later(0, f) } }
}

public func CACurrentMediaTime() -> CFTimeInterval { DispatchTime.now().at }

/// Calls a method for every frame that the browser shows.
@MainActor public final class CADisplayLink: NSObject, FrameFollowing {
    private var target: AnyObject?
    private let selector: Selector
    nonisolated(unsafe) public private(set) var timestamp: CFTimeInterval = 0
    nonisolated(unsafe) public private(set) var targetTimestamp: CFTimeInterval = 0
    nonisolated public var duration: CFTimeInterval { 1 / 60 }
    nonisolated(unsafe) public var preferredFramesPerSecond = 0
    nonisolated(unsafe) public var preferredFrameRateRange = CAFrameRateRange.default
    nonisolated(unsafe) public var isPaused = false { didSet { if !isPaused { wake() } } }
    nonisolated public init(target: Any, selector: Selector) {
        self.selector = selector
        super.init()
        nonisolated(unsafe) let target = target as AnyObject
        MainActor.assumeIsolated { self.target = target }
    }
    nonisolated private func wake() { MainActor.assumeIsolated { FrameClock.wake() } }
    nonisolated public func add(to loop: RunLoop, forMode mode: RunLoop.Mode) {
        MainActor.assumeIsolated { FrameClock.follow(self) }
    }
    nonisolated public func remove(from loop: RunLoop, forMode mode: RunLoop.Mode) {
        MainActor.assumeIsolated { FrameClock.unfollow(self) }
    }
    nonisolated public func invalidate() {
        MainActor.assumeIsolated {
            FrameClock.unfollow(self)
            target = nil
        }
    }
    func tick() {
        let now = CACurrentMediaTime()
        let least = preferredFramesPerSecond > 0 ? 1 / Double(preferredFramesPerSecond) : 0
        guard now - timestamp >= least - 0.002 else { return }
        (timestamp, targetTimestamp) = (now, now + max(least, duration))
        selector.perform(on: target, self)
    }
}
public struct CAFrameRateRange: Equatable, Sendable {
    public var minimum: Float, maximum: Float, preferred: Float?
    public init(minimum: Float, maximum: Float, preferred: Float? = nil) {
        (self.minimum, self.maximum, self.preferred) = (minimum, maximum, preferred)
    }
    public static let `default` = Self(minimum: 0, maximum: 0)
}
