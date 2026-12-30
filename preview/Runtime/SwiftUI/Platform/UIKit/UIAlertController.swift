@MainActor @preconcurrency public final class UIAlertAction: NSObject {
    public enum Style: Int, Sendable { case `default`, cancel, destructive }
    public let title: String?, style: Style
    public var isEnabled = true { didSet { _viewChanged(from: oldValue, to: isEnabled) } }
    let handler: ((UIAlertAction) -> Void)?
    public init(title: String?, style: Style, handler: ((UIAlertAction) -> Void)? = nil) {
        (self.title, self.style, self.handler) = (title, style, handler)
    }
}
/// Looks like the alerts and dialogs of SwiftUI, as on iOS.
@MainActor @preconcurrency open class UIAlertController: UIViewController {
    public enum Style: Int, Sendable { case actionSheet, alert }
    open var message: String?, preferredAction: UIAlertAction?
    public let preferredStyle: Style
    public private(set) var actions: [UIAlertAction] = [], textFields: [UITextField]?
    public init(title: String?, message: String?, preferredStyle: Style) {
        self.preferredStyle = preferredStyle
        super.init(nibName: nil, bundle: nil)
        (self.title, self.message) = (title, message)
    }
    public required init?(coder: NSCoder) { nil }
    open func addAction(_ action: UIAlertAction) { actions.append(action) }
    open func addTextField(configurationHandler: ((UITextField) -> Void)? = nil) {
        let field = UITextField(frame: .zero)
        configurationHandler?(field)
        textFields = (textFields ?? []) + [field]
    }
}
