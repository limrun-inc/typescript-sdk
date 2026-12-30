/// One gesture that fingers can make, and what it calls.
@MainActor final class GestureSpec {
    enum K { case tap(Int), long(Double, CGFloat), drag(CGFloat), magnify(CGFloat), rotate(Double) }
    /// What the fingers have done so far, with places in the space that the app asked for.
    struct Touch {
        var start = CGPoint.zero, location = CGPoint.zero, velocity = CGSize.zero
        var scale: CGFloat = 1, scaleSpeed: CGFloat = 0, angle = Angle.zero, angleSpeed = Angle.zero
        /// Where the middle of two fingers began, in shares of the view's size.
        var anchor = UnitPoint.center
    }
    let k: K
    var changed: (Touch) -> Void
    var ended: (Touch) -> Void
    var reset: () -> Void = {}
    /// Whether it may begin, for one that follows another.
    var isReady: () -> Bool = { true }
    var space = CoordinateSpace.local
    /// Where a named space begins on the screen.
    var origin = CGPoint.zero
    init(
        _ k: K, in space: CoordinateSpace = .local, _ c: @escaping (Touch) -> Void, _ e: @escaping (Touch) -> Void
    ) {
        self.k = k
        self.space = space
        changed = c
        ended = e
    }
    /// Does something more when it is over.
    func afterwards(_ more: @escaping () -> Void) {
        let old = reset
        reset = {
            old()
            more()
        }
    }
}

@MainActor @preconcurrency public protocol Gesture {
    associatedtype Value = Body.Value
    associatedtype Body: Gesture
    var body: Body { get }
    func _specs(_ change: @escaping (Value) -> Void, _ end: @escaping (Value) -> Void) -> _GestureSpecs
}

extension Never: Gesture { public typealias Value = Never }

/// Nothing happens without a gesture.
extension Optional: Gesture where Wrapped: Gesture {
    public typealias Body = Never
    public typealias Value = Wrapped.Value
    public func _specs(_ change: @escaping (Value) -> Void, _ end: @escaping (Value) -> Void) -> _GestureSpecs {
        self?._specs(change, end) ?? _GestureSpecs(a: [])
    }
}

extension Gesture where Body == Never { public var body: Never { fatalError("\(Self.self) has no body") } }

/// Where the gestures that are being read are attached, so those of the app's own can keep state there.
@MainActor private var _place: (context: _BuildContext, slot: Int)?

@MainActor func _gestures<G: Gesture>(_ g: G, _ c: _BuildContext) -> [GestureSpec] {
    let old = _place
    _place = (c.child(.at(90), G.self), 0)
    defer { _place = old }
    return g._specs({ _ in }, { _ in }).a
}

/// Something that lasts while a gesture is under way, although gestures are read again for every render.
@MainActor func _kept<T>(_ initial: T) -> Ref<T> {
    guard let place = _place else { return Ref(initial) }
    _place?.slot += 1
    return place.context.child(.at(place.slot), T.self).slot(0, initial)
}

extension Gesture where Body.Value == Value {
    public func _specs(_ change: @escaping (Value) -> Void, _ end: @escaping (Value) -> Void) -> _GestureSpecs {
        if let place = _place {
            _place?.slot += 1
            connect(self, place.context.child(.at(place.slot), Self.self))
        }
        return body._specs(change, end)
    }
}

public struct _GestureSpecs { let a: [GestureSpec] }

public struct _ComposedGesture<Value>: Gesture {
    public typealias Body = Never
    let f: (@escaping (Value) -> Void, @escaping (Value) -> Void) -> _GestureSpecs
    public func _specs(_ c: @escaping (Value) -> Void, _ e: @escaping (Value) -> Void) -> _GestureSpecs { f(c, e) }
}

extension Gesture {
    public func onChanged(_ f: @escaping (Value) -> Void) -> _ComposedGesture<Value> {
        .init { c, e in
            _specs(
                {
                    f($0)
                    c($0)
                }, e)
        }
    }
    public func onEnded(_ f: @escaping (Value) -> Void) -> _ComposedGesture<Value> {
        .init { c, e in
            _specs(
                c,
                {
                    f($0)
                    e($0)
                })
        }
    }
    public func updating<S>(_ s: GestureState<S>, body: @escaping (Value, inout S, inout Transaction) -> Void)
        -> _ComposedGesture<
            Value
        >
    {
        .init { c, e in
            let r = _specs(
                { v in
                    var x = s.s.wrappedValue
                    var t = Transaction()
                    body(v, &x, &t)
                    s.s.wrappedValue = x
                    c(v)
                }, e)
            for g in r.a { g.afterwards { withTransaction(s.whenOver) { s.s.wrappedValue = s.initial } } }
            return r
        }
    }
    public func simultaneously<G: Gesture>(with g: G) -> SimultaneousGesture<Self, G> { .init(self, g) }
    public func exclusively<G: Gesture>(before g: G) -> ExclusiveGesture<Self, G> { .init(self, g) }
    public func sequenced<G: Gesture>(before g: G) -> SequenceGesture<Self, G> { .init(self, g) }
    public func map<T>(_ f: @escaping (Value) -> T) -> _ComposedGesture<T> {
        .init { c, e in _specs({ c(f($0)) }, { e(f($0)) }) }
    }
}

public struct GestureMask: OptionSet, Sendable {
    public let rawValue: Int
    public init(rawValue: Int) { self.rawValue = rawValue }
    public static let none = Self([]), gesture = Self(rawValue: 1), subviews = Self(rawValue: 2),
        all = Self(rawValue: 3)
}
