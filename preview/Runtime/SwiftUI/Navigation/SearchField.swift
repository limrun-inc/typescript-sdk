/// Where the search field of a screen is.
enum SearchPlace {
    /// Below the large title, in a stack that is in a tab.
    case title
    /// In place of the navigation bar, while someone searches from a tab.
    case bar
    /// Floating above the bottom edge, in a stack that is not in a tab.
    case bottom
}

struct SearchField: View {
    let search: Search, nav: NavInfo, place: SearchPlace
    @FocusState private var on: Bool
    @Environment(\.colorScheme) private var scheme
    private var height: CGFloat { place == .bottom ? 48 : 44 }
    var body: some View {
        let isSearching = nav.isSearching
        HStack(spacing: place == .bottom ? 12 : 10) {
            HStack(spacing: 7.5) {
                Image(systemName: "magnifyingglass").foregroundStyle(.primary)
                TextField(search.prompt, text: search.text).focused($on).submitLabel(.search)
                    .env { $0.f.promptColor = Color.secondary.rgba($0) }
                    .onSubmit { for f in nav.searchSubmitted.reversed() { f() } }
                if !search.text.wrappedValue.isEmpty {
                    Tappable({ search.text.wrappedValue = "" }) {
                        Image(systemName: "xmark.circle.fill").foregroundStyle(.primary)
                    }.accessibilityLabel("Clear text")
                }
            }
            .padding(.leading, 13.5).padding(.trailing, 15).frame(height: height)
            .modifier(SearchSurface(isGlass: place != .title))
            if isSearching {
                Tappable({ nav.endSearch() }) {
                    Image(systemName: "xmark").font(.system(size: 19, weight: .medium)).foregroundStyle(.primary)
                        .frame(width: height, height: height).modifier(SearchSurface(isGlass: place != .title))
                }.accessibilityLabel("Close")
            }
        }
        .onAppear { if isSearching { on = true } }
        .onChange(of: isSearching) { _, now in on = now }
        .onChange(of: on) { _, now in if now { nav.beginSearch() } }
    }
}

private struct SearchSurface: ViewModifier {
    let isGlass: Bool
    func body(content: Content) -> some View {
        if isGlass { content.glassEffect() } else { content.background(Color.fill3, in: Capsule()) }
    }
}

/// The parts of the app that someone can search in, in one piece of glass.
struct SearchScopes: _Primitive {
    static let height: CGFloat = 36
    let content: AnyView, activation: SearchScopeActivation, selected: AnyHashable?, choose: (Any) -> Void

    func isShown(_ text: String) -> Bool { activation.kind == .search || !text.isEmpty }
    func _build(_ c: _BuildContext) -> [LayoutElement] {
        let scopes = c.build(content) {
            $0.f.font = .system(size: 15, weight: .medium)
            $0.f.lineLimit = 1
        }
        let now = scopes.firstIndex { $0.traits.tag == selected }
        return c.child(.at(1), SearchScopes.self).build(
            HStack(spacing: 0) {
                ForEach(scopes.indices, id: \.self) { i in
                    Tappable({ if let tag = scopes[i].traits.tag { choose(tag.base) } }) {
                        RawPicker(e: scopes[i]).frame(maxWidth: .infinity, maxHeight: .infinity)
                    }.accessibilityAddTraits(i == now ? .isSelected : [])
                }
            }
            .background {
                if let now {
                    GeometryReader { place in
                        let width = place.size.width / CGFloat(scopes.count)
                        Capsule().fill(Color.fill3).padding(4.5).frame(width: width).offset(x: width * CGFloat(now))
                            .animation(.spring(duration: 0.3), value: now)
                    }
                }
            }
            .frame(height: Self.height).glassEffect())
    }
}
