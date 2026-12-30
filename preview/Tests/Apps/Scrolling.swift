import SwiftUI
import UIKit

/// UIKit's scroll views, and stacks with gaps. See Specs/Platform/UIKitScrolling.md for what iOS does.
@main struct ScrollingApp: App {
    var body: some Scene {
        WindowGroup {
            TabView {
                Dragged().tabItem { Label("Drag", systemImage: "hand.draw") }
                Zoomed().tabItem { Label("Zoom", systemImage: "magnifyingglass") }
                Stacks().tabItem { Label("Stacks", systemImage: "square.stack") }
            }
        }
    }
}

final class Listener: NSObject, UIScrollViewDelegate {
    var said: [String] = [], hear: ([String]) -> Void = { _ in }, zoomed: UIView?, stop: CGFloat?
    func say(_ word: String) {
        guard said.last != word else { return }
        said.append(word)
        hear(said)
    }
    func scrollViewWillBeginDragging(_ s: UIScrollView) {
        said = []
        say("begin")
    }
    func scrollViewDidScroll(_ s: UIScrollView) { say(s.isDecelerating ? "slide" : s.isDragging ? "drag" : "move") }
    func scrollViewWillEndDragging(
        _ s: UIScrollView, withVelocity v: CGPoint, targetContentOffset target: UnsafeMutablePointer<CGPoint>
    ) {
        say("end")
        if let stop { target.pointee.y = stop }
    }
    func scrollViewDidEndDragging(_ s: UIScrollView, willDecelerate decelerate: Bool) { say("let go \(decelerate)") }
    func scrollViewDidEndDecelerating(_ s: UIScrollView) { say("rest at \(Int(s.contentOffset.y.rounded()))") }
    func scrollViewDidEndScrollingAnimation(_ s: UIScrollView) { say("arrived at \(Int(s.contentOffset.y))") }
    func viewForZooming(in s: UIScrollView) -> UIView? { zoomed }
    func scrollViewDidZoom(_ s: UIScrollView) { say("zoom") }
    func scrollViewDidEndZooming(_ s: UIScrollView, with view: UIView?, atScale scale: CGFloat) {
        say("zoomed to \(scale)")
    }
}

struct Dragged: View {
    @State private var said: [String] = []
    @State private var view = UIScrollView()
    @State private var listener = Listener()
    var body: some View {
        VStack {
            Text(said.joined(separator: ", "))
            HStack {
                Button("To 500") { view.setContentOffset(CGPoint(x: 0, y: 500), animated: true) }
                Button("Show 12") {
                    view.scrollRectToVisible(CGRect(x: 0, y: 1200, width: 10, height: 50), animated: false)
                    said = ["\(view.contentOffset.y) \(view.convert(.zero, from: view.subviews[12]).y)"]
                }
                Button("Stop at 40") { listener.stop = 40 }
            }
            Rows(view: view, listener: listener).frame(width: 300, height: 400).border(.red)
        }
        .onAppear { listener.hear = { said = $0 } }
    }
}

/// Thirty labels one below the other, held together by constraints alone.
struct Rows: UIViewRepresentable {
    let view: UIScrollView, listener: Listener
    func makeUIView(context: Context) -> UIScrollView {
        view.delegate = listener
        var last = view.topAnchor
        for i in 0..<30 {
            let label = UILabel()
            label.text = "Row \(i)"
            label.translatesAutoresizingMaskIntoConstraints = false
            view.addSubview(label)
            NSLayoutConstraint.activate([
                label.topAnchor.constraint(equalTo: last), label.heightAnchor.constraint(equalToConstant: 100),
                label.leadingAnchor.constraint(equalTo: view.leadingAnchor, constant: 10),
                label.trailingAnchor.constraint(equalTo: view.trailingAnchor, constant: -10),
                label.widthAnchor.constraint(equalTo: view.widthAnchor, constant: -20),
            ])
            last = label.bottomAnchor
        }
        last.constraint(equalTo: view.bottomAnchor).isActive = true
        return view
    }
    func updateUIView(_ view: UIScrollView, context: Context) {}
}

struct Zoomed: UIViewRepresentable {
    func makeCoordinator() -> Listener { Listener() }
    func makeUIView(context: Context) -> UIView {
        let (all, said) = (UIView(), UILabel())
        said.numberOfLines = 0
        said.frame = CGRect(x: 10, y: 0, width: 380, height: 200)
        let scroll = UIScrollView(frame: CGRect(x: 100, y: 200, width: 200, height: 100))
        let inside = UILabel(frame: CGRect(x: 0, y: 0, width: 200, height: 100))
        inside.text = "Middle"
        inside.textAlignment = .center
        inside.backgroundColor = .systemYellow
        context.coordinator.zoomed = inside
        scroll.delegate = context.coordinator
        scroll.addSubview(inside)
        scroll.contentSize = inside.frame.size
        scroll.maximumZoomScale = 4
        var lines: [String] = []
        func note(_ name: String) {
            func text(_ x: CGFloat, _ y: CGFloat) -> String { "\(Int(x)) \(Int(y))" }
            let (at, size) = (scroll.contentOffset, scroll.contentSize)
            lines.append("\(name): \(scroll.zoomScale), \(text(at.x, at.y)), \(text(size.width, size.height))")
        }
        scroll.zoomScale = 2
        note("two")
        scroll.zoomScale = 0.2
        note("least")
        scroll.zoom(to: CGRect(x: 50, y: 25, width: 50, height: 25), animated: false)
        note("place")
        scroll.zoomScale = 1
        scroll.zoom(to: CGRect(x: 100, y: 50, width: 100, height: 20), animated: false)
        note("wide")
        said.text = lines.joined(separator: "\n")
        context.coordinator.hear = { said.text = $0.joined(separator: ", ") }
        all.addSubview(said)
        all.addSubview(scroll)
        return all
    }
    func updateUIView(_ view: UIView, context: Context) {}
}

/// The frames that stacks give to the same three views.
struct Stacks: View {
    var body: some View {
        ScrollView {
            VStack(alignment: .leading) {
                ForEach(all, id: \.self) { Text($0) }
            }
        }
    }
    private var all: [String] {
        func sizes(
            _ name: String, _ axis: NSLayoutConstraint.Axis, _ distribution: UIStackView.Distribution,
            _ alignment: UIStackView.Alignment
        ) -> String {
            let views = [40, 100, 30].map { width in
                let view = Block(CGSize(width: width, height: width / 2))
                return view
            }
            let stack = UIStackView(arrangedSubviews: views)
            (stack.axis, stack.distribution, stack.alignment, stack.spacing) = (axis, distribution, alignment, 8)
            stack.frame = CGRect(x: 0, y: 0, width: 280, height: 200)
            stack.layoutIfNeeded()
            let places = views.map {
                "\(Int($0.frame.minX)) \(Int($0.frame.minY)) \(Int($0.frame.width)) \(Int($0.frame.height))"
            }
            return "\(name): " + places.joined(separator: ", ")
        }
        return [
            sizes("fill", .horizontal, .fill, .fill), sizes("equal", .horizontal, .fillEqually, .center),
            sizes("share", .horizontal, .fillProportionally, .trailing),
            sizes("gaps", .horizontal, .equalSpacing, .top),
            sizes("centers", .horizontal, .equalCentering, .center), sizes("down", .vertical, .fill, .leading),
        ]
    }
}
final class Block: UIView {
    private let size: CGSize
    init(_ size: CGSize) {
        self.size = size
        super.init(frame: .zero)
    }
    required init?(coder: NSCoder) { fatalError() }
    override var intrinsicContentSize: CGSize { size }
}
