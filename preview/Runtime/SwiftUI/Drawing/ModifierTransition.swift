extension AnyTransition {
    public init<T: Transition>(_ transition: T) {
        func change(_ phase: TransitionPhase) -> @MainActor (_BuildContext) -> Change {
            { Probe.change($0, transition.body(content: .init { [Probe($0)] }, phase: phase)) }
        }
        self.init(enter: change(.willAppear), exit: change(.didDisappear))
    }
    /// `identity` should change nothing, so only `active` is looked at.
    public static func modifier<M: ViewModifier>(active: M, identity: M) -> Self {
        let change: @MainActor (_BuildContext) -> Change = {
            Probe.change($0, Built { [Probe($0)] }.modifier(active))
        }
        return .init(enter: change, exit: change)
    }
}

/// Stands in for the content of a modifier, to find out what the modifier does to how the content looks.
private final class Probe: LayoutElement {
    init(_ c: _BuildContext) { super.init(c) }

    static func change<V: View>(_ c: _BuildContext, _ view: V) -> AnyTransition.Change {
        var steps: [LayoutElement] = []
        var next = c.child(.at(95), V.self).build(view).first
        while let e = next, !(e is Probe) {
            steps.append(e)
            next = e.kids.first
        }
        let looks = steps.reversed().compactMap { e -> LayerProperties? in
            var look = LayerProperties()
            if let e = e as? EffectElement {
                e.look(e, &look)
            } else if let e = e as? OffsetElement {
                look.transform.move = CGSize(width: e.dx, height: e.dy)
            } else {
                return nil
            }
            return look
        }
        // Shapes and masks that a modifier adds are not followed yet.
        if looks.isEmpty { return { $0.opacity = 0 } }
        return { result in for look in looks { result.add(look) } }
    }
}
