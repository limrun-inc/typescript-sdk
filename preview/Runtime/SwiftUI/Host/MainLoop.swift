import CHost

@_silgen_name("swift_task_donateThreadToGlobalExecutorUntil")
func donateThread(
    _ until: @convention(c) (UnsafeMutableRawPointer?) -> Bool, _ context: UnsafeMutableRawPointer?)

/// Runs ready Swift tasks. The cooperative executor sleeps when only timers are left; the host records that sleep
/// instead of blocking and wakes us later.
///
/// While there is a timer the executor also sleeps between tasks that are ready. So a sleep only means that nothing is
/// left if no task became ready meanwhile.
@MainActor func pump() {
    if MainLoop.isRunning { return }
    MainLoop.isRunning = true
    (MainLoop.turns, MainLoop.quietTurns) = (0, 0)
    MainLoop.ready = host_count_tasks()
    _ = host_slept()
    donateThread({ _ in MainLoop.isDone() }, nil)
    MainLoop.isRunning = false
    // The page has to stay responsive, so the rest comes later.
    if MainLoop.turns > MainLoop.mostTurns { host_wake(0) }
}

private enum MainLoop {
    static let mostTurns = 200
    nonisolated(unsafe) static var isRunning = false, turns = 0, quietTurns = 0, ready: UInt32 = 0

    static func isDone() -> Bool {
        turns += 1
        let now = host_count_tasks()
        quietTurns = host_slept() != 0 && now == ready ? quietTurns + 1 : 0
        ready = now
        return turns > mostTurns || quietTurns > 1
    }
}
