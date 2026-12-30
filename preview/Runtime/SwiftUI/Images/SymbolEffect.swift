import Layers

// Specified in Specs/Images/SymbolEffects.md.

public struct SymbolEffectOptions: Sendable {
    /// Rounds, or nil for what the effect does by itself.
    var speed = 1.0, count: Double?, pause = 0.0
    public init() {}
    public static let `default` = Self(), repeating = Self().repeating, nonRepeating = Self().nonRepeating
    public static func speed(_ s: Double) -> Self { Self().speed(s) }
    public static func `repeat`(_ n: Int?) -> Self { Self().repeat(n) }
    public static func `repeat`(_ behavior: RepeatBehavior) -> Self { Self().repeat(behavior) }

    public func speed(_ s: Double) -> Self { with { $0.speed = s } }
    public func `repeat`(_ n: Int?) -> Self { with { $0.count = n.map(Double.init) ?? .infinity } }
    public func `repeat`(_ behavior: RepeatBehavior) -> Self {
        with { ($0.count, $0.pause) = (behavior.count, behavior.pause) }
    }
    public var repeating: Self { with { $0.count = .infinity } }
    public var nonRepeating: Self { with { $0.count = 1 } }
    private func with(_ change: (inout Self) -> Void) -> Self {
        var new = self
        change(&new)
        return new
    }

    public struct RepeatBehavior: Sendable {
        let count: Double, pause: Double
        public static let continuous = Self(count: .infinity, pause: 0)
        public static let periodic = periodic()
        public static func periodic(_ count: Int? = nil, delay: Double? = nil) -> Self {
            Self(count: count.map(Double.init) ?? .infinity, pause: delay ?? 0)
        }
    }
}

public struct _SymbolEffect: Sendable {
    enum Kind: Sendable { case bounce, pulse, breathe, wiggle, rotate, scale, hide, replace, none }
    var kind = Kind.none, isDown = false, isBackwards = false, isPlain = false
    public var up: Self { self }
    public var down: Self { with { $0.isDown = true } }
    public var clockwise: Self { self }
    public var counterClockwise: Self { with { $0.isBackwards = true } }
    public var left: Self { with { $0.isBackwards = true } }
    public var right: Self { self }
    public var plain: Self { with { $0.isPlain = true } }
    public var pulse: Self { self }
    // The stand-ins for symbols have a single layer.
    public var iterative: Self { self }
    public var cumulative: Self { self }
    public var reversing: Self { self }
    public var nonReversing: Self { self }
    public var byLayer: Self { self }
    public var individually: Self { self }
    public var wholeSymbol: Self { self }
    private func with(_ change: (inout Self) -> Void) -> Self {
        var new = self
        change(&new)
        return new
    }

    public static let bounce = Self(kind: .bounce), pulse = Self(kind: .pulse), scale = Self(kind: .scale),
        appear = Self(kind: .hide), disappear = Self(kind: .hide), wiggle = Self(kind: .wiggle),
        rotate = Self(kind: .rotate), breathe = Self(kind: .breathe), replace = Self(kind: .replace),
        automatic = Self(kind: .replace)
    public static var variableColor: Self {
        Host.warn("symbolEffect(.variableColor) shows nothing: the stand-ins for symbols have a single layer")
        return Self()
    }

    /// Goes to another look and stays there, instead of playing rounds.
    fileprivate var stays: Bool { kind == .scale || kind == .hide }
    /// Seconds from the beginning of a round to the next.
    fileprivate var round: Double {
        switch kind {
        case .bounce: 0.63
        case .pulse: 2
        case .breathe: 3
        case .wiggle: 0.8
        case .rotate: 1.8
        case .scale: 0.16
        case .hide: 0.1
        case .replace, .none: 0
        }
    }
    private static func keys(_ all: [(Double, Double)]) -> KeyframeTimeline<Double> {
        KeyframeTimeline(initialValue: 0.0) { for (value, time) in all { CubicKeyframe(value, duration: time) } }
    }
    private static let bounceUp = keys([(0.25, 0.14), (-0.095, 0.23), (0, 0.26)]),
        bounceDown = keys([(-0.25, 0.14), (0.11, 0.23), (0, 0.26)]),
        shake = keys([(0.055, 0.07), (-0.039, 0.18), (0.028, 0.16), (-0.028, 0.19), (0, 0.2)]),
        turn = Timing(.bezier(0.15, 0.3, 0.35, 1), duration: 1.8)

