/// What a screen can be searched for, and where its field may be.
struct Search {
    let text: Binding<String>, prompt: String, shown: Binding<Bool>?, placement: SearchFieldPlacement
}

public struct SearchFieldPlacement: Sendable {
    let isInTitle: Bool
    public static let automatic = Self(isInTitle: false), toolbar = automatic, sidebar = automatic,
        navigationBarDrawer = Self(isInTitle: true)
    public enum Mode: Sendable { case automatic, always }
    public static func navigationBarDrawer(displayMode: Mode) -> Self { navigationBarDrawer }
}

/// When the scopes show: while someone searches, or once there is something to search for.
public struct SearchScopeActivation: Sendable {
    enum Kind { case text, search }
    let kind: Kind
    public static let automatic = Self(kind: .text), onTextEntry = automatic,
        onSearchPresentation = Self(kind: .search)
}

extension NavInfo {
    var isSearching: Bool { st.isSearching }
    func beginSearch() { setSearching(true) }
    func endSearch() {
        guard isSearching else { return }
        search?.text.wrappedValue = ""
        st.picked = nil
        setSearching(false)
    }
    func complete(_ text: String) {
        search?.text.wrappedValue = text
        st.picked = text
        _invalidate()
    }
    private func setSearching(_ on: Bool) {
        guard st.isSearching != on else { return }
        withAnimation(.nav) {
            st.isSearching = on
            if let shown = search?.shown, shown.wrappedValue != on { shown.wrappedValue = on }
            _invalidate()
        }
    }
    /// An app can open and close the search itself. The screen was built before it is known, so it is built again.
    func followSearch() {
        guard let on = search?.shown?.wrappedValue, on != isSearching else { return }
        Session.shared.afterCommit.append { [self] in setSearching(on) }
    }
}

extension View {
    private func searchable(_ search: Search) -> some View { nav { n, _ in n.search = search } }

    public func searchable(
        text: Binding<String>, placement: SearchFieldPlacement = .automatic, prompt: LocalizedStringKey = "Search"
    ) -> some View { searchable(Search(text: text, prompt: prompt.plain, shown: nil, placement: placement)) }

    @_disfavoredOverload public func searchable<S: StringProtocol>(
        text: Binding<String>, placement: SearchFieldPlacement = .automatic, prompt: S
    ) -> some View { searchable(Search(text: text, prompt: String(prompt), shown: nil, placement: placement)) }

    public func searchable(
        text: Binding<String>, placement: SearchFieldPlacement = .automatic, prompt: Text?
    ) -> some View {
        searchable(Search(text: text, prompt: prompt?.plain ?? "Search", shown: nil, placement: placement))
    }

    public func searchable(
        text: Binding<String>, isPresented: Binding<Bool>, placement: SearchFieldPlacement = .automatic,
        prompt: LocalizedStringKey = "Search"
    ) -> some View { searchable(Search(text: text, prompt: prompt.plain, shown: isPresented, placement: placement)) }

    @_disfavoredOverload public func searchable<S: StringProtocol>(
        text: Binding<String>, isPresented: Binding<Bool>, placement: SearchFieldPlacement = .automatic, prompt: S
    ) -> some View { searchable(Search(text: text, prompt: String(prompt), shown: isPresented, placement: placement)) }

    public func searchSuggestions<V: View>(@ViewBuilder _ suggestions: () -> V) -> some View {
        let content = AnyView(suggestions())
        return nav { n, _ in n.searchSuggestions = content }
    }

    /// Fills in the search field when someone taps this view among the suggestions.
    public func searchCompletion(_ text: String) -> some View {
        let me = self
        return Built { c in
            guard let complete = c.env.f.completeSearch else { return c.build(me) }
            return c.build(
                Tappable(fillsRow: true, { complete(text) }) {
                    me.frame(maxWidth: .infinity, alignment: .leading)
                }.foregroundStyle(Color.accentColor))
        }
    }

    public func searchScopes<S: Hashable, V: View>(
        _ scope: Binding<S>, activation: SearchScopeActivation = .automatic, @ViewBuilder _ scopes: () -> V
    ) -> some View {
        let content = AnyView(scopes())
        return nav { n, _ in
            n.searchScopes = SearchScopes(
                content: content, activation: activation, selected: plainHash(scope.wrappedValue)
            ) {
                if let new = ($0 as? S) ?? (S.self as? any _FromPlain.Type)?._from($0) as? S {
                    scope.wrappedValue = new
                }
            }
        }
    }
}
