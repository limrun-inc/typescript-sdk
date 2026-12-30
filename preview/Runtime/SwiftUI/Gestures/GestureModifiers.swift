extension View {
    func gestures(
        _ rank: Responder.Rank = .normal, _ make: @escaping (_BuildContext) -> [GestureSpec]
    ) -> some View {
        wrap { c, e in
            let x = EffectElement(c, e)
            let specs = c.env.isEnabled ? make(c) : []
            if !specs.isEmpty {
                x.onLayout = { _ in specs.forEach { $0.findSpace() } }
                x.setup = { d, _ in
                    d.recognizers = specs.map(\.recognizer)
                    d.reach = .fingerReach
                    d.rank = rank
                }
            }
            return x
        }
    }

    public func gesture<G: Gesture>(_ g: G, including mask: GestureMask = .all) -> some View {
        attached(g, mask, .normal)
    }
    public func gesture<G: Gesture>(_ g: G, isEnabled: Bool) -> some View {
        attached(g, isEnabled ? .all : .subviews, .normal)
    }

    public func simultaneousGesture<G: Gesture>(_ g: G, including mask: GestureMask = .all) -> some View {
        attached(g, mask, .along)
    }
    public func simultaneousGesture<G: Gesture>(_ g: G, isEnabled: Bool) -> some View {
        attached(g, isEnabled ? .all : .subviews, .along)
    }

    public func highPriorityGesture<G: Gesture>(_ g: G, including mask: GestureMask = .all) -> some View {
        attached(g, mask, .first)
    }
    public func highPriorityGesture<G: Gesture>(_ g: G, isEnabled: Bool) -> some View {
        attached(g, isEnabled ? .all : .subviews, .first)
    }

    private func attached<G: Gesture>(_ g: G, _ mask: GestureMask, _ rank: Responder.Rank) -> some View {
        gestures(rank) { c in mask.contains(.gesture) ? _gestures(g, c) : [] }
    }

    public func onTapGesture(count: Int = 1, perform f: @escaping () -> Void) -> some View {
        gesture(TapGesture(count: count).onEnded { f() })
    }

    public func onTapGesture(
        count: Int = 1, coordinateSpace: CoordinateSpace = .local, perform f: @escaping (CGPoint) -> Void
    ) -> some View {
        gesture(SpatialTapGesture(count: count, coordinateSpace: coordinateSpace).onEnded { f($0.location) })
    }

    @_disfavoredOverload public func onTapGesture(
        count: Int = 1, coordinateSpace: some CoordinateSpaceProtocol, perform f: @escaping (CGPoint) -> Void
    ) -> some View { onTapGesture(count: count, coordinateSpace: coordinateSpace.coordinateSpace, perform: f) }

    /// The older order of the same.
    /// What buttons are made of. Some packages use it directly.
    public func _onButtonGesture(pressing: ((Bool) -> Void)? = nil, perform action: @escaping () -> Void) -> some View {
        onTapGesture(perform: action).onLongPressGesture(
            minimumDuration: .infinity, maximumDistance: .infinity, perform: {}, onPressingChanged: pressing)
    }

    public func onLongPressGesture(
        minimumDuration: Double = 0.5, maximumDistance: CGFloat = 10, pressing: ((Bool) -> Void)? = nil,
        perform f: @escaping () -> Void
    ) -> some View {
        onLongPressGesture(
            minimumDuration: minimumDuration, maximumDistance: maximumDistance, perform: f, onPressingChanged: pressing)
    }

    public func onLongPressGesture(
        minimumDuration: Double = 0.5, maximumDistance: CGFloat = 10, perform f: @escaping () -> Void,
        onPressingChanged p: ((Bool) -> Void)?
    ) -> some View {
        gestures { _ in
            let s = GestureSpec(.long(minimumDuration, maximumDistance), { _ in p?(true) }, { _ in f() })
            s.reset = { p?(false) }
            return [s]
        }
    }
}
