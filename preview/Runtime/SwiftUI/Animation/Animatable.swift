import Layers

public protocol VectorArithmetic: AdditiveArithmetic {
    mutating func scale(by r: Double)
    var magnitudeSquared: Double { get }
}

extension Double: VectorArithmetic {
    public mutating func scale(by r: Double) { self *= r }
    public var magnitudeSquared: Double { self * self }
}

extension CGFloat: VectorArithmetic {
    public mutating func scale(by r: Double) { self *= CGFloat(r) }
    public var magnitudeSquared: Double { Double(self * self) }
}

extension Float: VectorArithmetic {
    public mutating func scale(by r: Double) { self *= Float(r) }
    public var magnitudeSquared: Double { Double(self * self) }
}

public struct EmptyAnimatableData: VectorArithmetic {
    public init() {}
    public static var zero: Self { .init() }
    public static func + (a: Self, b: Self) -> Self { a }
    public static func - (a: Self, b: Self) -> Self { a }
    public mutating func scale(by r: Double) {}
    public var magnitudeSquared: Double { 0 }
}

public struct AnimatablePair<A: VectorArithmetic, B: VectorArithmetic>: VectorArithmetic {
    public var first: A, second: B
    public init(_ a: A, _ b: B) {
        first = a
        second = b
    }
    public static var zero: Self { .init(.zero, .zero) }
    public static func + (a: Self, b: Self) -> Self { .init(a.first + b.first, a.second + b.second) }
    public static func - (a: Self, b: Self) -> Self { .init(a.first - b.first, a.second - b.second) }
    public mutating func scale(by r: Double) {
        first.scale(by: r)
        second.scale(by: r)
    }
    public var magnitudeSquared: Double { first.magnitudeSquared + second.magnitudeSquared }
}

public protocol Animatable {
    associatedtype AnimatableData: VectorArithmetic = EmptyAnimatableData
    var animatableData: AnimatableData { get set }
}

public protocol AnimatableModifier: Animatable, ViewModifier {}

extension Animatable where AnimatableData == EmptyAnimatableData {
    public var animatableData: EmptyAnimatableData {
        get { .init() }
        set {}
    }
}

extension VectorArithmetic where Self: Animatable, AnimatableData == Self {
    public var animatableData: Self {
        get { self }
        set { self = newValue }
    }
}
extension Double: Animatable { public typealias AnimatableData = Double }
extension CGFloat: Animatable { public typealias AnimatableData = CGFloat }
extension Float: Animatable { public typealias AnimatableData = Float }

extension CGPoint: Animatable {
    public var animatableData: AnimatablePair<CGFloat, CGFloat> {
        get { AnimatablePair(x, y) }
        set { (x, y) = (newValue.first, newValue.second) }
    }
}
extension CGSize: Animatable {
    public var animatableData: AnimatablePair<CGFloat, CGFloat> {
        get { AnimatablePair(width, height) }
        set { (width, height) = (newValue.first, newValue.second) }
    }
}
extension CGRect: Animatable {
    public var animatableData: AnimatablePair<CGPoint.AnimatableData, CGSize.AnimatableData> {
        get { AnimatablePair(origin.animatableData, size.animatableData) }
        set { (origin.animatableData, size.animatableData) = (newValue.first, newValue.second) }
    }
}
extension UnitPoint: Animatable {
    public var animatableData: AnimatablePair<CGFloat, CGFloat> {
        get { AnimatablePair(x, y) }
        set { (x, y) = (newValue.first, newValue.second) }
    }
}
extension Angle: Animatable {
    public var animatableData: Double {
        get { radians }
        set { self = .radians(newValue) }
    }
}
extension EdgeInsets: Animatable {
    public var animatableData: AnimatablePair<CGPoint.AnimatableData, CGPoint.AnimatableData> {
        get { AnimatablePair(AnimatablePair(top, leading), AnimatablePair(bottom, trailing)) }
        set {
            (top, leading) = (newValue.first.first, newValue.first.second)
            (bottom, trailing) = (newValue.second.first, newValue.second.second)
        }
    }
}

/// Where the animation of one `animatableData` is.
@MainActor private final class Steps<Data: VectorArithmetic> {
    var from: Data, to: Data, start = 0.0, timing: Timing?
    init(_ data: Data) { (from, to) = (data, data) }
    var shown: Data {
        guard let timing else { return to }
        var way = to - from
        way.scale(by: timing.progress(at: LayerClock.now - start))
        return from + way
    }
}

extension _BuildContext {
    /// The value as it is at this moment of an animation. Until the end, every frame builds the views again.
    func animated<A: Animatable>(_ value: A, slot index: Int = 0) -> A {
        if A.AnimatableData.self == EmptyAnimatableData.self { return value }
        let new = value.animatableData
        let steps = slot(900 + index, Steps(new)).v
        if steps.to != new {
            (steps.from, steps.to) = (steps.shown, new)
            (steps.start, steps.timing) = (LayerClock.now, env.f.animation?.timing)
        }
        guard let timing = steps.timing else { return value }
        var value = value
        value.animatableData = steps.shown
        if LayerClock.now - steps.start >= timing.total {
            steps.timing = nil
        } else {
            FrameClock.animate(isEndless: timing.total == .infinity)
        }
        return value
    }
}

extension View where Self: Animatable {
    public func _build(_ ctx: _BuildContext) -> [LayoutElement] {
        let shown = ctx.animated(self)
        connect(shown, ctx)
        return ctx.build(shown.body)
    }
}

extension ViewModifier where Self: Animatable {
    public func _build<V: View>(_ content: V, _ ctx: _BuildContext) -> [LayoutElement] {
        ctx.build(ctx.animated(self).body(content: .init(f: { $0.build(content) })))
    }
}
