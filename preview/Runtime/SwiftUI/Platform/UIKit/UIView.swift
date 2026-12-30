@MainActor @preconcurrency open class UIResponder: NSObject {
    open var next: UIResponder? { nil }
    open var canBecomeFirstResponder: Bool { false }
    open var isFirstResponder: Bool { false }
    @discardableResult open func becomeFirstResponder() -> Bool { false }
    @discardableResult open func resignFirstResponder() -> Bool { true }
    open var keyCommands: [UIKeyCommand]? { nil }
    open func canPerformAction(_ action: Selector, withSender sender: Any?) -> Bool { false }
    /// The browser shows its own menu for text.
    open func buildMenu(with builder: any UIMenuBuilder) {}
    open func touchesBegan(_ touches: Set<UITouch>, with event: UIEvent?) {}
    open func touchesMoved(_ touches: Set<UITouch>, with event: UIEvent?) {}
    open func touchesEnded(_ touches: Set<UITouch>, with event: UIEvent?) {}
    open func touchesCancelled(_ touches: Set<UITouch>, with event: UIEvent?) {}
    /// Nobody can shake a page.
    open func motionBegan(_ motion: UIEvent.EventSubtype, with event: UIEvent?) {}
    open func motionEnded(_ motion: UIEvent.EventSubtype, with event: UIEvent?) {}
    open func motionCancelled(_ motion: UIEvent.EventSubtype, with event: UIEvent?) {}
    open func copy(_ sender: Any?) {}
    open func cut(_ sender: Any?) {}
    open func paste(_ sender: Any?) {}
    nonisolated public static let keyboardWillShowNotification = Notification.Name("UIKeyboardWillShow"),
        keyboardDidShowNotification = Notification.Name("UIKeyboardDidShow"),
        keyboardWillHideNotification = Notification.Name("UIKeyboardWillHide"),
        keyboardDidHideNotification = Notification.Name("UIKeyboardDidHide"),
        keyboardWillChangeFrameNotification = Notification.Name("UIKeyboardWillChangeFrame")
    nonisolated public static let keyboardFrameEndUserInfoKey = "UIKeyboardFrameEndUserInfoKey",
        keyboardAnimationDurationUserInfoKey = "UIKeyboardAnimationDurationUserInfoKey"
}

/// The base of views from UIKit. `UIViewRepresentable` puts one, with all that is inside it, between SwiftUI's views.
@MainActor @preconcurrency open class UIView: UIResponder {
    public enum ContentMode: Int, Sendable {
        case scaleToFill, scaleAspectFit, scaleAspectFill, redraw, center, top, bottom, left, right, topLeft, topRight,
            bottomLeft, bottomRight
        /// Where something of `size` goes in `area`.
        func place(_ size: CGSize, in area: CGRect) -> CGRect {
            var size = size
            guard size.width > 0, size.height > 0 else { return area }
            let (across, down) = (area.width / size.width, area.height / size.height)
            switch self {
            case .scaleToFill, .redraw: return area
            case .scaleAspectFit, .scaleAspectFill:
                let share = self == .scaleAspectFit ? min(across, down) : max(across, down)
                size = CGSize(width: size.width * share, height: size.height * share)
            default: break
            }
            let x: CGFloat =
                [.left, .topLeft, .bottomLeft].contains(self)
                ? 0 : [.right, .topRight, .bottomRight].contains(self) ? 1 : 0.5
            let y: CGFloat =
                [.top, .topLeft, .topRight].contains(self)
                ? 0 : [.bottom, .bottomLeft, .bottomRight].contains(self) ? 1 : 0.5
            return CGRect(
                x: area.minX + (area.width - size.width) * x, y: area.minY + (area.height - size.height) * y,
                width: size.width, height: size.height)
        }
    }
    public struct AutoresizingMask: OptionSet, Sendable {
        public let rawValue: UInt
        public init(rawValue: UInt) { self.rawValue = rawValue }
        public static let flexibleLeftMargin = Self(rawValue: 1), flexibleWidth = Self(rawValue: 2),
            flexibleRightMargin = Self(rawValue: 4), flexibleTopMargin = Self(rawValue: 8),
            flexibleHeight = Self(rawValue: 16), flexibleBottomMargin = Self(rawValue: 32)
    }

