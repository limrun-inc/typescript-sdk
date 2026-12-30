extension View {
    public func onAppear(perform f: (() -> Void)? = nil) -> some View {
        let me = self
        return Built { c in
            let done = c.slot(0, false)
            if !done.v {
                done.v = true
                if let f { Session.shared.afterCommit.append(f) }
            }
            return c.build(me)
        }
    }

    public func onDisappear(perform f: (() -> Void)? = nil) -> some View {
        let me = self
        return Built { c in
            if let f { c.node.onRemove = [f] }
            return c.build(me)
        }
    }

    public func task(priority: TaskPriority = .userInitiated, _ f: @escaping @MainActor () async -> Void) -> some View {
        task(id: 0, priority: priority, f)
    }

    public func task<T: Equatable>(
        id: T, priority: TaskPriority = .userInitiated, _ f: @escaping @MainActor () async -> Void
    ) -> some View {
        let me = self
        return Built { c in
            let last = c.slot(0, T?.none)
            let task = c.slot(1, Task<Void, Never>?.none)
            if last.v != id {
                last.v = id
                Session.shared.afterCommit.append {
                    task.v?.cancel()
                    task.v = Task { @MainActor in await f() }
                }
                c.node.onRemove = [{ task.v?.cancel() }]
            }
            return c.build(me)
        }
    }

    public func onChange<V: Equatable>(of v: V, initial: Bool = false, _ f: @escaping (V, V) -> Void) -> some View {
        let me = self
        return Built { c in
            c.watch(v, initial: initial, f)
            return c.build(me)
        }
    }

    public func onChange<V: Equatable>(of v: V, initial: Bool = false, _ f: @escaping () -> Void) -> some View {
        onChange(of: v, initial: initial) { _, _ in f() }
    }

    @_disfavoredOverload public func onChange<V: Equatable>(of v: V, perform f: @escaping (V) -> Void) -> some View {
        onChange(of: v) { _, n in f(n) }
    }

    public func onReceive<P: Publisher>(_ p: P, perform f: @escaping (P.Output) -> Void) -> some View
    where P.Failure == Never {
        let me = self
        return Built { c in
            let act = c.slot(0, f)
            let sub = c.slot(1, AnyCancellable?.none)
            act.v = f
            if sub.v == nil {
                sub.v = p.sink { act.v($0) }
                c.node.onRemove = [{ sub.v?.cancel() }]
            }
            return c.build(me)
        }
    }

    public func onOpenURL(perform f: @escaping (URL) -> Void) -> some View {
        let me = self
        return Built { c in
            Session.shared.openURL.append(f)
            return c.build(me)
        }
    }

    public func onGeometryChange<T: Equatable>(
        for t: T.Type, of g: @escaping (GeometryProxy) -> T, action: @escaping (T) -> Void
    ) -> some View {
        wrap { c, e in
            let last = c.slot(0, T?.none)
            let x = EffectElement(c, e)
            x.onLayout = {
                let v = g(GeometryProxy(rect: $0.frame, insets: .init()))
                if last.v != v {
                    last.v = v
                    Session.shared.afterCommit.append { action(v) }
                }
            }
            return x
        }
    }
}

extension _BuildContext {
    /// Calls the function after a render that sees another value.
    func watch<V: Equatable>(_ value: V, initial: Bool, _ f: @escaping (V, V) -> Void) {
        let last = slot(0, V?.none)
        let old = last.v
        last.v = value
        if let old {
            if old != value { Session.shared.afterCommit.append { f(old, value) } }
        } else if initial {
            Session.shared.afterCommit.append { f(value, value) }
        }
    }
}
