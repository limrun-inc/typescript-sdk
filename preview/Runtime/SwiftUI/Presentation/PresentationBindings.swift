extension Binding where Value: _OptionalFlag {
    var flag: Binding<Bool> { Binding<Bool>(get: { wrappedValue._has }, set: { if !$0 { wrappedValue._clear() } }) }
}

public protocol _OptionalFlag {
    var _has: Bool { get }
    mutating func _clear()
}

extension Optional: _OptionalFlag {
    public var _has: Bool { self != nil }
    public mutating func _clear() { self = nil }
}
