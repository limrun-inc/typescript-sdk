@MainActor @preconcurrency open class UIControl: UIView {
    public struct Event: OptionSet, Hashable, Sendable {
        public let rawValue: UInt
        public init(rawValue: UInt) { self.rawValue = rawValue }
        public static let touchDown = Self(rawValue: 1), touchUpInside = Self(rawValue: 64),
            touchUpOutside = Self(rawValue: 128), touchCancel = Self(rawValue: 256),
            valueChanged = Self(rawValue: 4096),
            primaryActionTriggered = Self(rawValue: 8192), editingDidBegin = Self(rawValue: 65536),
            editingChanged = Self(rawValue: 131072), editingDidEnd = Self(rawValue: 262144),
            editingDidEndOnExit = Self(rawValue: 524288),
            allTouchEvents = Self(rawValue: 4095), allEvents = Self(rawValue: .max)
    }
    public struct State: OptionSet, Hashable, Sendable {
        public let rawValue: UInt
        public init(rawValue: UInt) { self.rawValue = rawValue }
        public static let normal: Self = [], highlighted = Self(rawValue: 1), disabled = Self(rawValue: 2),
            selected = Self(rawValue: 4), focused = Self(rawValue: 8)
    }
    open var isEnabled = true { didSet { stateChanged() } }
    open var isSelected = false { didSet { stateChanged() } }
    open var isHighlighted = false { didSet { stateChanged() } }
    open var state: State {
        var s = State.normal
        if isEnabled == false { s.insert(.disabled) }
        if isSelected { s.insert(.selected) }
        if isHighlighted { s.insert(.highlighted) }
        return s
    }
    func stateChanged() {
        setNeedsLayout()
        setNeedsDisplay()
    }

    private struct Listener {
        weak var target: AnyObject?
        var action: Selector?, block: UIAction?, events: Event
    }
    private var listeners: [Listener] = []
    open func addTarget(_ target: Any?, action: Selector, for events: Event) {
        listeners.append(Listener(target: target as AnyObject?, action: action, block: nil, events: events))
    }
    open func removeTarget(_ target: Any?, action: Selector?, for events: Event) {
        listeners.removeAll {
            $0.block == nil && (target == nil || $0.target === target as AnyObject?)
                && (action == nil || $0.action == action) && !$0.events.isDisjoint(with: events)
        }
    }
    open func addAction(_ action: UIAction, for events: Event) {
        listeners.removeAll { $0.block?.identifier == action.identifier && $0.events == events }
        listeners.append(Listener(target: nil, action: nil, block: action, events: events))
    }
    open func sendActions(for events: Event) {
        for one in listeners where !one.events.isDisjoint(with: events) {
            if let block = one.block {
                block.sender = self
                block.handler(block)
            } else {
                one.action?.perform(on: one.target, self)
            }
        }
    }
    override var recognizers: [Recognizer] {
        guard isEnabled, isUserInteractionEnabled else { return super.recognizers }
        return super.recognizers + [GestureSpec(.tap(1), { _ in }, { [weak self] _ in self?.tapped() }).recognizer]
    }
    func tapped() {
        sendActions(for: .touchDown)
        sendActions(for: [.touchUpInside, .primaryActionTriggered])
    }
}

@MainActor @preconcurrency open class UIMenuElement: NSObject {
    public struct Attributes: OptionSet, Sendable {
        public let rawValue: UInt
        public init(rawValue: UInt) { self.rawValue = rawValue }
        public static let disabled = Self(rawValue: 1), destructive = Self(rawValue: 2), hidden = Self(rawValue: 4)
    }
    public enum State: Int, Sendable { case off, on, mixed }
    open var title = "", image: UIImage?
}
@MainActor @preconcurrency open class UIAction: UIMenuElement {
    public struct Identifier: RawRepresentable, Hashable, Sendable {
        public let rawValue: String
        public init(rawValue: String) { self.rawValue = rawValue }
        public init(_ s: String) { rawValue = s }
    }
    public let identifier: Identifier
    public internal(set) var sender: Any?
    public var attributes: Attributes, state: State
    let handler: (UIAction) -> Void
    public init(
        title: String = "", image: UIImage? = nil, identifier: Identifier? = nil, attributes: Attributes = [],
        state: State = .off, handler: @escaping (UIAction) -> Void
    ) {
        self.identifier = identifier ?? Identifier(UUID().uuidString)
        (self.attributes, self.state, self.handler) = (attributes, state, handler)
        super.init()
        (self.title, self.image) = (title, image)
    }
}
@MainActor @preconcurrency open class UICommand: UIMenuElement {}
@MainActor @preconcurrency open class UIBarItem: NSObject {
    open var title: String?, image: UIImage?, isEnabled = true, tag = 0
}
@MainActor @preconcurrency open class UIBarButtonItem: UIBarItem {}
@MainActor @preconcurrency open class UITabBarItem: UIBarItem {
    open var selectedImage: UIImage?, badgeValue: String?, badgeColor: UIColor?
    open var standardAppearance: UITabBarAppearance?, scrollEdgeAppearance: UITabBarAppearance?
    public init(title: String?, image: UIImage?, selectedImage: UIImage? = nil) {
        super.init()
        self.title = title
        self.image = image
        self.selectedImage = selectedImage
    }
    public convenience init(title: String?, image: UIImage?, tag: Int) {
        self.init(title: title, image: image)
        self.tag = tag
    }
    public func setTitleTextAttributes(_ attributes: [NSAttributedString.Key: Any]?, for state: UIControl.State) {}
}
