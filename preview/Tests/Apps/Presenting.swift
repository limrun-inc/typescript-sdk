import SwiftUI
import UIKit

/// View controllers that code presents from the window, as many apps do.
@main struct PresentingApp: App {
    var body: some Scene { WindowGroup { PresentingView() } }
}

struct PresentingView: View {
    @State private var answer = "nothing"

    var body: some View {
        VStack(spacing: 20) {
            Text("Answer: \(answer)")
            Button("Ask") { ask() }
            Button("Choose") { choose() }
            Button("Open") { open() }
            Button("Write") { _ = Field.shared.becomeFirstResponder() }
            Field().frame(height: 40)
        }
    }
    private var root: UIViewController? {
        let scene = UIApplication.shared.connectedScenes.first as? UIWindowScene
        return scene?.windows.first?.rootViewController
    }
    private func ask() {
        let alert = UIAlertController(title: "New name", message: "Of the list", preferredStyle: .alert)
        alert.addTextField { $0.placeholder = "Name" }
        alert.addAction(UIAlertAction(title: "Cancel", style: .cancel) { _ in answer = "canceled" })
        alert.addAction(
            UIAlertAction(title: "Save", style: .default) { [weak alert] _ in
                answer = alert?.textFields?.first?.text ?? "none"
            })
        root?.present(alert, animated: true)
    }
    private func choose() {
        let sheet = UIAlertController(title: nil, message: nil, preferredStyle: .actionSheet)
        sheet.addAction(UIAlertAction(title: "Delete", style: .destructive) { _ in answer = "deleted" })
        sheet.addAction(UIAlertAction(title: "Keep", style: .cancel))
        root?.present(sheet, animated: true)
    }
    private func open() {
        let controller = UIHostingController(rootView: Opened(level: 1))
        controller.modalPresentationStyle = .fullScreen
        root?.present(controller, animated: true) { answer = "opened" }
    }
}

struct Field: UIViewRepresentable {
    static let shared = UITextField(frame: .zero)
    func makeUIView(context: Context) -> UITextField { Self.shared }
    func updateUIView(_ view: UITextField, context: Context) {}
}

struct Opened: View {
    let level: Int
    @Environment(\.dismiss) private var dismiss
    var body: some View {
        VStack(spacing: 20) {
            Text("Level \(level)")
            Button("Deeper") {
                var top = UIApplication.shared.connectedScenes.compactMap { ($0 as? UIWindowScene)?.windows.first }
                    .first?.rootViewController
                while let next = top?.presentedViewController { top = next }
                top?.present(UIHostingController(rootView: Opened(level: level + 1)), animated: true)
            }
            Button("Back") { dismiss() }
        }
    }
}
