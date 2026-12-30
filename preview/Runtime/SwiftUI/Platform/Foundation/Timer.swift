/// Foundation's Timer needs a run loop, which a page does not have.
public final class Timer: @unchecked Sendable {
    var t: Task<Void, Never>?
    public private(set) var isValid = true
    public let timeInterval: Double
    public var fireDate: Date, tolerance = 0.0, userInfo: Any?
    let repeats: Bool, f: (Timer) -> Void
    public init(timeInterval i: TimeInterval, repeats r: Bool, block: @escaping (Timer) -> Void) {
        timeInterval = i
        repeats = r
        f = block
        fireDate = Date() + i
    }
    /// Keeps the target for as long as it runs, as iOS does.
    public convenience init(
        timeInterval i: TimeInterval, target: Any, selector: Selector, userInfo: Any?, repeats: Bool
    ) {
        nonisolated(unsafe) let target = target
        self.init(timeInterval: i, repeats: repeats) { timer in
            MainActor.assumeIsolated { selector.perform(on: target, timer) }
        }
        self.userInfo = userInfo
    }
    @discardableResult public static func scheduledTimer(
        timeInterval i: TimeInterval, target: Any, selector: Selector, userInfo: Any?, repeats: Bool
    ) -> Timer {
        let x = Timer(timeInterval: i, target: target, selector: selector, userInfo: userInfo, repeats: repeats)
        x.start()
        return x
    }
    @discardableResult public static func scheduledTimer(
        withTimeInterval i: TimeInterval, repeats: Bool, block f: @escaping (Timer) -> Void
    ) -> Timer {
        let x = Timer(timeInterval: i, repeats: repeats, block: f)
        x.start()
        return x
    }
    func start() {
        guard t == nil, isValid else { return }
        t = Task { @MainActor in
            repeat {
                try? await Task.sleep(for: .seconds(max(0.001, self.timeInterval)))
                if Task.isCancelled { return }
                self.f(self)
            } while self.repeats && self.isValid
            self.isValid = false
        }
    }
    public func invalidate() {
        isValid = false
        t?.cancel()
    }
    public func fire() {
        if isValid {
            f(self)
            if !repeats { invalidate() }
        }
    }
}
