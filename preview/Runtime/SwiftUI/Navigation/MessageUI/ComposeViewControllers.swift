/// Behaves as on a device where no mail account is set up, which apps have to be ready for.
@MainActor @preconcurrency open class MFMailComposeViewController: UINavigationController {
    public static func canSendMail() -> Bool { false }
    open weak var mailComposeDelegate: (any MFMailComposeViewControllerDelegate)?
    open func setSubject(_ subject: String) {}
    open func setToRecipients(_ recipients: [String]?) {}
    open func setCcRecipients(_ recipients: [String]?) {}
    open func setBccRecipients(_ recipients: [String]?) {}
    open func setMessageBody(_ body: String, isHTML: Bool) {}
    open func addAttachmentData(_ data: Data, mimeType: String, fileName: String) {}
}
public enum MFMailComposeResult: Int, Sendable { case cancelled, saved, sent, failed }
@MainActor @preconcurrency public protocol MFMailComposeViewControllerDelegate: AnyObject {
    func mailComposeController(
        _ controller: MFMailComposeViewController, didFinishWith result: MFMailComposeResult, error: (any Error)?)
}
@MainActor @preconcurrency open class MFMessageComposeViewController: UINavigationController {
    public static func canSendText() -> Bool { false }
    open weak var messageComposeDelegate: (any MFMessageComposeViewControllerDelegate)?
    open var recipients: [String]?, body: String?
}
public enum MessageComposeResult: Int, Sendable { case cancelled, sent, failed }
@MainActor @preconcurrency public protocol MFMessageComposeViewControllerDelegate: AnyObject {
    func messageComposeViewController(
        _ controller: MFMessageComposeViewController, didFinishWith result: MessageComposeResult)
}
