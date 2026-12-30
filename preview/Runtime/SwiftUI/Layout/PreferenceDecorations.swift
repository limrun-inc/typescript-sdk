extension View {
    /// What is inside a `GeometryReader` is made later than this looks, so its preferences are missing here.
    private func decorated<K: PreferenceKey, V: View>(
        _ key: K.Type, over: Bool, _ alignment: Alignment, _ content: @escaping (K.Value) -> V
    ) -> some View {
        wrap { c, e in
            var values: [ObjectIdentifier: Any] = [:]
            collectPreferences(e, &values, tells: false)
            let value = values[ObjectIdentifier(key)] as? K.Value ?? K.defaultValue
            return DecorationElement(c, main: e, decor: c.build(content(value), 1), over: over, alignment)
        }
    }
    public func overlayPreferenceValue<K: PreferenceKey, V: View>(
        _ key: K.Type, alignment: Alignment = .center, @ViewBuilder _ content: @escaping (K.Value) -> V
    ) -> some View { decorated(key, over: true, alignment, content) }
    public func backgroundPreferenceValue<K: PreferenceKey, V: View>(
        _ key: K.Type, alignment: Alignment = .center, @ViewBuilder _ content: @escaping (K.Value) -> V
    ) -> some View { decorated(key, over: false, alignment, content) }
}