    /// What nobody can see may change without drawing the page again. Apps make views while SwiftUI builds its own.
    final func _viewChanged() { if window != nil { SwiftUI._viewChanged() } }
    final func _viewChanged<T: Equatable>(from old: T, to new: T) {
        if window != nil { SwiftUI._viewChanged(from: old, to: new) }
    }

    // MARK: Place

    /// Where the view would be without its transform.
    var placed: CGRect {
        didSet {
            guard placed != oldValue else { return }
            if placed.size != oldValue.size {
                resizeSubviews(from: oldValue.size)
                setNeedsLayout()
                if contentMode == .redraw { setNeedsDisplay() }
            }
            _viewChanged(from: oldValue, to: placed)
        }
    }
    /// The smallest place that the view fits into after its transform.
    open var frame: CGRect {
        get {
            let t = transform
            if t.isIdentity { return placed }
            let size = CGSize(
                width: abs(t.a) * placed.width + abs(t.c) * placed.height,
                height: abs(t.b) * placed.width + abs(t.d) * placed.height)
            return CGRect(
                x: placed.midX + t.tx - size.width / 2, y: placed.midY + t.ty - size.height / 2, width: size.width,
                height: size.height)
        }
        set {
            let (t, old) = (transform, frame)
            guard !t.isIdentity else { return placed = newValue }
            if newValue.size != old.size, t.a != 0, t.d != 0 {
                placed.size = CGSize(width: newValue.width / abs(t.a), height: newValue.height / abs(t.d))
            }
            center = CGPoint(x: newValue.midX - t.tx, y: newValue.midY - t.ty)
        }
    }
    open var bounds: CGRect {
        get { CGRect(origin: .zero, size: placed.size) }
        set { placed.size = newValue.size }
    }
    open var center: CGPoint {
        get { CGPoint(x: placed.midX, y: placed.midY) }
        set { placed.origin = CGPoint(x: newValue.x - placed.width / 2, y: newValue.y - placed.height / 2) }
    }
    open var transform = CGAffineTransform.identity { didSet { _viewChanged(from: oldValue, to: transform) } }
    open var autoresizingMask: AutoresizingMask = []

    /// Where the outermost view is on the screen, and the part of the screen that is clear of bars.
    var standing: (place: CGRect, clear: CGRect)?
    /// Where the view is on the screen.
    var onScreen: CGRect {
        guard let root = sequence(first: self, next: \.superview).first(where: { $0.standing != nil }) else {
            return bounds
        }
        let (start, at) = (root.standing!.place.origin, convert(bounds.origin, to: root) - root.bounds.origin)
        return CGRect(origin: CGPoint(x: start.x + at.x, y: start.y + at.y), size: placed.size)
    }
    /// How much of the view the bars of the screen cover. What scrolls is not kept clear of them.
    open var safeAreaInsets: UIEdgeInsets {
        // Sums of places are not exact, and a change means another layout.
        func over(_ length: CGFloat) -> CGFloat { max(0, (length * 100).rounded() / 100) }
        if let (place, clear) = standing {
            guard place.intersects(clear) else { return .zero }
            return UIEdgeInsets(
                top: over(clear.minY - place.minY), left: over(clear.minX - place.minX),
                bottom: over(place.maxY - clear.maxY), right: over(place.maxX - clear.maxX))
        }
        guard let outside, !(outside is UIScrollView) else { return .zero }
        let (all, room) = (outside.safeAreaInsets, outside.placed.size)
        guard all != .zero else { return .zero }
        // A view that goes on past the edge has no more of the bar in it than that.
        return UIEdgeInsets(
            top: over(min(all.top, all.top - placed.minY)), left: over(min(all.left, all.left - placed.minX)),
            bottom: over(min(all.bottom, all.bottom - room.height + placed.maxY)),
            right: over(min(all.right, all.right - room.width + placed.maxX)))
    }
    private var toldInsets = UIEdgeInsets.zero
    open func safeAreaInsetsDidChange() {}
    private var ownMargins: UIEdgeInsets?
    open var layoutMargins: UIEdgeInsets {
        get {
            let own =
                ownMargins
                ?? (controller == nil
                    ? UIEdgeInsets(top: 8, left: 8, bottom: 8, right: 8)
                    : UIEdgeInsets(top: 0, left: 16, bottom: 0, right: 16))
            return insetsLayoutMarginsFromSafeArea ? own + safeAreaInsets : own
        }
        set {
            ownMargins = newValue
            setNeedsLayout()
        }
    }
    open var directionalLayoutMargins: NSDirectionalEdgeInsets {
        get {
            let m = layoutMargins
            return NSDirectionalEdgeInsets(top: m.top, leading: m.left, bottom: m.bottom, trailing: m.right)
        }
        set {
            layoutMargins = UIEdgeInsets(
                top: newValue.top, left: newValue.leading, bottom: newValue.bottom, right: newValue.trailing)
        }
    }
    open var insetsLayoutMarginsFromSafeArea = true, preservesSuperviewLayoutMargins = false
    /// Pixels per point.
    open var contentScaleFactor: CGFloat {
        get { CGFloat(Renderer.shared.scale) }
        set {}
    }
    private func resizeSubviews(from old: CGSize) {
        func moved(_ at: CGFloat, _ size: CGFloat, by change: CGFloat, _ before: Bool, _ self_: Bool, _ after: Bool)
            -> (
                CGFloat, CGFloat
            )
        {
            let count = CGFloat((before ? 1 : 0) + (self_ ? 1 : 0) + (after ? 1 : 0))
            guard count > 0 else { return (at, size) }
            return (at + (before ? change / count : 0), size + (self_ ? change / count : 0))
        }
        for view in subviews where !view.autoresizingMask.isEmpty && view.translatesAutoresizingMaskIntoConstraints {
            let (mask, f) = (view.autoresizingMask, view.placed)
            let (x, width) = moved(
                f.minX, f.width, by: placed.width - old.width, mask.contains(.flexibleLeftMargin),
                mask.contains(.flexibleWidth), mask.contains(.flexibleRightMargin))
            let (y, height) = moved(
                f.minY, f.height, by: placed.height - old.height, mask.contains(.flexibleTopMargin),
                mask.contains(.flexibleHeight), mask.contains(.flexibleBottomMargin))
            view.placed = CGRect(x: x, y: y, width: width, height: height)
        }
    }

