// Keyframes, specified in Specs/Interaction/Keyframes.md.

/// One step of a track.
public struct _Keyframe<Value: Animatable> {
    typealias Data = Value.AnimatableData
    enum Kind { case linear(UnitCurve), cubic(start: Data?, end: Data?), spring(Spring, start: Data?), move }
    let kind: Kind, to: Value, duration: Double?
}

public protocol KeyframeTrackContent<Value> {
    associatedtype Value: Animatable
    var _frames: [_Keyframe<Value>] { get }
}
public struct LinearKeyframe<Value: Animatable>: KeyframeTrackContent {
    public let _frames: [_Keyframe<Value>]
    public init(_ to: Value, duration: Double, timingCurve: UnitCurve = .linear) {
        _frames = [.init(kind: .linear(timingCurve), to: to, duration: duration)]
    }
}
public struct CubicKeyframe<Value: Animatable>: KeyframeTrackContent {
    public let _frames: [_Keyframe<Value>]
    public init(_ to: Value, duration: Double, startVelocity: Value? = nil, endVelocity: Value? = nil) {
        let kind = _Keyframe<Value>.Kind.cubic(start: startVelocity?.animatableData, end: endVelocity?.animatableData)
        _frames = [.init(kind: kind, to: to, duration: duration)]
    }
}
public struct SpringKeyframe<Value: Animatable>: KeyframeTrackContent {
    public let _frames: [_Keyframe<Value>]
    /// Takes as long as the spring needs to come to rest if there is no duration.
    public init(_ to: Value, duration: Double? = nil, spring: Spring = Spring(), startVelocity: Value? = nil) {
        _frames = [.init(kind: .spring(spring, start: startVelocity?.animatableData), to: to, duration: duration)]
    }
}
public struct MoveKeyframe<Value: Animatable>: KeyframeTrackContent {
    public let _frames: [_Keyframe<Value>]
    public init(_ to: Value) { _frames = [.init(kind: .move, to: to, duration: 0)] }
}

public struct _KeyframeList<Value: Animatable>: KeyframeTrackContent { public var _frames: [_Keyframe<Value>] }

@resultBuilder public enum KeyframeTrackContentBuilder<Value: Animatable> {
    public typealias Steps = _KeyframeList<Value>
    public static func buildExpression<K: KeyframeTrackContent>(_ k: K) -> Steps where K.Value == Value {
        Steps(_frames: k._frames)
    }
    public static func buildBlock(_ all: Steps...) -> Steps { buildArray(all) }
    public static func buildArray(_ all: [Steps]) -> Steps { Steps(_frames: all.flatMap(\._frames)) }
    public static func buildEither(first: Steps) -> Steps { first }
    public static func buildEither(second: Steps) -> Steps { second }
    public static func buildOptional(_ list: Steps?) -> Steps { list ?? Steps(_frames: []) }
    public static func buildLimitedAvailability(_ list: Steps) -> Steps { list }
}

// MARK: Tracks

/// Changes a part of the value as time goes by.
public struct _Track<Root> {
    let duration: Double, apply: (inout Root, Double) -> Void
}
public protocol Keyframes<Value> {
    associatedtype Value
    func _tracks(from start: Value) -> [_Track<Value>]
}

public struct KeyframeTrack<Root, Value: Animatable, Content: KeyframeTrackContent<Value>>: Keyframes {
    let path: WritableKeyPath<Root, Value>, content: Content
    public init(@KeyframeTrackContentBuilder<Root> content: () -> Content) where Root == Value {
        (path, self.content) = (\.self, content())
    }
    public init(
        _ keyPath: WritableKeyPath<Root, Value>, @KeyframeTrackContentBuilder<Value> content: () -> Content
    ) { (path, self.content) = (keyPath, content()) }
    public func _tracks(from start: Root) -> [_Track<Root>] {
        let (path, first) = (path, start[keyPath: path])
        let way = Way(from: first.animatableData, content._frames)
        return [
            _Track(duration: way.duration) { root, time in
                var value = first
                value.animatableData = way.value(at: time)
                root[keyPath: path] = value
            }
        ]
    }
}

public struct _KeyframeTracks<Value>: Keyframes {
    let all: [(Value) -> [_Track<Value>]]
    public func _tracks(from start: Value) -> [_Track<Value>] { all.flatMap { $0(start) } }
}

@resultBuilder public enum KeyframesBuilder<Value> {
    public typealias Tracks = _KeyframeTracks<Value>
    public static func buildExpression<K: Keyframes>(_ k: K) -> Tracks where K.Value == Value {
        Tracks(all: [k._tracks(from:)])
    }
    public static func buildBlock(_ all: Tracks...) -> Tracks { buildArray(all) }
    public static func buildArray(_ all: [Tracks]) -> Tracks { Tracks(all: all.flatMap(\.all)) }
    public static func buildEither(first: Tracks) -> Tracks { first }
    public static func buildEither(second: Tracks) -> Tracks { second }
    public static func buildOptional(_ tracks: Tracks?) -> Tracks { tracks ?? Tracks(all: []) }
    public static func buildFinalResult(_ tracks: Tracks) -> Tracks { tracks }
}
/// Keyframes without a track change the whole value.
extension KeyframesBuilder where Value: Animatable {
    public typealias Steps = _KeyframeList<Value>
    public static func buildExpression<K: KeyframeTrackContent>(_ k: K) -> Steps where K.Value == Value {
        Steps(_frames: k._frames)
    }
    public static func buildBlock(_ first: Steps, _ more: Steps...) -> Steps { buildArray([first] + more) }
    public static func buildArray(_ all: [Steps]) -> Steps { Steps(_frames: all.flatMap(\._frames)) }
    public static func buildEither(first: Steps) -> Steps { first }
    public static func buildEither(second: Steps) -> Steps { second }
    public static func buildOptional(_ list: Steps?) -> Steps { list ?? Steps(_frames: []) }
    public static func buildFinalResult(_ list: Steps) -> KeyframeTrack<Value, Value, Steps> {
        KeyframeTrack { list }
    }
}

