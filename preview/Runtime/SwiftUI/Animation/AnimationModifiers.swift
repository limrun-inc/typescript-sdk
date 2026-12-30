extension View {
    public func animation<V: Equatable>(_ a: Animation?, value: V) -> some View {
        let me = self
        return Built { c in
            let last = c.slot(0, value)
            let changed = last.v != value
            last.v = value
            return c.build(me) { if changed { $0.f.animation = a } }
        }
    }

    public func animation(_ a: Animation?) -> some View { env { $0.f.animation = a } }

    /// Animates what `body` does to this view, and not the view itself.
    public func animation<V: View>(
        _ a: Animation?, @ViewBuilder body: @escaping (PlaceholderContentView<Self>) -> V
    ) -> some View {
        Built { c in
            let outside = c.env.f.animation
            let inside = PlaceholderContentView(view: self) { $0.f.animation = outside }
            return c.build(body(inside)) { $0.f.animation = a }
        }
    }
    public func transaction<V: Equatable>(value: V, _ change: @escaping (inout Transaction) -> Void) -> some View {
        Built { c in
            let last = c.slot(0, value)
            let changed = last.v != value
            last.v = value
            return c.build(transaction { if changed { change(&$0) } })
        }
    }

    public func transition(_ t: AnyTransition) -> some View {
        wrap { c, e in
            let x = EffectElement(c, e)
            if let a = t.anim, c.env.f.animation != nil { x.env.f.animation = a }
            let (enter, exit) = (t.enter(c), t.exit(c))
            x.setup = { d, _ in
                d.enter = enter
                d.exit = exit
                d.exitTiming = t.anim?.timing
            }
            return x
        }
    }

    public func transaction(_ f: @escaping (inout Transaction) -> Void) -> some View {
        env {
            var t = Transaction(animation: $0.f.animation)
            f(&t)
            $0.f.animation = t.disablesAnimations ? nil : t.animation
        }
    }
}