    // MARK: Looks

    open var backgroundColor: UIColor? { didSet { _viewChanged(from: oldValue, to: backgroundColor) } }
    open var alpha: CGFloat = 1 { didSet { _viewChanged(from: oldValue, to: alpha) } }
    open var isHidden = false {
        didSet {
            guard isHidden != oldValue else { return }
            // Others in a stack move up.
            if superview is UIStackView { superview?.setNeedsLayout() }
            _viewChanged()
        }
    }
    open var clipsToBounds = false { didSet { _viewChanged(from: oldValue, to: clipsToBounds) } }
    open var contentMode = ContentMode.scaleToFill { didSet { _viewChanged(from: oldValue, to: contentMode) } }
    /// Nil where it has that of the view around it.
    private(set) var ownTint: UIColor?
    open var tintColor: UIColor! {
        get { ownTint ?? superview?.tintColor ?? .tintColor }
        set {
            ownTint = newValue
            setNeedsDisplay()
        }
    }
    open var isOpaque = true
    open var isUserInteractionEnabled = true
    open var isMultipleTouchEnabled = false
    open var tag = 0
    open var overrideUserInterfaceStyle = UIUserInterfaceStyle.unspecified
    open var accessibilityElementsHidden = false, accessibilityViewIsModal = false
    @discardableResult open func endEditing(_ force: Bool) -> Bool {
        for view in subviews { view.endEditing(force) }
        if isFirstResponder { resignFirstResponder() }
        return true
    }
    open var isAccessibilityElement = false, accessibilityTraits: UIAccessibilityTraits = []
    open var accessibilityLabel: String?, accessibilityHint: String?, accessibilityValue: String?,
        accessibilityIgnoresInvertColors = false, accessibilityIdentifier: String?
    /// On the screen.
    open var accessibilityFrame: CGRect {
        get { ownAccessibilityFrame ?? convert(bounds, to: nil) }
        set { ownAccessibilityFrame = newValue }
    }
    private var ownAccessibilityFrame: CGRect?
    /// What it holds for screen readers, instead of the views inside.
    open var accessibilityElements: [Any]?
    open func accessibilityElementCount() -> Int { accessibilityElements?.count ?? 0 }
    open func accessibilityElement(at index: Int) -> Any? { accessibilityElements?[index] }
    open var accessibilityCustomActions: [UIAccessibilityCustomAction]? {
        didSet { Host.warn("Screen readers do not hear of accessibilityCustomActions yet") }
    }
    /// What a double tap of a screen reader does. False means a tap in the middle.
    open func accessibilityActivate() -> Bool { false }
    open func gestureRecognizerShouldBegin(_ gesture: UIGestureRecognizer) -> Bool { true }
    /// A picture of the view to move around in its place, which nothing here can take yet.
    open func snapshotView(afterScreenUpdates: Bool) -> UIView? {
        Host.warn("Views cannot be drawn into pictures yet")
        return nil
    }
    open var traitCollection: UITraitCollection { .current }
    open class var layerClass: AnyClass { CALayer.self }
    public private(set) lazy var layer: CALayer = {
        let layer =
            switch ObjectIdentifier(Self.layerClass) {
            case ObjectIdentifier(AVPlayerLayer.self): AVPlayerLayer()
            case ObjectIdentifier(AVCaptureVideoPreviewLayer.self): AVCaptureVideoPreviewLayer()
            case ObjectIdentifier(CAGradientLayer.self): CAGradientLayer()
            case ObjectIdentifier(CAShapeLayer.self): CAShapeLayer()
            case ObjectIdentifier(CAEmitterLayer.self): CAEmitterLayer()
            default: CALayer()
            }
        layer.owner = self
        return layer
    }()
    /// A view for a layer that goes into another one.
    convenience init(showing layer: CALayer) {
        self.init(frame: .zero)
        self.layer = layer
        layer.owner = self
        isUserInteractionEnabled = false
    }

