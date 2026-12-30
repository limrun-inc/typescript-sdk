// The parts of Combine that apps commonly pair with SwiftUI.
public protocol Cancellable { func cancel() }

public final class AnyCancellable: Cancellable, Hashable {
    var f: (() -> Void)?
    public init(_ f: @escaping () -> Void) { self.f = f }
    public init<C: Cancellable>(_ c: C) { f = { c.cancel() } }
    public func cancel() {
        let g = f
        f = nil
        g?()
    }
    deinit { f?() }
    public static func == (a: AnyCancellable, b: AnyCancellable) -> Bool { a === b }
    public func hash(into h: inout Hasher) { h.combine(ObjectIdentifier(self)) }
    public func store(in s: inout Set<AnyCancellable>) { s.insert(self) }
    public func store<C: RangeReplaceableCollection>(in c: inout C) where C.Element == AnyCancellable { c.append(self) }
}
