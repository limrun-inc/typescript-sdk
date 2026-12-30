/// The region a container offers and the insets views normally stay out of.
struct SafeArea {
    var container: CGRect
    var insets: EdgeInsets
    /// The part of the top inset that belongs to a tab bar. A navigation bar stands in the same row.
    var tabBar: CGFloat = 0
    /// How far a navigation bar stands below the top inset. Other content starts right at it.
    var barGap: CGFloat = 0
    /// What views of SwiftUI around here wanted to ignore. UIKit's views still hear of it.
    var ignored = EdgeInsets()
    nonisolated(unsafe) static var current = SafeArea(container: .zero, insets: .init())
    var rect: CGRect { container.inset(insets) }
    /// The part that no bar covers, whether ignored or not.
    var clear: CGRect { rect.inset(ignored) }
    /// How much of each side is not safe for something with this frame, as far as it reaches that side.
    func insets(of r: CGRect) -> EdgeInsets {
        let (s, all) = (rect, container)
        func over(_ v: CGFloat) -> CGFloat { max(0, v) }
        return EdgeInsets(
            top: r.minY <= all.minY + 0.5 ? over(s.minY - r.minY) : r.minY <= s.minY + 0.5 ? insets.top : 0,
            leading: r.minX <= all.minX + 0.5 ? over(s.minX - r.minX) : r.minX <= s.minX + 0.5 ? insets.leading : 0,
            bottom: r.maxY >= all.maxY - 0.5 ? over(r.maxY - s.maxY) : r.maxY >= s.maxY - 0.5 ? insets.bottom : 0,
            trailing: r.maxX >= all.maxX - 0.5 ? over(r.maxX - s.maxX) : r.maxX >= s.maxX - 0.5 ? insets.trailing : 0)
    }
    /// Grows a rect to the container's edge wherever it already touches the safe area's edge.
    func expand(_ r: CGRect, _ edges: Edge.Set = .all) -> CGRect {
        let s = rect
        var (x0, y0, x1, y1) = (r.minX, r.minY, r.maxX, r.maxY)
        if edges.contains(.top), y0 <= s.minY + 0.5 { y0 = min(y0, container.minY) }
        if edges.contains(.bottom), y1 >= s.maxY - 0.5 { y1 = max(y1, container.maxY) }
        if edges.contains(.leading), x0 <= s.minX + 0.5 { x0 = min(x0, container.minX) }
        if edges.contains(.trailing), x1 >= s.maxX - 0.5 { x1 = max(x1, container.maxX) }
        return CGRect(x: x0, y: y0, width: x1 - x0, height: y1 - y0)
    }
}

extension CGRect {
    func inset(_ i: EdgeInsets) -> CGRect {
        CGRect(
            x: minX + i.leading, y: minY + i.top, width: max(0, width - i.leading - i.trailing),
            height: max(0, height - i.top - i.bottom))
    }
}