    public init(frame: CGRect) {
        placed = frame
        super.init()
    }
    public required init?(coder: NSCoder) {
        placed = .zero
        super.init()
    }
    public convenience override init() { self.init(frame: .zero) }

    // MARK: Views inside

    public private(set) var subviews: [UIView] = []
    private weak var outside: UIView?
    open var superview: UIView? { outside }
    open var window: UIWindow? { outside?.window }
    open override var next: UIResponder? { controller ?? outside }
    /// The one whose view this is.
    weak var controller: UIViewController?

    /// From back to front.
    var stacked: [UIView] {
        guard subviews.contains(where: { $0.layer.zPosition != 0 }) else { return subviews }
        return subviews.enumerated()
            .sorted { ($0.element.layer.zPosition, $0.offset) < ($1.element.layer.zPosition, $1.offset) }
            .map(\.element)
    }
    open func addSubview(_ view: UIView) { insertSubview(view, at: subviews.count) }
    open func insertSubview(_ view: UIView, at index: Int) {
        view.move(to: self) { self.subviews.insert(view, at: min(index, self.subviews.count)) }
        didAddSubview(view)
    }
    open func insertSubview(_ view: UIView, belowSubview other: UIView) {
        view.removeFromSuperview()
        insertSubview(view, at: subviews.firstIndex { $0 === other } ?? 0)
    }
    open func insertSubview(_ view: UIView, aboveSubview other: UIView) {
        view.removeFromSuperview()
        insertSubview(view, at: (subviews.firstIndex { $0 === other } ?? subviews.count - 1) + 1)
    }
    open func bringSubviewToFront(_ view: UIView) {
        guard let at = subviews.firstIndex(where: { $0 === view }) else { return }
        subviews.append(subviews.remove(at: at))
        _viewChanged()
    }
    open func sendSubviewToBack(_ view: UIView) {
        guard let at = subviews.firstIndex(where: { $0 === view }) else { return }
        subviews.insert(subviews.remove(at: at), at: 0)
        _viewChanged()
    }
    open func removeFromSuperview() {
        guard outside != nil else { return }
        move(to: nil) {}
    }
    open func isDescendant(of view: UIView) -> Bool { self === view || outside?.isDescendant(of: view) ?? false }
    open func viewWithTag(_ n: Int) -> UIView? {
        tag == n ? self : subviews.lazy.compactMap { $0.viewWithTag(n) }.first
    }
    /// - Parameter insert: Puts the view in the list of the one that it goes into.
    func move(to new: UIView?, _ insert: () -> Void) {
        let old = window
        let target = new?.window
        willMove(toSuperview: new)
        if old !== target { tell { $0.willMove(toWindow: target) } }
        outside?.willRemoveSubview(self)
        outside?.subviews.removeAll { $0 === self }
        outside?.setNeedsLayout()
        outside = new
        insert()
        if old !== target {
            tell {
                $0.didMoveToWindow()
                if target == nil { $0.disappeared() } else if old == nil { $0.appeared() }
                if (target == nil) != (old == nil) { $0.controller?.isShown(target != nil) }
            }
        }
        didMoveToSuperview()
        new?.setNeedsLayout()
        _viewChanged()
    }
    private func tell(_ f: (UIView) -> Void) {
        f(self)
        for view in subviews { view.tell(f) }
    }
    open func willMove(toSuperview new: UIView?) {}
    open func didMoveToSuperview() {}
    open func willMove(toWindow new: UIWindow?) {}
    open func didMoveToWindow() {}
    open func didAddSubview(_ view: UIView) {}
    open func willRemoveSubview(_ view: UIView) {}

