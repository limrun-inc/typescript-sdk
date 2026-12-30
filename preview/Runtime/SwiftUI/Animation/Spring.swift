import Foundation

public struct Spring: Hashable, Sendable {
    public var duration, bounce: Double
    public init(duration: Double = 0.5, bounce: Double = 0) {
        self.duration = duration
        self.bounce = bounce
    }
    public init(response: Double, dampingRatio: Double) {
        duration = response
        bounce = dampingRatio > 1 ? 1 / dampingRatio - 1 : 1 - dampingRatio
    }
    public init(mass: Double = 1, stiffness: Double, damping: Double, allowOverDamping: Bool = false) {
        let frequency = (stiffness / mass).squareRoot()
        let ratio = damping / (2 * (stiffness * mass).squareRoot())
        self.init(response: 2 * .pi / frequency, dampingRatio: allowOverDamping ? ratio : min(1, ratio))
    }
    public static let smooth = Spring(), snappy = Spring(bounce: 0.15), bouncy = Spring(bounce: 0.3)
    public static func smooth(duration: Double = 0.5, extraBounce: Double = 0) -> Spring {
        Spring(duration: duration, bounce: extraBounce)
    }
    public static func snappy(duration: Double = 0.5, extraBounce: Double = 0) -> Spring {
        Spring(duration: duration, bounce: 0.15 + extraBounce)
    }
    public static func bouncy(duration: Double = 0.5, extraBounce: Double = 0) -> Spring {
        Spring(duration: duration, bounce: 0.3 + extraBounce)
    }

    public var response: Double { duration }
    public var dampingRatio: Double { bounce < 0 ? 1 / (1 + bounce) : 1 - bounce }
    public var mass: Double { 1 }
    public var stiffness: Double { frequency * frequency }
    public var damping: Double { 2 * dampingRatio * frequency }
    private var frequency: Double { 2 * .pi / max(0.001, duration) }

    /// How much is left of the way and of the speed at the start, and what each adds to the speed.
    func shares(at t: Double) -> (away: Double, speed: Double, awaySpeed: Double, speedSpeed: Double) {
        let (w, ratio) = (frequency, max(0, dampingRatio))
        let fade = exp(-ratio * w * t)
        if abs(ratio - 1) < 1e-6 { return ((1 + w * t) * fade, t * fade, -w * w * t * fade, (1 - w * t) * fade) }
        let swing = w * abs(1 - ratio * ratio).squareRoot()
        let (c, s) = ratio < 1 ? (cos(swing * t), sin(swing * t)) : (cosh(swing * t), sinh(swing * t))
        let pull = ratio * w / swing
        return (fade * (c + pull * s), fade * s / swing, -fade * w * w / swing * s, fade * (c - pull * s))
    }
    /// The time after which less than `rest` is left.
    func settlingDuration(over way: Double, _ rest: Double) -> Double {
        guard way > 0 else { return 0 }
        let pull = dampingRatio * frequency
        if dampingRatio < 1 - 1e-6 {
            return pull > 0 ? max(0, log(way * (1 + pull) / rest) / pull) : .infinity
        }
        var time = 0.1
        while way * shares(at: time).away >= rest, time < 1000 { time += 0.1 }
        return time
    }
    public var settlingDuration: Double { settlingDuration(over: 1, 1e-3) }

    public func value<V: VectorArithmetic>(target: V, initialVelocity: V = .zero, time: Double) -> V {
        let share = shares(at: time)
        var (away, begin) = (target, initialVelocity)
        away.scale(by: 1 - share.away)
        begin.scale(by: share.speed)
        return away + begin
    }
    public func velocity<V: VectorArithmetic>(target: V, initialVelocity: V = .zero, time: Double) -> V {
        let share = shares(at: time)
        var (away, begin) = (target, initialVelocity)
        away.scale(by: -share.awaySpeed)
        begin.scale(by: share.speedSpeed)
        return away + begin
    }
    public func update<V: VectorArithmetic>(value: inout V, velocity: inout V, target: V, deltaTime: Double) {
        let share = shares(at: deltaTime)
        var (away, moving) = (value - target, velocity)
        var (awaySpeed, movingSpeed) = (away, velocity)
        away.scale(by: share.away)
        moving.scale(by: share.speed)
        awaySpeed.scale(by: share.awaySpeed)
        movingSpeed.scale(by: share.speedSpeed)
        (value, velocity) = (target + away + moving, awaySpeed + movingSpeed)
    }
}
