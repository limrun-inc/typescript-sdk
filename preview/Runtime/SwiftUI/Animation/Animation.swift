public struct Animation: Equatable, Sendable {
    var timing: Timing
    init(_ t: Timing) { timing = t }
    static func spring(_ d: Double, _ bounce: Double) -> Animation { Animation(.spring(d, bounce: bounce)) }
    /// Seconds until it counts as done: a spring still settles a little after its duration.
    var untilDone: Double {
        var once = timing.duration
        if case .spring(let duration, _) = timing.curve { once = duration }
        return timing.delay + once * timing.repeats / timing.speed
    }
    public static let `default` = spring(0.5, 0), spring = spring(0.5, 0), smooth = spring(0.5, 0),
        snappy = spring(0.5, 0.15), bouncy = spring(0.5, 0.3), interactiveSpring = spring(0.15, 0.14)
    public static let linear = linear(duration: 0.35), easeIn = easeIn(duration: 0.35),
        easeOut = easeOut(duration: 0.35), easeInOut = easeInOut(duration: 0.35)
    public static func linear(duration d: Double) -> Self { .init(.linear(d)) }
    public static func easeIn(duration d: Double) -> Self { .init(Timing(.bezier(0.42, 0, 1, 1), duration: d)) }
    public static func easeOut(duration d: Double) -> Self { .init(.easeOut(d)) }
    public static func easeInOut(duration d: Double) -> Self { .init(.easeInOut(d)) }
    public static func timingCurve(_ a: Double, _ b: Double, _ c: Double, _ e: Double, duration d: Double = 0.35)
        -> Self
    { .init(Timing(.bezier(a, b, c, e), duration: d)) }
    // `.spring()` without anything means the one below.
    @_disfavoredOverload public static func spring(
        response: Double = 0.5, dampingFraction: Double = 0.825, blendDuration: Double = 0
    )
        -> Self
    { spring(response, 1 - dampingFraction) }
    public static func spring(duration: Double = 0.5, bounce: Double = 0, blendDuration: Double = 0) -> Self {
        spring(duration, bounce)
    }
    public static func spring(_ s: Spring, blendDuration: Double = 0) -> Self { spring(s.duration, s.bounce) }
    public static func interactiveSpring(
        response: Double = 0.15, dampingFraction: Double = 0.86, blendDuration: Double = 0.25
    ) -> Self { spring(response, 1 - dampingFraction) }
    public static func interactiveSpring(
        duration: Double, extraBounce: Double = 0, blendDuration: Double = 0.25
    ) -> Self { spring(duration, 0.14 + extraBounce) }
    public static func interpolatingSpring(
        mass: Double = 1, stiffness: Double, damping: Double, initialVelocity: Double = 0
    ) -> Self {
        let w = (stiffness / mass).squareRoot()
        return spring(2 * .pi / w, 1 - damping / (2 * (stiffness * mass).squareRoot()))
    }
    public static func smooth(duration: Double = 0.5, extraBounce: Double = 0) -> Self { spring(duration, extraBounce) }
    public static func snappy(duration: Double = 0.5, extraBounce: Double = 0) -> Self {
        spring(duration, 0.15 + extraBounce)
    }
    public static func bouncy(duration: Double = 0.5, extraBounce: Double = 0) -> Self {
        spring(duration, 0.3 + extraBounce)
    }
    public func delay(_ d: Double) -> Self {
        var a = self
        a.timing.delay += d
        return a
    }
    public func speed(_ s: Double) -> Self {
        var a = self
        a.timing.speed *= s
        return a
    }
    public func repeatCount(_ n: Int, autoreverses: Bool = true) -> Self {
        var a = self
        a.timing.repeats = Double(n)
        a.timing.reverses = autoreverses
        return a
    }
    public func repeatForever(autoreverses: Bool = true) -> Self {
        var a = self
        a.timing.repeats = .infinity
        a.timing.reverses = autoreverses
        return a
    }
}
