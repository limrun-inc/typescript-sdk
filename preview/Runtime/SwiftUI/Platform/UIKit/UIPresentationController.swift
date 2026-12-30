@MainActor @preconcurrency open class UIPresentationController: NSObject {
    public private(set) var presentedViewController: UIViewController, presentingViewController: UIViewController
    open weak var delegate: (any UIAdaptivePresentationControllerDelegate)?
    public init(presentedViewController shown: UIViewController, presenting: UIViewController?) {
        (presentedViewController, presentingViewController) = (shown, presenting ?? shown)
    }
}
/// Where a dialog on a tablet points to.
@MainActor @preconcurrency open class UIPopoverPresentationController: UIPresentationController {
    open var sourceView: UIView?, sourceRect = CGRect.null, barButtonItem: UIBarButtonItem?,
        permittedArrowDirections = UIPopoverArrowDirection.any, canOverlapSourceViewRect = false
    var place: CGRect? {
        sourceView.map { $0.convert(sourceRect.isNull ? $0.bounds : sourceRect, to: nil) }
    }
}
public struct UIPopoverArrowDirection: OptionSet, Sendable {
    public let rawValue: UInt
    public init(rawValue: UInt) { self.rawValue = rawValue }
    public static let up = Self(rawValue: 1), down = Self(rawValue: 2), left = Self(rawValue: 4),
        right = Self(rawValue: 8), any = Self(rawValue: 15)
}
@MainActor @preconcurrency public protocol UIAdaptivePresentationControllerDelegate: NSObjectProtocol {
    func presentationControllerDidDismiss(_ controller: UIPresentationController)
    func presentationControllerWillDismiss(_ controller: UIPresentationController)
    func presentationControllerDidAttemptToDismiss(_ controller: UIPresentationController)
    func presentationControllerShouldDismiss(_ controller: UIPresentationController) -> Bool
}
extension UIAdaptivePresentationControllerDelegate {
    public func presentationControllerDidDismiss(_ controller: UIPresentationController) {}
    public func presentationControllerWillDismiss(_ controller: UIPresentationController) {}
    public func presentationControllerDidAttemptToDismiss(_ controller: UIPresentationController) {}
    public func presentationControllerShouldDismiss(_ controller: UIPresentationController) -> Bool { true }
}
