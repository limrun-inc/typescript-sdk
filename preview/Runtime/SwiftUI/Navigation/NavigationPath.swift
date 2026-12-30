public struct NavigationPath: Equatable {
    var a: [AnyHashable] = []
    public init() {}
    public init<S: Sequence>(_ s: S) where S.Element: Hashable { a = s.map { AnyHashable($0) } }
    public var count: Int { a.count }
    public var isEmpty: Bool { a.isEmpty }
    public mutating func append<V: Hashable>(_ v: V) { a.append(AnyHashable(v)) }
    public mutating func removeLast(_ n: Int = 1) { a.removeLast(n) }
}