public struct KeyframeTimeline<Value> {
    private let start: Value, tracks: [_Track<Value>]
    public let duration: Double
    public init<K: Keyframes>(initialValue: Value, @KeyframesBuilder<Value> content: () -> K) where K.Value == Value {
        self.init(from: initialValue, content())
    }
    init<K: Keyframes>(from start: Value, _ keyframes: K) where K.Value == Value {
        self.start = start
        tracks = keyframes._tracks(from: start)
        duration = tracks.map(\.duration).max() ?? 0
    }
    public func value(time: Double) -> Value {
        var value = start
        for track in tracks { track.apply(&value, time) }
        return value
    }
    public func value(progress: Double) -> Value { value(time: progress * duration) }
}

// MARK: Curves

extension VectorArithmetic {
    fileprivate func times(_ factor: Double) -> Self {
        var result = self
        result.scale(by: factor)
        return result
    }
}

/// The values of one track over time.
private struct Way<Data: VectorArithmetic> {
    private struct Part { let start: Double, duration: Double, value: (Double) -> Data }
    private var parts: [Part] = [], first: Data
    private(set) var duration = 0.0

    init<Value: Animatable>(from first: Data, _ frames: [_Keyframe<Value>]) where Value.AnimatableData == Data {
        self.first = first
        var from = first
        // How fast the part before was at its end.
        var speed = Data.zero
        for (index, frame) in frames.enumerated() {
            let (to, next) = (frame.to.animatableData, index + 1 < frames.count ? frames[index + 1] : nil)
            let previous = index > 0 ? frames[index - 1] : nil
            var time = frame.duration ?? 0
            let value: (Double) -> Data
            var end = Data.zero
            switch frame.kind {
            case .move: value = { _ in to }
            case .linear(let curve):
                let start = from
                value = { start + (to - start).times(curve.value(at: time > 0 ? $0 / time : 1)) }
                if curve == .linear, time > 0 { end = (to - from).times(1 / time) }
            case .spring(let spring, let start):
                let (away, begin) = (from - to, start ?? speed)
                time = frame.duration ?? spring.settlingDuration(over: away.magnitudeSquared.squareRoot(), 1e-4)
                value = {
                    let share = spring.shares(at: $0)
                    return to + away.times(share.away) + begin.times(share.speed)
                }
                let share = spring.shares(at: time)
                end = away.times(share.awaySpeed) + begin.times(share.speedSpeed)
            case .cubic(let start, let wantedEnd):
                var begin = start ?? speed
                if start == nil, case .cubic? = previous?.kind, index > 0 {
                    // From the point before last to this one.
                    begin = Self.speed(over: to - frames.point(index - 2, first), (previous?.duration ?? 0) + time)
                }
                end = wantedEnd ?? Self.end(from: from, to: to, time, before: next)
                let (from, end) = (from, end)
                value = {
                    let s = time > 0 ? $0 / time : 1
                    let (a, b) = (s * s * (3 - 2 * s), s * (1 - s))
                    return from + (to - from).times(a) + begin.times(b * (1 - s) * time) - end.times(b * s * time)
                }
            }
            parts.append(Part(start: duration, duration: time, value: value))
            duration += time
            (from, speed) = (value(time), end)
        }
    }
    private static func speed(over way: Data, _ time: Double) -> Data { time > 0 ? way.times(1 / time) : .zero }

    /// How fast a cubic part is at its end, so that it goes smoothly into the next.
    private static func end<Value: Animatable>(
        from: Data, to: Data, _ time: Double, before next: _Keyframe<Value>?
    ) -> Data where Value.AnimatableData == Data {
        guard let next else { return .zero }
        let goal = next.to.animatableData
        switch next.kind {
        case .move: return .zero
        case .linear(let curve): return curve == .linear ? speed(over: goal - to, next.duration ?? 0) : .zero
        case .cubic(let start, _): return start ?? speed(over: goal - from, time + (next.duration ?? 0))
        case .spring(_, let start): return start ?? speed(over: goal - from, 2 * time)
        }
    }

    func value(at time: Double) -> Data {
        guard time > 0, let part = parts.first(where: { time <= $0.start + $0.duration }) ?? parts.last else {
            return first
        }
        return part.value(min(part.duration, time - part.start))
    }
}
extension Array {
    /// Where a track is after a keyframe, or where it begins.
    fileprivate func point<Value: Animatable>(_ index: Int, _ first: Value.AnimatableData) -> Value.AnimatableData
    where Element == _Keyframe<Value> { index < 0 ? first : self[index].to.animatableData }
}