    open func convert(_ p: CGPoint, to view: UIView?) -> CGPoint {
        func origin(_ view: UIView?) -> CGPoint {
            guard let view else { return .zero }
            let outer = origin(view.superview)
            let shown = view.bounds.origin
            return CGPoint(x: outer.x + view.frame.minX - shown.x, y: outer.y + view.frame.minY - shown.y)
        }
        let (a, b) = (origin(self), origin(view))
        return CGPoint(x: p.x + a.x - b.x, y: p.y + a.y - b.y)
    }
    open func convert(_ p: CGPoint, from view: UIView?) -> CGPoint { view?.convert(p, to: self) ?? p }
    open func convert(_ r: CGRect, to view: UIView?) -> CGRect {
        CGRect(origin: convert(r.origin, to: view), size: r.size)
    }
    open func convert(_ r: CGRect, from view: UIView?) -> CGRect { view?.convert(r, to: self) ?? r }

    // MARK: Layout

    open var translatesAutoresizingMaskIntoConstraints = true
    /// All that are active and name this view first or second.
    var links: [NSLayoutConstraint] = []
    open var constraints: [NSLayoutConstraint] { links }
    open func addConstraint(_ c: NSLayoutConstraint) { c.isActive = true }
    open func addConstraints(_ all: [NSLayoutConstraint]) { NSLayoutConstraint.activate(all) }
    open func removeConstraint(_ c: NSLayoutConstraint) { c.isActive = false }
    open func removeConstraints(_ all: [NSLayoutConstraint]) { NSLayoutConstraint.deactivate(all) }
    open func setNeedsUpdateConstraints() { setNeedsLayout() }
    open func updateConstraints() {}
    /// How much a view minds to be larger and smaller than its own size. SwiftUI's layout asks for this. Constraints
    /// never squeeze or stretch a view.
    var hugging = (across: UILayoutPriority.defaultLow, down: UILayoutPriority.defaultLow),
        resistance = (across: UILayoutPriority.defaultHigh, down: UILayoutPriority.defaultHigh)
    open func setContentHuggingPriority(_ p: UILayoutPriority, for axis: NSLayoutConstraint.Axis) {
        if axis == .horizontal { hugging.across = p } else { hugging.down = p }
        _viewChanged()
    }
    open func contentHuggingPriority(for axis: NSLayoutConstraint.Axis) -> UILayoutPriority {
        axis == .horizontal ? hugging.across : hugging.down
    }
    open func setContentCompressionResistancePriority(_ p: UILayoutPriority, for axis: NSLayoutConstraint.Axis) {
        if axis == .horizontal { resistance.across = p } else { resistance.down = p }
        _viewChanged()
    }
    open func contentCompressionResistancePriority(for axis: NSLayoutConstraint.Axis) -> UILayoutPriority {
        axis == .horizontal ? resistance.across : resistance.down
    }

