extension View {
    public func disabled(_ d: Bool) -> some View { env { $0.f.enabled = $0.f.enabled && !d } }

    public func allowsHitTesting(_ on: Bool) -> some View {
        wrap { c, e in
            let x = EffectElement(c, e)
            x.setup = { d, _ in d.touchability = on ? .normal : .off }
            return x
        }
    }

    public func contentShape<S: Shape>(_ s: S, eoFill: Bool = false) -> some View {
        contentShape(.interaction, s, eoFill: eoFill)
    }

    /// Only touches have a shape here. What a view looks like while it is dragged or held is not drawn yet.
    public func contentShape<S: Shape>(_ kinds: ContentShapeKinds, _ s: S, eoFill: Bool = false) -> some View {
        wrap { c, e in
            let x = EffectElement(c, e)
            guard kinds.contains(.interaction) else { return x }
            x.setup = { d, x in
                let (shape, area) = s.silhouette(x.frame.size, evenOdd: eoFill)
                d.touchability = .within(shape, area)
            }
            return x
        }
    }

    public func onHover(perform f: @escaping (Bool) -> Void) -> some View {
        wrap { c, e in
            let x = EffectElement(c, e)
            x.setup = { d, _ in
                d.touchability = .solid
                d.react = { $0.hovered = f }
            }
            return x
        }
    }
}

extension CGFloat {
    /// How far next to a view with a gesture a finger still means it.
    static let fingerReach: CGFloat = 15
}
