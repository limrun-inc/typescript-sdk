public struct ScrollViewProxy {
    public func scrollTo<I: Hashable>(_ id: I, anchor: UnitPoint? = nil) {
        let anim = _currentAnimation != nil
        MainActor.assumeIsolated {
            let go = {
                guard let e = Session.shared.scrollTargets[AnyHashable(id)],
                    let layer = Session.shared.layers.layer(e + 31), let view = Components.ScrollView.around(layer)
                else { return }
                view.reveal(layer, anchor: anchor.map { view.scrollsDown ? $0.y : $0.x }, isAnimated: anim)
            }
            // The target may only exist after the change that triggered this scroll is drawn.
            if _dirty {
                Task { @MainActor in
                    try? await Task.sleep(for: .milliseconds(20))
                    go()
                }
            } else {
                go()
            }
        }
    }
}

public struct ScrollViewReader<Content: View>: _Primitive {
    let c: (ScrollViewProxy) -> Content
    public init(@ViewBuilder content: @escaping (ScrollViewProxy) -> Content) { c = content }
    public func _build(_ x: _BuildContext) -> [LayoutElement] { x.build(c(ScrollViewProxy())) }
}
