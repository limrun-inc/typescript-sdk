public protocol DynamicProperty { mutating func update() }

extension DynamicProperty { public mutating func update() {} }

@MainActor protocol GraphConnected { func connect(_ ctx: _BuildContext, _ slot: Int) }

nonisolated(unsafe) private var hasDynamic: [ObjectIdentifier: Bool] = [:]

/// Ties a view's property wrappers to its persistent identity.
@MainActor func connect<T>(_ v: T, _ ctx: _BuildContext) {
    let t = ObjectIdentifier(T.self)
    if hasDynamic[t] == false { return }
    var slot = 1000
    hasDynamic[t] = connectProperties(v, ctx, &slot)
}

@MainActor func connectProperties(_ v: Any, _ ctx: _BuildContext, _ slot: inout Int) -> Bool {
    var found = false
    for c in Mirror(reflecting: v).children {
        if let p = c.value as? any GraphConnected {
            p.connect(ctx, slot)
            found = true
            slot += 1
        } else if c.value is any DynamicProperty {
            _ = connectProperties(c.value, ctx, &slot)
            found = true
        }
    }
    return found
}

func sameValue<T>(_ a: T, _ b: T) -> Bool {
    guard let x = a as? any Equatable else { return false }
    func eq<E: Equatable>(_ x: E) -> Bool { (b as? E) == x }
    return eq(x)
}
