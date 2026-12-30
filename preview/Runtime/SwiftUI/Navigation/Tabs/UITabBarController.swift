/// Shows its view controllers as the tabs of a `TabView`.
@MainActor @preconcurrency open class UITabBarController: UIViewController {
    open weak var delegate: (any UITabBarControllerDelegate)?
    public let tabBar = UITabBar(frame: .zero)
    open var viewControllers: [UIViewController]? {
        didSet {
            for controller in shown { controller.tabs = self }
            if !shown.indices.contains(selectedIndex) { selectedIndex = 0 }
            _viewChanged()
        }
    }
    open func setViewControllers(_ controllers: [UIViewController]?, animated: Bool) { viewControllers = controllers }
    open var selectedIndex = 0 { didSet { if selectedIndex != oldValue { _viewChanged() } } }
    open var selectedViewController: UIViewController? {
        get { shown.indices.contains(selectedIndex) ? shown[selectedIndex] : nil }
        set { selectedIndex = shown.firstIndex { $0 === newValue } ?? selectedIndex }
    }
    private var shown: [UIViewController] { viewControllers ?? [] }

    override var content: AnyView? {
        AnyView(
            ClearOfScreenEdges(
                content: TabView(selection: Binding(get: { self.selectedIndex }, set: choose)) {
                    ForEach(Array(shown.enumerated()), id: \.offset) { index, controller in
                        let item = controller.tabBarItem!
                        ShownController(controller: controller)
                            .tabItem {
                                if let image = index == self.selectedIndex
                                    ? item.selectedImage ?? item.image : item.image
                                {
                                    Image(uiImage: image)
                                }
                                Text(verbatim: item.title ?? "")
                            }
                            .badge(item.badgeValue.map { Text(verbatim: $0) })
                            .tag(index)
                    }
                }))
    }
    private func choose(_ index: Int) {
        let controller = shown[index]
        guard delegate?.tabBarController(self, shouldSelect: controller) ?? true else { return }
        selectedIndex = index
        delegate?.tabBarController(self, didSelect: controller)
    }
}

extension UIViewController {
    /// Nil in SwiftUI's own tabs.
    public var tabBarController: UITabBarController? { tabs as? UITabBarController ?? parent?.tabBarController }
}

@MainActor @preconcurrency public protocol UITabBarControllerDelegate: NSObjectProtocol {
    func tabBarController(_ controller: UITabBarController, shouldSelect other: UIViewController) -> Bool
    func tabBarController(_ controller: UITabBarController, didSelect other: UIViewController)
}
extension UITabBarControllerDelegate {
    public func tabBarController(_ controller: UITabBarController, shouldSelect other: UIViewController) -> Bool {
        true
    }
    public func tabBarController(_ controller: UITabBarController, didSelect other: UIViewController) {}
}

/// A view controller that somebody else made.
struct ShownController: UIViewControllerRepresentable {
    let controller: UIViewController
    func makeUIViewController(context: Context) -> UIViewController { controller }
    func updateUIViewController(_ controller: UIViewController, context: Context) {}
}

/// Keeps clear of the bars and the edges of the screen even if a view around it says to ignore them, like the views of
/// UIKit's controllers.
private struct ClearOfScreenEdges<Content: View>: _Primitive {
    let content: Content
    func _build(_ c: _BuildContext) -> [LayoutElement] {
        let element = ClearOfScreenEdgesElement(c)
        element.kids = [c.one(content, 0)]
        return [element]
    }
}
private final class ClearOfScreenEdgesElement: LayoutElement {
    init(_ c: _BuildContext) { super.init(c) }
    override func compute(_ p: Proposal) -> CGSize { kids[0].measure(p) }
    override func arrange(_ p: Proposal) {
        let saved = SafeArea.current
        let session = Session.shared
        SafeArea.current = SafeArea(container: CGRect(origin: .zero, size: session.screen), insets: session.insets)
        let place = frame.intersection(SafeArea.current.rect)
        kids[0].layout(place, Proposal(place.size))
        SafeArea.current = saved
    }
}
