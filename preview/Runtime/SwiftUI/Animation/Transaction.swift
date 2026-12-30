public struct Transaction {
    public var animation: Animation?, disablesAnimations = false
    public init() {}
    public init(animation: Animation?) { self.animation = animation }
}

@discardableResult public func withAnimation<R>(_ a: Animation? = .default, _ f: () throws -> R) rethrows -> R {
    let old = _currentAnimation
    _currentAnimation = a
    defer { _currentAnimation = old }
    return try f()
}

@discardableResult public func withAnimation<R>(
    _ a: Animation? = .default, completionCriteria: AnimationCompletionCriteria = .logicallyComplete,
    _ f: () throws -> R, completion: @escaping () -> Void
) rethrows -> R {
    let r = try withAnimation(a, f)
    let s = (completionCriteria == .removed ? a?.timing.total : a?.untilDone) ?? 0
    Task { @MainActor in
        try? await Task.sleep(for: .seconds(s))
        completion()
    }
    return r
}

public struct AnimationCompletionCriteria: Hashable, Sendable {
    let n: Int
    public static let logicallyComplete = Self(n: 0), removed = Self(n: 1)
}

public func withTransaction<R>(_ t: Transaction, _ f: () throws -> R) rethrows -> R {
    try withAnimation(t.disablesAnimations ? nil : t.animation, f)
}