    open var intrinsicContentSize: CGSize { CGSize(width: Self.noIntrinsicMetric, height: Self.noIntrinsicMetric) }
    public static let noIntrinsicMetric: CGFloat = -1
    open func invalidateIntrinsicContentSize() {
        outside?.setNeedsLayout()
        _viewChanged()
    }
    open func sizeThatFits(_ size: CGSize) -> CGSize { bounds.size }
    open func sizeToFit() { frame.size = sizeThatFits(bounds.size) }
    public nonisolated static let layoutFittingCompressedSize = CGSize.zero,
        layoutFittingExpandedSize = CGSize(width: 10000, height: 10000)
    open func systemLayoutSizeFitting(_ size: CGSize) -> CGSize {
        systemLayoutSizeFitting(
            size, withHorizontalFittingPriority: .fittingSizeLevel, verticalFittingPriority: .fittingSizeLevel)
    }
    open func systemLayoutSizeFitting(
        _ size: CGSize, withHorizontalFittingPriority across: UILayoutPriority,
        verticalFittingPriority: UILayoutPriority
    ) -> CGSize {
        let isFixed = across == .required
        let own = fitting(width: isFixed ? size.width : nil)
        return CGSize(width: isFixed ? size.width : max(0, own.width), height: max(0, own.height))
    }
    /// How large the view likes to be, from its own size, its constraints and what is in it. Negative where nothing says.
    func fitting(width: CGFloat?) -> CGSize {
        var own = intrinsicContentSize
        if own.width < 0 || own.height < 0,
            subviews.contains(where: { !$0.translatesAutoresizingMaskIntoConstraints })
        {
            let inside = LayoutSolver.size(of: self, width: width)
            own = CGSize(
                width: own.width < 0 ? inside.width : own.width, height: own.height < 0 ? inside.height : own.height)
        }
        return withOwnLengths(own)
    }
    /// Takes over what constraints say about the view's own size.
    func withOwnLengths(_ size: CGSize) -> CGSize {
        var size = size
        for c in links where c.firstItem === self && c.secondItem == nil && c.relation == .equal {
            if c.firstAttribute == .width { size.width = c.constant }
            if c.firstAttribute == .height { size.height = c.constant }
        }
        return size
    }
    func hasOwnLength(_ attribute: NSLayoutConstraint.Attribute) -> Bool {
        links.contains {
            $0.firstItem === self && $0.secondItem == nil && $0.relation == .equal && $0.firstAttribute == attribute
        }
    }

    private var needsLayout = true
    open func setNeedsLayout() {
        needsLayout = true
        _viewChanged()
    }
    open func layoutIfNeeded() {
        let insets = safeAreaInsets
        if insets != toldInsets {
            toldInsets = insets
            needsLayout = true
            safeAreaInsetsDidChange()
            controller?.viewSafeAreaInsetsDidChange()
        }
        if needsLayout {
            needsLayout = false
            LayoutSolver.place(subviewsOf: self)
            controller?.viewWillLayoutSubviews()
            layoutSubviews()
            controller?.viewDidLayoutSubviews()
        }
        for view in subviews { view.layoutIfNeeded() }
    }
    open func layoutSubviews() {}
    /// Something inside has another size now, which may move everything around it.
    func insideChanged() {
        setNeedsLayout()
        outside?.insideChanged()
    }

    // MARK: Drawing

    var needsDisplay = true
    open func setNeedsDisplay() {
        needsDisplay = true
        _viewChanged()
    }
    open func setNeedsDisplay(_ rect: CGRect) { setNeedsDisplay() }
    /// Subclasses draw here with `UIGraphicsGetCurrentContext`.
    open func draw(_ rect: CGRect) {}
    /// Fills the layer's contents, by calling `draw` unless a subclass knows better.
    open func display(_ layer: CALayer) {
        let context = CGContext(size: bounds.size, scale: 1)
        UIGraphicsPushContext(context)
        draw(bounds)
        UIGraphicsPopContext()
        drawn = context.isEmpty ? nil : context.picture(isScalable: true)
    }
    private var drawn: Picture?, drawnSize = CGSize.zero, drawnStyle = UIUserInterfaceStyle.light

    /// What the view itself shows on top of its color, and where.
    var contents: (Contents, CGRect)? {
        guard bounds.width > 0, bounds.height > 0 else { return nil }
        // Colors like `label` are others in the dark.
        let style = UITraitCollection.current.userInterfaceStyle
        if needsDisplay || (drawn != nil && (drawnSize != bounds.size || drawnStyle != style)) {
            (needsDisplay, drawnSize, drawnStyle) = (false, bounds.size, style)
            display(layer)
        }
        if let given = layer.shown {
            let size = CGSize(
                width: CGFloat(given.width) / layer.contentsScale, height: CGFloat(given.height) / layer.contentsScale)
            return (.image(ImageContents(given.picture)), contentMode.place(size, in: bounds))
        }
        return drawn.map { (.image(ImageContents($0)), bounds) }
    }
    /// A control from the library that draws the view.
    var component: Component? { nil }
    /// What a component needs to know to look right in this view.
    var appearance: Appearance {
        var looks = Appearance()
        looks.isDark = currentTraits.colorScheme == .dark
        looks.tint = tintColor.color.rgba(currentTraits)
        looks.isEnabled = (self as? UIControl)?.isEnabled ?? true
        return looks
    }
    /// Called when the view comes to the screen, and when it leaves.
    func appeared() {}
    func disappeared() {}

