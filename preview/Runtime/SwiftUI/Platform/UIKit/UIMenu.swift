@MainActor @preconcurrency open class UIMenu: UIMenuElement {
    public struct Options: OptionSet, Sendable {
        public let rawValue: UInt
        public init(rawValue: UInt) { self.rawValue = rawValue }
        public static let displayInline = Self(rawValue: 1), destructive = Self(rawValue: 2),
            singleSelection = Self(rawValue: 32)
    }
    public struct Identifier: RawRepresentable, Hashable, Sendable {
        public let rawValue: String
        public init(rawValue: String) { self.rawValue = rawValue }
        public init(_ s: String) { rawValue = s }
        public static let standardEdit = Self("standard-edit"), lookup = Self("lookup"), share = Self("share"),
            application = Self("application"),
            file = Self("file"), edit = Self("edit"), format = Self("format"), view = Self("view"),
            window = Self("window"), help = Self("help"), root = Self("root")
    }
    public let identifier: Identifier, options: Options, children: [UIMenuElement]
    public init(
        title: String = "", image: UIImage? = nil, identifier: Identifier? = nil, options: Options = [],
        children: [UIMenuElement] = []
    ) {
        self.identifier = identifier ?? Identifier(UUID().uuidString)
        (self.options, self.children) = (options, children)
        super.init()
        (self.title, self.image) = (title, image)
    }
}
@MainActor @preconcurrency open class UIMenuSystem: NSObject {
    public static let main = UIMenuSystem(), context = UIMenuSystem()
}
@MainActor @preconcurrency public protocol UIMenuBuilder: AnyObject {
    var system: UIMenuSystem { get }
    func insertSibling(_ menu: UIMenu, beforeMenu identifier: UIMenu.Identifier)
    func insertSibling(_ menu: UIMenu, afterMenu identifier: UIMenu.Identifier)
    func insertChild(_ menu: UIMenu, atStartOfMenu identifier: UIMenu.Identifier)
    func insertChild(_ menu: UIMenu, atEndOfMenu identifier: UIMenu.Identifier)
    func replaceChildren(ofMenu identifier: UIMenu.Identifier, from: ([UIMenuElement]) -> [UIMenuElement])
    func remove(menu: UIMenu.Identifier)
}
@MainActor @preconcurrency open class UIContextMenuConfiguration: NSObject {}
