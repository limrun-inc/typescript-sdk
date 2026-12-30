/// Goes from phase to phase, each as soon as the one before has arrived.
public struct PhaseAnimator<Phase: Equatable, Content: View>: View {
    private let phases: [Phase], trigger: Trigger?
    private let content: (Phase) -> Content, animation: (Phase) -> Animation?
    @State private var index = 0
    @State private var isStarted = false

    public init(
        _ phases: some Sequence<Phase>, @ViewBuilder content: @escaping (Phase) -> Content,
        animation: @escaping (Phase) -> Animation? = { _ in .default }
    ) {
        (self.phases, trigger) = (Array(phases), nil)
        (self.content, self.animation) = (content, animation)
    }
    /// Goes through the phases once whenever the trigger changes, and back to the first.
    public init(
        _ phases: some Sequence<Phase>, trigger: some Equatable, @ViewBuilder content: @escaping (Phase) -> Content,
        animation: @escaping (Phase) -> Animation? = { _ in .default }
    ) {
        (self.phases, self.trigger) = (Array(phases), Trigger(trigger))
        (self.content, self.animation) = (content, animation)
    }

    public var body: some View {
        if !phases.isEmpty { content(phases[index % phases.count]).task(id: trigger, run) }
    }
    private func run() async {
        if trigger != nil, !isStarted { return isStarted = true }
        guard phases.count > 1 else { return }
        var (next, stillness) = (0, 0)
        while !Task.isCancelled {
            next = (next + 1) % phases.count
            let animation = animation(phases[next])
            withAnimation(animation) { index = next }
            if trigger != nil, next == 0 { return }
            let time = animation?.untilDone ?? 0
            if time == .infinity { return }
            // Phases without an animation take no time. When all are like that, each round takes a frame.
            stillness = time > 0 ? 0 : stillness + 1
            if time > 0 {
                try? await Task.sleep(for: .seconds(time))
            } else if stillness >= phases.count {
                stillness = 0
                await FrameClock.nextFrame()
            }
        }
    }
}
