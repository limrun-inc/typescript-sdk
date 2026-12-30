import SwiftUI
import UIKit

/// A navigation controller of UIKit, and what its view controllers hear. Specs/Platform/UIKitNavigation.md has what iOS
/// answers.
@main struct NavigatingApp: App {
    var body: some Scene { WindowGroup { Navigating() } }
}

@Observable final class Heard {
    static let shared = Heard()
    var lines: [String] = []
    var isHidden = false
}
@MainActor func hear(_ line: String) { Heard.shared.lines.append(line) }

struct Navigating: View {
    private static let judge = Judge()
    private static let navigation = {
        let navigation = UINavigationController(rootViewController: Page("A"))
        navigation.delegate = judge
        return navigation
    }()
    private let controller = Self.navigation
    private let heard = Heard.shared

    var body: some View {
        VStack(spacing: 4) {
            if heard.isHidden { Color.gray } else { Controller(controller: controller).ignoresSafeArea() }
            Text(heard.lines.joined(separator: " ")).font(.caption2)
            HStack {
                step("Push") { $0.pushViewController(Page("B"), animated: true) }
                step("Pop") { hear("popped \(($0.popViewController(animated: true) as? Page)?.name ?? "none")") }
                step("Two") {
                    $0.pushViewController(Page("C"), animated: false)
                    $0.pushViewController(Page("D"), animated: false)
                }
                step("Root") { hear("\($0.popToRootViewController(animated: true)?.count ?? 0) popped") }
                step("Set") { $0.setViewControllers([$0.viewControllers[0], Page("E")], animated: false) }
                step("Bar") { $0.setNavigationBarHidden(!$0.isNavigationBarHidden, animated: false) }
            }.buttonStyle(.bordered).font(.caption)
            HStack {
                step("Push twice") { navigation in
                    navigation.pushViewController(Page("F"), animated: true)
                    soon { navigation.pushViewController(Page("G"), animated: true) }
                }
                step("Push and pop") { navigation in
                    navigation.pushViewController(Page("H"), animated: true)
                    soon { navigation.popViewController(animated: true) }
                }
                step("Push I") { $0.pushViewController(Page("I"), animated: true) }
                step("Hide") { navigation in
                    navigation.pushViewController(Page("K"), animated: true)
                    soon {
                        heard.isHidden = true
                        soon {
                            navigation.setViewControllers([navigation.viewControllers[0], Page("L")], animated: false)
                        }
                    }
                }
                step("Show") { _ in heard.isHidden = false }
                step("Blink") { navigation in
                    navigation.pushViewController(Page("M"), animated: true)
                    soon {
                        heard.isHidden = true
                        navigation.popViewController(animated: false)
                        DispatchQueue.main.asyncAfter(deadline: .now() + 0.05) { heard.isHidden = false }
                    }
                }
                step("Inside") { hear($0.children.compactMap(\.title).joined(separator: ", ")) }
            }.buttonStyle(.bordered).font(.caption)
        }
    }
    /// While the last movement still runs.
    private func soon(_ act: @escaping () -> Void) {
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.1, execute: act)
    }
    private func step(_ name: String, _ act: @escaping (UINavigationController) -> Void) -> some View {
        Button(name) {
            heard.lines = []
            act(controller)
        }
    }
}

struct Controller: UIViewControllerRepresentable {
    let controller: UINavigationController
    func makeUIViewController(context: Context) -> UINavigationController { controller }
    func updateUIViewController(_ controller: UINavigationController, context: Context) {}
}

final class Judge: NSObject, UINavigationControllerDelegate {
    func navigationController(
        _ navigation: UINavigationController, willShow controller: UIViewController, animated: Bool
    ) { hear("will(\(controller.title ?? ""))") }
    func navigationController(
        _ navigation: UINavigationController, didShow controller: UIViewController, animated: Bool
    ) { hear("did(\(controller.title ?? ""))") }
}

final class Page: UIViewController {
    let name: String
    init(_ name: String) {
        self.name = name
        super.init(nibName: nil, bundle: nil)
        title = "Page \(name)"
    }
    required init?(coder: NSCoder) { fatalError() }

    override func viewDidLoad() {
        super.viewDidLoad()
        hear("\(name)load")
        view.backgroundColor = .systemBackground
        let label = UILabel()
        label.text = "Inside \(name)"
        label.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(label)
        NSLayoutConstraint.activate([
            label.leadingAnchor.constraint(equalTo: view.leadingAnchor, constant: 20),
            label.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor),
        ])
        let add = UIBarButtonItem(barButtonSystemItem: .add, target: self, action: #selector(added))
        let save = UIBarButtonItem(title: "Save", style: .plain, target: self, action: #selector(saved(_:)))
        switch name {
        case "A":
            navigationItem.rightBarButtonItems = [add, save]
            navigationItem.leftBarButtonItem = UIBarButtonItem(
                title: "Menu", image: nil, primaryAction: UIAction { _ in hear("menu") })
        case "B":
            navigationItem.rightBarButtonItem = save
            save.isEnabled = false
        case "D": navigationItem.hidesBackButton = true
        case "E":
            let title = UILabel()
            title.text = "Own title"
            navigationItem.titleView = title
        default: break
        }
    }
    @objc func added() { hear("add") }
    @objc func saved(_ sender: UIBarButtonItem) { hear("save \(sender.title ?? "")") }

    override func viewWillAppear(_ animated: Bool) {
        super.viewWillAppear(animated)
        hear("\(name)+\(animated ? "~" : "")\(isMovingToParent ? "new" : "")")
        if name == "I", isMovingToParent { navigationController?.pushViewController(Page("J"), animated: true) }
    }
    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        hear("\(name)++\(animated ? "~" : "") \(Int(view.safeAreaInsets.top.rounded()))")
    }
    override func viewWillDisappear(_ animated: Bool) {
        super.viewWillDisappear(animated)
        hear("\(name)-\(animated ? "~" : "")\(isMovingFromParent ? "gone" : "")")
    }
    override func viewDidDisappear(_ animated: Bool) {
        super.viewDidDisappear(animated)
        hear("\(name)--\(animated ? "~" : "")")
    }
    override func willMove(toParent parent: UIViewController?) {
        super.willMove(toParent: parent)
        hear("\(name)>\(parent == nil ? "nil" : "nav")")
    }
    override func didMove(toParent parent: UIViewController?) {
        super.didMove(toParent: parent)
        hear("\(name)>>\(parent == nil ? "nil" : "nav")")
    }
}
