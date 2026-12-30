import Layers

/// A trigger, whatever its type.
struct Trigger: Equatable {
    private let value: Any, isSame: (Any) -> Bool
    init<T: Equatable>(_ value: T) { (self.value, isSame) = (value, { $0 as? T == value }) }
    static func == (a: Self, b: Self) -> Bool { a.isSame(b.value) }
}

public struct KeyframeAnimator<Value, KeyframePath: Keyframes, Content: View>: _Primitive
where KeyframePath.Value == Value {
    private final class Run {
        var timeline: KeyframeTimeline<Value>?, start = 0.0, shown: Value, trigger: Trigger?
        init(_ value: Value, _ trigger: Trigger?) { (shown, self.trigger) = (value, trigger) }
    }
    private let first: Value, trigger: Trigger?, repeats: Bool
    private let content: (Value) -> Content, keyframes: (Value) -> KeyframePath

    public init(
        initialValue: Value, repeating: Bool = true, @ViewBuilder content: @escaping (Value) -> Content,
        @KeyframesBuilder<Value> keyframes: @escaping (Value) -> KeyframePath
    ) {
        (first, trigger, repeats) = (initialValue, nil, repeating)
        (self.content, self.keyframes) = (content, keyframes)
    }
    public init(
        initialValue: Value, trigger: some Equatable, @ViewBuilder content: @escaping (Value) -> Content,
        @KeyframesBuilder<Value> keyframes: @escaping (Value) -> KeyframePath
    ) {
        (first, self.trigger, repeats) = (initialValue, Trigger(trigger), false)
        (self.content, self.keyframes) = (content, keyframes)
    }

    public func _build(_ c: _BuildContext) -> [LayoutElement] {
        let run = c.slot(0, Run(first, trigger)).v
        let now = LayerClock.now
        func start(from value: Value) {
            (run.timeline, run.start) = (KeyframeTimeline(from: value, keyframes(value)), now)
        }
        if repeats, run.timeline == nil { start(from: first) }
        if trigger != run.trigger {
            run.trigger = trigger
            // What is still moving goes on from where it is.
            start(from: run.timeline == nil ? first : run.shown)
        }
        if let timeline = run.timeline {
            var time = now - run.start
            if repeats, timeline.duration > 0 { time = time.truncatingRemainder(dividingBy: timeline.duration) }
            run.shown = timeline.value(time: time)
            if repeats || time < timeline.duration {
                FrameClock.animate(isEndless: repeats)
            } else {
                run.timeline = nil
            }
        }
        return c.build(content(run.shown))
    }
}

/// The view that a modifier hands to a closure.
public struct PlaceholderContentView<Value: View>: _Primitive {
    let view: Value
    var change: (inout EnvironmentValues) -> Void = { _ in }
    public func _build(_ ctx: _BuildContext) -> [LayoutElement] { ctx.build(view, env: change) }
}

extension View {
    public func keyframeAnimator<Value>(
        initialValue: Value, repeating: Bool = true,
        @ViewBuilder content: @escaping (PlaceholderContentView<Self>, Value) -> some View,
        @KeyframesBuilder<Value> keyframes: @escaping (Value) -> some Keyframes<Value>
    ) -> some View {
        let me = PlaceholderContentView(view: self)
        return KeyframeAnimator(
            initialValue: initialValue, repeating: repeating, content: { content(me, $0) }, keyframes: keyframes)
    }
    public func keyframeAnimator<Value>(
        initialValue: Value, trigger: some Equatable,
        @ViewBuilder content: @escaping (PlaceholderContentView<Self>, Value) -> some View,
        @KeyframesBuilder<Value> keyframes: @escaping (Value) -> some Keyframes<Value>
    ) -> some View {
        let me = PlaceholderContentView(view: self)
        return KeyframeAnimator(
            initialValue: initialValue, trigger: trigger, content: { content(me, $0) }, keyframes: keyframes)
    }

    public func phaseAnimator<Phase: Equatable>(
        _ phases: some Sequence<Phase>,
        @ViewBuilder content: @escaping (PlaceholderContentView<Self>, Phase) -> some View,
        animation: @escaping (Phase) -> Animation? = { _ in .default }
    ) -> some View {
        let me = PlaceholderContentView(view: self)
        return PhaseAnimator(phases, content: { content(me, $0) }, animation: animation)
    }
    public func phaseAnimator<Phase: Equatable>(
        _ phases: some Sequence<Phase>, trigger: some Equatable,
        @ViewBuilder content: @escaping (PlaceholderContentView<Self>, Phase) -> some View,
        animation: @escaping (Phase) -> Animation? = { _ in .default }
    ) -> some View {
        let me = PlaceholderContentView(view: self)
        return PhaseAnimator(phases, trigger: trigger, content: { content(me, $0) }, animation: animation)
    }
}
