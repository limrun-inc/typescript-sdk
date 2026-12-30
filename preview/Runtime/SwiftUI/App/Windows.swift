/// Shows the windows over the first one, such as those that libraries put alerts in.
extension UIWindow {
    static func presentations(_ c: _BuildContext) -> [Presentation] {
        let shown = above.compactMap { a in a.window?.rootViewController.map { (a, a.window!.windowLevel.rawValue, $0) }
        }
        return shown.sorted { ($0.1, $0.0.number) < ($1.1, $1.0.number) }.map { above, _, controller in
            Presentation(ctx: c.child(.at(10_000 + above.number), RootController.self)) { c in
                WindowElement(c, c.one(RootController(controller: controller)))
            }
        }
    }
}
private final class WindowElement: LayoutElement {
    init(_ c: _BuildContext, _ content: LayoutElement) {
        super.init(c, 1)
        kids = [content]
    }
    override func arrange(_ p: Proposal) { fillScreen(with: kids[0]) }
}
