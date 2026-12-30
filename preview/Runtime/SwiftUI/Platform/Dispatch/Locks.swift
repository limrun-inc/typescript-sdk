// A page runs everything on one thread, so a lock is always free.

public struct os_unfair_lock { public init() {} }
public typealias os_unfair_lock_s = os_unfair_lock
public typealias os_unfair_lock_t = UnsafeMutablePointer<os_unfair_lock>
public func os_unfair_lock_lock(_ lock: os_unfair_lock_t) {}
public func os_unfair_lock_unlock(_ lock: os_unfair_lock_t) {}
public func os_unfair_lock_trylock(_ lock: os_unfair_lock_t) -> Bool { true }

public struct OSAllocatedUnfairLock<State>: @unchecked Sendable {
    private final class Box {
        var state: State
        init(_ state: State) { self.state = state }
    }
    private let box: Box
    public init(initialState: State) { box = Box(initialState) }
    public init(uncheckedState: State) { box = Box(uncheckedState) }
    public func withLock<R>(_ body: (inout State) throws -> R) rethrows -> R { try body(&box.state) }
    public func withLockUnchecked<R>(_ body: (inout State) throws -> R) rethrows -> R { try body(&box.state) }
}

extension OSAllocatedUnfairLock where State == Void {
    public init() { self.init(initialState: ()) }
    public func lock() {}
    public func unlock() {}
    public func withLock<R>(_ body: () throws -> R) rethrows -> R { try body() }
}
