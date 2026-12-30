/// Two gestures at once.
public struct SimultaneousGesture<First: Gesture, Second: Gesture>: Gesture {
    public typealias Body = Never
    public struct Value { public var first: First.Value?, second: Second.Value? }
    public var first: First, second: Second
    nonisolated public init(_ first: First, _ second: Second) {
        self.first = first
        self.second = second
    }
    public func _specs(_ change: @escaping (Value) -> Void, _ end: @escaping (Value) -> Void) -> _GestureSpecs {
        let now = _kept(Value())
        let both =
            first._specs(
                {
                    now.v.first = $0
                    change(now.v)
                },
                {
                    now.v.first = $0
                    end(now.v)
                }
            ).a
            + second._specs(
                {
                    now.v.second = $0
                    change(now.v)
                },
                {
                    now.v.second = $0
                    end(now.v)
                }
            ).a
        for spec in both { spec.afterwards { now.v = Value() } }
        return _GestureSpecs(a: both)
    }
}

/// Either gesture. While the first one is under way, the second one does nothing.
public struct ExclusiveGesture<First: Gesture, Second: Gesture>: Gesture {
    public typealias Body = Never
    public enum Value { case first(First.Value), second(Second.Value) }
    public var first: First, second: Second
    nonisolated public init(_ first: First, _ second: Second) {
        self.first = first
        self.second = second
    }
    public func _specs(_ change: @escaping (Value) -> Void, _ end: @escaping (Value) -> Void) -> _GestureSpecs {
        let isFirst = _kept(false)
        let one = first._specs(
            {
                isFirst.v = true
                change(.first($0))
            }, { end(.first($0)) }
        ).a
        let other = second._specs({ if !isFirst.v { change(.second($0)) } }, { if !isFirst.v { end(.second($0)) } }).a
        for spec in one + other { spec.afterwards { isFirst.v = false } }
        return _GestureSpecs(a: one + other)
    }
}

/// One gesture after the other, without lifting the finger in between.
public struct SequenceGesture<First: Gesture, Second: Gesture>: Gesture {
    public typealias Body = Never
    public enum Value { case first(First.Value), second(First.Value, Second.Value?) }
    public var first: First, second: Second
    nonisolated public init(_ first: First, _ second: Second) {
        self.first = first
        self.second = second
    }
    public func _specs(_ change: @escaping (Value) -> Void, _ end: @escaping (Value) -> Void) -> _GestureSpecs {
        /// What the first gesture ended with, once it has.
        let done = _kept(First.Value?.none)
        let one = first._specs(
            { if done.v == nil { change(.first($0)) } },
            {
                done.v = $0
                change(.second($0, nil))
            }
        ).a
        let next = second._specs(
            { value in done.v.map { change(.second($0, value)) } }, { value in done.v.map { end(.second($0, value)) } }
        ).a
        for spec in next {
            let wasReady = spec.isReady
            spec.isReady = { done.v != nil && wasReady() }
        }
        for spec in one + next { spec.afterwards { done.v = nil } }
        return _GestureSpecs(a: one + next)
    }
}

extension SimultaneousGesture.Value: Equatable where First.Value: Equatable, Second.Value: Equatable {}
extension SimultaneousGesture.Value: Sendable where First.Value: Sendable, Second.Value: Sendable {}
extension ExclusiveGesture.Value: Equatable where First.Value: Equatable, Second.Value: Equatable {}
extension ExclusiveGesture.Value: Sendable where First.Value: Sendable, Second.Value: Sendable {}
extension SequenceGesture.Value: Equatable where First.Value: Equatable, Second.Value: Equatable {}
extension SequenceGesture.Value: Sendable where First.Value: Sendable, Second.Value: Sendable {}
