/// Columns next to each other on a tablet, one stack on a phone. Specs/Navigation/SplitView.md has the measurements.
public struct NavigationSplitView<Sidebar: View, Content: View, Detail: View>: _Primitive {
    let sidebar: Sidebar, content: Content, detail: Detail, visibility: Binding<NavigationSplitViewVisibility>?
    private var hasContent: Bool { Content.self != EmptyView.self }

    public init(@ViewBuilder sidebar: () -> Sidebar, @ViewBuilder detail: () -> Detail) where Content == EmptyView {
        (self.sidebar, content, self.detail, visibility) = (sidebar(), EmptyView(), detail(), nil)
    }
    public init(
        columnVisibility: Binding<NavigationSplitViewVisibility>, @ViewBuilder sidebar: () -> Sidebar,
        @ViewBuilder detail: () -> Detail
    ) where Content == EmptyView {
        (self.sidebar, content, self.detail, visibility) = (sidebar(), EmptyView(), detail(), columnVisibility)
    }
    public init(
        @ViewBuilder sidebar: () -> Sidebar, @ViewBuilder content: () -> Content, @ViewBuilder detail: () -> Detail
    ) {
        (self.sidebar, self.content, self.detail, visibility) = (sidebar(), content(), detail(), nil)
    }
    public init(
        columnVisibility: Binding<NavigationSplitViewVisibility>, @ViewBuilder sidebar: () -> Sidebar,
        @ViewBuilder content: () -> Content, @ViewBuilder detail: () -> Detail
    ) {
        (self.sidebar, self.content, self.detail) = (sidebar(), content(), detail())
        visibility = columnVisibility
    }

    public func _build(_ x: _BuildContext) -> [LayoutElement] {
        x.env.horizontalSizeClass == .regular ? [columns(x)] : x.build(stack)
    }

    /// Choosing something in a column opens the next one on top of it.
    private var stack: some View {
        NavigationStack {
            sidebar.environment(
                \.nextColumn,
                NextColumn { c in
                    hasContent
                        ? c.build(content.environment(\.nextColumn, NextColumn { $0.build(detail) }), 1)
                        : c.build(detail, 1)
                })
        }
    }

    private func columns(_ x: _BuildContext) -> LayoutElement {
        let own = x.local(0, NavigationSplitViewVisibility.automatic)
        let shown = visibility ?? own
        let isOpen =
            switch shown.wrappedValue {
            case .all: true
            case .detailOnly: false
            case .doubleColumn: !hasContent
            // Three columns fit only on a tablet on its side.
            case .automatic: !hasContent || Session.shared.screen.width > 1000 && !Session.shared.device.isUpright
            }
        let toggle = SidebarToggle {
            withAnimation(.nav) { shown.wrappedValue = isOpen ? (hasContent ? .doubleColumn : .detailOnly) : .all }
        }
        // What a link in the sidebar opens takes the place of the next column.
        let links = x.slot(1, NavStack()).v
        links.replaces = true
        var side = x.child(.at(1), NavStack.self)
        side.env.f.listStyle = .sidebar
        side.env[SidebarToggleKey.self] = isOpen ? toggle : nil
        let first = NavigationStack(links: links) { sidebar }.screens(side)
        var rest: [LayoutElement] = []
        @MainActor func column<V: View>(_ i: Int, _ view: V) {
            var c = x.child(.at(1 + i), NavStack.self)
            c.env[SidebarToggleKey.self] = !isOpen && rest.isEmpty ? toggle : nil
            c.env.f.listStyle = hasContent && rest.isEmpty ? .column : x.env.f.listStyle
            rest += c.build(NavigationStack { view })
        }
        if hasContent { column(1, content) }
        if first.count > 1 {
            rest.append(NavElement(x.child(.at(9), NavStack.self), [first.last!]))
        } else {
            column(2, detail)
        }
        return SplitElement(x, NavElement(side, [first[0]]), rest, isOpen: isOpen)
    }
}

public enum NavigationSplitViewVisibility: Hashable, Sendable { case automatic, all, doubleColumn, detailOnly }

/// What a list in a column opens on a phone once something in it is chosen.
struct NextColumn { let build: @MainActor (_BuildContext) -> [LayoutElement] }

private struct NextColumnKey: EnvironmentKey { static var defaultValue: NextColumn? { nil } }

extension EnvironmentValues {
    var nextColumn: NextColumn? {
        get { self[NextColumnKey.self] }
        set { self[NextColumnKey.self] = newValue }
    }
}

/// The button that hides and shows the sidebar. The first navigation bar that shows takes it.
struct SidebarToggle { let flip: () -> Void }

struct SidebarToggleKey: EnvironmentKey { static var defaultValue: SidebarToggle? { nil } }

final class SplitElement: LayoutElement {
    /// With three columns the first one is narrower.
    private var sideWidth: CGFloat { rest.count > 1 ? 280 : 320 }
    private let side: LayoutElement, rest: [LayoutElement], isOpen: Bool
    init(_ c: _BuildContext, _ side: LayoutElement, _ rest: [LayoutElement], isOpen: Bool) {
        (self.side, self.rest, self.isOpen) = (side, rest, isOpen)
        super.init(c, 7)
        kids = [side] + rest
    }
    /// The frame and the parts of the screen beside it that no content covers.
    private var all = CGRect.zero
    override func compute(_ p: Proposal) -> CGSize { CGSize(width: p.width ?? 1180, height: p.height ?? 800) }
    override func arrange(_ p: Proposal) {
        let s = SafeArea.current
        defer { SafeArea.current = s }
        all = s.expand(frame)
        // The columns start beside the camera. The first one also reaches under it.
        var x = frame.minX
        /// Lays out a column that reaches to the top and bottom edges.
        func put(_ e: LayoutElement, _ start: CGFloat, _ width: CGFloat) {
            let edge = start == frame.minX ? all.minX : start
            let box = CGRect(x: edge, y: all.minY, width: start + width - edge, height: all.height)
            var insets = s.insets
            insets.leading = start - edge
            if start + width < all.maxX { insets.trailing = 0 }
            SafeArea.current = SafeArea(container: box, insets: insets, tabBar: s.tabBar, barGap: s.barGap)
            let inner = SafeArea.current.rect
            e.layout(inner, Proposal(inner.size))
        }
        put(side, isOpen ? x : all.minX - sideWidth, sideWidth)
        if isOpen { x += sideWidth }
        for e in rest.dropLast() {
            put(e, x, 340)
            x += 341
        }
        if let last = rest.last { put(last, x, all.maxX - x) }
    }
    override func emit(_ d: LayerSpec, _ o: CGPoint) {
        let n = box(d, o, rect: all)
        n.look.clip = .rectangle
        for e in rest { e.emitAnchored(n, all.origin) }
        side.emitAnchored(n, all.origin)
        for e in rest.dropLast() {
            box(
                n, all.origin, .fill(.rectangle, .color(Color.rowSeparator.rgba(env))), slot: 1,
                rect: CGRect(x: e.frame.maxX, y: all.minY, width: 1, height: all.height))
        }
    }
}
