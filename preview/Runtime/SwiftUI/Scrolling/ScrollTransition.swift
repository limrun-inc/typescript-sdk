import Layers

extension View {
    /// The more of the view is outside of the scroll view, the more it looks as `f` says for that side.
    public func scrollTransition(
        _ configuration: ScrollTransitionConfiguration = .interactive, axis: Axis? = nil,
        transition f: @escaping (EmptyVisualEffect, ScrollTransitionPhase) -> some VisualEffect
    ) -> some View {
        placed { element, proxy in
            @MainActor func look(_ phase: ScrollTransitionPhase) -> LayerProperties {
                f(EmptyVisualEffect(), phase)._changes.look(element)
            }
            guard let scroller = proxy.scroller else { return look(.identity) }
            let place = proxy.frame(in: .scrollView)
            let down = (axis ?? scroller.axis) == .vertical
            let (start, end) = down ? (place.minY, place.maxY) : (place.minX, place.maxX)
            let room = down ? scroller.size.height : scroller.size.width
            guard end > start else { return look(.identity) }
            let before = min(1, max(0, -start / (end - start)))
            let after = min(1, max(0, (end - room) / (end - start)))
            if before > 0 { return look(.identity).blended(to: look(.topLeading), Double(before)) }
            return after > 0 ? look(.identity).blended(to: look(.bottomTrailing), Double(after)) : look(.identity)
        }
    }
}
public struct ScrollTransitionConfiguration: Sendable {
    public static let interactive = Self(), animated = Self(), identity = Self()
    public static func animated(_ animation: Animation = .default) -> Self { .animated }
    public static func interactive(timingCurve: Animation = .easeInOut) -> Self { .interactive }
}
