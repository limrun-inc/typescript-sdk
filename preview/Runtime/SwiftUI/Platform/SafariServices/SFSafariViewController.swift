@MainActor public protocol SFSafariViewControllerDelegate: AnyObject {
    func safariViewControllerDidFinish(_ controller: SFSafariViewController)
}
extension SFSafariViewControllerDelegate {
    public func safariViewControllerDidFinish(_ controller: SFSafariViewController) {}
}
/// Opens its address in a new tab of the browser, because most sites refuse to be shown inside a page.
@MainActor public final class SFSafariViewController: UIViewController {
    public enum DismissButtonStyle: Int, Sendable { case done, close, cancel }
    public weak var delegate: (any SFSafariViewControllerDelegate)?
    public var preferredControlTintColor: UIColor?, preferredBarTintColor: UIColor?
    public var dismissButtonStyle = DismissButtonStyle.done
    private let url: URL
    public init(url: URL) {
        self.url = url
        super.init(nibName: nil, bundle: nil)
    }
    public required init?(coder: NSCoder) { nil }
    override var isShownByBrowser: Bool { true }
    public override func viewDidAppear(_ animated: Bool) {
        UIApplication.shared.open(url)
        delegate?.safariViewControllerDidFinish(self)
    }
}
