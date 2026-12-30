@MainActor public struct _BuildContext {
    let node: StateNode
    var env: EnvironmentValues

    func child(_ key: ChildKey, _ type: Any.Type, name: String? = nil) -> _BuildContext {
        let t = ObjectIdentifier(type)
        let n: StateNode
        if let e = node.kids[key], e.type == t {
            n = e
        } else {
            node.kids[key]?.remove()
            n = StateNode()
            n.type = t
            n.name = name
            n.kept = node.kept?.kid(name ?? Kept.name(key))
            node.kids[key] = n
        }
        n.gen = Session.shared.gen
        return _BuildContext(node: n, env: env)
    }
    func build<V: View>(_ v: V, _ i: Int = 0) -> [LayoutElement] { child(.at(i), V.self).whole(v) }
    /// Everything that a view is, built in this very context.
    func whole<V: View>(_ v: V) -> [LayoutElement] {
        let all = v._build(self)
        if env.f.isTakenApart, all.count == 1 {
            all[0].again = { env in
                let new = v._build(_BuildContext(node: node, env: env))
                return new.count == 1 ? new[0] : nil
            }
        }
        return all
    }
    func build<V: View>(_ v: V, _ i: Int = 0, env f: @escaping (inout EnvironmentValues) -> Void) -> [LayoutElement] {
        var c = child(.at(i), V.self)
        f(&c.env)
        let all = c.whole(v)
        if env.f.isTakenApart {
            for e in all {
                guard let again = e.again else { continue }
                e.again = { env in
                    var env = env
                    f(&env)
                    return again(env)
                }
            }
        }
        return all
    }
    /// Builds a view and folds several results into one element.
    func one<V: View>(_ v: V, _ i: Int = 0, _ f: @escaping (inout EnvironmentValues) -> Void = { _ in })
        -> LayoutElement
    {
        let e = build(v, i, env: f)
        return e.count == 1 ? e[0] : ZElement(self, .center, e, slot: 8 + i % 8)
    }
    /// Storage that lives as long as this view's identity.
    func slot<T>(_ i: Int, _ make: @autoclosure () -> T) -> Ref<T> {
        if let r = node.slots[i] as? Ref<T> { return r }
        let r = Ref(make())
        node.slots[i] = r
        return r
    }
    /// View-local state whose changes re-render.
    func local<T>(_ i: Int, _ initial: T) -> Binding<T> {
        let r = slot(i, initial)
        return Binding(
            get: { r.v },
            set: {
                r.v = $0
                _invalidate()
            })
    }
}