    /// `time` is in seconds since the round began, or the share of the way for what stays.
    fileprivate func look(at time: Double) -> SymbolLook {
        var look = SymbolLook()
        /// 0 at both ends of the wave and 1 in the middle.
        func wave(_ length: Double) -> Double { time < length ? (1 - cos(2 * .pi * time / length)) / 2 : 0 }
        switch kind {
        case .bounce: look.scale = 1 + (isDown ? Self.bounceDown : Self.bounceUp).value(time: time)
        case .pulse: look.opacity = 1 - 0.69 * wave(1.85)
        case .breathe:
            look.opacity = isPlain ? 1 : 1 - 0.69 * wave(2.8)
            look.scale = 1 + 0.2 * wave(2.8)
        case .wiggle: look.shift = Self.shake.value(time: time) * (isBackwards ? -1 : 1)
        case .rotate: look.angle = 2 * .pi * Self.turn.progress(at: time) * (isBackwards ? -1 : 1)
        case .scale: look.scale = isDown ? 1 - time / 2 : 1 + time / 4
        case .hide: (look.opacity, look.scale) = (1 - time, 1 - time / 4)
        case .replace, .none: break
        }
        return look
    }
}

extension ContentTransition {
    public static func symbolEffect(_ e: _SymbolEffect, options: SymbolEffectOptions = .init()) -> Self {
        .symbolEffect
    }
}

extension View {
    /// Plays once whenever the value changes.
    public func symbolEffect<V: Equatable>(_ effect: _SymbolEffect, options: SymbolEffectOptions = .init(), value: V)
        -> some View
    { _SymbolEffectView(content: self, effect: effect, options: options, trigger: Trigger(value), isActive: false) }

    public func symbolEffect(_ effect: _SymbolEffect, options: SymbolEffectOptions = .init(), isActive: Bool = true)
        -> some View
    { _SymbolEffectView(content: self, effect: effect, options: options, trigger: nil, isActive: isActive) }

    public func symbolEffectsRemoved(_ isEnabled: Bool = true) -> some View {
        env { if isEnabled { $0.f.symbolLook = nil } }
    }
}

/// Tells the symbols in a view how the effect makes them look in this frame.
private struct _SymbolEffectView<Content: View>: _Primitive {
    let content: Content, effect: _SymbolEffect, options: SymbolEffectOptions, trigger: Trigger?, isActive: Bool

    private final class Run {
        var trigger: Trigger?, start: Double?, isActive: Bool, way: Double
        init(_ trigger: Trigger?, _ isActive: Bool) {
            (self.trigger, self.isActive, way) = (trigger, isActive, isActive ? 1 : 0)
        }
    }

    func _build(_ c: _BuildContext) -> [LayoutElement] {
        let isNew = c.node.slots[0] == nil
        let run = c.slot(0, Run(trigger, isActive)).v
        let now = LayerClock.now
        if trigger != run.trigger || isActive != run.isActive || (isNew && isActive && !effect.stays) {
            // An effect that is turned off ends its round.
            if trigger != run.trigger || isActive || effect.stays { run.start = now }
            (run.trigger, run.isActive) = (trigger, isActive)
        }
        let look = effect.stays ? stay(run, now) : play(run, now)
        return c.build(content.env { if let look { $0.f.symbolLook = $0.f.symbolLook?.with(look) ?? look } })
    }
    private func stay(_ run: Run, _ now: Double) -> SymbolLook? {
        let goal = isActive ? 1.0 : 0.0
        if let start = run.start {
            let share = min(1, (now - start) * options.speed / effect.round)
            if share < 1 {
                FrameClock.animate(isEndless: false)
                return effect.look(at: UnitCurve.easeInOut.value(at: isActive ? share : 1 - share))
            }
            run.start = nil
        }
        return goal == 0 ? nil : effect.look(at: goal)
    }
    private func play(_ run: Run, _ now: Double) -> SymbolLook? {
        guard let start = run.start else { return nil }
        let length = effect.round + options.pause * options.speed
        guard length > 0 else { return nil }
        let time = (now - start) * options.speed
        let count = options.count ?? (trigger == nil ? .infinity : 1)
        let round = (time / length).rounded(.down)
        if round >= count || (trigger == nil && !isActive && round >= 1) {
            run.start = nil
            return nil
        }
        // Counting from the last round lets the effect stop where a round ends.
        if trigger == nil, count == .infinity { run.start = start + round * length / options.speed }
        FrameClock.animate(isEndless: count == .infinity)
        return effect.look(at: time - round * length)
    }
}
