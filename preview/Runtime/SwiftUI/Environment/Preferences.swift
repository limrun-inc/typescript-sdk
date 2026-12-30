public protocol PreferenceKey {
    associatedtype Value
    static var defaultValue: Value { get }
    static func reduce(value: inout Value, nextValue: () -> Value)
}

extension PreferenceKey where Value: ExpressibleByNilLiteral { public static var defaultValue: Value { nil } }

struct PreferenceHooks {
    var set: (key: ObjectIdentifier, value: () -> Any)?
    var transform: (key: ObjectIdentifier, f: (inout Any?) -> Void)?
    var change: (key: ObjectIdentifier, f: (Any?) -> Void)?
    var merge: ((Any?, Any) -> Any)?
}

nonisolated(unsafe) private var mergers: [ObjectIdentifier: (Any?, Any) -> Any] = [:]

/// - Parameter tells: Whether to call whoever waits for changes.
@MainActor func collectPreferences(_ e: LayoutElement, _ out: inout [ObjectIdentifier: Any], tells: Bool = true) {
    var mine: [ObjectIdentifier: Any] = [:]
    for k in e.kids { collectPreferences(k, &mine, tells: tells) }
    for h in e.prefs {
        if let s = h.set {
            mine[s.key] = s.value()
            mergers[s.key] = h.merge
        }
        if let t = h.transform {
            var v = mine[t.key]
            t.f(&v)
            mine[t.key] = v
            mergers[t.key] = h.merge
        }
        if tells, let c = h.change { c.f(mine[c.key]) }
    }
    for (k, v) in mine { out[k] = mergers[k]?(out[k], v) ?? v }
}

extension PreferenceKey {
    static var merge: (Any?, Any) -> Any {
        { a, b in
            guard var v = a as? Value, let n = b as? Value else { return b }
            reduce(value: &v, nextValue: { n })
            return v
        }
    }
}

final class PreferenceElement: LayoutElement {
    override func edge(_ top: Bool) -> EdgeKind { only(top) }
    override init(_ c: _BuildContext, _ s: Int = 0) { super.init(c, s) }
}

extension View {
    public func preference<K: PreferenceKey>(key: K.Type, value: K.Value) -> some View {
        wrap { c, e in
            let p = PreferenceElement(c)
            p.adopt(e)
            p.prefs.append(.init(set: (ObjectIdentifier(key), { value }), merge: K.merge))
            return p
        }
    }

    public func transformPreference<K: PreferenceKey>(_ key: K.Type, _ f: @escaping (inout K.Value) -> Void)
        -> some View
    {
        wrap { c, e in
            let p = PreferenceElement(c)
            p.adopt(e)
            p.prefs.append(
                .init(
                    transform: (
                        ObjectIdentifier(key),
                        { v in
                            var x = v as? K.Value ?? K.defaultValue
                            f(&x)
                            v = x
                        }
                    ), merge: K.merge))
            return p
        }
    }

    public func onPreferenceChange<K: PreferenceKey>(_ key: K.Type, perform f: @escaping (K.Value) -> Void) -> some View
    where K.Value: Equatable {
        wrap { c, e in
            let p = PreferenceElement(c)
            p.adopt(e)
            let last = c.slot(0, K.Value?.none)
            p.prefs.append(
                .init(
                    change: (
                        ObjectIdentifier(key),
                        { v in
                            let n = v as? K.Value ?? K.defaultValue
                            if last.v != n {
                                last.v = n
                                Session.shared.afterCommit.append { f(n) }
                            }
                        }
                    )))
            return p
        }
    }

    public func anchorPreference<A, K: PreferenceKey>(
        key: K.Type, value: Anchor<A>.Source, transform: @escaping (Anchor<A>) -> K.Value
    ) -> some View {
        wrap { c, e in
            let p = PreferenceElement(c)
            p.adopt(e)
            p.prefs.append(
                .init(
                    set: (
                        ObjectIdentifier(key),
                        { [unowned p] in transform(Anchor { value.get(MainActor.assumeIsolated { p.frame }) }) }
                    ), merge: K.merge))
            return p
        }
    }
}
