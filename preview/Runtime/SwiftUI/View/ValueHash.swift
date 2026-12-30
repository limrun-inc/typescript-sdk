func plainHash<T: Hashable>(_ t: T) -> AnyHashable? {
    if let o = t as? any _OptionalHash { return o._plain }
    return AnyHashable(t)
}

protocol _OptionalHash { var _plain: AnyHashable? { get } }

extension Optional: _OptionalHash where Wrapped: Hashable {
    var _plain: AnyHashable? { self.map { AnyHashable($0) } ?? AnyHashable("\u{0}nil") }
}
