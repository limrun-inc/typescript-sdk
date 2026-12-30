import SwiftUI
import UIKit

/// SwiftUI's views between UIKit's, and view controllers in others. See Specs/Platform/UIKitControllers.md.
@main struct HostingApp: App { var body: some Scene { WindowGroup { Outer().ignoresSafeArea() } } }

struct Outer: UIViewControllerRepresentable {
    func makeUIViewController(context: Context) -> Parent { Parent() }
    func updateUIViewController(_ parent: Parent, context: Context) {}
}

struct Growing: View {
    let name: String
    @State private var lines = 1
    var body: some View {
        Button((0..<lines).map { "\(name) \($0)" }.joined(separator: "\n")) { lines += 1 }
    }
}

final class Parent: UIViewController {
    private var said: [String] = []
    private let note = UILabel()
    private var hosts: [UIView] = []

    private func host(_ view: some View, tells: Bool = false) -> UIView {
        let child = UIHostingController(rootView: view)
        if tells { child.sizingOptions = .intrinsicContentSize }
        addChild(child)
        self.view.addSubview(child.view)
        child.didMove(toParent: self)
        hosts.append(child.view)
        return child.view
    }
    override func viewDidLoad() {
        super.viewDidLoad()
        said.append("load")
        let top = host(Text("Hello"))
        top.frame = CGRect(x: 0, y: 0, width: 200, height: 160)
        let text = host(Text("A long text that needs more than a single line when there is only so much room for it"))
        let (fixed, growing) = (host(Growing(name: "Fixed")), host(Growing(name: "Growing"), tells: true))
        note.numberOfLines = 0
        view.addSubview(note)
        for view in [text, fixed, growing, note] { view.translatesAutoresizingMaskIntoConstraints = false }
        NSLayoutConstraint.activate([
            text.leadingAnchor.constraint(equalTo: view.leadingAnchor, constant: 20),
            text.trailingAnchor.constraint(equalTo: view.trailingAnchor, constant: -20),
            text.topAnchor.constraint(equalTo: view.topAnchor, constant: 300),
            fixed.leadingAnchor.constraint(equalTo: text.leadingAnchor),
            fixed.topAnchor.constraint(equalTo: text.bottomAnchor, constant: 10),
            growing.leadingAnchor.constraint(equalTo: text.leadingAnchor),
            growing.topAnchor.constraint(equalTo: fixed.bottomAnchor, constant: 10),
            note.leadingAnchor.constraint(equalTo: text.leadingAnchor),
            note.widthAnchor.constraint(equalToConstant: 350),
            note.topAnchor.constraint(equalTo: growing.bottomAnchor, constant: 10),
        ])
    }
    override func viewWillAppear(_ animated: Bool) {
        super.viewWillAppear(animated)
        said.append("will")
    }
    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        said.append("did")
        tell()
    }
    override func viewDidLayoutSubviews() {
        super.viewDidLayoutSubviews()
        if said.last != "layout" { said.append("layout") }
        tell()
    }
    private func tell() {
        let heights = hosts.map { "\(Int($0.frame.height.rounded()))" }.joined(separator: " ")
        note.text = "\(said.joined(separator: " ")): \(heights), top \(Int(hosts[0].intrinsicContentSize.height))"
    }
}
