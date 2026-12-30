/// Shows the view controllers that others have presented, over all sheets of SwiftUI.
extension UIViewController {
    static func presentations(_ c: _BuildContext) -> [Presentation] {
        presented.map { controller in
            let inside = c.child(.at(20_000 + controller.view.number), UIViewController.self)
            let close = { controller.dismiss(animated: true) }
            if let alert = controller as? UIAlertController {
                let isDialog = alert.preferredStyle == .actionSheet
                return alertLayer(
                    inside, Text(alert.title ?? ""), dialog: isDialog, showTitle: alert.title != nil,
                    at: isDialog ? Ref(alert.popoverPresentationController?.place ?? .zero) : nil, close: close,
                    AlertButtons(alert: alert), alert.message.map { Text($0) })
            }
            let isFull = [.fullScreen, .overFullScreen, .currentContext, .overCurrentContext].contains(
                controller.modalPresentationStyle)
            return sheetLayer(inside, full: isFull, close: close) {
                $0.build(
                    RootController(controller: controller).interactiveDismissDisabled(controller.isModalInPresentation))
            }
        }
    }
}
private struct AlertButtons: View {
    let alert: UIAlertController
    var body: some View {
        ForEach(alert.textFields ?? [], id: \.number) { field in
            let text = Binding {
                field.text ?? ""
            } set: {
                field.text = $0
                field.sendActions(for: .editingChanged)
            }
            if field.isSecureTextEntry {
                SecureField(field.placeholder ?? "", text: text)
            } else {
                TextField(field.placeholder ?? "", text: text)
            }
        }
        // The one that cancels comes last in a dialog and first in an alert with two.
        ForEach(Swift.Array(alert.actions.enumerated()), id: \.offset) { _, action in
            Button(role: action.style == .cancel ? .cancel : action.style == .destructive ? .destructive : nil) {
                alert.dismiss(animated: true)
                action.handler?(action)
            } label: {
                Text(action.title ?? "")
            }
            .disabled(!action.isEnabled)
        }
    }
}
