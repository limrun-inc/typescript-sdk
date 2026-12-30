@MainActor @preconcurrency open class UIBarItem: NSObject {
    open var title: String? { didSet { changed() } }
    open var image: UIImage? { didSet { changed() } }
    open var isEnabled = true { didSet { changed() } }
    open var tag = 0
    func changed() { _viewChanged() }
}

/// A button, a view or a space in a bar. Specified in Specs/Platform/UIKitNavigation.md.
@MainActor @preconcurrency open class UIBarButtonItem: UIBarItem {
    public enum Style: Int, Sendable {
        case plain = 0
        /// Filled with the tint color.
        case prominent = 2
        public static let done = Self.prominent, bordered = Self.plain
    }
    public enum SystemItem: Int, Sendable {
        case done, cancel, edit, save, add, flexibleSpace, fixedSpace, compose, reply, action, organize, bookmarks,
            search, refresh, stop, camera, trash, play, pause, rewind, fastForward, undo, redo, pageCurl, close

        /// The symbol it shows, if it is not a text, and what it is called.
        fileprivate var look: (symbol: String?, name: String) {
            switch self {
            case .done: ("checkmark", "Done")
            case .cancel: ("xmark", "Cancel")
            case .edit: (nil, "Edit")
            case .save: (nil, "Save")
            case .add: ("plus", "Add")
            case .flexibleSpace, .fixedSpace: (nil, "")
            case .compose: ("square.and.pencil", "Compose")
            case .reply: ("arrowshape.turn.up.left", "Reply")
            case .action: ("square.and.arrow.up", "Share")
            case .organize: ("folder", "Organize")
            case .bookmarks: ("book", "Bookmarks")
            case .search: ("magnifyingglass", "Search")
            case .refresh: ("arrow.clockwise", "Refresh")
            case .stop: ("stop.fill", "Stop")
            case .camera: ("camera", "Camera")
            case .trash: ("trash", "Delete")
            case .play: ("play.fill", "Play")
            case .pause: ("pause.fill", "Pause")
            case .rewind: ("backward.fill", "Rewind")
            case .fastForward: ("forward.fill", "Fast forward")
            case .undo: ("arrow.uturn.backward", "Undo")
            case .redo: ("arrow.uturn.forward", "Redo")
            case .pageCurl: ("rectangle.portrait.and.arrow.forward", "Page Curl")
            case .close: ("xmark", "Close")
            }
        }
    }
    open var style = Style.plain { didSet { changed() } }
    open var tintColor: UIColor? { didSet { changed() } }
    open var width: CGFloat = 0
    open var customView: UIView? { didSet { changed() } }
    open var isHidden = false { didSet { changed() } }
    open var isSelected = false { didSet { changed() } }
    open var hidesSharedBackground = false { didSet { changed() } }
    open var sharesBackground = true { didSet { changed() } }
    open var menu: UIMenu? { didSet { changed() } }
    open var primaryAction: UIAction? { didSet { changed() } }
    open weak var target: AnyObject?
    open var action: Selector?
    open var possibleTitles: Set<String>?
    let system: SystemItem?

    public override init() {
        system = nil
        super.init()
    }
    public required init?(coder: NSCoder) { nil }
    private init(system: SystemItem?) {
        self.system = system
        super.init()
        if system == .done || system == .save { style = .prominent }
    }
    public convenience init(title: String?, style: Style, target: Any?, action: Selector?) {
        self.init(system: nil)
        (self.title, self.style, self.target, self.action) = (title, style, target as AnyObject?, action)
    }
    public convenience init(image: UIImage?, style: Style, target: Any?, action: Selector?) {
        self.init(title: nil, style: style, target: target, action: action)
        self.image = image
    }
    public convenience init(
        image: UIImage?, landscapeImagePhone: UIImage?, style: Style, target: Any?, action: Selector?
    ) { self.init(image: image, style: style, target: target, action: action) }
    public convenience init(barButtonSystemItem item: SystemItem, target: Any?, action: Selector?) {
        self.init(system: item)
        (self.target, self.action) = (target as AnyObject?, action)
    }
    public convenience init(systemItem: SystemItem, primaryAction: UIAction? = nil, menu: UIMenu? = nil) {
        self.init(system: systemItem)
        (self.primaryAction, self.menu) = (primaryAction, menu)
    }
    public convenience init(
        title: String? = nil, image: UIImage? = nil, primaryAction: UIAction? = nil, menu: UIMenu? = nil
    ) {
        self.init(system: nil)
        self.title = title ?? primaryAction?.title
        self.image = image ?? primaryAction?.image
        (self.primaryAction, self.menu) = (primaryAction, menu)
    }
    public convenience init(
        title: String? = nil, image: UIImage? = nil, target: Any? = nil, action: Selector? = nil, menu: UIMenu? = nil
    ) {
        self.init(title: title, image: image, primaryAction: nil, menu: menu)
        (self.target, self.action) = (target as AnyObject?, action)
    }
    public convenience init(customView: UIView) {
        self.init(system: nil)
        self.customView = customView
    }
    public class func flexibleSpace() -> Self { Self.space(.flexibleSpace) }
    public class func fixedSpace(_ width: CGFloat) -> Self {
        let space = Self.space(.fixedSpace)
        space.width = width
        return space
    }
    public class func fixedSpace() -> Self { fixedSpace(0) }
    private class func space(_ item: SystemItem) -> Self {
        UIBarButtonItem(barButtonSystemItem: item, target: nil, action: nil) as! Self
    }

    /// What it shows.
    var symbol: String? { system?.look.symbol }
    var text: String { title ?? system?.look.name ?? "" }
    var hasIcon: Bool { image != nil || symbol != nil }
    func press() {
        if let primaryAction {
            primaryAction.sender = self
            primaryAction.handler(primaryAction)
        } else {
            action?.perform(on: target, self)
        }
    }
}
