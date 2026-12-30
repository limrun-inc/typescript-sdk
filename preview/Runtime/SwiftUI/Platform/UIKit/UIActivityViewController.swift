/// Opens the browser's own share sheet, which takes only text, and closes.
@MainActor @preconcurrency public final class UIActivityViewController: UIViewController {
    public struct ActivityType: RawRepresentable, Hashable, Sendable {
        public let rawValue: String
        public init(rawValue: String) { self.rawValue = rawValue }
        public static let message = Self(rawValue: "message"), mail = Self(rawValue: "mail")
        public static let copyToPasteboard = Self(rawValue: "copy"), print = Self(rawValue: "print")
        public static let saveToCameraRoll = Self(rawValue: "save"), airDrop = Self(rawValue: "airDrop")
        public static let assignToContact = Self(rawValue: "contact"), addToReadingList = Self(rawValue: "readingList")
        public static let postToFacebook = Self(rawValue: "facebook"), postToTwitter = Self(rawValue: "twitter")
    }
    public var excludedActivityTypes: [ActivityType]?
    public var completionWithItemsHandler: ((ActivityType?, Bool, [Any]?, (any Error)?) -> Void)?
    private let items: [Any]
    public init(activityItems: [Any], applicationActivities: [UIActivity]?) {
        items = activityItems
        super.init(nibName: nil, bundle: nil)
    }
    public required init?(coder: NSCoder) { nil }
    override var isShownByBrowser: Bool { true }
    public override func viewDidAppear(_ animated: Bool) {
        let words = items.compactMap { ($0 as? URL)?.absoluteString ?? $0 as? String }
        Host.call("share", words.joined(separator: "\n"))
        completionWithItemsHandler?(nil, false, nil, nil)
        close?()
    }
}
@MainActor open class UIActivity: NSObject {}
