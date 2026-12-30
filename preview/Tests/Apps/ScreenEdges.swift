import SwiftUI
import UIKit

/// What UIKit's views hear of the bars of the screen. See Specs/Platform/UIKitControllers.md.
@main struct ScreenEdgesApp: App { var body: some Scene { WindowGroup { Edges().ignoresSafeArea() } } }

struct Edges: UIViewControllerRepresentable {
    func makeUIViewController(context: Context) -> Whole { Whole() }
    func updateUIViewController(_ controller: Whole, context: Context) {}
}

final class Whole: UIViewController {
    private let high = UIView(), inner = UIView(), low = UIView()
    private let down = UIScrollView(), across = UIScrollView(), free = UIScrollView()
    private let mark = UILabel(), note = UILabel()

    override func viewDidLoad() {
        super.viewDidLoad()
        for v in [high, low, down, across, free, mark, note] { view.addSubview(v) }
        high.addSubview(inner)
        high.frame = CGRect(x: 0, y: 20, width: 200, height: 100)
        inner.frame = CGRect(x: 10, y: 10, width: 50, height: 60)
        low.frame = CGRect(x: 0, y: 400, width: 100, height: 100)
        for v in [down, free] {
            v.frame = CGRect(x: 0, y: 0, width: 100, height: 874)
            v.contentSize = CGSize(width: 100, height: 2000)
        }
        free.contentInsetAdjustmentBehavior = .never
        across.frame = CGRect(x: 0, y: 0, width: 402, height: 100)
        across.contentSize = CGSize(width: 1000, height: 50)
        mark.text = "x"
        mark.translatesAutoresizingMaskIntoConstraints = false
        NSLayoutConstraint.activate([
            mark.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor),
            mark.leadingAnchor.constraint(equalTo: view.layoutMarginsGuide.leadingAnchor),
        ])
        note.numberOfLines = 0
        note.frame = CGRect(x: 110, y: 200, width: 280, height: 400)
    }
    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        func text(_ i: UIEdgeInsets) -> String {
            [i.top, i.left, i.bottom, i.right].map { "\(Int($0))" }.joined(separator: " ")
        }
        var lines = [("whole", view!), ("high", high), ("inner", inner), ("low", low)].map {
            "\($0): \(text($1.safeAreaInsets)), \(text($1.layoutMargins))"
        }
        lines += [("down", down), ("across", across), ("free", free)].map {
            "\($0): \(text($1.adjustedContentInset)), \(Int($1.contentOffset.y))"
        }
        lines.append("mark: \(Int(mark.frame.minX)) \(Int(mark.frame.minY))")
        down.contentOffset.y = -30
        down.frame.origin.y = 100
        down.layoutIfNeeded()
        lines.append("moved: \(text(down.adjustedContentInset)), \(Int(down.contentOffset.y))")
        note.text = lines.joined(separator: "\n")
    }
}