    /// What layers of the view are called. Views have numbers from the same row as the nodes of SwiftUI's views.
    lazy var number = StateNode.nextNumber() * 1024

    // MARK: Touches

    open var gestureRecognizers: [UIGestureRecognizer]? = []
    open func addGestureRecognizer(_ g: UIGestureRecognizer) {
        g.view = self
        gestureRecognizers = (gestureRecognizers ?? []) + [g]
        _viewChanged()
    }
    open func removeGestureRecognizer(_ g: UIGestureRecognizer) {
        gestureRecognizers?.removeAll { $0 === g }
        _viewChanged()
    }
    open func point(inside p: CGPoint, with event: UIEvent?) -> Bool { bounds.contains(p) }
    open func hitTest(_ p: CGPoint, with event: UIEvent?) -> UIView? {
        guard isUserInteractionEnabled, !isHidden, alpha > 0.01, point(inside: p, with: event) else { return nil }
        for view in subviews.reversed() {
            if let hit = view.hitTest(convert(p, to: view), with: event) { return hit }
        }
        return self
    }
    /// What screen readers and tests find here.
    var meaning: Semantics? {
        guard isAccessibilityElement || accessibilityLabel != nil else { return nil }
        var s = Semantics(.image)
        s.label = accessibilityLabel ?? ""
        return s
    }
    /// Hears whether a finger that could still tap this is down.
    var press: ((Bool) -> Void)? { nil }
    /// What the view does about touches.
    var recognizers: [Recognizer] {
        guard isUserInteractionEnabled else { return [] }
        return (gestureRecognizers ?? []).filter(\.isEnabled).compactMap(\.spec).map(\.recognizer)
    }
}

/// What views on the screen are in.
@MainActor @preconcurrency open class UIWindow: UIView {
    static let shared: UIWindow = {
        let window = UIWindow(frame: CGRect(origin: .zero, size: Session.shared.screen))
        window.isShown = true
        // SwiftUI shows everything in here. Apps ask for it to present others.
        window.rootViewController = UIViewController()
        return window
    }()
    public override init(frame: CGRect) { super.init(frame: frame) }
    public init(windowScene: UIWindowScene) { super.init(frame: windowScene.screen.bounds) }
    public required init?(coder: NSCoder) { super.init(coder: coder) }
    /// Apps with a delegate instead of a SwiftUI `App` make their window. This is the one that is shown.
    static var isMadeByApp = false, made: UIWindow?
    /// The window that the app sees.
    static var current: UIWindow { made ?? shared }
    /// Views between SwiftUI's have the window around them, but SwiftUI places them.
    func hold(_ view: UIView) { view.move(to: self) {} }
    open override var window: UIWindow? { self }
    open var isKeyWindow: Bool { true }
    open var canBecomeKey: Bool { true }
    open var windowLevel = Level.normal
    nonisolated public static let didBecomeKeyNotification = Notification.Name("UIWindowDidBecomeKey"),
        didResignKeyNotification = Notification.Name("UIWindowDidResignKey")
    open var rootViewController: UIViewController? { didSet { if isShown { _viewChanged() } } }
    /// A window stays hidden until the app shows it.
    var isShown = false
    open override var isHidden: Bool {
        get { !isShown }
        set { newValue ? hide() : show() }
    }
    open var screen: UIScreen { .main }
}
public final class UIEvent: NSObject {
    public enum EventType: Int, Sendable {
        case touches, motion, remoteControl, presses, scroll = 10, hover, transform = 14
    }
    public enum EventSubtype: Int, Sendable { case none, motionShake }
    /// A page only hears of touches.
    public var type: EventType { .touches }
    public var subtype: EventSubtype { .none }
}
/// A finger on the screen. Views only hear of these through gesture recognizers so far.
@MainActor @preconcurrency public final class UITouch: NSObject {
    public enum Phase: Int, Sendable { case began, moved, stationary, ended, cancelled }
    public internal(set) var phase = Phase.began, tapCount = 1, timestamp: TimeInterval = 0
    public internal(set) weak var view: UIView?
    var place = CGPoint.zero
    public func location(in view: UIView?) -> CGPoint { place }
    public func previousLocation(in view: UIView?) -> CGPoint { place }
}
