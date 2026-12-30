public protocol TimelineSchedule { func next(after d: Date) -> Date }

public struct PeriodicTimelineSchedule: TimelineSchedule {
    let f: Date, by: TimeInterval
    public func next(after d: Date) -> Date {
        f.addingTimeInterval((((d.timeIntervalSince(f)) / by).rounded(.down) + 1) * by)
    }
}

public struct AnimationTimelineSchedule: TimelineSchedule {
    let i: Double?, paused: Bool
    public func next(after d: Date) -> Date { paused ? .distantFuture : d.addingTimeInterval(i ?? 1 / 60) }
}

public struct EveryMinuteTimelineSchedule: TimelineSchedule {
    public func next(after d: Date) -> Date {
        Date(timeIntervalSinceReferenceDate: ((d.timeIntervalSinceReferenceDate / 60).rounded(.down) + 1) * 60)
    }
}

extension TimelineSchedule where Self == PeriodicTimelineSchedule {
    public static func periodic(from: Date, by: TimeInterval) -> Self { .init(f: from, by: by) }
}

extension TimelineSchedule where Self == AnimationTimelineSchedule {
    public static var animation: Self { .init(i: nil, paused: false) }
    public static func animation(minimumInterval: Double? = nil, paused: Bool = false) -> Self {
        .init(i: minimumInterval, paused: paused)
    }
}

extension TimelineSchedule where Self == EveryMinuteTimelineSchedule { public static var everyMinute: Self { .init() } }

/// Not inside `TimelineView`, or its type would depend on the content that gets it.
public struct TimelineViewDefaultContext: Sendable {
    public enum Cadence: Comparable, Sendable { case live, seconds, minutes }
    public let date: Date
    public var cadence: Cadence { .live }
}

public struct TimelineView<Schedule: TimelineSchedule, Content: View>: View {
    public typealias Context = TimelineViewDefaultContext
    let s: Schedule, c: (Context) -> Content
    @State private var now = Date()
    public init(_ s: Schedule, @ViewBuilder content: @escaping (Context) -> Content) {
        self.s = s
        c = content
    }
    public var body: some View {
        let animation = s as? AnimationTimelineSchedule
        // Pausing and going on starts the task again.
        c(Context(date: now)).task(id: animation?.paused) {
            if let animation {
                if animation.paused { return }
                while !Task.isCancelled {
                    await FrameClock.nextFrame()
                    let date = Date()
                    // Frames are not exactly even, so one that is a little early counts.
                    if date.timeIntervalSince(now) >= (animation.i ?? 0) - 0.002 { now = date }
                }
                return
            }
            while !Task.isCancelled {
                let n = s.next(after: Date())
                if n == .distantFuture { return }
                try? await Task.sleep(for: .seconds(max(0.012, n.timeIntervalSinceNow)))
                now = Date()
            }
        }
    }
}
