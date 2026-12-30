/// What a screen tells its navigation bar. Rebuilt with the screen.
@MainActor final class NavInfo {
    var title: Text?, subtitle: Text?, inline: Bool?, hidden = false, barHidden = false, backHidden = false,
        titleMenu = false, tabHidden = false
    var items: [(ToolbarItemPlacement, _BuildContext, (_BuildContext) -> [LayoutElement])] = []
    var search: Search?, searchScopes: SearchScopes?, searchSuggestions: AnyView?,
        searchSubmitted: [() -> Void] = []
    /// Whether the search field is part of the large title.
    var hasFieldInTitle = false
    var barFill: AnyShapeStyle?, barFillVisibility = Visibility.automatic, barScheme: ColorScheme?
    var largeTitle: LayoutElement?, scroller: ScrollElement?, hostsTitle = true
    nonisolated(unsafe) var editMode: Binding<EditMode>?
    nonisolated(unsafe) let st: NavState
    init(_ s: NavState) { st = s }
    func scrolled(_ past: Bool, _ under: Bool, atEnd: Bool) {
        if st.past != past || st.under != under {
            st.past = past
            st.under = under
            withAnimation(.easeInOut(duration: 0.2)) { _invalidate() }
        }
    }
}

final class NavState {
    var past = false, under = false, isSearching = false
    /// The suggestion that is in the search field. Others show again once someone changes it.
    var picked: String?
}

@MainActor final class NavStack {
    enum Entry { case value(AnyHashable), link(Int) }
    /// In the sidebar of a split view, a link does not add to what is open but takes its place.
    var replaces = false
    /// Whether the last screen that was built has a small title.
    var hasInlineTitle = false
    var path: Binding<[AnyHashable]>?, own: [AnyHashable] = [], links: [Int] = []
    var dests: [ObjectIdentifier: (Any, _BuildContext) -> [LayoutElement]] = [:],
        linkViews: [Int: (_BuildContext) -> [LayoutElement]] = [:],
        flags: [(Int, Binding<Bool>, (_BuildContext) -> [LayoutElement])] = []
    /// What opened the screen at each depth, as far as it was a link.
    var openers: [Int: OpenedScreen] = [:]
    var count: Int { values.count + links.count }
    var values: [AnyHashable] {
        get { path?.wrappedValue ?? own }
        set {
            if let path {
                path.wrappedValue = newValue
            } else {
                own = newValue
                _invalidate()
            }
        }
    }
    func push(_ v: AnyHashable) {
        if replaces { (links, values) = ([], [v]) } else { withAnimation(.nav) { values.append(v) } }
    }
    func pushLink(_ id: Int) {
        if replaces {
            (values, links) = ([], [id])
            return _invalidate()
        }
        withAnimation(.nav) {
            links.append(id)
            _invalidate()
        }
    }
    func pop(to n: Int) {
        withAnimation(.nav) {
            for f in flags.reversed()
            where f.1.wrappedValue && values.count + links.count + flags.filter({ $0.1.wrappedValue }).count > n {
                f.1.wrappedValue = false
            }
            while values.count + links.count > n {
                if !links.isEmpty { links.removeLast() } else { values.removeLast() }
            }
            _invalidate()
        }
    }
}

/// Remembers that a link opened a screen, so that it can open it again in the next build of the app.
@MainActor final class OpenedScreen: Keeps {
    private weak var stack: NavStack?
    private var depth = 0
    func opened(_ stack: NavStack) {
        (self.stack, depth) = (stack, stack.count)
        stack.openers[depth] = self
    }
    var kept: String? {
        guard let stack, stack.count > depth, stack.openers[depth] === self else { return nil }
        return "\(depth)"
    }
}

extension Animation {
    static let nav = spring(duration: 0.42, bounce: 0)
    /// Alerts appear, and everything that covers the app goes away, faster than screens move.
    static let alert = spring(duration: 0.32, bounce: 0)
}

@MainActor func texts(_ e: LayoutElement) -> [TextElement] { (e as? TextElement).map { [$0] } ?? e.kids.flatMap(texts) }

@MainActor func holdsText(_ e: LayoutElement) -> Bool { e is TextElement || e.kids.contains(where: holdsText) }

@MainActor public struct NavInfoBox { let n: NavInfo }
