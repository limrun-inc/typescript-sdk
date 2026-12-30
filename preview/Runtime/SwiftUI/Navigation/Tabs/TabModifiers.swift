extension View {
    public func tabViewStyle(_ s: _TabStyle) -> some View { env { $0[TabStyleKey.self] = s } }

    public func tabViewStyle(_ s: PageTabViewStyle) -> some View {
        env { $0[TabStyleKey.self] = .init(n: 1, dots: s.dots) }
    }

    public func tabItem<V: View>(@ViewBuilder _ l: () -> V) -> some View {
        let v = l()
        @MainActor func hasText(_ e: LayoutElement) -> Bool { e is TextElement || e.kids.contains(where: hasText) }
        /// The largest parts with nothing but text, or with none.
        @MainActor func parts(_ all: [LayoutElement], _ isTitle: Bool) -> [LayoutElement] {
            all.flatMap { e in
                if e.kids.isEmpty || !hasText(e) { return hasText(e) == isTitle ? [e] : [] }
                return parts(e.kids, isTitle)
            }
        }
        // However the image and the text are arranged, tabs show them as a label.
        let label = Label {
            Built { parts($0.build(v), true) }
        } icon: {
            Built { parts($0.build(v), false) }
        }
        return trait { $0.tab = { $0.build(label) } }
    }
}
